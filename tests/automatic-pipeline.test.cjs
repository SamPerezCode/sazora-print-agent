const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  mkdtemp,
  writeFile,
  readFile,
  readdir,
  rm,
} = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { PDFDocument } = require('pdf-lib');
const {
  createRemoteConnection,
} = require('../src/desktop/main/remote-connection.cjs');
test('flujo automático integrado: recibir PDF, autorizar, enviar una vez, reportar y continuar sin diálogo por documento', async () => {
  const pdf = await PDFDocument.create();
  pdf.addPage([(80 * 72) / 25.4, (100 * 72) / 25.4]);
  const bytes = Buffer.from(await pdf.save());
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  for (const scenario of ['kitchen', 'stop', 'advance']) {
    const stopDuringDownload = scenario === 'stop';
    const directory = await mkdtemp(
      path.join(tmpdir(), 'sazora-auto-pipeline-'),
    );
    try {
      const id = '11111111-1111-4111-8111-111111111111';
      const attemptId = '22222222-2222-4222-8222-222222222222';
      const state = {
        status: 'PAIRED',
        origin: 'https://sazora.invalid',
        agentId: id,
        businessId: '99',
        locationId: '44',
        encryptedCredential: 'c2VjcmV0',
      };
      await writeFile(
        path.join(directory, 'connection.json'),
        JSON.stringify(state),
      );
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
        businessId: '99',
        locationId: '44',
        agentId: id,
        printerId: id,
        destination: { kind: 'PREPARATION_AREA', preparationAreaId: '78' },
        source: { type: 'KITCHEN_TICKET_PRINT' },
        document: {
          artifactId: id,
          mediaType: 'application/pdf',
          pdfPageWidthMm: 80,
          byteLength: bytes.length,
          sha256,
          downloadPath: `/api/print-agent/jobs/${id}/document`,
        },
        execution: {
          profileId: 'profile80',
          physicalPaperWidthMm: 80,
          printableWidthMm: 72,
          dpi: 203,
          localQueueName: 'POS  Series',
          copies: 1,
        },
        state: 'QUEUED',
        activeAttemptId: null,
        originalJobId: null,
      };
      if (scenario === 'advance') {
        job.destination = { kind: 'CUSTOMER_DOCUMENTS' };
        job.source = {
          type: 'ADVANCE_PAYMENT_RECEIPT',
          orderId: '32',
          paymentBatchId: '18',
          receiptId: '33333333-3333-4333-8333-333333333333',
        };
      }
      let allowed = true;
      let prints = 0;
      let starts = 0;
      let reports = 0;
      let releases = 0;
      const success = (data) => Response.json({ status: 'success', data });
      const remote = createRemoteConnection({
        directory,
        secureStorage: {
          isEncryptionAvailable: () => true,
          encryptString: (s) => Buffer.from(s).reverse(),
          decryptString: (b) => Buffer.from(b).reverse().toString(),
        },
        getPrinters: async () => [{ name: 'POS  Series' }],
        acquirePrinterLock: async () => ({
          release: async () => {
            releases++;
          },
        }),
        printPdf: async (request) => {
          prints++;
          assert.equal(starts, 1);
          assert.deepEqual(await readFile(request.filePath), bytes);
          return { status: 'AUXILIARY_COMPLETED' };
        },
        fetchImpl: async (url, options) => {
          assert.equal(options.headers.Authorization, 'Bearer terces');
          const route = new URL(url).pathname;
          if (route.endsWith('/claim')) {
            if (job.state !== 'QUEUED')
              return success({ job: null, lease: null });
            job.state = 'RESERVED';
            job.activeAttemptId = attemptId;
            return success({
              job: structuredClone(job),
              lease: {
                attemptId,
                expiresAt: new Date(Date.now() + 120000).toISOString(),
              },
            });
          }
          if (route.endsWith('/context'))
            return success({
              contractVersion: 1,
              agent: { id, businessId: '99', locationId: '44' },
              destinations: [{ ...job.destination, name: 'Barra' }],
              printers: [
                {
                  id,
                  name: 'POS',
                  isActive: true,
                  localQueueName: 'POS  Series',
                  profile,
                },
              ],
              bindings: [],
            });
          if (route.endsWith('/renew'))
            return success({
              attemptId,
              expiresAt: new Date(Date.now() + 120000).toISOString(),
            });
          if (route.endsWith('/receipt') || route.endsWith('/heartbeat'))
            return success({});
          if (route.endsWith('/document')) {
            if (stopDuringDownload) allowed = false;
            return new Response(bytes, {
              headers: {
                'Content-Type': 'application/pdf',
                'X-Content-SHA256': sha256,
              },
            });
          }
          if (route === `/api/print-agent/jobs/${id}`)
            return success({ job: structuredClone(job) });
          if (route.endsWith('/start')) {
            starts++;
            job.state = 'DISPATCH_AUTHORIZED';
            return success({
              attemptId,
              jobState: job.state,
              replayed: false,
              dispatchAuthorizedAt: new Date().toISOString(),
            });
          }
          if (route.endsWith('/result')) {
            reports++;
            const body = JSON.parse(options.body);
            assert.equal(body.physical.status, 'UNVERIFIED');
            job.state = body.outcome;
            return success({ job: structuredClone(job) });
          }
          throw new Error('Ruta inesperada');
        },
      });
      let result = await remote.automaticCycle(() => allowed);
      if (stopDuringDownload) {
        assert.equal(result.status, 'PREPARED');
        assert.equal(starts, 0);
        assert.equal(prints, 0);
        allowed = true;
        result = await remote.automaticCycle(() => allowed);
      }
      assert.equal(result.status, 'EXECUTION_FINISHED');
      assert.equal(prints, 1);
      assert.equal(starts, 1);
      assert.equal(reports, 1);
      assert.equal(releases, 1);
      await remote.automaticCycle(() => allowed);
      for (let i = 0; i < 5; i++)
        assert.equal(
          (await remote.automaticCycle(() => allowed)).status,
          'EMPTY',
        );
      assert.equal(prints, 1);
      assert.equal(
        (await readdir(path.join(directory, 'inbox'))).filter((f) =>
          f.endsWith('.json'),
        ).length,
        2,
        'No archivar cada sondeo vacío',
      );
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }
});
