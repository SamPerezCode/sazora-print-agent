import type {
  LocalPrinter,
  PrintDestination,
} from '../../core/printers/printer.types.js';

export const pilotPrinter: LocalPrinter = {
  // Identificador local estable. No es todavía un printerId del backend.
  id: 'pilot-dig-e200i-usb',
  name: 'POS principal',
  windowsQueueName: 'POS Printer 203DPI  Series',
  profile: {
    id: 'dig-e200i-windows-pdf72-experimental-v1',
    physicalPaperWidthMm: 80,
    pdfPageWidthMm: 72,
    printableWidthMm: 72,
    dpi: 203,
    experimental: true,
  },
  destinations: [
    {
      kind: 'CUSTOMER_DOCUMENTS',
    },
    // Las áreas se agregarán con sus identificadores reales.
    // Varios destinos pueden apuntar a esta misma impresora.
  ],
};

export const pilotSample = {
  relativePath: 'samples/local/precuenta-ficticia-dig-e200i-72mm-v1.pdf',
  sha256: '9c38ddd9f86325cc7cf13a28c76f8d1de1954069b8ac54d3ba4a70dce66c8d11',
  destination: {
    kind: 'CUSTOMER_DOCUMENTS',
  } satisfies PrintDestination,
};
