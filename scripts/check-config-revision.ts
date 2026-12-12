import { readConfigSnapshot } from '../src/infrastructure/config/config-service.js';

async function main(): Promise<void> {
  const snapshot = await readConfigSnapshot();

  console.log(`Revisión: ${snapshot.revision}`);

  console.table(
    snapshot.config.printers.map((printer) => ({
      ID: printer.id,
      Nombre: printer.name,
      'Cola Windows': printer.windowsQueueName,
      Destinos: printer.destinations.length,
    })),
  );

  console.log('Consulta completada. No se guardó ni imprimió nada.');
}

main().catch((error: unknown) => {
  console.error(
    'No se pudo leer la configuración:',
    error instanceof Error ? error.message : String(error),
  );

  process.exitCode = 1;
});
