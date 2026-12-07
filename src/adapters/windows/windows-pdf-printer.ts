import { createRequire } from 'node:module';

type PrinterAdapter = {
  getPrinters: () => Promise<Array<{ name: string }>>;
  print: (
    filePath: string,
    options: {
      printer: string;
      copies: number;
      scale: 'noscale';
    },
  ) => Promise<void>;
};

export type PdfPrintResult =
  | {
      status: 'AUXILIARY_COMPLETED';
      printerId: string;
      windowsQueueName: string;
      startedAt: string;
      finishedAt: string;
    }
  | {
      status: 'OUTCOME_UNKNOWN';
      printerId: string;
      windowsQueueName: string;
      startedAt: string;
      finishedAt: string;
      error: string;
    };

export type PdfPrintRequest = {
  printerId: string;
  windowsQueueName: string;
  filePath: string;
};

// Bloquea envíos simultáneos a la misma cola dentro de este proceso.
// No proporciona exclusión entre procesos ni persistencia.
const busyQueues = new Set<string>();

function getAdapter(): PrinterAdapter {
  if (process.platform !== 'win32') {
    throw new Error('El adaptador de impresión requiere Windows.');
  }

  const require = createRequire(import.meta.url);
  return require('pdf-to-printer') as PrinterAdapter;
}

export async function assertPrinterAvailable(
  windowsQueueName: string,
): Promise<void> {
  const printers = await getAdapter().getPrinters();

  if (!printers.some((printer) => printer.name === windowsQueueName)) {
    throw new Error(`Windows no muestra la impresora "${windowsQueueName}".`);
  }
}

export async function printLocalPdf(
  request: PdfPrintRequest,
): Promise<PdfPrintResult> {
  const queueKey = request.windowsQueueName.toLowerCase();

  if (busyQueues.has(queueKey)) {
    throw new Error(
      'Ya existe un envío activo para esta impresora en este proceso.',
    );
  }

  busyQueues.add(queueKey);

  try {
    const adapter = getAdapter();

    // Si esta comprobación falla, no se ha llamado a print.
    await assertPrinterAvailable(request.windowsQueueName);

    const startedAt = new Date().toISOString();

    try {
      await adapter.print(request.filePath, {
        printer: request.windowsQueueName,
        copies: 1,
        scale: 'noscale',
      });

      return {
        status: 'AUXILIARY_COMPLETED',
        printerId: request.printerId,
        windowsQueueName: request.windowsQueueName,
        startedAt,
        finishedAt: new Date().toISOString(),
      };
    } catch (error: unknown) {
      // Después de invocar el auxiliar no asumimos que no salió papel.
      return {
        status: 'OUTCOME_UNKNOWN',
        printerId: request.printerId,
        windowsQueueName: request.windowsQueueName,
        startedAt,
        finishedAt: new Date().toISOString(),
        error: error instanceof Error ? error.message : String(error),
      };
    }
  } finally {
    busyQueues.delete(queueKey);
  }
}
