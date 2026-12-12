import { randomUUID } from 'node:crypto';
import { basename, resolve } from 'node:path';

import {
  readPilotSample,
  verifyPilotSample,
  validatePilotPdf,
  type PilotSampleId,
} from './pilot-samples.js';
import { catalogService } from '../config/catalog-service.js';
import { readConfigSnapshot } from '../config/config-service.js';
import { resolvePrinter } from '../../core/routing/resolve-printer.js';

import {
  assertPrinterAvailable,
  printLocalPdf,
} from '../../adapters/windows/windows-pdf-printer.js';

import { acquirePrinterLock } from '../storage/printer-lock.js';
import { createAttempt, recordAttemptEvent } from '../storage/attempt-store.js';

export type PilotPrintResponse =
  | { status: 'CANCELLED' }
  | {
      status: 'AUXILIARY_COMPLETED';
      attemptId: string;
    }
  | {
      status: 'REVIEW_REQUIRED';
      attemptId: string;
      message: string;
    };

type ConfirmPrint = (details: {
  printerName: string;
  fileName: string;
  destinationName: string;
  pdfPageWidthMm: number;
  pageCount: number;
  warning?: string;
}) => Promise<boolean>;

// Sustituir solo el transporte permite comprobar el recorrido sin imprimir.
export function createPilotPrintService(transport: {
  assertPrinterAvailable: typeof assertPrinterAvailable;
  printLocalPdf: typeof printLocalPdf;
}) {
  return async function printSample(
    confirm: ConfirmPrint,
    sampleId: PilotSampleId = 'customer-prebill',
  ): Promise<PilotPrintResponse> {
    const snapshot = await readConfigSnapshot();
    const sample = await readPilotSample(sampleId);
    const catalogSnapshot = await catalogService.read();
    if (
      snapshot.config.scope?.businessId !== sample.businessId ||
      snapshot.config.scope.locationId !== sample.locationId
    )
      throw new Error(
        'La muestra no corresponde al negocio y sede configurados.',
      );
    let destinationName = 'Caja / comprobantes y precuentas';
    if (sample.destination.kind === 'PREPARATION_AREA') {
      const areaId = sample.destination.preparationAreaId;
      const area = catalogSnapshot.catalog.preparationAreas.find(
        (item) => item.id === areaId && item.isActive,
      );
      if (!area)
        throw new Error('El área de la muestra está retirada o inactiva.');
      destinationName = area.name;
    }

    const printer = resolvePrinter(
      snapshot.config.printers,
      sample.destination,
    );
    const filePath = resolve(sample.relativePath);
    const bytes = await verifyPilotSample(sample);
    const pdf = await validatePilotPdf(bytes);
    await transport.assertPrinterAvailable(printer.windowsQueueName);

    const accepted = await confirm({
      printerName: printer.windowsQueueName,
      fileName: basename(filePath),
      destinationName,
      pdfPageWidthMm: pdf.pageWidthMm,
      pageCount: pdf.pageCount,
      warning: pdf.warning,
    });

    if (!accepted) {
      return { status: 'CANCELLED' };
    }

    await verifyPilotSample(sample);

    const lock = await acquirePrinterLock(printer.windowsQueueName);
    try {
      const latest = await readConfigSnapshot();
      const latestCatalog = await catalogService.read();
      if (latestCatalog.revision !== catalogSnapshot.revision)
        throw new Error(
          'El catálogo cambió mientras confirmabas. Prepara nuevamente la prueba.',
        );

      if (latest.revision !== snapshot.revision) {
        throw new Error(
          'La configuración cambió mientras confirmabas. No se imprimió. Consulta la configuración y prepara nuevamente la prueba.',
        );
      }
    } catch (error: unknown) {
      // Todavía no hay intento ni envío. Podemos liberar este bloqueo.
      await lock.release();
      throw error;
    }
    const attemptId = randomUUID();
    let releaseAllowed = false;

    try {
      await createAttempt({
        schemaVersion: 1,
        attemptId,
        createdAt: new Date().toISOString(),
        mode: 'LOCAL_PILOT',
        destination: sample.destination,
        destinationName,
        scope: { businessId: sample.businessId, locationId: sample.locationId },
        printer: {
          id: printer.id,
          windowsQueueName: printer.windowsQueueName,
          profileId: printer.profile.id,
        },
        document: {
          fileName: basename(filePath),
          sha256: sample.sha256,
          sampleId: sample.id,
          pdfPageWidthMm: pdf.pageWidthMm,
          pageCount: pdf.pageCount,
        },
      });

      await recordAttemptEvent(attemptId, {
        type: 'SEND_STARTED',
        occurredAt: new Date().toISOString(),
      });

      let result: Awaited<ReturnType<typeof printLocalPdf>>;

      try {
        result = await transport.printLocalPdf({
          printerId: printer.id,
          windowsQueueName: printer.windowsQueueName,
          filePath,
        });
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);

        await recordAttemptEvent(attemptId, {
          type: 'OUTCOME_UNKNOWN',
          occurredAt: new Date().toISOString(),
          error: message,
        });

        return {
          status: 'REVIEW_REQUIRED',
          attemptId,
          message:
            'El envío pudo comenzar. Revisa papel y cola. Se conserva el bloqueo.',
        };
      }

      if (result.status === 'OUTCOME_UNKNOWN') {
        await recordAttemptEvent(attemptId, {
          type: 'OUTCOME_UNKNOWN',
          occurredAt: result.finishedAt,
          error: result.error,
        });

        return {
          status: 'REVIEW_REQUIRED',
          attemptId,
          message:
            'Resultado incierto. Revisa papel y cola. Se conserva el bloqueo.',
        };
      }

      await recordAttemptEvent(attemptId, {
        type: 'AUXILIARY_COMPLETED',
        occurredAt: result.finishedAt,
      });

      releaseAllowed = true;

      return {
        status: 'AUXILIARY_COMPLETED',
        attemptId,
      };
    } catch (error: unknown) {
      return {
        status: 'REVIEW_REQUIRED',
        attemptId,
        message:
          'El proceso no pudo completarse o guardar todas sus evidencias. ' +
          'Se conserva el bloqueo; no repitas el envío sin revisar. Detalle: ' +
          (error instanceof Error ? error.message : String(error)),
      };
    } finally {
      if (releaseAllowed) {
        await lock.release();
      }
    }
  };
}

export const printPilotSample = createPilotPrintService({
  assertPrinterAvailable,
  printLocalPdf,
});
