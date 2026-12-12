const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, readFile, writeFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const {
  createRemoteConnection,
} = require('../src/desktop/main/remote-connection.cjs');
test('registro remoto conserva UUID y payload tras timeout y no duplica colas', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'sazora-printers-'));
  const state = {
    status: 'PAIRED',
    origin: 'https://sazora.invalid',
    agentId: 'agent-test',
    businessId: '99',
    locationId: '44',
    encryptedCredential: 'c2VjcmV0',
  };
  let mode = 'timeout';
  let putCount = 0;
  let firstId;
  let firstBody;
  const printers = [];
  const dependencies = {
    directory,
    secureStorage: {
      isEncryptionAvailable: () => true,
      decryptString: (b) => b.toString(),
    },
    getPrinters: async () => [
      { name: 'POS  Series' },
      { name: 'POS segunda' },
      { name: 'Barra Ethernet' },
    ],
    fetchImpl: async (url, options) => {
      assert.equal(options.headers.Authorization, 'Bearer secret');
      if (url.endsWith('/context'))
        return Response.json({
          status: 'success',
          data: {
            contractVersion: 1,
            agent: { id: state.agentId, businessId: '99', locationId: '44' },
            printers,
          },
        });
      assert.equal(options.method, 'PUT');
      putCount++;
      const id = url.split('/').at(-1);
      const body = JSON.parse(options.body);
      const disk = JSON.parse(
        await readFile(path.join(directory, 'printers.json'), 'utf8'),
      );
      assert.ok(disk.printers.some((p) => p.printerId === id));
      if (!firstId) {
        firstId = id;
        firstBody = options.body;
      } else if (body.localQueueName === 'POS  Series') {
        assert.equal(id, firstId);
        assert.equal(options.body, firstBody);
      }
      if (mode === 'timeout') throw new Error('lost response');
      printers.push({ id, ...body });
      return Response.json({
        status: 'success',
        data: { printer: { id, ...body } },
      });
    },
  };
  try {
    await writeFile(
      path.join(directory, 'connection.json'),
      JSON.stringify(state),
    );
    const input = {
      name: 'Caja y Barra',
      localQueueName: 'POS  Series',
      pdfWidth: 80,
      compatibilityConfirmed: true,
    };
    let service = createRemoteConnection(dependencies);
    await assert.rejects(
      service.registerPrinter({ ...input, localQueueName: 'missing' }),
      /ya no aparece/,
    );
    await assert.rejects(
      service.registerPrinter({ ...input, compatibilityConfirmed: false }),
      /confirma/,
    );
    await assert.rejects(service.registerPrinter(input), /No se obtuvo/);
    assert.equal(putCount, 1);
    mode = 'ok';
    service = createRemoteConnection(dependencies);
    const saved = await service.registerPrinter(input);
    assert.equal(saved.printerId, firstId);
    assert.equal(putCount, 2);
    assert.deepEqual(saved.profile.acceptedPdfWidthsMm, [80]);
    assert.equal((await service.registerPrinter(input)).printerId, firstId);
    assert.equal(putCount, 2);
    await assert.rejects(
      service.registerPrinter({ ...input, pdfWidth: 72 }),
      /registro remoto cambió|No se cambia/,
    );
    printers.push({ id: 'other-id', localQueueName: 'POS segunda' });
    await assert.rejects(
      service.registerPrinter({ ...input, localQueueName: 'POS segunda' }),
      /ya tiene un registro/,
    );
    const networkInput = {
      ...input,
      name: 'Barra en red',
      localQueueName: 'Barra Ethernet',
    };
    const network = await service.registerPrinter(networkInput);
    assert.notEqual(network.printerId, firstId);
    assert.equal(network.localQueueName, 'Barra Ethernet');
    const beforeRepeat = putCount;
    service = createRemoteConnection(dependencies);
    assert.equal(
      (await service.registerPrinter(networkInput)).printerId,
      network.printerId,
    );
    assert.equal(putCount, beforeRepeat);
    assert.equal(
      printers.filter((p) => p.localQueueName === 'Barra Ethernet').length,
      1,
    );
    assert.equal(
      await readFile(path.join(directory, 'connection.json'), 'utf8'),
      JSON.stringify(state),
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
