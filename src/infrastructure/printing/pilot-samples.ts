import { createHash, randomUUID } from 'node:crypto';
import { mkdir, open, readFile, rename, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { pilotSample } from '../config/pilot-config.js';
import type { PrintDestination } from '../../core/printers/printer.types.js';

export type PilotSampleId = 'customer-prebill' | 'barra-ticket';
export type RegisteredPilotSample = {
  id: PilotSampleId;
  label: string;
  businessId: '1';
  locationId: '1';
  relativePath: string;
  sha256: string;
  destination: PrintDestination;
};
export type PilotSampleAvailability = {
  id: PilotSampleId;
  label: string;
  ready: boolean;
  issue?: string;
  pdf?: PilotPdfInfo;
};

export type PilotPdfInfo = {
  pageWidthMm: 72 | 80;
  pageCount: number;
  warning?: string;
};

const MAX_BYTES = 20 * 1024 * 1024;
const MANIFEST = resolve('data/barra-pilot-sample.json');
const sha256 = (bytes: Uint8Array) =>
  createHash('sha256').update(bytes).digest('hex');
const missing = (error: unknown) =>
  error instanceof Error && 'code' in error && error.code === 'ENOENT';

export function validateSampleId(
  value: unknown,
): asserts value is PilotSampleId {
  if (value !== 'customer-prebill' && value !== 'barra-ticket')
    throw new Error('Muestra de impresión no admitida.');
}

export async function validatePilotPdf(
  bytes: Uint8Array,
): Promise<PilotPdfInfo> {
  if (bytes.length === 0 || bytes.length > MAX_BYTES)
    throw new Error('Selecciona un PDF de prueba de hasta 20 MB.');
  const document = await PDFDocument.load(bytes);
  const pages = document.getPages();
  if (pages.length === 0 || pages.length > 100)
    throw new Error('La muestra debe contener de 1 a 100 páginas.');
  let documentWidth: 72 | 80 | undefined;
  for (const [index, page] of pages.entries()) {
    const width = (page.getWidth() * 25.4) / 72;
    const nominalWidth =
      Math.abs(width - 72) <= 0.5
        ? 72
        : Math.abs(width - 80) <= 0.5
          ? 80
          : undefined;
    if (nominalWidth === undefined || page.getRotation().angle !== 0)
      throw new Error(
        `Página ${index + 1}: mide ${width.toFixed(2)} mm de ancho y tiene rotación ${page.getRotation().angle}°. El piloto admite PDF de 72 u 80 mm sin rotación.`,
      );
    if (documentWidth !== undefined && documentWidth !== nominalWidth)
      throw new Error(
        'La muestra mezcla páginas de 72 y 80 mm. Usa un único ancho por documento en este piloto.',
      );
    documentWidth = nominalWidth;
  }
  return {
    pageWidthMm: documentWidth!,
    pageCount: pages.length,
    ...(documentWidth === 80
      ? {
          warning:
            'PDF de 80 mm: con el controlador actual puede reducirse o recortarse. El original se enviará sin modificar; revisa escala, márgenes y contenido en papel.',
        }
      : {}),
  };
}

export async function readPilotSample(
  id: PilotSampleId,
): Promise<RegisteredPilotSample> {
  validateSampleId(id);
  if (id === 'customer-prebill')
    return {
      id,
      label: 'Precuenta ficticia · Caja',
      businessId: '1',
      locationId: '1',
      ...pilotSample,
    };
  let value: unknown;
  try {
    value = JSON.parse(await readFile(MANIFEST, 'utf8'));
  } catch (error) {
    if (missing(error))
      throw new Error(
        'Todavía debes seleccionar el PDF ficticio de Barra generado por el backend.',
      );
    throw error;
  }
  if (
    typeof value !== 'object' ||
    value === null ||
    !('sha256' in value) ||
    typeof value.sha256 !== 'string' ||
    !/^[a-f0-9]{64}$/.test(value.sha256) ||
    !('businessId' in value) ||
    value.businessId !== '1' ||
    !('locationId' in value) ||
    value.locationId !== '1'
  )
    throw new Error(
      'Registro de muestra de Barra inválido. Selecciona nuevamente el PDF.',
    );
  return {
    id,
    label: 'Comanda ficticia · Barra',
    businessId: '1',
    locationId: '1',
    relativePath: `samples/local/barra-${value.sha256}.pdf`,
    sha256: value.sha256,
    destination: { kind: 'PREPARATION_AREA', preparationAreaId: '1' },
  };
}

export async function verifyPilotSample(
  sample: RegisteredPilotSample,
): Promise<Buffer> {
  const bytes = await readFile(resolve(sample.relativePath));
  if (sha256(bytes) !== sample.sha256)
    throw new Error(
      'El PDF no coincide con la huella de la muestra registrada.',
    );
  await validatePilotPdf(bytes);
  return bytes;
}

export async function listPilotSamples(): Promise<PilotSampleAvailability[]> {
  const rows: PilotSampleAvailability[] = [];
  for (const id of ['customer-prebill', 'barra-ticket'] as const) {
    const label =
      id === 'customer-prebill'
        ? 'Precuenta ficticia · Caja'
        : 'Comanda ficticia · Barra';
    try {
      const bytes = await verifyPilotSample(await readPilotSample(id));
      rows.push({ id, label, ready: true, pdf: await validatePilotPdf(bytes) });
    } catch (error) {
      rows.push({
        id,
        label,
        ready: false,
        issue: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return rows;
}

// Solo el proceso principal entrega bytes elegidos por el usuario.
// No transforma ni recalcula contenido comercial.
export async function registerBarraSample(
  bytes: Uint8Array,
): Promise<RegisteredPilotSample> {
  const pdf = await validatePilotPdf(bytes);
  await mkdir(resolve('data'), { recursive: true });
  await mkdir(resolve('samples/local'), { recursive: true });
  const lockPath = `${MANIFEST}.lock`;
  const lock = await open(lockPath, 'wx');
  const temporary = `${MANIFEST}.${randomUUID()}.tmp`;
  try {
    const hash = sha256(bytes);
    const target = resolve(`samples/local/barra-${hash}.pdf`);
    let handle;
    try {
      handle = await open(target, 'wx');
    } catch (error) {
      if (!(
        error instanceof Error &&
        'code' in error &&
        error.code === 'EEXIST'
      ))
        throw error;
      if (sha256(await readFile(target)) !== hash)
        throw new Error('La copia local existente no coincide con su huella.');
    }
    if (handle) {
      try {
        await handle.writeFile(bytes);
        await handle.sync();
      } finally {
        await handle.close();
      }
    }
    const manifest = await open(temporary, 'wx');
    try {
      await manifest.writeFile(
        `${JSON.stringify({ businessId: '1', locationId: '1', sha256: hash, pdfPageWidthMm: pdf.pageWidthMm, pageCount: pdf.pageCount, registeredAt: new Date().toISOString(), source: 'USER_SELECTED_TEST_PDF' }, null, 2)}\n`,
        'utf8',
      );
      await manifest.sync();
    } finally {
      await manifest.close();
    }
    await rename(temporary, MANIFEST);
    return await readPilotSample('barra-ticket');
  } finally {
    try {
      await unlink(temporary);
    } catch (error) {
      if (!missing(error)) throw error;
    }
    await lock.close();
    await unlink(lockPath);
  }
}
