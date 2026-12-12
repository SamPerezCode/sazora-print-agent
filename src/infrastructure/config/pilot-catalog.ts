import type { PrintDestination } from '../../core/printers/printer.types.js';

export type LocalScope = {
  businessId: string;
  locationId: string;
};

export type CatalogDestination = {
  id: string;
  name: string;
  destination: PrintDestination;
};

export const pilotScope: LocalScope = {
  businessId: '1',
  locationId: '1',
};

export function scopedDestinationKey(
  scope: LocalScope,
  destination: PrintDestination,
): string {
  return JSON.stringify([
    scope.businessId,
    scope.locationId,
    destination.kind,
    destination.kind === 'PREPARATION_AREA'
      ? destination.preparationAreaId
      : null,
  ]);
}

const destinations: Array<{
  name: string;
  destination: PrintDestination;
}> = [
  {
    name: 'Caja / comprobantes y precuentas',
    destination: { kind: 'CUSTOMER_DOCUMENTS' },
  },
  {
    name: 'Barra Castellana',
    destination: {
      kind: 'PREPARATION_AREA',
      preparationAreaId: '1',
    },
  },
  {
    name: 'Cocina F11',
    destination: {
      kind: 'PREPARATION_AREA',
      preparationAreaId: '2',
    },
  },
];

export const pilotCatalog = {
  ...pilotScope,
  businessName: 'Le Mokai Pan y Cafe',
  locationCode: 'POS-CASTELLANA',
  locationName: 'Le Mokai La Castellana',
  source: 'MANUAL_BACKEND_SNAPSHOT',
  destinations: destinations.map((entry): CatalogDestination => ({
    ...entry,
    id: scopedDestinationKey(pilotScope, entry.destination),
  })),
};
