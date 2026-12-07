import type {
  LocalPrinter,
  PrintDestination,
} from '../printers/printer.types.js';

function matchesDestination(
  assigned: PrintDestination,
  requested: PrintDestination,
): boolean {
  if (assigned.kind === 'CUSTOMER_DOCUMENTS') {
    return requested.kind === 'CUSTOMER_DOCUMENTS';
  }

  return (
    requested.kind === 'PREPARATION_AREA' &&
    assigned.preparationAreaId === requested.preparationAreaId
  );
}

export function resolvePrinter(
  printers: LocalPrinter[],
  destination: PrintDestination,
): LocalPrinter {
  const matches = printers.filter((printer) =>
    printer.destinations.some((assigned) =>
      matchesDestination(assigned, destination),
    ),
  );

  if (matches.length === 0) {
    throw new Error('El destino solicitado no tiene impresora asignada.');
  }

  if (matches.length > 1) {
    throw new Error('El destino tiene varias impresoras asignadas.');
  }

  return matches[0]!;
}
