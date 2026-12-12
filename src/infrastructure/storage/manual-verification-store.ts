import { randomUUID } from 'node:crypto';
import { link, open, readFile, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { readAttempt } from './attempt-store.js';
import type { ManualObservation, ManualVerification, SaveManualVerificationRequest } from '../../core/jobs/manual-verification.types.js';

const observations: ManualObservation[] = ['CONFIRMED_OK', 'PRINTED_WITH_ISSUES', 'NOT_CONFIRMED'];
const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const hasCode = (error: unknown, code: string) => error instanceof Error && 'code' in error && error.code === code;

function directory(attemptId: string): string {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(attemptId)) throw new Error('Identificador de intento inválido.');
  return resolve('data/attempts', attemptId);
}

export function parseManualRequest(input: unknown): SaveManualVerificationRequest {
  if (!object(input) || typeof input.attemptId !== 'string' || typeof input.observation !== 'string' || !observations.includes(input.observation as ManualObservation) || typeof input.note !== 'string' || input.note.length > 500) throw new Error('Selecciona una observación y una nota de hasta 500 caracteres.');
  directory(input.attemptId);
  return { attemptId: input.attemptId, observation: input.observation as ManualObservation, note: input.note.trim() };
}

export async function readManualVerification(attemptId: string): Promise<ManualVerification | undefined> {
  let input: unknown;
  try { input = JSON.parse(await readFile(resolve(directory(attemptId), 'manual-verification.json'), 'utf8')); }
  catch (error) { if (hasCode(error, 'ENOENT')) return undefined; throw error; }
  if (!object(input) || input.schemaVersion !== 1 || input.attemptId !== attemptId || input.source !== 'MANUAL_USER' || typeof input.recordedAt !== 'string' || !Number.isFinite(Date.parse(input.recordedAt))) throw new Error('La verificación manual guardada es inválida; requiere revisión.');
  const request = parseManualRequest(input);
  return { schemaVersion: 1, source: 'MANUAL_USER', ...request, recordedAt: input.recordedAt };
}

export async function assertManualVerificationAllowed(attemptId: string): Promise<void> {
  const attempt = await readAttempt(attemptId);
  if (attempt.mode !== 'LOCAL_PILOT' || !attempt.document || !/^[a-f0-9]{64}$/i.test(attempt.document.sha256 ?? '') || !attempt.printer?.id) throw new Error('Registro inicial incompleto. Revisa el intento antes de verificarlo.');
  let start: unknown;
  try { start = JSON.parse(await readFile(resolve(directory(attemptId), 'send-started.json'), 'utf8')); }
  catch (error) { if (hasCode(error, 'ENOENT')) throw new Error('Este registro no tiene inicio de envío. No corresponde verificar salida de papel.'); throw error; }
  if (!object(start) || start.type !== 'SEND_STARTED' || typeof start.occurredAt !== 'string' || !Number.isFinite(Date.parse(start.occurredAt))) throw new Error('Marca de envío inválida.');
  let result: unknown;
  try { result = JSON.parse(await readFile(resolve(directory(attemptId), 'result.json'), 'utf8')); }
  catch (error) { if (!hasCode(error, 'ENOENT')) throw error; }
  if (result !== undefined && (!object(result) || !['AUXILIARY_COMPLETED', 'OUTCOME_UNKNOWN'].includes(String(result.type)) || typeof result.occurredAt !== 'string' || !Number.isFinite(Date.parse(result.occurredAt)))) throw new Error('El resultado del intento requiere revisión.');
}

export async function saveManualVerification(input: unknown): Promise<ManualVerification> {
  const request = parseManualRequest(input);
  await assertManualVerificationAllowed(request.attemptId);
  const existing = await readManualVerification(request.attemptId);
  const resolveExisting = (value: ManualVerification) => {
    if (value.observation !== request.observation || value.note !== request.note) throw new Error('Este intento ya tiene una verificación distinta. No se sobrescribirá.');
    return value;
  };
  if (existing) return resolveExisting(existing);
  const record: ManualVerification = { schemaVersion: 1, source: 'MANUAL_USER', ...request, recordedAt: new Date().toISOString() };
  const target = resolve(directory(request.attemptId), 'manual-verification.json');
  const temporary = `${target}.${randomUUID()}.tmp`;
  const handle = await open(temporary, 'wx');
  try {
    try { await handle.writeFile(`${JSON.stringify(record, null, 2)}\n`, 'utf8'); await handle.sync(); }
    finally { await handle.close(); }
    try {
      // Publicar un archivo completo de forma exclusiva; nunca sobrescribir otro registro.
      await link(temporary, target);
    } catch (error) {
      if (!hasCode(error, 'EEXIST')) throw error;
      const concurrent = await readManualVerification(request.attemptId);
      if (!concurrent) throw new Error('No se pudo confirmar la verificación guardada.');
      return resolveExisting(concurrent);
    }
    return record;
  } finally { await unlink(temporary); }
}
