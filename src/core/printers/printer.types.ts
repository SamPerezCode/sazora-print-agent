export type PrintDestination =
  | {
      kind: 'CUSTOMER_DOCUMENTS';
    }
  | {
      kind: 'PREPARATION_AREA';
      preparationAreaId: string;
    };

export type LocalPrinter = {
  id: string;
  name: string;
  windowsQueueName: string;
  profile: {
    id: string;
    physicalPaperWidthMm: number;
    pdfPageWidthMm: number;
    printableWidthMm: number;
    dpi: number;
    experimental: boolean;
  };
  destinations: PrintDestination[];
};

export function destinationKey(destination: PrintDestination): string {
  return destination.kind === 'CUSTOMER_DOCUMENTS'
    ? 'CUSTOMER_DOCUMENTS'
    : `PREPARATION_AREA:${destination.preparationAreaId}`;
}
