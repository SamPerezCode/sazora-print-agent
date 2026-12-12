import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

import type { LocalPrinter } from '../../core/printers/printer.types.js';
export type LocalConfig = {
  schemaVersion: 1;
  // Opcional únicamente para poder leer la configuración anterior.
  scope?: LocalScope;
  printers: LocalPrinter[];
};

import {
  pilotScope,
  scopedDestinationKey,
  type LocalScope,
} from './pilot-catalog.js';

// Ruta temporal del piloto. No representa la ubicación del futuro servicio.
export const LOCAL_CONFIG_PATH = resolve('data/local-config.json');

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requireText(value: unknown, field: string): asserts value is string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`Configuración inválida: ${field} debe tener texto.`);
  }
}

function requirePositiveNumber(
  value: unknown,
  field: string,
): asserts value is number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new Error(`Configuración inválida: ${field} debe ser positivo.`);
  }
}

export function validateLocalConfig(
  value: unknown,
): asserts value is LocalConfig {
  if (!isObject(value) || value.schemaVersion !== 1) {
    throw new Error('Versión de configuración local no admitida.');
  }

  if (!Array.isArray(value.printers)) {
    throw new Error('La configuración debe contener una lista de impresoras.');
  }

  if (value.scope !== undefined) {
    if (
      !isObject(value.scope) ||
      value.scope.businessId !== pilotScope.businessId ||
      value.scope.locationId !== pilotScope.locationId
    ) {
      throw new Error('Este piloto solo admite negocio 1 y sede 1.');
    }
  }

  const printerIds = new Set<string>();
  const queueNames = new Set<string>();
  const assignedDestinations = new Set<string>();

  for (const printer of value.printers) {
    if (!isObject(printer)) {
      throw new Error('Registro de impresora inválido.');
    }

    requireText(printer.id, 'printer.id');
    requireText(printer.name, 'printer.name');
    requireText(printer.windowsQueueName, 'printer.windowsQueueName');

    if (printerIds.has(printer.id)) {
      throw new Error(`ID de impresora duplicado: ${printer.id}`);
    }

    printerIds.add(printer.id);

    const queueKey = printer.windowsQueueName.toLowerCase();

    if (queueNames.has(queueKey)) {
      throw new Error(
        `La cola ya está registrada: ${printer.windowsQueueName}`,
      );
    }

    queueNames.add(queueKey);

    if (!isObject(printer.profile)) {
      throw new Error(`Falta el perfil de ${printer.name}.`);
    }

    const profile = printer.profile;

    requireText(profile.id, 'profile.id');

    for (const field of [
      'physicalPaperWidthMm',
      'pdfPageWidthMm',
      'printableWidthMm',
      'dpi',
    ]) {
      requirePositiveNumber(profile[field], `profile.${field}`);
    }

    if (typeof profile.experimental !== 'boolean') {
      throw new Error('profile.experimental debe ser booleano.');
    }

    if (
      (profile.printableWidthMm as number) >
        (profile.physicalPaperWidthMm as number) ||
      (profile.pdfPageWidthMm as number) >
        (profile.physicalPaperWidthMm as number)
    ) {
      throw new Error('El perfil supera el ancho de papel físico.');
    }

    if (!Array.isArray(printer.destinations)) {
      throw new Error(`Faltan los destinos de ${printer.name}.`);
    }

    for (const destination of printer.destinations) {
      if (!isObject(destination)) {
        throw new Error('Destino inválido.');
      }

      if (
        destination.kind === 'PREPARATION_AREA' &&
        value.scope === undefined
      ) {
        throw new Error(
          'Debes vincular explícitamente la configuración a la sede antes de asignar áreas.',
        );
      }

      let key: string;

      if (destination.kind === 'CUSTOMER_DOCUMENTS') {
        key = 'CUSTOMER_DOCUMENTS';
      } else if (destination.kind === 'PREPARATION_AREA') {
        requireText(
          destination.preparationAreaId,
          'destination.preparationAreaId',
        );

        key = `PREPARATION_AREA:${destination.preparationAreaId}`;
      } else {
        throw new Error('Tipo de destino no admitido.');
      }

      if (value.scope !== undefined) {
        const destinationId = scopedDestinationKey(
          pilotScope,
          destination.kind === 'CUSTOMER_DOCUMENTS'
            ? { kind: 'CUSTOMER_DOCUMENTS' }
            : {
                kind: 'PREPARATION_AREA',
                preparationAreaId: destination.preparationAreaId as string,
              },
        );

        // Conservar referencias históricas aunque un área se retire del catálogo.
        // Una nueva asignación debe validar disponibilidad contra el catálogo vigente.
        key = destinationId;
      }

      if (assignedDestinations.has(key)) {
        throw new Error(`El destino está asignado más de una vez: ${key}`);
      }

      assignedDestinations.add(key);
    }
  }
}

export async function loadLocalConfig(): Promise<LocalConfig> {
  const content = await readFile(LOCAL_CONFIG_PATH, 'utf8');
  const parsed: unknown = JSON.parse(content);

  validateLocalConfig(parsed);

  return parsed;
}

export async function initializeLocalConfig(
  config: LocalConfig,
): Promise<void> {
  validateLocalConfig(config);

  await mkdir(dirname(LOCAL_CONFIG_PATH), { recursive: true });

  // Creación exclusiva: nunca sobrescribe una configuración existente.
  await writeFile(LOCAL_CONFIG_PATH, `${JSON.stringify(config, null, 2)}\n`, {
    encoding: 'utf8',
    flag: 'wx',
  });
}
