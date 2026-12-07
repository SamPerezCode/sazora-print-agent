import { mkdir, open, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import type {
  AttemptEvent,
  PrintAttempt,
} from '../../core/jobs/print-attempt.types.js';

const ATTEMPTS_DIRECTORY = resolve('data/attempts');

function attemptDirectory(attemptId: string): string {
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      attemptId,
    )
  ) {
    throw new Error('Identificador de intento inválido.');
  }

  return resolve(ATTEMPTS_DIRECTORY, attemptId);
}

async function writeExclusiveJson(
  filePath: string,
  value: unknown,
): Promise<void> {
  const handle = await open(filePath, 'wx');

  try {
    await handle.writeFile(`${JSON.stringify(value, null, 2)}\n`, 'utf8');
    await handle.sync();
  } finally {
    await handle.close();
  }
}

export async function createAttempt(attempt: PrintAttempt): Promise<void> {
  const directory = attemptDirectory(attempt.attemptId);

  await mkdir(ATTEMPTS_DIRECTORY, { recursive: true });

  // Si el intento ya existe, fallamos sin sobrescribirlo.
  await mkdir(directory);

  await writeExclusiveJson(resolve(directory, 'attempt.json'), attempt);
}

export async function recordAttemptEvent(
  attemptId: string,
  event: AttemptEvent,
): Promise<void> {
  const directory = attemptDirectory(attemptId);

  // Comprobar que el registro inicial existe y es legible.
  await readAttempt(attemptId);

  const fileName =
    event.type === 'SEND_STARTED' ? 'send-started.json' : 'result.json';

  // Un resultado o inicio ya guardado nunca se reemplaza.
  await writeExclusiveJson(resolve(directory, fileName), event);
}

export async function readAttempt(attemptId: string): Promise<PrintAttempt> {
  const filePath = resolve(attemptDirectory(attemptId), 'attempt.json');

  const parsed: unknown = JSON.parse(await readFile(filePath, 'utf8'));

  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    !('schemaVersion' in parsed) ||
    parsed.schemaVersion !== 1 ||
    !('attemptId' in parsed) ||
    parsed.attemptId !== attemptId
  ) {
    throw new Error('El registro del intento es inválido o incompatible.');
  }

  // Son registros internos creados por esta aplicación.
  // La validación completa de recuperación se añadirá antes de reutilizarlos.
  return parsed as PrintAttempt;
}
