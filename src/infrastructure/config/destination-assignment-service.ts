import type { PrintDestination } from '../../core/printers/printer.types.js';
import { catalogService } from './catalog-service.js';
import { readConfigSnapshot, saveConfigSnapshot } from './config-service.js';
import { scopedDestinationKey } from './pilot-catalog.js';

export type AssignmentEditorModel = Awaited<
  ReturnType<typeof readAssignmentEditor>
>;
export type SaveDestinationsRequest = {
  printerId: string;
  destinationIds: string[];
  expectedRevision: string;
  expectedCatalogRevision: string;
};
export type AssignmentChange = {
  destinationName: string;
  previousPrinter: string | null;
  nextPrinter: string | null;
};

export async function readAssignmentEditor() {
  const configSnapshot = await readConfigSnapshot();
  const catalogSnapshot = await catalogService.read();
  const scope = configSnapshot.config.scope;
  if (
    !scope ||
    scope.businessId !== catalogSnapshot.catalog.businessId ||
    scope.locationId !== catalogSnapshot.catalog.locationId
  ) {
    throw new Error(
      'La configuración y el catálogo deben pertenecer al mismo negocio y sede del piloto.',
    );
  }
  return { configSnapshot, catalogSnapshot };
}

export async function prepareDestinationAssignments(input: unknown) {
  if (typeof input !== 'object' || input === null)
    throw new Error('Solicitud de asignaciones inválida.');
  const request = input as Partial<SaveDestinationsRequest>;
  if (
    typeof request.printerId !== 'string' ||
    !request.printerId ||
    !Array.isArray(request.destinationIds) ||
    request.destinationIds.length > 1001 ||
    !request.destinationIds.every(
      (id) => typeof id === 'string' && id.length <= 500,
    ) ||
    typeof request.expectedRevision !== 'string' ||
    !/^[a-f0-9]{64}$/i.test(request.expectedRevision) ||
    typeof request.expectedCatalogRevision !== 'string' ||
    !/^[a-f0-9]{64}$/i.test(request.expectedCatalogRevision)
  ) {
    throw new Error(
      'Selecciona una impresora y destinos válidos con sus revisiones.',
    );
  }
  const selected = new Set(request.destinationIds);
  if (selected.size !== request.destinationIds.length)
    throw new Error('Hay destinos duplicados en la solicitud.');
  const model = await readAssignmentEditor();
  if (model.configSnapshot.revision !== request.expectedRevision)
    throw new Error(
      'La configuración cambió. Vuelve a cargar las asignaciones.',
    );
  if (model.catalogSnapshot.revision !== request.expectedCatalogRevision)
    throw new Error('El catálogo cambió. Vuelve a cargar las asignaciones.');
  const config = model.configSnapshot.config;
  const catalog = model.catalogSnapshot.catalog;
  const target = config.printers.find(
    (printer) => printer.id === request.printerId,
  );
  if (!target)
    throw new Error('La impresora seleccionada ya no está registrada.');
  const key = (destination: PrintDestination) =>
    scopedDestinationKey(catalog, destination);
  const available = new Map<
    string,
    { name: string; destination: PrintDestination; active: boolean }
  >();
  const customer: PrintDestination = { kind: 'CUSTOMER_DOCUMENTS' };
  available.set(key(customer), {
    name: 'Caja / comprobantes y precuentas',
    destination: customer,
    active: true,
  });
  for (const area of catalog.preparationAreas) {
    const destination: PrintDestination = {
      kind: 'PREPARATION_AREA',
      preparationAreaId: area.id,
    };
    available.set(key(destination), {
      name: area.name,
      destination,
      active: area.isActive,
    });
  }
  const original = new Map(
    target.destinations.map((destination) => [key(destination), destination]),
  );
  for (const id of selected) {
    if (!available.get(id)?.active && !original.has(id))
      throw new Error(
        'No se pueden asignar áreas nuevas, retiradas o inactivas fuera del catálogo activo.',
      );
  }
  const requestedDestinations = [
    ...target.destinations.filter((destination) =>
      selected.has(key(destination)),
    ),
    ...[...selected]
      .filter((id) => !original.has(id))
      .map((id) => ({ ...available.get(id)!.destination })),
  ];
  const printers = config.printers.map((printer) => ({
    ...printer,
    destinations:
      printer.id === target.id
        ? requestedDestinations
        : printer.destinations.filter(
            (destination) => !selected.has(key(destination)),
          ),
  }));
  const changes: AssignmentChange[] = [];
  const affected = new Set([...original.keys(), ...selected]);
  for (const id of affected) {
    const previous = config.printers.find((printer) =>
      printer.destinations.some((destination) => key(destination) === id),
    );
    const next = printers.find((printer) =>
      printer.destinations.some((destination) => key(destination) === id),
    );
    if (previous?.id === next?.id) continue;
    const destination = original.get(id);
    changes.push({
      destinationName:
        available.get(id)?.name ??
        `Área ID ${destination?.kind === 'PREPARATION_AREA' ? destination.preparationAreaId : id} (retirada)`,
      previousPrinter: previous?.name ?? null,
      nextPrinter: next?.name ?? null,
    });
  }
  return {
    request: request as SaveDestinationsRequest,
    targetName: target.name,
    changes,
    nextConfig: { ...config, printers },
  };
}

export async function saveDestinationAssignments(input: unknown) {
  const plan = await prepareDestinationAssignments(input);
  if (plan.changes.length === 0)
    return { changed: false, model: await readAssignmentEditor() };
  await saveConfigSnapshot(
    plan.nextConfig,
    plan.request.expectedRevision,
    plan.request.expectedCatalogRevision,
  );
  return { changed: true, model: await readAssignmentEditor() };
}
