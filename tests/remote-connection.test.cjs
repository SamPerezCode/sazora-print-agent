const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, readFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const {
  createRemoteConnection,
  normalizeOrigin,
} = require('../src/desktop/main/remote-connection.cjs');

test('emparejamiento durable, credencial protegida, contexto y revocación sin imprimir', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'sazora-connection-'));
  const secret = 'device-test-secret';
  const agentId = '2392728e-9672-44ce-863b-54fa210fc711';
  const secureStorage = {
    isEncryptionAvailable: () => true,
    encryptString: (text) => Buffer.from(text).reverse(),
    decryptString: (bytes) => Buffer.from(bytes).reverse().toString(),
  };
  let mode = 'ok';
  let enrolls = 0;
  let installationId;
  const fetchImpl = async (url, options) => {
    assert.equal(options.redirect, 'error');
    assert.ok(url.startsWith('https://sazora.invalid/api/'));
    if (url.endsWith('/enroll')) {
      enrolls++;
      const body = JSON.parse(options.body);
      installationId = body.installationId;
      const disk = JSON.parse(
        await readFile(path.join(directory, 'connection.json'), 'utf8'),
      );
      assert.equal(disk.installationId, installationId);
      assert.equal(disk.status, 'ENROLLMENT_UNCERTAIN');
      assert.equal(options.headers.Authorization, undefined);
      if (mode === 'timeout') throw new Error(secret);
      if (mode === 'validation')
        return Response.json(
          {
            code: 'VALIDATION_ERROR',
            errors: [{ field: 'enrollmentCode', message: secret }],
          },
          { status: 400 },
        );
      return Response.json({
        status: 'success',
        data: {
          agentId,
          businessId: '99',
          locationId: '44',
          deviceCredential: secret,
        },
      });
    }
    assert.equal(options.headers.Authorization, `Bearer ${secret}`);
    if (mode === 'revoked') return new Response('', { status: 401 });
    return Response.json({
      status: 'success',
      data: {
        contractVersion: 1,
        agent: {
          id: agentId,
          businessId: '99',
          locationId: mode === 'wrong-scope' ? '45' : '44',
        },
        deviceCredential: secret,
        destinations: [
          {
            kind: 'PREPARATION_AREA',
            preparationAreaId: '88',
            name: 'Barra nueva',
          },
        ],
        printers: [],
        bindings: [],
      },
    });
  };
  try {
    for (const origin of [
      'http://sazora.invalid',
      'https://sazora.invalid/api',
      'https://user:password@sazora.invalid',
      'https://sazora.invalid/?token=x',
    ])
      assert.throws(() => normalizeOrigin(origin));
    const service = createRemoteConnection({
      directory,
      secureStorage,
      fetchImpl,
    });
    assert.equal((await service.read()).status, 'UNPAIRED');
    await assert.rejects(
      service.enroll({
        origin: 'https://sazora.invalid',
        name: 'Caja',
        enrollmentCode: 'incompleto',
      }),
      /exactamente 43/,
    );
    assert.equal(enrolls, 0);
    mode = 'validation';
    await assert.rejects(
      service.enroll({
        origin: 'https://sazora.invalid',
        name: 'Caja',
        enrollmentCode: 'V'.repeat(43),
      }),
      /revisa código temporal/,
    );
    assert.equal((await service.read()).status, 'ENROLLMENT_REJECTED');
    enrolls = 0;
    mode = 'timeout';
    await assert.rejects(
      service.enroll({
        origin: 'https://sazora.invalid',
        name: 'Caja',
        enrollmentCode: 'A'.repeat(43),
      }),
      /No se obtuvo/,
    );
    const stable = installationId;
    assert.equal(enrolls, 1);
    assert.equal((await service.read()).status, 'ENROLLMENT_UNCERTAIN');
    mode = 'ok';
    const enrolled = await service.enroll({
      origin: 'https://sazora.invalid',
      name: 'Caja',
      enrollmentCode: 'B'.repeat(43),
    });
    assert.equal(installationId, stable);
    assert.equal(enrolled.businessId, '99');
    assert.ok(!JSON.stringify(enrolled).includes(secret));
    assert.ok(
      !(
        await readFile(path.join(directory, 'connection.json'), 'utf8')
      ).includes(secret),
    );
    await assert.rejects(
      service.enroll({
        origin: 'https://sazora.invalid',
        name: 'Caja',
        enrollmentCode: 'C'.repeat(43),
      }),
      /ya está/,
    );
    const refreshed = await service.refresh();
    assert.equal(refreshed.context.destinations[0].preparationAreaId, '88');
    assert.ok(!JSON.stringify(refreshed).includes(secret));
    const restarted = createRemoteConnection({
      directory,
      secureStorage,
      fetchImpl,
    });
    assert.equal((await restarted.read()).installationId, stable);
    await restarted.refresh();
    mode = 'wrong-scope';
    await assert.rejects(service.refresh(), /no corresponde/);
    assert.equal((await service.read()).context, null);
    mode = 'revoked';
    await assert.rejects(service.refresh(), /revocada/);
    assert.equal((await service.read()).status, 'REPAIR_REQUIRED');
    await assert.rejects(service.refresh(), /Debes emparejar/);
    const unavailable = createRemoteConnection({
      directory,
      secureStorage: { isEncryptionAvailable: () => false },
      fetchImpl,
    });
    await assert.rejects(unavailable.enroll({}), /almacenamiento seguro/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
