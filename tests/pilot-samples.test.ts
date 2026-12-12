import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  mkdtemp,
  mkdir,
  writeFile,
  readFile,
  readdir,
  rm,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, relative } from 'node:path';
import { PDFDocument, degrees } from 'pdf-lib';

test('muestra Barra: validación, confirmación, destino y bloqueo compartido sin transporte real', async () => {
  const originalDirectory = process.cwd();
  const directory = await mkdtemp(join(tmpdir(), 'sazora-samples-test-'));
  try {
    process.chdir(directory);
    await mkdir('data', { recursive: true });
    await mkdir('resources');
    await writeFile(
      'resources/pilot-catalog.json',
      JSON.stringify({
        businessId: '1',
        locationId: '1',
        locationCode: 'TEST',
        locationName: 'Prueba',
        preparationAreas: [{ id: '1', name: 'Barra prueba', isActive: true }],
      }),
    );
    const config = {
      schemaVersion: 1,
      scope: { businessId: '1', locationId: '1' },
      printers: [
        {
          id: 'test-main',
          name: 'Prueba',
          windowsQueueName: 'TEST-QUEUE-NO-PRINT',
          profile: {
            id: 'test',
            physicalPaperWidthMm: 80,
            pdfPageWidthMm: 72,
            printableWidthMm: 72,
            dpi: 203,
            experimental: true,
          },
          destinations: [
            { kind: 'CUSTOMER_DOCUMENTS' },
            { kind: 'PREPARATION_AREA', preparationAreaId: '1' },
          ],
        },
      ],
    };
    const configText = JSON.stringify(config);
    await writeFile('data/local-config.json', configText);
    const {
      registerBarraSample,
      readPilotSample,
      verifyPilotSample,
      validatePilotPdf,
      listPilotSamples,
    } = await import('../src/infrastructure/printing/pilot-samples.js');
    const { createPilotPrintService } =
      await import('../src/infrastructure/printing/print-pilot-sample.js');
    const { acquirePrinterLock } =
      await import('../src/infrastructure/storage/printer-lock.js');
    const pdf = await PDFDocument.create();
    pdf.addPage([(72 * 72) / 25.4, (145 * 72) / 25.4]);
    const bytes = await pdf.save();
    assert.equal((await validatePilotPdf(bytes)).pageWidthMm, 72);
    assert.equal((await validatePilotPdf(bytes)).warning, undefined);
    const pdf80 = await PDFDocument.create();
    pdf80.addPage([(80 * 72) / 25.4, (140.43 * 72) / 25.4]);
    const bytes80 = await pdf80.save();
    const info80 = await validatePilotPdf(bytes80);
    assert.equal(info80.pageWidthMm, 80);
    assert.match(info80.warning!, /reducirse o recortarse/);
    const bad = await PDFDocument.create();
    bad.addPage([(58 * 72) / 25.4, (145 * 72) / 25.4]);
    const badBytes = await bad.save();
    await assert.rejects(() => validatePilotPdf(badBytes), /72 u 80 mm/);
    const rotated = await PDFDocument.create();
    rotated
      .addPage([(80 * 72) / 25.4, (145 * 72) / 25.4])
      .setRotation(degrees(90));
    const rotatedBytes = await rotated.save();
    await assert.rejects(() => validatePilotPdf(rotatedBytes), /rotación 90/);
    const mixed = await PDFDocument.create();
    mixed.addPage([(72 * 72) / 25.4, 300]);
    mixed.addPage([(80 * 72) / 25.4, 300]);
    const mixedBytes = await mixed.save();
    await assert.rejects(() => validatePilotPdf(mixedBytes), /mezcla páginas/);
    await assert.rejects(() => readPilotSample('barra-ticket'), /seleccionar/);
    const registered = await registerBarraSample(bytes);
    assert.equal(registered.destination.kind, 'PREPARATION_AREA');
    assert.deepEqual([...(await verifyPilotSample(registered))], [...bytes]);
    assert.equal(
      (await listPilotSamples()).find((sample) => sample.id === 'barra-ticket')!
        .ready,
      true,
    );
    let sends = 0;
    const print = createPilotPrintService({
      assertPrinterAvailable: async () => {},
      printLocalPdf: async (request) => {
        sends++;
        assert.equal(request.printerId, 'test-main');
        assert.equal(request.windowsQueueName, 'TEST-QUEUE-NO-PRINT');
        return {
          status: 'AUXILIARY_COMPLETED',
          printerId: request.printerId,
          windowsQueueName: request.windowsQueueName,
          startedAt: new Date().toISOString(),
          finishedAt: new Date().toISOString(),
        };
      },
    });
    assert.deepEqual(
      await print(async (details) => {
        assert.equal(details.destinationName, 'Barra prueba');
        return false;
      }, 'barra-ticket'),
      { status: 'CANCELLED' },
    );
    assert.equal(sends, 0);
    const lock = await acquirePrinterLock('TEST-QUEUE-NO-PRINT');
    try {
      await assert.rejects(
        () => print(async () => true, 'barra-ticket'),
        /bloqueo/,
      );
    } finally {
      await lock.release();
    }
    assert.equal(sends, 0);
    const result = await print(async () => true, 'barra-ticket');
    assert.equal(result.status, 'AUXILIARY_COMPLETED');
    assert.equal(sends, 1);
    if (result.status !== 'AUXILIARY_COMPLETED')
      throw new Error('Resultado inesperado');
    const attempt = JSON.parse(
      await readFile(`data/attempts/${result.attemptId}/attempt.json`, 'utf8'),
    );
    assert.deepEqual(attempt.destination, {
      kind: 'PREPARATION_AREA',
      preparationAreaId: '1',
    });
    assert.deepEqual(attempt.scope, { businessId: '1', locationId: '1' });
    assert.equal(attempt.document.sampleId, 'barra-ticket');
    assert.equal(
      (await readdir('data/attempts')).length,
      1,
      'compartir Caja no duplica intentos',
    );
    await writeFile(
      'data/local-config.json',
      JSON.stringify({
        ...config,
        printers: config.printers.map((printer) => ({
          ...printer,
          destinations: [{ kind: 'CUSTOMER_DOCUMENTS' }],
        })),
      }),
    );
    await assert.rejects(
      () => print(async () => true, 'barra-ticket'),
      /no tiene impresora/,
    );
    await writeFile('data/local-config.json', configText);
    await assert.rejects(
      () =>
        print(async () => {
          await writeFile('data/local-config.json', configText + '\n');
          return true;
        }, 'barra-ticket'),
      /configuración cambió/,
    );
    assert.equal(sends, 1);
    await writeFile('data/local-config.json', configText);
    const registered80 = await registerBarraSample(bytes80);
    assert.deepEqual(
      [...(await verifyPilotSample(registered80))],
      [...bytes80],
      'el PDF de 80 mm se conserva byte por byte',
    );
    assert.equal(
      (await listPilotSamples()).find((sample) => sample.id === 'barra-ticket')!
        .pdf!.pageWidthMm,
      80,
    );
    const attemptsBeforeCancel = (await readdir('data/attempts')).length;
    assert.deepEqual(
      await print(async (details) => {
        assert.equal(details.pdfPageWidthMm, 80);
        assert.match(details.warning!, /reducirse o recortarse/);
        return false;
      }, 'barra-ticket'),
      { status: 'CANCELLED' },
    );
    assert.equal((await readdir('data/attempts')).length, attemptsBeforeCancel);
    const printed80 = await print(async () => true, 'barra-ticket');
    assert.equal(printed80.status, 'AUXILIARY_COMPLETED');
    assert.equal(sends, 2);
    if (printed80.status !== 'AUXILIARY_COMPLETED')
      throw new Error('Resultado inesperado');
    const attempt80 = JSON.parse(
      await readFile(
        `data/attempts/${printed80.attemptId}/attempt.json`,
        'utf8',
      ),
    );
    assert.equal(attempt80.document.pdfPageWidthMm, 80);
    assert.equal(attempt80.document.pageCount, 1);
    assert.deepEqual(attempt80.destination, {
      kind: 'PREPARATION_AREA',
      preparationAreaId: '1',
    });
    await writeFile(registered.relativePath, 'corrupt');
    await assert.rejects(() => verifyPilotSample(registered), /huella/);
    assert.equal(await readFile('data/local-config.json', 'utf8'), configText);
  } finally {
    process.chdir(originalDirectory);
    const target = resolve(directory);
    const withinTemp = relative(resolve(tmpdir()), target);
    if (
      !withinTemp ||
      withinTemp.startsWith('..') ||
      !target.includes('sazora-samples-test-')
    )
      throw new Error('Ruta de limpieza inválida.');
    await rm(target, { recursive: true, force: true });
  }
});
