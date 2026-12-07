import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { PDFDocument, StandardFonts, grayscale } from 'pdf-lib';

const OUTPUT_PATH = resolve('samples/local/calibracion-80mm.pdf');

const WIDTH_MM = 80;
const HEIGHT_MM = 145;

function mm(value: number): number {
  return (value * 72) / 25.4;
}

async function main(): Promise<void> {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);

  const page = document.addPage([mm(WIDTH_MM), mm(HEIGHT_MM)]);

  // Las posiciones de esta muestra se expresan desde el borde superior.
  function horizontalMark(
    distanceFromTopMm: number,
    label: string,
    emphasized = false,
  ): void {
    const y = mm(HEIGHT_MM - distanceFromTopMm);

    page.drawLine({
      start: { x: mm(4), y },
      end: { x: mm(76), y },
      thickness: emphasized ? 1 : 0.5,
      color: grayscale(0),
    });

    page.drawText(label, {
      x: mm(7),
      y: y + mm(0.8),
      size: 6,
      font: emphasized ? bold : font,
      color: grayscale(0),
    });
  }

  horizontalMark(5, 'SUPERIOR: 5 mm desde el borde', true);

  for (let distance = 10; distance <= 130; distance += 10) {
    horizontalMark(distance, `${distance} mm desde arriba`);
  }

  horizontalMark(140, 'INFERIOR: 5 mm antes del borde', true);

  // Segmento vertical de exactamente 100 mm.
  const rulerX = mm(73);
  const rulerTop = mm(HEIGHT_MM - 20);
  const rulerBottom = mm(HEIGHT_MM - 120);

  page.drawLine({
    start: { x: rulerX, y: rulerTop },
    end: { x: rulerX, y: rulerBottom },
    thickness: 1,
  });

  for (const y of [rulerTop, rulerBottom]) {
    page.drawLine({
      start: { x: rulerX - mm(2), y },
      end: { x: rulerX + mm(2), y },
      thickness: 1,
    });
  }

  page.drawText('CALIBRACION LOCAL - SIN VALOR COMERCIAL', {
    x: mm(7),
    y: mm(HEIGHT_MM - 55),
    size: 7,
    font: bold,
  });

  page.drawText('Pagina: 80 x 145 mm', {
    x: mm(7),
    y: mm(HEIGHT_MM - 65),
    size: 8,
    font,
  });

  page.drawText('Regla vertical derecha: 100 mm', {
    x: mm(7),
    y: mm(HEIGHT_MM - 75),
    size: 8,
    font,
  });

  page.drawText('Distancia entre marcas horizontales: 10 mm', {
    x: mm(7),
    y: mm(HEIGHT_MM - 85),
    size: 7,
    font,
  });

  const bytes = await document.save();

  await mkdir(dirname(OUTPUT_PATH), { recursive: true });
  await writeFile(OUTPUT_PATH, bytes);

  console.log(`PDF de calibración creado: ${OUTPUT_PATH}`);
  console.log('Dimensiones: 80 × 145 mm.');
  console.log('No se modificó la precuenta y no se envió ninguna impresión.');
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);

  console.error(`No se pudo crear la muestra: ${message}`);
  process.exitCode = 1;
});
