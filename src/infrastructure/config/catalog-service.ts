import { createHash, randomUUID } from 'node:crypto';
import { mkdir, open, readFile, rename, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import type {
  AreaCatalog,
  CatalogSnapshot,
  CatalogPreview,
  CatalogChange,
} from '../../core/printers/catalog.types.js';
import { readConfigSnapshot } from './config-service.js';
import { LOCAL_CONFIG_PATH } from './local-config-store.js';

const hash = (text: string) => createHash('sha256').update(text).digest('hex');
const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const missing = (error: unknown) =>
  error instanceof Error && 'code' in error && error.code === 'ENOENT';

export function parseAreaCatalog(value: unknown): AreaCatalog {
  if (!object(value) || value.businessId !== '1' || value.locationId !== '1') {
    throw new Error(
      'El catálogo debe corresponder al negocio 1 y sede 1. No se convierten IDs numéricos.',
    );
  }
  if (
    typeof value.locationCode !== 'string' ||
    !value.locationCode.trim() ||
    typeof value.locationName !== 'string' ||
    !value.locationName.trim() ||
    !Array.isArray(value.preparationAreas) ||
    value.preparationAreas.length > 1000
  ) {
    throw new Error(
      'Usa el JSON reducido del backend con sede y preparationAreas (máximo 1000).',
    );
  }
  const ids = new Set<string>();
  const preparationAreas = value.preparationAreas.map((area) => {
    if (
      !object(area) ||
      typeof area.id !== 'string' ||
      !/^[1-9]\d*$/.test(area.id) ||
      typeof area.name !== 'string' ||
      !area.name.trim() ||
      area.name.length > 200 ||
      typeof area.isActive !== 'boolean'
    ) {
      throw new Error(
        'Cada área requiere ID decimal como string, nombre e isActive booleano.',
      );
    }
    if (ids.has(area.id)) throw new Error(`ID de área duplicado: ${area.id}`);
    ids.add(area.id);
    return { id: area.id, name: area.name.trim(), isActive: area.isActive };
  });
  return {
    businessId: '1',
    locationId: '1',
    locationCode: value.locationCode.trim(),
    locationName: value.locationName.trim(),
    preparationAreas,
  };
}

// Opciones de ruta para pruebas aisladas; la interfaz no puede suministrarlas.
export function createCatalogService(options: {
  directory: string;
  seedPath: string;
}) {
  const filePath = resolve(options.directory, 'area-catalog.json');
  const lockPath = `${filePath}.lock`;

  async function locked<T>(action: () => Promise<T>): Promise<T> {
    await mkdir(options.directory, { recursive: true });
    let lock;
    try {
      lock = await open(lockPath, 'wx');
    } catch {
      throw new Error(
        'El catálogo tiene otra operación o un bloqueo pendiente de revisión.',
      );
    }
    try {
      return await action();
    } finally {
      await lock.close();
      await unlink(lockPath);
    }
  }

  async function write(catalog: AreaCatalog): Promise<CatalogSnapshot> {
    const content = `${JSON.stringify(catalog, null, 2)}\n`;
    const temporary = `${filePath}.${randomUUID()}.tmp`;
    const handle = await open(temporary, 'wx');
    try {
      try {
        await handle.writeFile(content, 'utf8');
        await handle.sync();
      } finally {
        await handle.close();
      }
      await rename(temporary, filePath);
    } finally {
      try {
        await unlink(temporary);
      } catch (error) {
        if (!missing(error)) throw error;
      }
    }
    return { catalog, revision: hash(content) };
  }

  async function readUnlocked(): Promise<CatalogSnapshot> {
    let content: string;
    try {
      content = await readFile(filePath, 'utf8');
    } catch (error) {
      if (!missing(error)) throw error;
      // Solo la primera vez: semilla revisada del backend. Un archivo corrupto nunca se reemplaza.
      return write(
        parseAreaCatalog(JSON.parse(await readFile(options.seedPath, 'utf8'))),
      );
    }
    return {
      catalog: parseAreaCatalog(JSON.parse(content)),
      revision: hash(content),
    };
  }

  const read = () => locked(readUnlocked);

  async function preview(input: unknown): Promise<CatalogPreview> {
    const candidate = parseAreaCatalog(input);
    const current = await read();
    const config = await readConfigSnapshot();
    if (
      config.config.scope?.businessId !== candidate.businessId ||
      config.config.scope.locationId !== candidate.locationId
    ) {
      throw new Error(
        'La configuración local no está vinculada a este negocio y sede.',
      );
    }
    const previous = new Map(
      current.catalog.preparationAreas.map((area) => [area.id, area]),
    );
    const next = new Map(
      candidate.preparationAreas.map((area) => [area.id, area]),
    );
    const changes: CatalogChange[] = [];
    for (const id of new Set([...previous.keys(), ...next.keys()])) {
      const before = previous.get(id);
      const after = next.get(id);
      const change: CatalogChange['change'] = !after
        ? 'REMOVED'
        : !after.isActive
          ? 'INACTIVE'
          : !before
            ? 'NEW'
            : !before.isActive
              ? 'REACTIVATED'
              : before.name !== after.name
                ? 'RENAMED'
                : 'UNCHANGED';
      changes.push({
        id,
        name: after?.name ?? before!.name,
        previousName: before?.name,
        change,
        assignedPrinters: config.config.printers
          .filter((printer) =>
            printer.destinations.some(
              (destination) =>
                destination.kind === 'PREPARATION_AREA' &&
                destination.preparationAreaId === id,
            ),
          )
          .map((printer) => printer.name),
      });
    }
    return {
      candidate,
      expectedRevision: current.revision,
      configRevision: config.revision,
      changes,
    };
  }

  async function commit(preview: CatalogPreview): Promise<CatalogSnapshot> {
    const candidate = parseAreaCatalog(preview.candidate);
    return locked(async () => {
      const current = await readUnlocked();
      if (current.revision !== preview.expectedRevision)
        throw new Error('El catálogo cambió. Genera otra vista previa.');
      // Compartir el bloqueo de configuración, sin cambiar sus bytes ni asignaciones.
      const configLock = await open(`${LOCAL_CONFIG_PATH}.lock`, 'wx');
      try {
        const config = await readConfigSnapshot();
        if (config.revision !== preview.configRevision)
          throw new Error(
            'Las asignaciones cambiaron. Genera otra vista previa.',
          );
        if (
          config.config.scope?.businessId !== candidate.businessId ||
          config.config.scope.locationId !== candidate.locationId
        )
          throw new Error('La sede configurada no coincide.');
        return await write(candidate);
      } finally {
        await configLock.close();
        await unlink(`${LOCAL_CONFIG_PATH}.lock`);
      }
    });
  }

  return { read, preview, commit };
}

export const catalogService = createCatalogService({
  directory: resolve('data'),
  seedPath: resolve(
    process.env.SAZORA_RESOURCE_ROOT ?? 'resources',
    'pilot-catalog.json',
  ),
});
