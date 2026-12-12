export type AreaCatalog = {
  businessId: string;
  locationId: string;
  locationCode: string;
  locationName: string;
  preparationAreas: { id: string; name: string; isActive: boolean }[];
};

export type CatalogSnapshot = {
  catalog: AreaCatalog;
  revision: string;
};

export type CatalogChange = {
  id: string;
  name: string;
  previousName?: string;
  change:
    'NEW' | 'RENAMED' | 'REACTIVATED' | 'INACTIVE' | 'REMOVED' | 'UNCHANGED';
  assignedPrinters: string[];
};

export type CatalogPreview = {
  candidate: AreaCatalog;
  expectedRevision: string;
  configRevision: string;
  changes: CatalogChange[];
};
