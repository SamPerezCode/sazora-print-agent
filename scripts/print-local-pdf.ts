import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';

const PRINTER_NAME = 'POS Printer 203DPI  Series';
const PDF_PATH = resolve('samples/local/precuenta-orden-23-80mm.pdf');

const EXPECTED_SHA256 =
  '7a4b2043741836743264572a5bd742e74b6ad5976620568fdfea4ffdc6739567';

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

let sendStarted = false;

async function verifySample(): Promise<void> {
  const bytes = await readFile(PDF_PATH);
  const hash = createHash('sha256').update(bytes).digest('hex');

  if (hash !== EXPECTED_SHA256) {
    throw new Error(
      'El archivo no coincide con la muestra validada. No se imprimirá.',
    );
  }
}

async function main(): Promise<void> {
  if (process.platform !== 'win32') {
    throw new Error('Esta prueba requiere Windows.');
  }

  const require = createRequire(import.meta.url);
  const adapter = require('pdf-to-printer') as PrinterAdapter;

  await verifySample();

  const printers = await adapter.getPrinters();

  if (!printers.some((printer) => printer.name === PRINTER_NAME)) {
    throw new Error(`Windows no muestra la impresora "${PRINTER_NAME}".`);
  }

  console.log(`\nImpresora: ${PRINTER_NAME}`);
  console.log(`Documento: ${PDF_PATH}`);
  console.log('Copias: 1');
  console.log('Escala: original, sin ajuste automático.');
  console.log('El tamaño de papel debe estar configurado en el controlador.');
  console.log('No habrá reintentos automáticos.\n');

  const terminal = createInterface({ input: stdin, output: stdout });

  let confirmation: string;

  try {
    confirmation = await terminal.question(
      'Escribe IMPRIMIR para enviar una copia, o Enter para cancelar: ',
    );
  } finally {
    terminal.close();
  }

  if (confirmation.trim() !== 'IMPRIMIR') {
    console.log('Prueba cancelada. No se envió el documento.');
    return;
  }

  // Comprobar de nuevo después de la confirmación.
  await verifySample();

  sendStarted = true;
  console.log('\nIniciando el envío mediante el auxiliar de impresión...');

  await adapter.print(PDF_PATH, {
    printer: PRINTER_NAME,
    copies: 1,
    scale: 'noscale',
  });

  console.log('\nEl auxiliar terminó sin informar un error.');
  console.log(
    'Esto no confirma por sí solo aceptación del spooler ni salida de papel.',
  );
  console.log('Comprueba físicamente el resultado antes de repetir la prueba.');
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);

  if (sendStarted) {
    console.error('\nRESULTADO INCIERTO: el documento pudo haberse enviado.');
    console.error('Revisa el papel y la cola de Windows antes de repetir.');
  } else {
    console.error('\nLa prueba se detuvo antes de iniciar el envío.');
  }

  console.error(`Detalle: ${message}`);
  process.exitCode = 1;
});
