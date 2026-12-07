import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const DIRECTORY = resolve('data/attempts');

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isMissing(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}

async function readJson(filePath: string): Promise<unknown> {
  return JSON.parse(await readFile(filePath, 'utf8'));
}

async function readOptionalJson(
  filePath: string,
): Promise<unknown | undefined> {
  try {
    return await readJson(filePath);
  } catch (error: unknown) {
    if (isMissing(error)) {
      return undefined;
    }

    throw error;
  }
}

function validateEvent(
  value: unknown,
  allowedTypes: string[],
): asserts value is JsonObject {
  if (
    !isObject(value) ||
    typeof value.type !== 'string' ||
    !allowedTypes.includes(value.type) ||
    typeof value.occurredAt !== 'string' ||
    !Number.isFinite(Date.parse(value.occurredAt))
  ) {
    throw new Error('Evento inválido o incompatible.');
  }

  if (
    (value.type === 'OUTCOME_UNKNOWN' || value.type === 'FAILED_BEFORE_SEND') &&
    typeof value.error !== 'string'
  ) {
    throw new Error('El evento de error no contiene su detalle.');
  }
}

async function inspectAttempt(attemptId: string) {
  const directory = resolve(DIRECTORY, attemptId);
  const attempt = await readJson(resolve(directory, 'attempt.json'));

  if (
    !isObject(attempt) ||
    attempt.schemaVersion !== 1 ||
    attempt.attemptId !== attemptId ||
    typeof attempt.createdAt !== 'string' ||
    !Number.isFinite(Date.parse(attempt.createdAt)) ||
    !isObject(attempt.printer) ||
    typeof attempt.printer.id !== 'string' ||
    !isObject(attempt.document) ||
    typeof attempt.document.fileName !== 'string' ||
    typeof attempt.document.sha256 !== 'string' ||
    !/^[a-f0-9]{64}$/i.test(attempt.document.sha256)
  ) {
    throw new Error('Registro inicial inválido o incompleto.');
  }

  const started = await readOptionalJson(
    resolve(directory, 'send-started.json'),
  );

  const result = await readOptionalJson(resolve(directory, 'result.json'));

  if (started !== undefined) {
    validateEvent(started, ['SEND_STARTED']);
  }

  if (result !== undefined) {
    validateEvent(result, [
      'AUXILIARY_COMPLETED',
      'OUTCOME_UNKNOWN',
      'FAILED_BEFORE_SEND',
    ]);
  }

  let status: string;

  if (result !== undefined) {
    // El resultado se validó arriba.
    const event = result as JsonObject;

    if (started === undefined && event.type !== 'FAILED_BEFORE_SEND') {
      throw new Error('Existe un resultado de envío sin marca de inicio.');
    }

    if (started !== undefined && event.type === 'FAILED_BEFORE_SEND') {
      throw new Error('Inicio y fallo previo requieren revisión conjunta.');
    }

    status = String(event.type);
  } else {
    status =
      started === undefined
        ? 'SIN_MARCA_DE_ENVIO'
        : 'INICIO_SIN_RESULTADO_REVISAR';
  }

  return {
    Intento: attemptId,
    Fecha: attempt.createdAt,
    Impresora: attempt.printer.id,
    Documento: attempt.document.fileName,
    Estado: status,
  };
}

async function main(): Promise<void> {
  let entries;

  try {
    entries = await readdir(DIRECTORY, { withFileTypes: true });
  } catch (error: unknown) {
    if (isMissing(error)) {
      console.log('Todavía no hay registros locales.');
      return;
    }

    throw error;
  }

  const rows = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) {
      continue;
    }

    try {
      rows.push(await inspectAttempt(entry.name));
    } catch (error: unknown) {
      rows.push({
        Intento: entry.name,
        Fecha: '',
        Impresora: '',
        Documento: '',
        Estado: 'REGISTRO_INVALIDO_REVISAR',
      });

      console.error(
        `Registro ${entry.name}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  rows.sort((a, b) => b.Fecha.localeCompare(a.Fecha));

  if (rows.length === 0) {
    console.log('No hay intentos registrados.');
  } else {
    console.table(rows);
  }

  console.log('\nConsulta de solo lectura. No se imprimió ningún documento.');
  console.log('SIN_MARCA_DE_ENVIO no significa trabajo pendiente.');
  console.log('Un inicio sin resultado requiere revisión; no se reimprime.');
  console.log('AUXILIARY_COMPLETED no confirma salida de papel.');
}

main().catch((error: unknown) => {
  console.error(
    'No se pudo consultar el historial:',
    error instanceof Error ? error.message : String(error),
  );

  process.exitCode = 1;
});
