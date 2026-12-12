import { createHash, randomUUID } from 'node:crypto';
import { mkdir, open, readFile, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';

const LOCK_DIRECTORY = resolve('data/printer-locks');

type LockOwner = {
  token: string;
  pid: number;
  windowsQueueName: string;
  acquiredAt: string;
};

export type PrinterLock = {
  release: () => Promise<void>;
};

function hasCode(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code;
}

export async function acquirePrinterLock(
  windowsQueueName: string,
): Promise<PrinterLock> {
  if (windowsQueueName.trim().length === 0) {
    throw new Error('La cola de Windows no puede estar vacía.');
  }

  await mkdir(LOCK_DIRECTORY, { recursive: true });

  const queueKey = windowsQueueName.toLowerCase();

  const lockName = createHash('sha256').update(queueKey).digest('hex');

  const lockPath = resolve(LOCK_DIRECTORY, `${lockName}.lock`);

  let handle;

  try {
    // La creación exclusiva evita que dos procesos adquieran el mismo bloqueo.
    handle = await open(lockPath, 'wx');
  } catch (error: unknown) {
    if (hasCode(error, 'EEXIST')) {
      throw new Error(
        `La impresora "${windowsQueueName}" tiene un bloqueo local. ` +
          'Puede estar en uso o requerir revisión después de una interrupción. ' +
          'No se eliminará automáticamente.',
      );
    }

    throw error;
  }

  const owner: LockOwner = {
    token: randomUUID(),
    pid: process.pid,
    windowsQueueName,
    acquiredAt: new Date().toISOString(),
  };

  try {
    await handle.writeFile(`${JSON.stringify(owner, null, 2)}\n`, 'utf8');
    await handle.sync();
  } finally {
    await handle.close();
  }

  // Si la escritura anterior falla, el archivo queda bloqueando por seguridad.
  let released = false;

  return {
    async release(): Promise<void> {
      if (released) {
        return;
      }

      const parsed: unknown = JSON.parse(await readFile(lockPath, 'utf8'));

      if (
        typeof parsed !== 'object' ||
        parsed === null ||
        !('token' in parsed) ||
        parsed.token !== owner.token
      ) {
        throw new Error(
          'El bloqueo no pertenece a esta ejecución. No se eliminará.',
        );
      }

      await unlink(lockPath);
      released = true;
    },
  };
}
