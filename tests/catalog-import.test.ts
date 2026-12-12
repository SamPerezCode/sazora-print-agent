import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, relative } from 'node:path';

test('importación de catálogo aislada sin modificar asignaciones ni trabajos', async () => {
  const originalDirectory = process.cwd();
  const directory = await mkdtemp(join(tmpdir(), 'sazora-catalog-test-'));
  try {
    process.chdir(directory);
    await mkdir('data/attempts', { recursive: true });
    await mkdir('resources');
    const seed = {
      businessId: '1',
      locationId: '1',
      locationCode: 'POS-CASTELLANA',
      locationName: 'Sede prueba',
      preparationAreas: [
        { id: '1', name: 'Barra', isActive: true },
        { id: '2', name: 'Cocina', isActive: true },
      ],
    };
    await writeFile('resources/pilot-catalog.json', JSON.stringify(seed));
    const config = {
      schemaVersion: 1,
      scope: { businessId: '1', locationId: '1' },
      printers: [
        {
          id: 'test-printer',
          name: 'Prueba',
          windowsQueueName: 'TEST-NO-PRINT',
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
    await writeFile('data/attempts/sentinel.txt', 'No cambiar');
    const { catalogService, parseAreaCatalog } =
      await import('../src/infrastructure/config/catalog-service.js');
    const original = await catalogService.read();
    assert.equal(original.catalog.preparationAreas[0]!.name, 'Barra');
    const input = {
      ...seed,
      preparationAreas: [
        { id: '1', name: 'Barra nueva', isActive: true },
        { id: '3', name: 'Horno', isActive: true },
      ],
    };
    const preview = await catalogService.preview(input);
    assert.equal(
      preview.changes.find((row) => row.id === '1')!.change,
      'RENAMED',
    );
    assert.deepEqual(
      preview.changes.find((row) => row.id === '1')!.assignedPrinters,
      ['Prueba'],
    );
    assert.equal(
      preview.changes.find((row) => row.id === '2')!.change,
      'REMOVED',
    );
    assert.deepEqual(
      preview.changes.find((row) => row.id === '3')!.assignedPrinters,
      [],
    );
    assert.equal(
      (await catalogService.read()).revision,
      original.revision,
      'previsualizar/cancelar no guarda',
    );
    assert.throws(() => parseAreaCatalog({ ...input, locationId: '2' }));
    assert.throws(() => parseAreaCatalog({ ...input, businessId: '2' }));
    assert.throws(() => parseAreaCatalog({ ...input, locationId: 1 }));
    assert.throws(() =>
      parseAreaCatalog({
        ...input,
        preparationAreas: [
          input.preparationAreas[0],
          input.preparationAreas[0],
        ],
      }),
    );
    const saved = await catalogService.commit(preview);
    assert.equal(saved.catalog.preparationAreas[0]!.name, 'Barra nueva');
    await assert.rejects(
      () => catalogService.commit(preview),
      /catálogo cambió/,
    );
    assert.equal(await readFile('data/local-config.json', 'utf8'), configText);
    assert.equal(
      await readFile('data/attempts/sentinel.txt', 'utf8'),
      'No cambiar',
    );

    const retired = await catalogService.preview({
      ...input,
      preparationAreas: [{ id: '3', name: 'Horno', isActive: false }],
    });
    assert.equal(
      retired.changes.find((row) => row.id === '1')!.change,
      'REMOVED',
    );
    assert.deepEqual(
      retired.changes.find((row) => row.id === '1')!.assignedPrinters,
      ['Prueba'],
    );
    await catalogService.commit(retired);
    const { loadLocalConfig } =
      await import('../src/infrastructure/config/local-config-store.js');
    assert.equal(
      (await loadLocalConfig()).printers[0]!.destinations.length,
      2,
      'retirada conserva la asignación',
    );
    const { readConfigSnapshot, saveConfigSnapshot } =
      await import('../src/infrastructure/config/config-service.js');
    const current = await readConfigSnapshot();
    await assert.rejects(
      () =>
        saveConfigSnapshot(
          {
            ...current.config,
            printers: current.config.printers.map((printer) => ({
              ...printer,
              destinations: [
                ...printer.destinations,
                { kind: 'PREPARATION_AREA', preparationAreaId: '3' },
              ],
            })),
          },
          current.revision,
        ),
      /inactiva/,
    );
    const conflict = await catalogService.preview(input);
    await writeFile('data/local-config.json', `${configText}\n`);
    await assert.rejects(
      () => catalogService.commit(conflict),
      /asignaciones cambiaron/,
    );
    await writeFile('data/local-config.json', configText);
    await writeFile('data/area-catalog.json', '{invalid');
    await assert.rejects(() => catalogService.read());
    assert.equal(
      await readFile('data/area-catalog.json', 'utf8'),
      '{invalid',
      'no reemplazar catálogo corrupto por semilla',
    );
  } finally {
    process.chdir(originalDirectory);
    const target = resolve(directory);
    const withinTemp = relative(resolve(tmpdir()), target);
    if (
      !withinTemp ||
      withinTemp.startsWith('..') ||
      !target.includes('sazora-catalog-test-')
    )
      throw new Error('Ruta de limpieza no válida.');
    await rm(target, { recursive: true, force: true });
  }
});
