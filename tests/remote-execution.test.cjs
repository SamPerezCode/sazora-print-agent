const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, readFile, writeFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { PDFDocument } = require('pdf-lib');
const { createRemoteInbox } = require('../src/desktop/main/remote-inbox.cjs');
test('ejecución única: diario, confirmación, autorización, bloqueo y reporte durable', async () => {
  const pdf = await PDFDocument.create();
  pdf.addPage([(80 * 72) / 25.4, (145 * 72) / 25.4]);
  const bytes = Buffer.from(await pdf.save());
  const hash = createHash('sha256').update(bytes).digest('hex');
  const id = '11111111-1111-4111-8111-111111111111';
  const attemptId = '22222222-2222-4222-8222-222222222222';
  for (const mode of [
    'success',
    'cancel',
    'start-timeout',
    'replay',
    'helper-unknown',
    'helper-throw',
    'file-changed',
    'queue-busy',
    'report-timeout',
    'restart-after-intent',
    'marker-only',
    'revoked',
  ]) {
    const directory = await mkdtemp(path.join(tmpdir(), 'sazora-execution-'));
    try {
      const state = {
        status: 'PAIRED',
        agentId: id,
        businessId: '99',
        locationId: '44',
      };
      const profile = {
        profileId: 'profile80',
        physicalPaperWidthMm: 80,
        printableWidthMm: 72,
        dpi: 203,
        acceptedPdfWidthsMm: [80],
      };
      const job = {
        contractVersion: 1,
        jobId: id,
        agentId: id,
        businessId: '99',
        locationId: '44',
        printerId: id,
        destination: { kind: 'CUSTOMER_DOCUMENTS' },
        source: { type: 'PREBILL' },
        execution: { ...profile, localQueueName: 'POS  Series', copies: 1 },
        document: {
          artifactId: id,
          mediaType: 'application/pdf',
          pdfPageWidthMm: 80,
          byteLength: bytes.length,
          sha256: hash,
          downloadPath: `/api/print-agent/jobs/${id}/document`,
        },
        state: 'RESERVED',
        activeAttemptId: attemptId,
        originalJobId: null,
      };
      const context = {
        contractVersion: 1,
        destinations: [{ kind: 'CUSTOMER_DOCUMENTS' }],
        printers: [
          { id, localQueueName: 'POS  Series', isActive: true, profile },
        ],
      };
      let starts = 0;
      let prints = 0;
      let reports = 0;
      let releases = 0;
      let locks = 0;
      let ready = false;
      let firstResult;
      const activeFile = path.join(directory, 'inbox/active.json');
      const deps = {
        directory,
        getSession: async () => state,
        getPrinters: async () => [{ name: 'POS  Series' }],
        secureStorage: {
          isEncryptionAvailable: () => true,
          encryptString: (s) => Buffer.from(s).reverse(),
          decryptString: (b) => Buffer.from(b).reverse().toString(),
        },
        download: async () => bytes,
        acquirePrinterLock: async (queue) => {
          locks++;
          assert.equal(queue, 'POS  Series');
          if (mode === 'queue-busy') throw new Error('Impresora ocupada');
          return {
            release: async () => {
              releases++;
            },
          };
        },
        printPdf: async (request) => {
          prints++;
          assert.equal(starts, 1);
          const journal = JSON.parse(await readFile(activeFile, 'utf8'));
          assert.ok(journal.dispatchIntent);
          assert.ok(journal.launchIntentAt);
          assert.equal(journal.resultBody, undefined);
          assert.equal(request.windowsQueueName, 'POS  Series');
          assert.deepEqual(await readFile(request.filePath), bytes);
          if (mode === 'helper-throw') throw new Error('Auxiliar interrumpido');
          return {
            status:
              mode === 'helper-unknown'
                ? 'OUTCOME_UNKNOWN'
                : 'AUXILIARY_COMPLETED',
          };
        },
        request: async (_state, route, body, _auth, method) => {
          if (ready && mode === 'revoked')
            throw new Error('Credencial revocada');
          if (route.endsWith('/claim'))
            return {
              job: structuredClone(job),
              lease: {
                attemptId,
                expiresAt: new Date(Date.now() + 120000).toISOString(),
              },
            };
          if (route.endsWith('/context')) return context;
          if (route.endsWith('/renew'))
            return {
              attemptId,
              expiresAt: new Date(Date.now() + 120000).toISOString(),
            };
          if (route.endsWith('/receipt') || route.endsWith('/heartbeat'))
            return {};
          if (route === `/api/print-agent/jobs/${id}`)
            return { job: structuredClone(job) };
          if (route.endsWith('/start')) {
            starts++;
            const journal = JSON.parse(await readFile(activeFile, 'utf8'));
            assert.ok(journal.dispatchIntent);
            assert.equal(prints, 0);
            assert.deepEqual(Object.keys(body), ['leaseToken']);
            job.state = 'DISPATCH_AUTHORIZED';
            if (mode === 'start-timeout') throw new Error('Respuesta perdida');
            return {
              attemptId,
              jobState: 'DISPATCH_AUTHORIZED',
              replayed: mode === 'replay',
              dispatchAuthorizedAt: new Date().toISOString(),
            };
          }
          if (route.endsWith('/result')) {
            reports++;
            assert.equal(method, 'PUT');
            assert.equal(body.physical.status, 'UNVERIFIED');
            assert.equal(body.spooler.status, 'NOT_OBSERVED');
            if (firstResult) assert.deepEqual(body, firstResult);
            else firstResult = structuredClone(body);
            const journal = JSON.parse(await readFile(activeFile, 'utf8'));
            assert.deepEqual(journal.resultBody, body);
            job.state = body.outcome;
            if (mode === 'report-timeout' && reports === 1)
              throw new Error('Resultado perdido');
            return { job: structuredClone(job), replayed: reports > 1 };
          }
          throw new Error(`Ruta no esperada ${route}`);
        },
      };
      let inbox = createRemoteInbox(deps);
      const inspected = await inbox.inspect(id);
      assert.equal(inspected.state, 'RESERVED');
      assert.equal(inspected.localStatus, null);
      assert.equal(inspected.spoolerStatus, null);
      assert.equal(starts, 0);
      assert.equal(prints, 0);
      assert.equal(reports, 0);
      await assert.rejects(inbox.inspect('../../outside'), /identificador/);
      assert.equal((await inbox.receive()).status, 'PREPARED');
      ready = true;
      if (mode === 'file-changed')
        await writeFile(path.join(directory, `inbox/${id}.pdf`), 'changed');
      if (mode === 'restart-after-intent') {
        const record = JSON.parse(await readFile(activeFile, 'utf8'));
        record.dispatchIntent = { requestedAt: new Date().toISOString() };
        await writeFile(activeFile, JSON.stringify(record));
        inbox = createRemoteInbox(deps);
      }
      if (mode === 'marker-only')
        await writeFile(
          path.join(directory, `inbox/${id}-${attemptId}.dispatch`),
          'previous intent',
        );
      const result = await inbox.execute(async () => mode !== 'cancel');
      const expectedPrints = [
        'success',
        'helper-unknown',
        'helper-throw',
        'report-timeout',
      ].includes(mode)
        ? 1
        : 0;
      assert.equal(prints, expectedPrints, mode);
      if (mode === 'cancel') {
        assert.equal(starts, 0);
        assert.equal(locks, 0);
        assert.equal(reports, 0);
        assert.equal(result.status, 'PREPARED');
        continue;
      }
      const unknown = [
        'start-timeout',
        'replay',
        'helper-unknown',
        'helper-throw',
        'restart-after-intent',
        'marker-only',
      ].includes(mode);
      if (unknown) {
        assert.equal(result.status, 'OUTCOME_UNKNOWN');
        assert.equal(releases, 0);
      }
      if (['success', 'report-timeout'].includes(mode)) {
        assert.equal(result.status, 'EXECUTION_FINISHED');
        assert.equal(releases, 1);
        assert.equal(firstResult.auxiliary.exitCode, 0);
      }
      if (['file-changed', 'queue-busy', 'revoked'].includes(mode)) {
        assert.equal(starts, 0);
        assert.equal(result.status, 'FAILED_BEFORE_SEND');
      }
      inbox = createRemoteInbox(deps);
      await inbox.execute(async () => {
        throw new Error('No debe confirmar para reenviar');
      });
      assert.equal(prints, expectedPrints);
      assert.ok(starts <= 1);
      if (mode === 'report-timeout') assert.equal(reports, 2);
      if (mode !== 'revoked')
        assert.equal((await inbox.read()).reportPending, false);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }
});
