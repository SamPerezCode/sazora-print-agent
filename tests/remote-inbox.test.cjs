const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, readFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { PDFDocument } = require('pdf-lib');
const { createRemoteInbox } = require('../src/desktop/main/remote-inbox.cjs');
const id = '11111111-1111-4111-8111-111111111111';
const attemptId = '22222222-2222-4222-8222-222222222222';
test('bandeja durable: PDF intacto, recepción recuperable y ninguna autorización ni impresión', async () => {
  const pdf = await PDFDocument.create();
  pdf.addPage([(80 * 72) / 25.4, (145 * 72) / 25.4]);
  const bytes = Buffer.from(await pdf.save());
  const hash = createHash('sha256').update(bytes).digest('hex');
  for (const mode of [
    'ok',
    'claim-timeout',
    'receipt-timeout',
    'hash',
    'width',
    'rotation',
    'foreign',
    'url',
    'queue',
    'empty',
    'unknown-source',
  ]) {
    const directory = await mkdtemp(path.join(tmpdir(), 'sazora-inbox-'));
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
      const printer = {
        id,
        name: 'POS',
        localQueueName: 'POS  Series',
        isActive: true,
        profile,
      };
      const job = {
        contractVersion: 1,
        jobId: id,
        printerId: id,
        ...state,
        source: { type: 'PREBILL' },
        destination: { kind: 'CUSTOMER_DOCUMENTS' },
        document: {
          artifactId: id,
          mediaType: 'application/pdf',
          pdfPageWidthMm: 80,
          byteLength: bytes.length,
          sha256: hash,
          downloadPath: `/api/print-agent/jobs/${id}/document`,
        },
        execution: {
          ...profile,
          localQueueName: printer.localQueueName,
          copies: 1,
        },
        state: 'RESERVED',
        activeAttemptId: attemptId,
        originalJobId: null,
      };
      if (mode === 'foreign') job.locationId = '45';
      if (mode === 'unknown-source') job.source.type = 'UNSUPPORTED_DOCUMENT';
      if (mode === 'url')
        job.document.downloadPath = 'https://other.invalid/document';
      if (mode === 'width') {
        job.document.pdfPageWidthMm = 72;
        profile.acceptedPdfWidthsMm = [72];
      }
      let payload = bytes;
      if (mode === 'rotation') {
        const rotated = await PDFDocument.load(bytes);
        rotated.getPage(0).setRotation(require('pdf-lib').degrees(90));
        payload = Buffer.from(await rotated.save());
        job.document.byteLength = payload.length;
        job.document.sha256 = createHash('sha256')
          .update(payload)
          .digest('hex');
      }
      let claims = 0;
      let receipts = 0;
      let downloadCount = 0;
      let claimBody;
      let receiptBody;
      let token;
      let jobState = 'RESERVED';
      const dependencies = {
        directory,
        getSession: async () => state,
        getPrinters: async () =>
          mode === 'queue' ? [] : [{ name: printer.localQueueName }],
        secureStorage: {
          isEncryptionAvailable: () => true,
          encryptString: (s) => Buffer.from(s).reverse(),
          decryptString: (b) => Buffer.from(b).reverse().toString(),
        },
        request: async (_state, route, body, _auth, method) => {
          assert.ok(
            !route.includes('/start') && !route.includes('/result'),
            'Nunca autoriza ni ejecuta',
          );
          if (route.endsWith('/claim')) {
            claims++;
            token = body.leaseToken;
            assert.match(token, /^[A-Za-z0-9_-]{43}$/);
            const disk = await readFile(
              path.join(directory, 'inbox/active.json'),
              'utf8',
            );
            assert.ok(!disk.includes(token));
            if (claimBody) assert.deepEqual(body, claimBody);
            else claimBody = body;
            if (mode === 'claim-timeout' && claims === 1)
              throw new Error('No se obtuvo respuesta');
            return mode === 'empty'
              ? { job: null, lease: null }
              : {
                  job: structuredClone(job),
                  lease: {
                    attemptId,
                    expiresAt: new Date(Date.now() + 120000).toISOString(),
                  },
                };
          }
          if (route.endsWith('/context'))
            return {
              contractVersion: 1,
              destinations: [{ kind: 'CUSTOMER_DOCUMENTS' }],
              printers: [printer],
            };
          if (route.endsWith('/renew')) {
            assert.equal(body.leaseToken, token);
            return {
              attemptId,
              expiresAt: new Date(Date.now() + 120000).toISOString(),
            };
          }
          if (route.endsWith('/receipt')) {
            receipts++;
            assert.equal(method, 'PUT');
            assert.equal(body.leaseToken, token);
            if (receiptBody) assert.deepEqual(body, receiptBody);
            else receiptBody = body;
            if (mode === 'receipt-timeout' && receipts === 1)
              throw new Error('Respuesta perdida');
            return {};
          }
          if (route.endsWith('/heartbeat')) return {};
          if (route === `/api/print-agent/jobs/${id}`)
            return { job: { ...job, state: jobState } };
          throw new Error('Ruta no esperada');
        },
        download: async (_state, route) => {
          downloadCount++;
          assert.equal(route, `/api/print-agent/jobs/${id}/document`);
          return mode === 'hash' ? Buffer.from('broken') : payload;
        },
      };
      let inbox = createRemoteInbox(dependencies);
      if (mode === 'claim-timeout') {
        await assert.rejects(inbox.receive(), /respuesta/);
        inbox = createRemoteInbox(dependencies);
      }
      let result = await inbox.receive();
      if (mode === 'receipt-timeout') {
        assert.equal(result.status, 'PREPARATION_FAILED');
        inbox = createRemoteInbox(dependencies);
        result = await inbox.receive();
        assert.equal(receipts, 2);
      }
      if (['ok', 'claim-timeout', 'receipt-timeout'].includes(mode)) {
        assert.equal(result.status, 'PREPARED');
        assert.equal(result.job.pages, 1);
        assert.deepEqual(
          await readFile(path.join(directory, `inbox/${id}.pdf`)),
          bytes,
        );
        assert.ok(!JSON.stringify(result).includes(token));
        const disk = await readFile(
          path.join(directory, 'inbox/active.json'),
          'utf8',
        );
        assert.ok(!disk.includes(token));
        const before = claims;
        await inbox.receive();
        assert.equal(claims, before);
        jobState = 'DISPATCH_AUTHORIZED';
        assert.equal((await inbox.receive()).status, 'REVIEW_REQUIRED');
      } else if (mode === 'empty') {
        assert.equal(result.status, 'EMPTY');
        assert.equal(downloadCount, 0);
      } else {
        assert.equal(result.status, 'PREPARATION_FAILED', mode);
        assert.equal(receipts, 0);
      }
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }
});
