import { createRequire } from 'node:module';

type WindowsPrinter = {
  deviceId: string;
  name: string;
  paperSizes?: string[];
};

type PrinterAdapter = {
  getPrinters: () => Promise<WindowsPrinter[]>;
};

async function main(): Promise<void> {
  if (process.platform !== 'win32') {
    throw new Error('Esta herramienta solo funciona en Windows.');
  }

  // El adaptador se carga únicamente en Windows.
  const require = createRequire(import.meta.url);
  const { getPrinters } = require('pdf-to-printer') as PrinterAdapter;

  console.log('Consultando las impresoras instaladas en Windows...\n');

  const printers = await getPrinters();

  if (printers.length === 0) {
    console.log('Windows no devolvió impresoras instaladas.');
    console.log('Revisa la instalación y el servicio de cola de impresión.');
    return;
  }

  console.table(
    printers.map((printer, index) => ({
      Número: index + 1,
      Nombre: printer.name,
      'ID local de Windows': printer.deviceId,
    })),
  );

  console.log(`\nImpresoras encontradas: ${printers.length}`);
  console.log(
    'Esta lista no confirma conexión física, papel disponible ni capacidad de impresión.',
  );
  console.log('No se envió ningún documento.');
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);

  console.error(`\nNo se pudieron consultar las impresoras: ${message}`);
  process.exitCode = 1;
});
