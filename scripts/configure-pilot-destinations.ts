import assert from 'node:assert/strict';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';

import {
  pilotCatalog,
  pilotScope,
  scopedDestinationKey,
} from '../src/infrastructure/config/pilot-catalog.js';

import {
  readConfigSnapshot,
  saveConfigSnapshot,
} from '../src/infrastructure/config/config-service.js';

import { assignDestination } from '../src/core/routing/assign-destination.js';

import type { PrintDestination } from '../src/core/printers/printer.types.js';

const TARGET_PRINTER_ID = 'pilot-dig-e200i-usb';
const EXPECTED_QUEUE = 'POS Printer 203DPI  Series';

const customerDocuments: PrintDestination = {
  kind: 'CUSTOMER_DOCUMENTS',
};

const barra: PrintDestination = {
  kind: 'PREPARATION_AREA',
  preparationAreaId: '1',
};

const cocina: PrintDestination = {
  kind: 'PREPARATION_AREA',
  preparationAreaId: '2',
};

async function main(): Promise<void> {
  const snapshot = await readConfigSnapshot();

  const printer = snapshot.config.printers.find(
    (item) => item.id === TARGET_PRINTER_ID,
  );

  if (!printer) {
    throw new Error('No está registrada la impresora del piloto.');
  }

  if (printer.windowsQueueName !== EXPECTED_QUEUE) {
    throw new Error(
      'Restaura primero la cola POS del piloto desde la interfaz.',
    );
  }

  // Esta herramienta establece el ejemplo inicial.
  // No traslada silenciosamente asignaciones de otras impresoras.
  const owners = (destination: PrintDestination) =>
    snapshot.config.printers.filter((item) =>
      item.destinations.some(
        (assigned) =>
          scopedDestinationKey(pilotScope, assigned) ===
          scopedDestinationKey(pilotScope, destination),
      ),
    );

  for (const destination of [customerDocuments, barra]) {
    if (owners(destination).some((owner) => owner.id !== TARGET_PRINTER_ID)) {
      throw new Error(
        'El destino ya pertenece a otra impresora. Requiere un traslado explícito.',
      );
    }
  }

  if (owners(cocina).length > 0) {
    throw new Error(
      'Cocina ya está asignada. Esta herramienta no quitará su asignación.',
    );
  }

  const withCaja = assignDestination(
    snapshot.config.printers,
    customerDocuments,
    TARGET_PRINTER_ID,
  );

  const withBarra = assignDestination(
    withCaja.printers,
    barra,
    TARGET_PRINTER_ID,
  );

  const nextConfig = {
    ...snapshot.config,
    scope: { ...pilotScope },
    printers: withBarra.printers,
  };

  function showAssignments(printers: typeof nextConfig.printers): void {
    console.table(
      pilotCatalog.destinations.map((entry) => {
        const owner = printers.find((item) =>
          item.destinations.some(
            (assigned) =>
              scopedDestinationKey(pilotScope, assigned) === entry.id,
          ),
        );

        return {
          Destino: entry.name,
          Negocio: pilotScope.businessId,
          Sede: pilotScope.locationId,
          Impresora: owner?.name ?? 'SIN ASIGNAR',
          'ID impresora': owner?.id ?? '',
        };
      }),
    );
  }

  console.log(`\n${pilotCatalog.businessName} / ${pilotCatalog.locationName}`);
  console.log('Propuesta de configuración local:');
  showAssignments(nextConfig.printers);

  if (!process.argv.includes('--apply')) {
    console.log('\nSolo vista previa. No se guardó ni imprimió nada.');
    console.log('Para aplicar, ejecuta nuevamente con --apply.');
    return;
  }

  if (!stdin.isTTY) {
    throw new Error('El guardado requiere una terminal interactiva.');
  }

  const terminal = createInterface({ input: stdin, output: stdout });
  let answer: string;

  try {
    answer = await terminal.question(
      '\nEscribe GUARDAR para vincular esta configuración a la sede 1 y aplicar las asignaciones: ',
    );
  } finally {
    terminal.close();
  }

  if (answer.trim() !== 'GUARDAR') {
    console.log('Cancelado. No se modificó la configuración.');
    return;
  }

  const saved = await saveConfigSnapshot(nextConfig, snapshot.revision);

  assert.equal(saved.config.scope?.businessId, '1');
  assert.equal(saved.config.scope?.locationId, '1');

  console.log('\nConfiguración guardada:');
  showAssignments(saved.config.printers);
  console.log(`Revisión: ${saved.revision}`);
  console.log('No se imprimió ningún documento.');
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));

  process.exitCode = 1;
});
