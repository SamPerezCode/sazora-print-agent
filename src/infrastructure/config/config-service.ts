import { createHash, randomUUID } from 'node:crypto';
import { mkdir, open, readFile, rename, unlink } from 'node:fs/promises';

import { dirname } from 'node:path';

import {
  LOCAL_CONFIG_PATH,
  validateLocalConfig,
  type LocalConfig,
} from './local-config-store.js';

import {
  acquirePrinterLock,
  type PrinterLock,
} from '../storage/printer-lock.js';

export type ConfigSnapshot = {
  config: LocalConfig;
  revision: string;
};

function revisionOf(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function hasCode(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code;
}

export async function readConfigSnapshot(): Promise<ConfigSnapshot> {
  const bytes = await readFile(LOCAL_CONFIG_PATH);
  const parsed: unknown = JSON.parse(bytes.toString('utf8'));

  validateLocalConfig(parsed);

  return {
    config: parsed,
    revision: revisionOf(bytes),
  };
}

export async function saveConfigSnapshot(
  nextValue: unknown,
  expectedRevision: string,
  expectedCatalogRevision?: string,
): Promise<ConfigSnapshot> {
  if (!/^[a-f0-9]{64}$/i.test(expectedRevision)) {
    throw new Error('La revisión de configuración es inválida.');
  }

  // Validar y copiar antes de iniciar operaciones asíncronas.
  validateLocalConfig(nextValue);

  const nextConfig: unknown = JSON.parse(JSON.stringify(nextValue));
  validateLocalConfig(nextConfig);

  const serialized = `${JSON.stringify(nextConfig, null, 2)}\n`;
  const nextBytes = Buffer.from(serialized, 'utf8');

  await mkdir(dirname(LOCAL_CONFIG_PATH), { recursive: true });

  const configLockPath = `${LOCAL_CONFIG_PATH}.lock`;
  const temporaryPath = `${LOCAL_CONFIG_PATH}.${randomUUID()}.tmp`;

  let configLock;

  try {
    configLock = await open(configLockPath, 'wx');
  } catch (error: unknown) {
    if (hasCode(error, 'EEXIST')) {
      throw new Error(
        'La configuración está siendo editada o tiene un bloqueo pendiente de revisión.',
      );
    }

    throw error;
  }

  const acquiredPrinterLocks: PrinterLock[] = [];
  const cleanupErrors: unknown[] = [];

  let temporaryCreated = false;
  let configLockReady = false;
  let savedSnapshot: ConfigSnapshot | undefined;

  try {
    await configLock.writeFile(
      `${JSON.stringify({
        pid: process.pid,
        createdAt: new Date().toISOString(),
      })}\n`,
      'utf8',
    );

    await configLock.sync();
    configLockReady = true;

    const current = await readConfigSnapshot();

    if (
      current.config.scope &&
      (nextConfig.scope?.businessId !== current.config.scope.businessId ||
        nextConfig.scope?.locationId !== current.config.scope.locationId)
    ) {
      throw new Error(
        'No se puede quitar ni cambiar el negocio o sede de esta configuración.',
      );
    }

    if (current.revision !== expectedRevision) {
      throw new Error(
        'La configuración cambió desde que la consultaste. Actualiza antes de guardar.',
      );
    }

    // Leer configuración antigua no depende de la disponibilidad del catálogo.
    // Crear o trasladar una asignación sí requiere un destino activo vigente.
    const existingAssignments = new Set(
      current.config.printers.flatMap((printer) =>
        printer.destinations.map((destination) =>
          JSON.stringify([
            printer.id,
            destination.kind,
            destination.kind === 'PREPARATION_AREA'
              ? destination.preparationAreaId
              : null,
          ]),
        ),
      ),
    );
    const additions = nextConfig.printers.flatMap((printer) =>
      printer.destinations.filter(
        (destination) =>
          !existingAssignments.has(
            JSON.stringify([
              printer.id,
              destination.kind,
              destination.kind === 'PREPARATION_AREA'
                ? destination.preparationAreaId
                : null,
            ]),
          ),
      ),
    );
    if (additions.length > 0 || expectedCatalogRevision !== undefined) {
      const { catalogService } = await import('./catalog-service.js');
      const { catalog, revision } = await catalogService.read();
      if (
        expectedCatalogRevision !== undefined &&
        revision !== expectedCatalogRevision
      ) {
        throw new Error(
          'El catálogo cambió. Actualiza antes de guardar las asignaciones.',
        );
      }
      if (
        nextConfig.scope?.businessId !== catalog.businessId ||
        nextConfig.scope.locationId !== catalog.locationId
      )
        throw new Error(
          'La nueva asignación requiere el ámbito del catálogo local.',
        );
      for (const destination of additions) {
        if (
          destination.kind === 'PREPARATION_AREA' &&
          !catalog.preparationAreas.some(
            (area) =>
              area.id === destination.preparationAreaId && area.isActive,
          )
        )
          throw new Error(
            'No se puede asignar un área retirada, desconocida o inactiva.',
          );
      }
    }

    // Proteger tanto las colas anteriores como las nuevas.
    // El orden estable evita adquirirlas en órdenes diferentes.
    const queues = new Map<string, string>();

    for (const printer of [
      ...current.config.printers,
      ...nextConfig.printers,
    ]) {
      queues.set(
        printer.windowsQueueName.toLowerCase(),
        printer.windowsQueueName,
      );
    }

    const sortedQueues = [...queues.entries()].sort(([a], [b]) =>
      a.localeCompare(b),
    );

    for (const [, queueName] of sortedQueues) {
      acquiredPrinterLocks.push(await acquirePrinterLock(queueName));
    }

    // Comprobar de nuevo después de adquirir los bloqueos.
    const latest = await readConfigSnapshot();

    if (latest.revision !== expectedRevision) {
      throw new Error(
        'La configuración cambió durante la operación. No se guardó.',
      );
    }

    const temporaryFile = await open(temporaryPath, 'wx');
    temporaryCreated = true;

    try {
      await temporaryFile.writeFile(nextBytes);
      await temporaryFile.sync();
    } finally {
      await temporaryFile.close();
    }

    // Reemplazar el archivo completo. Nunca borrar primero el original.
    // Si Windows rechaza el reemplazo, la operación informa un error.
    await rename(temporaryPath, LOCAL_CONFIG_PATH);
    temporaryCreated = false;

    savedSnapshot = {
      config: nextConfig,
      revision: revisionOf(nextBytes),
    };
  } finally {
    if (temporaryCreated) {
      try {
        await unlink(temporaryPath);
      } catch (error: unknown) {
        cleanupErrors.push(error);
      }
    }

    // Estos bloqueos corresponden solo a edición; no se imprimió nada.
    for (const printerLock of acquiredPrinterLocks.reverse()) {
      try {
        await printerLock.release();
      } catch (error: unknown) {
        cleanupErrors.push(error);
      }
    }

    try {
      await configLock.close();
    } catch (error: unknown) {
      cleanupErrors.push(error);
    }

    if (configLockReady) {
      try {
        await unlink(configLockPath);
      } catch (error: unknown) {
        cleanupErrors.push(error);
      }
    }

    if (cleanupErrors.length > 0) {
      throw new Error(
        savedSnapshot
          ? 'La configuración fue guardada, pero hubo un problema al liberar recursos. Consulta la configuración y revisa los bloqueos antes de continuar.'
          : 'La operación no pudo finalizar su limpieza. Consulta la configuración y revisa los bloqueos antes de repetir.',
      );
    }
  }

  if (!savedSnapshot) {
    throw new Error('No se pudo confirmar el guardado de configuración.');
  }

  return savedSnapshot;
}
