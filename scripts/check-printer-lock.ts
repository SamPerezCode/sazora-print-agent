import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';

import { loadLocalConfig } from '../src/infrastructure/config/local-config-store.js';

import { pilotSample } from '../src/infrastructure/config/pilot-config.js';

import { resolvePrinter } from '../src/core/routing/resolve-printer.js';

import { acquirePrinterLock } from '../src/infrastructure/storage/printer-lock.js';

async function main(): Promise<void> {
  const config = await loadLocalConfig();

  const printer = resolvePrinter(config.printers, pilotSample.destination);

  const lock = await acquirePrinterLock(printer.windowsQueueName);

  console.log(`Bloqueo adquirido para: ${printer.windowsQueueName}`);
  console.log(`Proceso: ${process.pid}`);
  console.log('Esta herramienta no imprime.');
  console.log('Déjala abierta y ejecuta el mismo comando en otra terminal.');

  const terminal = createInterface({ input: stdin, output: stdout });

  try {
    await terminal.question(
      '\nCuando termines la comprobación, pulsa Enter para liberar: ',
    );
  } finally {
    terminal.close();
    await lock.release();
    console.log('Bloqueo liberado.');
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));

  process.exitCode = 1;
});
