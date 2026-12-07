import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { PDFDocument } from 'pdf-lib';

const DEFAULT_PDF = 'samples/local/precuenta-orden-23-80mm.pdf';
const EXPECTED_WIDTH_MM = 80;
const WIDTH_TOLERANCE_MM = 0.5;
const MAX_FILE_BYTES = 20 * 1024 * 1024;

function pointsToMillimeters(points: number): number {
  return (points * 25.4) / 72;
}

async function main(): Promise<void> {
  const filePath = resolve(process.argv[2] ?? DEFAULT_PDF);
  const fileInfo = await stat(filePath);

  if (!fileInfo.isFile()) {
    throw new Error('La ruta seleccionada no corresponde a un archivo.');
  }

  if (fileInfo.size === 0 || fileInfo.size > MAX_FILE_BYTES) {
    throw new Error('El PDF debe tener contenido y no superar 20 MB.');
  }

  const bytes = await readFile(filePath);
  const document = await PDFDocument.load(bytes);
  const pages = document.getPages();

  if (pages.length === 0) {
    throw new Error('El documento no contiene páginas.');
  }

  const pageDetails = pages.map((page, index) => {
    const { width, height } = page.getSize();
    const widthMm = pointsToMillimeters(width);
    const heightMm = pointsToMillimeters(height);
    const rotation = page.getRotation().angle;

    if (Math.abs(widthMm - EXPECTED_WIDTH_MM) > WIDTH_TOLERANCE_MM) {
      throw new Error(
        `La página ${index + 1} mide ${widthMm.toFixed(2)} mm de ancho. ` +
          'Esta prueba requiere un PDF de 80 mm.',
      );
    }

    if (rotation !== 0) {
      throw new Error(
        `La página ${index + 1} tiene rotación de ${rotation}°. ` +
          'Debemos revisarla antes de imprimir.',
      );
    }

    return {
      Página: index + 1,
      'Ancho (mm)': widthMm.toFixed(2),
      'Alto (mm)': heightMm.toFixed(2),
      'Rotación (°)': rotation,
    };
  });

  console.log(`Archivo: ${filePath}`);
  console.log(`Tamaño: ${bytes.length} bytes`);
  console.log(`SHA-256: ${createHash('sha256').update(bytes).digest('hex')}`);
  console.table(pageDetails);

  console.log('\nPDF legible por el analizador y con ancho de 80 mm.');
  console.log('Esto no verifica visualmente contenido, fuentes o márgenes.');
  console.log('El archivo original no se modificó y no se envió a imprimir.');
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);

  console.error(`\nNo se pudo validar el PDF: ${message}`);
  process.exitCode = 1;
});
