import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';

import { pilotSample } from '../src/infrastructure/config/pilot-config.js';

import { loadLocalConfig } from '../src/infrastructure/config/local-config-store.js';

import { destinationKey } from '../src/core/printers/printer.types.js';

import { resolvePrinter } from '../src/core/routing/resolve-printer.js';

import { acquirePrinterLock } from '../src/infrastructure/storage/printer-lock.js';

import {
  assertPrinterAvailable,
  printLocalPdf,
} from '../src/adapters/windows/windows-pdf-printer.js';

import {
  createAttempt,
  recordAttemptEvent,
} from '../src/infrastructure/storage/attempt-store.js';

async function verifySample(filePath: string): Promise<void> {
  const bytes = await readFile(filePath);
  const sha256 = createHash('sha256').update(bytes).digest('hex');

  if (sha256 !== pilotSample.sha256) {
    throw new Error(
      'El archivo no coincide con la muestra validada. No se imprimirá.',
    );
  }
}

async function main(): Promise<void> {
  const config = await loadLocalConfig();

  const printer = resolvePrinter(config.printers, pilotSample.destination);

  const filePath = resolve(pilotSample.relativePath);

  await verifySample(filePath);
  await assertPrinterAvailable(printer.windowsQueueName);

  console.log('\nPRUEBA LOCAL');
  console.log(`Destino: ${destinationKey(pilotSample.destination)}`);
  console.log(`Impresora local: ${printer.name}`);
  console.log(`Cola Windows: ${printer.windowsQueueName}`);
  console.log(`Perfil: ${printer.profile.id}`);
  console.log(`Archivo: ${filePath}`);
  console.log('Una copia. Escala original. Sin reintentos automáticos.');

  const terminal = createInterface({ input: stdin, output: stdout });

  let confirmation: string;

  try {
    confirmation = await terminal.question(
      '\nEscribe IMPRIMIR para enviar una copia, o Enter para cancelar: ',
    );
  } finally {
    terminal.close();
  }

  if (confirmation.trim() !== 'IMPRIMIR') {
    console.log('Cancelado. No se creó un intento ni se envió el documento.');
    return;
  }

  await verifySample(filePath);

  const printerLock = await acquirePrinterLock(printer.windowsQueueName);
  let canReleaseLock = false;

  try {
    const attemptId = randomUUID();

    await createAttempt({
      schemaVersion: 1,
      attemptId,
      createdAt: new Date().toISOString(),
      mode: 'LOCAL_PILOT',
      destination: pilotSample.destination,
      printer: {
        id: printer.id,
        windowsQueueName: printer.windowsQueueName,
        profileId: printer.profile.id,
      },
      document: {
        fileName: basename(filePath),
        sha256: pilotSample.sha256,
      },
    });

    // Evidencia conservadora: el envío podría comenzar después de esta marca.
    await recordAttemptEvent(attemptId, {
      type: 'SEND_STARTED',
      occurredAt: new Date().toISOString(),
    });

    console.log(`\nIntento local: ${attemptId}`);
    console.log('Inicio guardado. Invocando el adaptador...');

    let result: Awaited<ReturnType<typeof printLocalPdf>>;

    try {
      result = await printLocalPdf({
        printerId: printer.id,
        windowsQueueName: printer.windowsQueueName,
        filePath,
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);

      try {
        await recordAttemptEvent(attemptId, {
          type: 'OUTCOME_UNKNOWN',
          occurredAt: new Date().toISOString(),
          error: message,
        });
      } catch (storageError: unknown) {
        console.error(
          'No se pudo guardar el resultado:',
          storageError instanceof Error
            ? storageError.message
            : String(storageError),
        );
      }

      console.error(`Intento ${attemptId}: resultado incierto.`);
      console.error('Revisa el papel y la cola antes de repetir.');
      throw error;
    }

    try {
      if (result.status === 'OUTCOME_UNKNOWN') {
        await recordAttemptEvent(attemptId, {
          type: 'OUTCOME_UNKNOWN',
          occurredAt: result.finishedAt,
          error: result.error,
        });
      } else {
        await recordAttemptEvent(attemptId, {
          type: 'AUXILIARY_COMPLETED',
          occurredAt: result.finishedAt,
        });
      }
    } catch (error: unknown) {
      console.error(
        `No se pudo guardar el resultado del intento ${attemptId}.`,
      );
      console.error(`Resultado observado: ${result.status}`);
      console.error('El envío pudo ocurrir. No lo repitas automáticamente.');
      throw error;
    }

    console.log(
      JSON.stringify(
        {
          attemptId,
          destination: pilotSample.destination,
          documentSha256: pilotSample.sha256,
          ...result,
        },
        null,
        2,
      ),
    );

    if (result.status === 'OUTCOME_UNKNOWN') {
      console.error('\nEl documento pudo haberse impreso.');
      console.error('Revisa el papel y la cola. No hay reintento automático.');
      process.exitCode = 1;
      return;
    }

    canReleaseLock = true;

    console.log(
      '\nResultado guardado: el auxiliar terminó sin informar errores.',
    );
    console.log('No confirma aceptación del spooler ni salida de papel.');
  } finally {
    if (canReleaseLock) {
      await printerLock.release();
      console.log('Bloqueo de impresora liberado.');
    } else {
      console.error(
        'Bloqueo conservado para revisión. No inicies otro envío a esta impresora.',
      );
    }
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);

  console.error(`\nPrueba detenida: ${message}`);
  console.error(
    'No repitas un envío anterior si todavía no conoces su resultado.',
  );

  process.exitCode = 1;
});
