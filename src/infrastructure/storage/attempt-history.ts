import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { readManualVerification } from './manual-verification-store.js';
import type { ManualVerification } from '../../core/jobs/manual-verification.types.js';

export type AttemptHistoryRow = {
  attemptId: string;
  createdAt: string;
  printerName: string;
  destination: string;
  fileName: string;
  manualVerification?: ManualVerification;
  manualVerificationIssue?: string;
  status:
    | 'SIN_MARCA_DE_ENVIO'
    | 'INICIO_SIN_RESULTADO_REVISAR'
    | 'AUXILIARY_COMPLETED'
    | 'OUTCOME_UNKNOWN'
    | 'FAILED_BEFORE_SEND'
    | 'REGISTRO_INVALIDO_REVISAR';
};

const DIRECTORY = resolve('data/attempts');

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isMissing(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}

function validDate(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

async function readJson(filePath: string): Promise<unknown> {
  return JSON.parse(await readFile(filePath, 'utf8'));
}

async function optionalJson(filePath: string): Promise<unknown> {
  try {
    return await readJson(filePath);
  } catch (error: unknown) {
    if (isMissing(error)) {
      return undefined;
    }

    throw error;
  }
}

async function inspect(attemptId: string): Promise<AttemptHistoryRow> {
  const directory = resolve(DIRECTORY, attemptId);
  const attempt = await readJson(resolve(directory, 'attempt.json'));

  if (
    !isObject(attempt) ||
    attempt.schemaVersion !== 1 ||
    attempt.mode !== 'LOCAL_PILOT' ||
    attempt.attemptId !== attemptId ||
    !validDate(attempt.createdAt) ||
    !isObject(attempt.printer) ||
    typeof attempt.printer.windowsQueueName !== 'string' ||
    !isObject(attempt.document) ||
    typeof attempt.document.fileName !== 'string' ||
    typeof attempt.document.sha256 !== 'string' ||
    !/^[a-f0-9]{64}$/i.test(attempt.document.sha256) ||
    !isObject(attempt.destination)
  ) {
    throw new Error('Registro inicial inválido.');
  }

  let destination: string;

  if (attempt.destination.kind === 'CUSTOMER_DOCUMENTS') {
    destination = 'Caja / comprobantes y precuentas';
  } else if (
    attempt.destination.kind === 'PREPARATION_AREA' &&
    typeof attempt.destination.preparationAreaId === 'string' &&
    attempt.destination.preparationAreaId.length > 0
  ) {
    destination = `Área de preparación · ID ${attempt.destination.preparationAreaId}`;
    if (
      typeof attempt.destinationName === 'string' &&
      attempt.destinationName.trim()
    )
      destination = `${attempt.destinationName} · ID ${attempt.destination.preparationAreaId}`;
  } else {
    throw new Error('Destino inválido.');
  }

  const started = await optionalJson(resolve(directory, 'send-started.json'));

  const result = await optionalJson(resolve(directory, 'result.json'));

  if (
    started !== undefined &&
    (!isObject(started) ||
      started.type !== 'SEND_STARTED' ||
      !validDate(started.occurredAt))
  ) {
    throw new Error('Marca de inicio inválida.');
  }

  let status: AttemptHistoryRow['status'];

  if (result === undefined) {
    status =
      started === undefined
        ? 'SIN_MARCA_DE_ENVIO'
        : 'INICIO_SIN_RESULTADO_REVISAR';
  } else {
    if (!isObject(result) || !validDate(result.occurredAt)) {
      throw new Error('Resultado inválido.');
    }

    if (
      result.type !== 'AUXILIARY_COMPLETED' &&
      result.type !== 'OUTCOME_UNKNOWN' &&
      result.type !== 'FAILED_BEFORE_SEND'
    ) {
      throw new Error('Tipo de resultado desconocido.');
    }

    if (
      result.type !== 'AUXILIARY_COMPLETED' &&
      typeof result.error !== 'string'
    ) {
      throw new Error('Falta el detalle del error.');
    }

    if (
      (started === undefined && result.type !== 'FAILED_BEFORE_SEND') ||
      (started !== undefined && result.type === 'FAILED_BEFORE_SEND')
    ) {
      throw new Error('Inicio y resultado incompatibles.');
    }

    status = result.type;
  }

  let manualVerification: ManualVerification | undefined;
  let manualVerificationIssue: string | undefined;
  try { manualVerification = await readManualVerification(attemptId); }
  catch { manualVerificationIssue = 'Verificación manual no legible o inválida; revisar sin sobrescribir.'; }

  return {
    attemptId,
    createdAt: attempt.createdAt,
    printerName: attempt.printer.windowsQueueName,
    destination,
    fileName: attempt.document.fileName,
    status,
    manualVerification,
    manualVerificationIssue,
  };
}

export async function listAttemptHistory(): Promise<AttemptHistoryRow[]> {
  let entries;

  try {
    entries = await readdir(DIRECTORY, { withFileTypes: true });
  } catch (error: unknown) {
    if (isMissing(error)) {
      return [];
    }

    throw error;
  }

  const rows: AttemptHistoryRow[] = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) {
      continue;
    }

    try {
      rows.push(await inspect(entry.name));
    } catch {
      // Un archivo parcial o corrupto se muestra para revisión.
      // Nunca se convierte en autorización para imprimir de nuevo.
      rows.push({
        attemptId: entry.name,
        createdAt: '',
        printerName: '',
        destination: '',
        fileName: '',
        status: 'REGISTRO_INVALIDO_REVISAR',
      });
    }
  }

  return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
