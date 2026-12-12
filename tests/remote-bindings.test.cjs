const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, writeFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const {
  createRemoteConnection,
} = require('../src/desktop/main/remote-connection.cjs');
test('destinos remotos: asignar, compartir, cambiar, retirar, conflictos y conciliación sin imprimir', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'sazora-bindings-'));
  const one = '11111111-1111-4111-8111-111111111111';
  const two = '22222222-2222-4222-8222-222222222222';
  const state = {
    status: 'PAIRED',
    origin: 'https://sazora.invalid',
    agentId: one,
    businessId: '99',
    locationId: '44',
    encryptedCredential: 'c2VjcmV0',
  };
  const caja = { kind: 'CUSTOMER_DOCUMENTS' };
  const barra = { kind: 'PREPARATION_AREA', preparationAreaId: '87' };
  const key = (d) => `${d.kind}:${d.preparationAreaId || ''}`;
  const bindings = new Map();
  let mode = '';
  let failContext = false;
  let puts = 0;
  const bodies = [];
  let printers = [
    { id: one, name: 'Primera', isActive: true },
    { id: two, name: 'Segunda', isActive: true },
  ];
  const dependencies = {
    directory,
    secureStorage: {
      isEncryptionAvailable: () => true,
      decryptString: (b) => b.toString(),
    },
    fetchImpl: async (url, options) => {
      assert.equal(options.headers.Authorization, 'Bearer secret');
      const route = new URL(url).pathname;
      assert.ok(
        [
          '/api/print-agent/context',
          '/api/print-agent/destination-bindings',
        ].includes(route),
        'No se crean trabajos ni impresiones',
      );
      if (route.endsWith('/context')) {
        if (failContext) throw new Error('offline');
        if (mode === 'revoked') return new Response('', { status: 401 });
        return Response.json({
          status: 'success',
          data: {
            contractVersion: 1,
            agent: { id: one, businessId: '99', locationId: '44' },
            destinations: [caja, { ...barra, name: 'Barra real' }],
            printers,
            bindings: [...bindings.values()],
          },
        });
      }
      assert.equal(options.method, 'PUT');
      puts++;
      const body = JSON.parse(options.body);
      bodies.push(options.body);
      assert.deepEqual(Object.keys(body).sort(), [
        'destination',
        'expectedPrinterId',
        'printerId',
      ]);
      const current = bindings.get(key(body.destination))?.printerId ?? null;
      if (mode.startsWith('PRINT_'))
        return Response.json(
          { code: mode, message: 'not exposed' },
          { status: 409 },
        );
      if (mode === '500') return new Response('', { status: 500 });
      if (mode === 'timeout-before') throw new Error('offline');
      if (current !== body.expectedPrinterId && current !== body.printerId)
        return Response.json(
          { code: 'PRINT_DESTINATION_BINDING_CONFLICT' },
          { status: 409 },
        );
      const changed = current !== body.printerId;
      if (body.printerId === null) bindings.delete(key(body.destination));
      else
        bindings.set(key(body.destination), {
          destination: body.destination,
          printerId: body.printerId,
        });
      if (mode === 'timeout-after') throw new Error('lost response');
      if (mode === 'refresh-failure') failContext = true;
      return Response.json({
        status: 'success',
        data: {
          changed,
          businessId: '99',
          locationId: '44',
          destination: body.destination,
          printerId: body.printerId,
        },
      });
    },
  };
  try {
    await writeFile(
      path.join(directory, 'connection.json'),
      JSON.stringify(state),
    );
    let service = createRemoteConnection(dependencies);
    const save = (destination, printerId, expectedPrinterId) =>
      service.saveBinding({ destination, printerId, expectedPrinterId });
    assert.equal((await save(caja, one, null)).status, 'SAVED');
    assert.equal((await save(barra, one, null)).printerId, one);
    assert.equal(bindings.size, 2);
    assert.equal((await save(caja, one, null)).changed, false);
    assert.equal((await save(barra, two, one)).printerId, two);
    assert.equal(bindings.get(key(caja)).printerId, one);
    assert.equal((await save(barra, null, two)).printerId, null);
    await assert.rejects(save(caja, two, null), /asignación cambió/);
    assert.equal(bindings.get(key(caja)).printerId, one);
    for (const [code, message] of [
      ['PRINT_DESTINATION_OWNER_CONFLICT', /otro agente/],
      ['PRINT_PRINTER_BUSY', /activo o incierto/],
      ['PRINT_PRINTER_PENDING_JOBS', /pendientes/],
      ['PRINT_PRINTER_NOT_FOUND', /ya no está disponible/],
      ['PRINT_PRINTER_UNAVAILABLE', /inactiva/],
      ['PRINT_DESTINATION_UNAVAILABLE', /destino ya no/],
      ['PRINT_LOCATION_UNAVAILABLE', /sede no está/],
    ]) {
      mode = code;
      await assert.rejects(save(barra, one, null), message);
      assert.equal((await service.bindingEditor()).pending, null);
    }
    mode = '';
    printers[1].isActive = false;
    await assert.rejects(save(barra, two, null), /no está activa/);
    printers = printers.slice(0, 1);
    await assert.rejects(save(barra, two, null), /no está activa/);
    mode = 'timeout-after';
    assert.equal((await save(barra, one, null)).status, 'RECONCILED');
    mode = 'timeout-before';
    const request = {
      destination: barra,
      printerId: null,
      expectedPrinterId: one,
    };
    assert.equal((await service.saveBinding(request)).status, 'UNCERTAIN');
    const original = bodies.at(-1);
    service = createRemoteConnection(dependencies);
    assert.deepEqual((await service.bindingEditor()).pending.body, request);
    await assert.rejects(save(caja, null, one), /pendiente de comprobar/);
    mode = '';
    assert.equal((await service.saveBinding(request)).status, 'SAVED');
    assert.equal(bodies.at(-1), original);
    mode = 'refresh-failure';
    const result = await save(barra, one, null);
    assert.equal(result.status, 'SAVED');
    assert.equal(result.connection, undefined);
    assert.match(result.message, /Asignación guardada/);
    failContext = false;
    mode = '500';
    assert.equal((await save(barra, null, one)).status, 'UNCERTAIN');
    mode = '';
    await save(barra, null, one);
    const before = puts;
    await assert.rejects(
      service.saveBinding({
        destination: caja,
        printerId: one,
        expectedPrinterId: null,
        businessId: '99',
      }),
      /inválida/,
    );
    assert.equal(puts, before);
    mode = 'revoked';
    await assert.rejects(save(barra, one, null), /revocada/);
    assert.equal((await service.read()).status, 'REPAIR_REQUIRED');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
