import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, relative } from 'node:path';

test('asignaciones reales: compartir, trasladar, retirar, conflictos y bloqueo sin imprimir', async () => {
  const originalDirectory = process.cwd();
  const directory = await mkdtemp(join(tmpdir(), 'sazora-destinations-test-'));
  try {
    process.chdir(directory);
    await mkdir('data/attempts', { recursive: true });
    await mkdir('resources');
    const catalog = {
      businessId: '1',
      locationId: '1',
      locationCode: 'TEST',
      locationName: 'Prueba',
      preparationAreas: [
        { id: '1', name: 'Barra', isActive: true },
        { id: '2', name: 'Cocina', isActive: true },
      ],
    };
    await writeFile('resources/pilot-catalog.json', JSON.stringify(catalog));
    const profile = {
      id: 'test',
      physicalPaperWidthMm: 80,
      pdfPageWidthMm: 72,
      printableWidthMm: 72,
      dpi: 203,
      experimental: true,
    };
    const config = {
      schemaVersion: 1,
      scope: { businessId: '1', locationId: '1' },
      printers: [
        {
          id: 'main',
          name: 'Principal',
          windowsQueueName: 'TEST-QUEUE-A',
          profile,
          destinations: [
            { kind: 'CUSTOMER_DOCUMENTS' },
            { kind: 'PREPARATION_AREA', preparationAreaId: '1' },
          ],
        },
        {
          id: 'second',
          name: 'Secundaria',
          windowsQueueName: 'TEST-QUEUE-B',
          profile,
          destinations: [],
        },
      ],
    };
    await writeFile('data/local-config.json', JSON.stringify(config));
    await writeFile('data/attempts/sentinel.txt', 'Sin impresión');
    const {
      readAssignmentEditor,
      prepareDestinationAssignments,
      saveDestinationAssignments,
    } =
      await import('../src/infrastructure/config/destination-assignment-service.js');
    const { scopedDestinationKey } =
      await import('../src/infrastructure/config/pilot-catalog.js');
    const { catalogService } =
      await import('../src/infrastructure/config/catalog-service.js');
    const { acquirePrinterLock } =
      await import('../src/infrastructure/storage/printer-lock.js');
    const caja = scopedDestinationKey(catalog, { kind: 'CUSTOMER_DOCUMENTS' });
    const barra = scopedDestinationKey(catalog, {
      kind: 'PREPARATION_AREA',
      preparationAreaId: '1',
    });
    const cocina = scopedDestinationKey(catalog, {
      kind: 'PREPARATION_AREA',
      preparationAreaId: '2',
    });
    async function request(printerId: string, destinationIds: string[]) {
      const model = await readAssignmentEditor();
      return {
        printerId,
        destinationIds,
        expectedRevision: model.configSnapshot.revision,
        expectedCatalogRevision: model.catalogSnapshot.revision,
      };
    }
    const before = await readFile('data/local-config.json', 'utf8');
    const move = await request('second', [barra]);
    const preview = await prepareDestinationAssignments(move);
    assert.deepEqual(preview.changes, [
      {
        destinationName: 'Barra',
        previousPrinter: 'Principal',
        nextPrinter: 'Secundaria',
      },
    ]);
    assert.equal(
      await readFile('data/local-config.json', 'utf8'),
      before,
      'preparar/cancelar no modifica',
    );
    const lock = await acquirePrinterLock('TEST-QUEUE-A');
    try {
      await assert.rejects(() => saveDestinationAssignments(move), /bloqueo/);
    } finally {
      await lock.release();
    }
    assert.equal(await readFile('data/local-config.json', 'utf8'), before);
    const saved = await saveDestinationAssignments(move);
    assert.equal(
      saved.model.configSnapshot.config.printers[0]!.destinations.length,
      1,
    );
    assert.equal(
      saved.model.configSnapshot.config.printers[1]!.destinations.length,
      1,
    );
    assert.equal(
      saved.model.configSnapshot.config.printers[0]!.destinations[0]!.kind,
      'CUSTOMER_DOCUMENTS',
    );
    assert.deepEqual(
      saved.model.configSnapshot.config.printers[0]!.profile,
      profile,
    );
    assert.equal(
      saved.model.configSnapshot.config.printers[0]!.windowsQueueName,
      'TEST-QUEUE-A',
    );
    await assert.rejects(
      () => saveDestinationAssignments(move),
      /configuración cambió/,
    );
    const share = await saveDestinationAssignments(
      await request('main', [caja, barra]),
    );
    assert.equal(
      share.model.configSnapshot.config.printers[0]!.destinations.length,
      2,
    );
    assert.equal(
      share.model.configSnapshot.config.printers[1]!.destinations.length,
      0,
    );
    const unchanged = await saveDestinationAssignments(
      await request('main', [barra, caja]),
    );
    assert.equal(unchanged.changed, false);
    await assert.rejects(
      async () =>
        prepareDestinationAssignments({
          ...(await request('main', [caja])),
          destinationIds: [caja, caja],
        }),
      /duplicados/,
    );
    await assert.rejects(
      async () => prepareDestinationAssignments(await request('missing', [])),
      /no está registrada/,
    );
    const foreign = scopedDestinationKey(
      { businessId: '1', locationId: '2' },
      { kind: 'PREPARATION_AREA', preparationAreaId: '1' },
    );
    await assert.rejects(
      async () =>
        prepareDestinationAssignments(await request('main', [caja, foreign])),
      /catálogo activo/,
    );
    const stale = await request('main', [caja, barra, cocina]);
    const catalogChange = await catalogService.preview({
      ...catalog,
      preparationAreas: [{ id: '2', name: 'Cocina nueva', isActive: false }],
    });
    await catalogService.commit(catalogChange);
    await assert.rejects(
      () => saveDestinationAssignments(stale),
      /catálogo cambió/,
    );
    assert.equal(
      (
        await prepareDestinationAssignments(
          await request('main', [caja, barra]),
        )
      ).changes.length,
      0,
      'se puede conservar referencia retirada',
    );
    await assert.rejects(
      async () =>
        prepareDestinationAssignments(await request('second', [barra])),
      /catálogo activo/,
    );
    await assert.rejects(
      async () =>
        prepareDestinationAssignments(
          await request('main', [caja, barra, cocina]),
        ),
      /catálogo activo/,
    );
    const removed = await saveDestinationAssignments(
      await request('main', [caja]),
    );
    assert.equal(
      removed.model.configSnapshot.config.printers[0]!.destinations.length,
      1,
    );
    await saveDestinationAssignments(await request('main', []));
    assert.equal(
      (await readAssignmentEditor()).configSnapshot.config.printers[0]!
        .destinations.length,
      0,
    );
    assert.equal(
      await readFile('data/attempts/sentinel.txt', 'utf8'),
      'Sin impresión',
    );
  } finally {
    process.chdir(originalDirectory);
    const target = resolve(directory);
    const withinTemp = relative(resolve(tmpdir()), target);
    if (
      !withinTemp ||
      withinTemp.startsWith('..') ||
      !target.includes('sazora-destinations-test-')
    )
      throw new Error('Ruta de limpieza no válida.');
    await rm(target, { recursive: true, force: true });
  }
});
