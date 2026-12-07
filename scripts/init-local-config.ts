import { pilotPrinter } from '../src/infrastructure/config/pilot-config.js';

import {
  initializeLocalConfig,
  loadLocalConfig,
  LOCAL_CONFIG_PATH,
} from '../src/infrastructure/config/local-config-store.js';

async function main(): Promise<void> {
  try {
    await initializeLocalConfig({
      schemaVersion: 1,
      printers: [pilotPrinter],
    });

    console.log('Configuración local creada.');
  } catch (error: unknown) {
    const alreadyExists =
      error instanceof Error && 'code' in error && error.code === 'EEXIST';

    if (!alreadyExists) {
      throw error;
    }

    console.log('La configuración ya existe. No se sobrescribió.');
  }

  const config = await loadLocalConfig();

  console.log(`Archivo: ${LOCAL_CONFIG_PATH}`);

  console.table(
    config.printers.map((printer) => ({
      ID: printer.id,
      Nombre: printer.name,
      'Cola Windows': printer.windowsQueueName,
      Destinos: printer.destinations.length,
      Perfil: printer.profile.id,
    })),
  );

  console.log('Configuración validada. No se envió ninguna impresión.');
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);

  console.error(`No se pudo preparar la configuración: ${message}`);
  process.exitCode = 1;
});
