import {
  destinationKey,
  type LocalPrinter,
  type PrintDestination,
} from '../printers/printer.types.js';

export type DestinationAssignment = {
  printers: LocalPrinter[];
  destination: PrintDestination;
  previousPrinterId: string | null;
  targetPrinterId: string;
  changed: boolean;
};

export function assignDestination(
  printers: LocalPrinter[],
  destination: PrintDestination,
  targetPrinterId: string,
): DestinationAssignment {
  if (
    destination.kind === 'PREPARATION_AREA' &&
    destination.preparationAreaId.trim().length === 0
  ) {
    throw new Error('El destino requiere un identificador de área.');
  }

  const target = printers.find((printer) => printer.id === targetPrinterId);

  if (!target) {
    throw new Error('La impresora de destino no está registrada.');
  }

  const key = destinationKey(destination);

  const owners = printers.filter((printer) =>
    printer.destinations.some((assigned) => destinationKey(assigned) === key),
  );

  if (owners.length > 1) {
    throw new Error(
      'El destino tiene asignaciones duplicadas. Revisa la configuración.',
    );
  }

  const previousPrinterId = owners[0]?.id ?? null;

  // Copiar sin modificar la configuración recibida.
  const updated = printers.map((printer) => {
    const remaining = printer.destinations.filter(
      (assigned) => destinationKey(assigned) !== key,
    );

    return {
      ...printer,
      profile: { ...printer.profile },
      destinations:
        printer.id === targetPrinterId
          ? [
              ...remaining.map((assigned) => ({ ...assigned })),
              { ...destination },
            ]
          : remaining.map((assigned) => ({ ...assigned })),
    };
  });

  return {
    printers: updated,
    destination: { ...destination },
    previousPrinterId,
    targetPrinterId,
    changed: previousPrinterId !== targetPrinterId,
  };
}
