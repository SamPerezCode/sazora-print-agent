import { randomUUID } from 'node:crypto';
import { basename } from 'node:path';

import { pilotSample } from '../src/infrastructure/config/pilot-config.js';

import { loadLocalConfig } from '../src/infrastructure/config/local-config-store.js';

import { resolvePrinter } from '../src/core/routing/resolve-printer.js';

import {
  createAttempt,
  readAttempt,
} from '../src/infrastructure/storage/attempt-store.js';

async function main(): Promise<void> {
  const config = await loadLocalConfig();
  const printer = resolvePrinter(config.printers, pilotSample.destination);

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
      fileName: basename(pilotSample.relativePath),
      sha256: pilotSample.sha256,
    },
  });

  const saved = await readAttempt(attemptId);

  console.log('Registro de comprobación creado y leído:');
  console.log(JSON.stringify(saved, null, 2));
  console.log('\nNo se registró inicio de envío ni se imprimió.');
  console.log('Este registro no debe tratarse como un trabajo pendiente.');
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);

  console.error(`Falló la comprobación del almacenamiento: ${message}`);
  process.exitCode = 1;
});
