import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const DIRECTORY = resolve('data/printer-locks');

function hasCode(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code;
}

function processStatus(pid: number): string {
  try {
    process.kill(pid, 0);
    return 'PID existente; no confirma identidad del proceso';
  } catch (error: unknown) {
    if (hasCode(error, 'ESRCH')) {
      return 'PID no encontrado; requiere revisión';
    }

    return 'No se pudo comprobar el PID';
  }
}

async function main(): Promise<void> {
  let entries;

  try {
    entries = await readdir(DIRECTORY, { withFileTypes: true });
  } catch (error: unknown) {
    if (hasCode(error, 'ENOENT')) {
      console.log('No hay bloqueos locales.');
      return;
    }

    throw error;
  }

  const rows = [];

  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.lock')) {
      continue;
    }

    try {
      const parsed: unknown = JSON.parse(
        await readFile(resolve(DIRECTORY, entry.name), 'utf8'),
      );

      if (
        typeof parsed !== 'object' ||
        parsed === null ||
        !('pid' in parsed) ||
        typeof parsed.pid !== 'number' ||
        !Number.isSafeInteger(parsed.pid) ||
        parsed.pid <= 0 ||
        !('windowsQueueName' in parsed) ||
        typeof parsed.windowsQueueName !== 'string' ||
        !('acquiredAt' in parsed) ||
        typeof parsed.acquiredAt !== 'string' ||
        !Number.isFinite(Date.parse(parsed.acquiredAt))
      ) {
        throw new Error('Metadatos del bloqueo inválidos.');
      }

      rows.push({
        Archivo: entry.name,
        Impresora: parsed.windowsQueueName,
        PID: String(parsed.pid),
        Fecha: parsed.acquiredAt,
        Estado: processStatus(parsed.pid),
      });
    } catch (error: unknown) {
      if (hasCode(error, 'ENOENT')) {
        // El propietario pudo liberarlo durante la consulta.
        continue;
      }

      rows.push({
        Archivo: entry.name,
        Impresora: '',
        PID: '',
        Fecha: '',
        Estado: 'No se pudo leer o validar; requiere revisión',
      });
    }
  }

  if (rows.length === 0) {
    console.log('No hay bloqueos locales.');
  } else {
    console.table(rows);
  }

  console.log('\nConsulta de solo lectura. No se borraron bloqueos.');
  console.log('Un PID ausente no demuestra que el documento no se imprimió.');
  console.log('No se envió ninguna impresión.');
}

main().catch((error: unknown) => {
  console.error(
    'No se pudieron consultar los bloqueos:',
    error instanceof Error ? error.message : String(error),
  );

  process.exitCode = 1;
});
