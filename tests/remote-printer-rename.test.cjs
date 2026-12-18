const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, writeFile, readFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const {
  createRemoteConnection,
} = require('../src/desktop/main/remote-connection.cjs');

test('renombrar conserva identidad, cola, perfil y estado; concilia respuestas perdidas y rechaza conflictos', async () => {
  for (const mode of [
    'ok',
    'lost-response',
    'conflict',
    'foreign',
    'busy',
    'no-local-cache',
  ]) {
    const directory = await mkdtemp(path.join(tmpdir(), 'sazora-rename-'));
    try {
      const printerId = '11111111-1111-4111-8111-111111111111';
      const state = {
        status: 'PAIRED',
        agentId: 'agent-a',
        businessId: '1',
        locationId: '2',
        origin: 'https://sazora.invalid',
        encryptedCredential: 'c2VjcmV0',
      };
      const original = {
        id: printerId,
        agentId: state.agentId,
        name: 'POS-Castellana',
        localQueueName: 'POS Printer 203DPI  Series',
        isActive: true,
        profile: {
          profileId: 'dig-e200i-windows-pdf80-pilot-v1',
          physicalPaperWidthMm: 80,
          printableWidthMm: 72,
          dpi: 203,
          acceptedPdfWidthsMm: [80],
        },
      };
      let remote = structuredClone(original);
      if (mode === 'conflict') remote.name = 'Cambiado por otro usuario';
      if (mode === 'foreign') remote.agentId = 'agent-b';
      const registry = {
        schemaVersion: 1,
        printers: [
          {
            agentId: state.agentId,
            printerId,
            status: 'REGISTERED',
            body: {
              name: original.name,
              localQueueName: original.localQueueName,
              isActive: true,
              profile: original.profile,
            },
          },
        ],
      };
      await writeFile(
        path.join(directory, 'connection.json'),
        JSON.stringify(state),
      );
      if (mode !== 'no-local-cache')
        await writeFile(
          path.join(directory, 'printers.json'),
          JSON.stringify(registry),
        );
      let puts = 0;
      const service = createRemoteConnection({
        directory,
        secureStorage: {
          isEncryptionAvailable: () => true,
          decryptString: (b) => b.toString(),
        },
        fetchImpl: async (url, options) => {
          assert.equal(options.headers.Authorization, 'Bearer secret');
          if (url.endsWith('/context'))
            return Response.json({
              status: 'success',
              data: {
                contractVersion: 1,
                agent: { id: state.agentId, businessId: '1', locationId: '2' },
                printers: [remote],
              },
            });
          assert.equal(
            url,
            `https://sazora.invalid/api/print-agent/printers/${printerId}`,
          );
          assert.equal(options.method, 'PUT');
          puts++;
          const body = JSON.parse(options.body);
          assert.deepEqual(body, {
            name: 'Comandas Barra',
            localQueueName: original.localQueueName,
            profile: original.profile,
            isActive: true,
          });
          if (mode === 'busy')
            return Response.json(
              { code: 'PRINT_PRINTER_BUSY' },
              { status: 409 },
            );
          remote = { ...remote, ...body };
          if (mode === 'lost-response')
            throw new Error('Respuesta perdida después de guardar');
          return Response.json({
            status: 'success',
            data: { printer: remote },
          });
        },
      });
      const input = {
        printerId,
        expectedName: original.name,
        name: 'Comandas Barra',
      };
      await assert.rejects(
        service.renamePrinter({ ...input, profile: {} }),
        /Selecciona/,
      );
      if (['conflict', 'foreign', 'busy'].includes(mode)) {
        await assert.rejects(service.renamePrinter(input));
        assert.equal(puts, mode === 'busy' ? 1 : 0);
        assert.equal(
          remote.name,
          mode === 'conflict' ? 'Cambiado por otro usuario' : original.name,
        );
      } else {
        assert.equal((await service.renamePrinter(input)).printerId, printerId);
        assert.equal(puts, 1);
        // Un segundo intento conserva UUID y no repite el PUT si el cambio ya está aplicado.
        assert.equal(
          (await service.renamePrinter(input)).name,
          'Comandas Barra',
        );
        assert.equal(puts, 1);
        assert.deepEqual(remote.profile, original.profile);
        assert.equal(remote.localQueueName, original.localQueueName);
        if (mode !== 'no-local-cache') {
          const saved = JSON.parse(
            await readFile(path.join(directory, 'printers.json'), 'utf8'),
          );
          assert.equal(saved.printers.length, 1);
          assert.equal(saved.printers[0].printerId, printerId);
          assert.equal(saved.printers[0].body.name, 'Comandas Barra');
          assert.deepEqual(saved.printers[0].body.profile, original.profile);
        }
      }
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }
});
