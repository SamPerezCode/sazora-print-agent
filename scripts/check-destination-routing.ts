import assert from 'node:assert/strict';

import { assignDestination } from '../src/core/routing/assign-destination.js';

import { resolvePrinter } from '../src/core/routing/resolve-printer.js';

import type {
  LocalPrinter,
  PrintDestination,
} from '../src/core/printers/printer.types.js';

function fixturePrinter(id: string): LocalPrinter {
  return {
    id,
    name: `Impresora ficticia ${id}`,
    windowsQueueName: `Cola ficticia ${id}`,
    profile: {
      id: 'test-profile',
      physicalPaperWidthMm: 80,
      pdfPageWidthMm: 72,
      printableWidthMm: 72,
      dpi: 203,
      experimental: true,
    },
    destinations: [],
  };
}

const customerDocuments: PrintDestination = {
  kind: 'CUSTOMER_DOCUMENTS',
};

// Identificador exclusivo de esta prueba en memoria.
// No representa un área autorizada del backend.
const preparationArea: PrintDestination = {
  kind: 'PREPARATION_AREA',
  preparationAreaId: 'test-area-only',
};

const initial = [fixturePrinter('test-main'), fixturePrinter('test-secondary')];

const initialSnapshot = JSON.stringify(initial);

const withCustomerDocuments = assignDestination(
  initial,
  customerDocuments,
  'test-main',
);

const shared = assignDestination(
  withCustomerDocuments.printers,
  preparationArea,
  'test-main',
);

assert.equal(
  resolvePrinter(shared.printers, customerDocuments).id,
  'test-main',
);

assert.equal(resolvePrinter(shared.printers, preparationArea).id, 'test-main');

assert.equal(
  shared.printers.find((printer) => printer.id === 'test-main')?.destinations
    .length,
  2,
);

const transferred = assignDestination(
  shared.printers,
  preparationArea,
  'test-secondary',
);

assert.equal(transferred.previousPrinterId, 'test-main');
assert.equal(transferred.changed, true);

assert.equal(
  resolvePrinter(transferred.printers, preparationArea).id,
  'test-secondary',
);

assert.equal(
  resolvePrinter(transferred.printers, customerDocuments).id,
  'test-main',
);

const repeated = assignDestination(
  transferred.printers,
  preparationArea,
  'test-secondary',
);

assert.equal(repeated.changed, false);

assert.equal(
  repeated.printers
    .flatMap((printer) => printer.destinations)
    .filter(
      (destination) =>
        destination.kind === 'PREPARATION_AREA' &&
        destination.preparationAreaId === 'test-area-only',
    ).length,
  1,
);

assert.throws(() =>
  assignDestination(initial, customerDocuments, 'missing-printer'),
);

assert.equal(JSON.stringify(initial), initialSnapshot);

console.log('Comprobaciones correctas:');
console.log('- Caja y un área pueden compartir impresora.');
console.log('- Trasladar el área conserva Caja en su impresora.');
console.log('- Repetir una asignación no duplica el destino.');
console.log('- Una impresora inexistente se rechaza.');
console.log('- La configuración original no se modifica.');
console.log(
  '\nSolo datos ficticios en memoria. No se guardó ni imprimió nada.',
);
