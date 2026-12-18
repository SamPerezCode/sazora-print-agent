const { randomUUID } = require('node:crypto');
const { mkdir, readFile, open, rename, unlink } = require('node:fs/promises');
const path = require('node:path');

function normalizeOrigin(value) {
  const url = new URL(value);
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== '/'
  ) {
    throw new Error(
      'Introduce solo el origen HTTPS del backend, sin /api, rutas ni credenciales.',
    );
  }
  return url.origin;
}

function createRemoteConnection({
  directory,
  secureStorage,
  fetchImpl = fetch,
  getPrinters = async () => [],
  acquirePrinterLock,
  printPdf,
}) {
  const file = path.join(directory, 'connection.json');
  let busy = false;
  let context = null;
  async function read() {
    try {
      return JSON.parse(await readFile(file, 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw new Error('No se pudo leer la conexión guardada.');
    }
  }
  async function write(value, target = file) {
    await mkdir(directory, { recursive: true });
    const temporary = `${target}.${randomUUID()}.tmp`;
    const handle = await open(temporary, 'wx', 0o600);
    try {
      await handle.writeFile(JSON.stringify(value));
      await handle.sync();
    } finally {
      await handle.close();
    }
    await rename(temporary, target);
  }
  function available() {
    if (!secureStorage.isEncryptionAvailable())
      throw new Error(
        'El almacenamiento seguro de Windows no está disponible.',
      );
  }
  function view(state) {
    return {
      origin: state?.origin || '',
      name: state?.name || '',
      installationId: state?.installationId || '',
      agentId: state?.agentId || '',
      businessId: state?.businessId || '',
      locationId: state?.locationId || '',
      status: state?.status || 'UNPAIRED',
      context,
    };
  }
  async function request(
    state,
    route,
    body,
    authenticated = true,
    method,
    binary,
  ) {
    const headers = { Accept: binary ? 'application/pdf' : 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (authenticated) {
      available();
      if (state.status !== 'PAIRED' || !state.encryptedCredential)
        throw new Error('Debes emparejar este equipo.');
      headers.Authorization = `Bearer ${secureStorage.decryptString(Buffer.from(state.encryptedCredential, 'base64'))}`;
    }
    let response;
    try {
      response = await fetchImpl(state.origin + route, {
        method: method || (body === undefined ? 'GET' : 'POST'),
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        redirect: 'error',
        signal: AbortSignal.timeout(15000),
      });
    } catch {
      throw Object.assign(
        new Error('No se obtuvo respuesta del backend. Comprueba la conexión.'),
        { transient: true },
      );
    }
    if (response.status === 401 && authenticated) {
      state.status = 'REPAIR_REQUIRED';
      context = null;
      await write(state);
      throw Object.assign(
        new Error(
          'Credencial rechazada o revocada. Vuelve a emparejar el equipo.',
        ),
        { code: 'PRINT_AGENT_CREDENTIAL_INVALID', definitive: true },
      );
    }
    if (!response.ok && route === '/api/print-agent/destination-bindings') {
      const messages = {
        VALIDATION_ERROR:
          'No se pudo validar la asignación. Actualiza los destinos y revisa la selección.',
        PRINT_LOCATION_UNAVAILABLE:
          'La sede no está disponible para impresión.',
        PRINT_PRINTER_NOT_FOUND:
          'La impresora ya no está disponible en este equipo. Actualiza los destinos.',
        PRINT_DESTINATION_UNAVAILABLE:
          'El destino ya no está disponible. Actualiza los destinos.',
        PRINT_DESTINATION_OWNER_CONFLICT:
          'Este destino está asignado a otro agente. Un administrador debe revisar la asignación.',
        PRINT_DESTINATION_BINDING_CONFLICT:
          'La asignación cambió. Actualiza los destinos y revisa tu selección antes de guardar de nuevo.',
        PRINT_PRINTER_UNAVAILABLE: 'La impresora seleccionada está inactiva.',
        PRINT_PRINTER_BUSY:
          'Hay un trabajo activo o incierto. Debe resolverse antes de cambiar la configuración.',
        PRINT_PRINTER_PENDING_JOBS:
          'Hay trabajos pendientes en una impresora afectada. Deben resolverse antes de cambiar la configuración.',
      };
      let payload;
      try {
        payload = await response.json();
      } catch {
        /* No mostrar texto remoto desconocido. */
      }
      const known = Object.hasOwn(messages, payload?.code || '');
      throw Object.assign(
        new Error(
          known
            ? messages[payload.code]
            : response.status === 404
              ? 'La operación no está disponible. Comprueba que la nueva versión del backend esté desplegada.'
              : 'No se pudo confirmar el guardado. Consulta los destinos para comprobar el resultado.',
        ),
        {
          code: known ? payload.code : 'REMOTE_SAVE_UNCERTAIN',
          definitive: known && response.status < 500,
        },
      );
    }
    if (response.status === 400) {
      let payload;
      try {
        payload = await response.json();
      } catch {
        /* Sin detalle confiable. */
      }
      if (
        payload?.code === 'VALIDATION_ERROR' &&
        Array.isArray(payload.errors)
      ) {
        const labels = {
          enrollmentCode:
            'código temporal (43 caracteres, sin comillas ni espacios)',
          installationId: 'identificador de instalación',
          name: 'nombre del equipo',
        };
        const fields = [
          ...new Set(
            payload.errors.map((e) => labels[e.field]).filter(Boolean),
          ),
        ];
        const error = new Error(
          `Solicitud rechazada por validación${fields.length ? `: revisa ${fields.join(', ')}` : ''}. No se completó esta alta.`,
        );
        error.enrollmentRejected = true;
        throw error;
      }
    }
    if (!response.ok)
      throw Object.assign(
        new Error(
          `El backend respondió HTTP ${response.status}. ${response.status === 410 ? 'Genera un código nuevo.' : response.status === 429 ? 'Espera antes de volver a intentar.' : 'Revisa la solicitud en Sazora.'}`,
        ),
        { transient: response.status === 429 || response.status >= 500 },
      );
    if (binary) {
      if (
        response.headers.get('content-type')?.split(';')[0].trim() !==
          'application/pdf' ||
        response.headers.get('x-content-sha256') !== binary.sha256 ||
        !response.body
      )
        throw new Error('La descarga no corresponde al PDF solicitado.');
      const chunks = [];
      let length = 0;
      for await (const chunk of response.body) {
        length += chunk.length;
        if (length > binary.maximum) {
          await response.body.cancel().catch(() => {});
          throw new Error('El PDF supera el tamaño permitido.');
        }
        chunks.push(Buffer.from(chunk));
      }
      return Buffer.concat(chunks);
    }
    let result;
    try {
      result = await response.json();
    } catch {
      throw new Error('Respuesta JSON inválida.');
    }
    if (
      result.status !== 'success' ||
      !result.data ||
      typeof result.data !== 'object'
    )
      throw new Error('Respuesta del backend no reconocida.');
    return result.data;
  }
  async function exclusive(action) {
    if (busy)
      throw Object.assign(
        new Error('Hay otra operación de conexión en curso.'),
        { code: 'REMOTE_BUSY' },
      );
    busy = true;
    try {
      return await action();
    } finally {
      busy = false;
    }
  }
  async function loadContext() {
    const state = await read();
    if (!state) throw new Error('Primero empareja este equipo.');
    context = null;
    const data = await request(state, '/api/print-agent/context');
    if (
      data.contractVersion !== 1 ||
      !data.agent ||
      !Array.isArray(data.destinations) ||
      !Array.isArray(data.printers) ||
      !Array.isArray(data.bindings)
    )
      throw new Error('Versión o estructura de contexto no compatible.');
    if (
      String(data.agent.agentId ?? data.agent.id) !== state.agentId ||
      String(data.agent.businessId) !== state.businessId ||
      String(data.agent.locationId) !== state.locationId
    )
      throw new Error(
        'El contexto no corresponde al agente y sede emparejados.',
      );
    const destination = (d) => {
      if (
        !d ||
        (d.kind !== 'CUSTOMER_DOCUMENTS' &&
          (d.kind !== 'PREPARATION_AREA' ||
            typeof d.preparationAreaId !== 'string' ||
            !/^[1-9]\d*$/.test(d.preparationAreaId)))
      )
        throw new Error('Destino remoto inválido.');
      return {
        kind: d.kind,
        ...(d.kind === 'PREPARATION_AREA'
          ? { preparationAreaId: d.preparationAreaId }
          : {}),
        ...(typeof d.name === 'string' ? { name: d.name } : {}),
      };
    };
    context = {
      contractVersion: 1,
      queriedAt: new Date().toISOString(),
      destinations: data.destinations.map(destination),
      printers: data.printers.map((p) => ({
        printerId: p.printerId ?? p.id,
        name: p.name,
        localQueueName: p.localQueueName,
        isActive: p.isActive,
      })),
      bindings: data.bindings.map((b) => ({
        printerId: b.printerId,
        destination: destination(b.destination || b),
      })),
    };
    return view(state);
  }
  const destinationKey = (d) => `${d.kind}:${d.preparationAreaId || ''}`;
  const uuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const pendingFile = path.join(directory, 'pending-binding.json');
  const inbox = require('./remote-inbox.cjs').createRemoteInbox({
    directory,
    secureStorage,
    getSession: read,
    getPrinters,
    acquirePrinterLock,
    printPdf,
    request,
    download: (state, route, maximum, sha256) => {
      if (!/^\/api\/print-agent\/jobs\/[a-f0-9-]{36}\/document$/i.test(route))
        throw new Error('Ruta de descarga no autorizada.');
      return request(state, route, undefined, true, 'GET', { maximum, sha256 });
    },
  });
  async function pending() {
    try {
      return JSON.parse(await readFile(pendingFile, 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw new Error('No se pudo leer la asignación pendiente de comprobar.');
    }
  }
  async function clearPending() {
    try {
      await unlink(pendingFile);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return {
    automaticCycle: (allow) =>
      exclusive(async () => {
        if (!allow()) return null;
        let current = await inbox.read();
        if (!allow()) return current;
        if (current.status !== 'PREPARED') current = await inbox.receive();
        if (current.status === 'PREPARED' && allow())
          current = await inbox.execute(async () => allow());
        return current;
      }),
    readInbox: () => exclusive(() => inbox.read()),
    inspectDocument: (jobId) => exclusive(() => inbox.inspect(jobId)),
    receiveDocument: () => exclusive(() => inbox.receive()),
    executeDocument: (confirm) => exclusive(() => inbox.execute(confirm)),
    saveBinding: (input) =>
      exclusive(async () => {
        if (
          !input ||
          typeof input !== 'object' ||
          Object.keys(input).sort().join(',') !==
            'destination,expectedPrinterId,printerId'
        )
          throw new Error('Solicitud de asignación inválida.');
        const d = input.destination;
        if (
          !d ||
          typeof d !== 'object' ||
          (d.kind === 'CUSTOMER_DOCUMENTS'
            ? Object.keys(d).length !== 1
            : d.kind !== 'PREPARATION_AREA' ||
              Object.keys(d).length !== 2 ||
              typeof d.preparationAreaId !== 'string' ||
              !/^[1-9]\d*$/.test(d.preparationAreaId))
        )
          throw new Error('Destino inválido.');
        for (const id of [input.printerId, input.expectedPrinterId])
          if (id !== null && (typeof id !== 'string' || !uuid.test(id)))
            throw new Error('Impresora inválida.');
        const body = {
          destination:
            d.kind === 'CUSTOMER_DOCUMENTS'
              ? { kind: d.kind }
              : { kind: d.kind, preparationAreaId: d.preparationAreaId },
          printerId: input.printerId,
          expectedPrinterId: input.expectedPrinterId,
        };
        const state = await read();
        if (!state || state.status !== 'PAIRED')
          throw new Error('Debes emparejar este equipo.');
        const previous = await pending();
        if (
          previous &&
          previous.agentId === state.agentId &&
          JSON.stringify(previous.body) !== JSON.stringify(body)
        )
          throw new Error(
            'Hay un guardado pendiente de comprobar. Consulta los destinos antes de cambiar otra asignación.',
          );
        const current = await loadContext();
        if (
          !current.context.destinations.some(
            (x) => destinationKey(x) === destinationKey(d),
          )
        )
          throw new Error(
            'El destino ya no está autorizado. Actualiza los destinos.',
          );
        if (
          body.printerId !== null &&
          !current.context.printers.some(
            (p) => p.printerId === body.printerId && p.isActive === true,
          )
        )
          throw new Error(
            'La impresora seleccionada no está activa o ya no pertenece a este equipo.',
          );
        await write({ agentId: state.agentId, body }, pendingFile);
        let result;
        try {
          result = await request(
            state,
            '/api/print-agent/destination-bindings',
            body,
            true,
            'PUT',
          );
          if (
            typeof result.changed !== 'boolean' ||
            result.businessId !== state.businessId ||
            result.locationId !== state.locationId ||
            destinationKey(result.destination || {}) !== destinationKey(d) ||
            result.printerId !== body.printerId
          )
            throw new Error('Respuesta de guardado no reconocida.');
        } catch (error) {
          if (error.definitive) {
            await clearPending();
            throw error;
          }
          try {
            const refreshed = await loadContext();
            const assigned =
              refreshed.context.bindings.find(
                (b) => destinationKey(b.destination) === destinationKey(d),
              )?.printerId ?? null;
            // La ausencia de binding no prueba que otro agente no sea propietario.
            if (body.printerId !== null && assigned === body.printerId) {
              await clearPending();
              return {
                status: 'RECONCILED',
                printerId: assigned,
                connection: refreshed,
                message: 'Asignación comprobada en Sazora.',
              };
            }
            return {
              status: 'UNCERTAIN',
              printerId: body.printerId,
              connection: refreshed,
              message:
                error.message +
                ' Resultado pendiente de comprobar. Puedes repetir únicamente la misma solicitud.',
            };
          } catch {
            return {
              status: 'UNCERTAIN',
              printerId: body.printerId,
              message:
                error.message +
                ' Resultado pendiente de comprobar. Actualiza los destinos.',
            };
          }
        }
        await clearPending();
        try {
          return {
            status: 'SAVED',
            changed: result.changed,
            printerId: result.printerId,
            connection: await loadContext(),
            message: result.changed
              ? 'Asignación guardada.'
              : 'La asignación ya estaba guardada.',
          };
        } catch {
          return {
            status: 'SAVED',
            changed: result.changed,
            printerId: result.printerId,
            message:
              'Asignación guardada. No se pudo actualizar la lista; pulsa Actualizar destinos.',
          };
        }
      }),
    bindingEditor: () =>
      exclusive(async () => ({
        connection: await loadContext(),
        pending: await pending(),
      })),
    registerPrinter: (input) =>
      exclusive(async () => {
        const state = await read();
        if (!state || state.status !== 'PAIRED')
          throw new Error('Primero empareja este equipo.');
        const name = typeof input?.name === 'string' ? input.name.trim() : '';
        const queue =
          typeof input?.localQueueName === 'string' ? input.localQueueName : '';
        if (
          !name ||
          name.length > 120 ||
          !queue ||
          queue.length > 190 ||
          queue !== queue.trim()
        )
          throw new Error(
            'Selecciona una cola de Windows y un nombre de hasta 120 caracteres.',
          );
        if (
          ![72, 80].includes(input.pdfWidth) ||
          input.compatibilityConfirmed !== true
        )
          throw new Error(
            'Selecciona el ancho PDF y confirma que comprobaste su impresión física.',
          );
        const installed = await getPrinters();
        if (!installed.some((p) => p.name === queue))
          throw new Error('La cola seleccionada ya no aparece en Windows.');
        const registryPath = path.join(directory, 'printers.json');
        let registry;
        try {
          registry = JSON.parse(await readFile(registryPath, 'utf8'));
        } catch (error) {
          if (error.code !== 'ENOENT')
            throw new Error('No se pudo leer el registro de impresoras.');
          registry = { schemaVersion: 1, printers: [] };
        }
        if (registry.schemaVersion !== 1 || !Array.isArray(registry.printers))
          throw new Error('Registro de impresoras no compatible.');
        const remote = await request(state, '/api/print-agent/context');
        if (
          remote.contractVersion !== 1 ||
          String(remote.agent?.id ?? remote.agent?.agentId) !== state.agentId ||
          String(remote.agent?.businessId) !== state.businessId ||
          String(remote.agent?.locationId) !== state.locationId ||
          !Array.isArray(remote.printers)
        )
          throw new Error(
            'Contexto remoto no compatible con esta instalación.',
          );
        const profile = {
          profileId:
            input.pdfWidth === 72
              ? 'dig-e200i-windows-pdf72-experimental-v1'
              : 'dig-e200i-windows-pdf80-pilot-v1',
          physicalPaperWidthMm: 80,
          printableWidthMm: 72,
          dpi: 203,
          acceptedPdfWidthsMm: [input.pdfWidth],
        };
        const body = { name, localQueueName: queue, profile, isActive: true };
        let entry = registry.printers.find(
          (p) =>
            p.agentId === state.agentId &&
            p.body.localQueueName.toLowerCase() === queue.toLowerCase(),
        );
        const existing = remote.printers.find(
          (p) => p.localQueueName?.toLowerCase() === queue.toLowerCase(),
        );
        if (existing && (!entry || existing.id !== entry.printerId))
          throw new Error(
            'Esta cola ya tiene un registro remoto. No se creará otra impresora para el mismo hardware.',
          );
        if (
          existing &&
          (existing.name !== name ||
            existing.localQueueName !== queue ||
            existing.isActive !== true ||
            !existing.profile ||
            Object.keys(profile).some((k) =>
              k === 'acceptedPdfWidthsMm'
                ? !Array.isArray(existing.profile[k]) ||
                  existing.profile[k].length !== 1 ||
                  existing.profile[k][0] !== input.pdfWidth
                : existing.profile[k] !== profile[k],
            ))
        )
          throw new Error(
            'El registro remoto cambió. Para cambiar el nombre, usa Impresoras registradas → Editar nombre. Para cambios de perfil o estado, revisa la configuración en Sazora.',
          );
        if (entry && JSON.stringify(entry.body) !== JSON.stringify(body))
          throw new Error(
            'Esta cola ya tiene un registro guardado. No se cambia su nombre o perfil desde este formulario.',
          );
        if (!entry) {
          entry = {
            agentId: state.agentId,
            printerId: randomUUID(),
            body,
            status: 'PENDING',
          };
          registry.printers.push(entry);
          await write(registry, registryPath);
        }
        // UUID y body se conservan incluso si se pierde la respuesta del PUT.
        if (entry.status !== 'REGISTERED' || !existing) {
          await request(
            state,
            `/api/print-agent/printers/${entry.printerId}`,
            entry.body,
            true,
            'PUT',
          );
          entry.status = 'REGISTERED';
          await write(registry, registryPath);
        }
        context = null;
        return { printerId: entry.printerId, ...entry.body };
      }),
    renamePrinter: (input) =>
      exclusive(async () => {
        if (
          !input ||
          Object.keys(input).sort().join(',') !==
            'expectedName,name,printerId' ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
            input.printerId,
          ) ||
          typeof input.name !== 'string' ||
          !input.name.trim() ||
          input.name.trim().length > 120 ||
          typeof input.expectedName !== 'string'
        )
          throw new Error(
            'Selecciona una impresora y un nombre de hasta 120 caracteres.',
          );
        const state = await read();
        if (state?.status !== 'PAIRED')
          throw new Error('Primero conecta este equipo con Sazora.');
        const getPrinter = async () => {
          const data = await request(state, '/api/print-agent/context');
          if (
            data.contractVersion !== 1 ||
            String(data.agent?.id ?? data.agent?.agentId) !== state.agentId ||
            String(data.agent?.businessId) !== state.businessId ||
            String(data.agent?.locationId) !== state.locationId ||
            !Array.isArray(data.printers)
          )
            throw new Error(
              'No se pudo comprobar la sede y el equipo de la impresora.',
            );
          const printer = data.printers.find((p) => p.id === input.printerId);
          if (
            !printer ||
            (printer.agentId && printer.agentId !== state.agentId) ||
            !printer.profile
          )
            throw new Error(
              'La impresora no pertenece a este equipo o su perfil no está disponible.',
            );
          return printer;
        };
        const current = await getPrinter();
        const name = input.name.trim();
        if (current.name !== input.expectedName && current.name !== name)
          throw new Error(
            'El nombre cambió en Sazora. Actualiza la lista antes de editarlo.',
          );
        // El renderer solo proporciona el nombre: cola, perfil y estado vienen de la API.
        const body = {
          name,
          localQueueName: current.localQueueName,
          profile: current.profile,
          isActive: current.isActive,
        };
        let putError;
        if (current.name !== name) {
          try {
            await request(
              state,
              `/api/print-agent/printers/${current.id}`,
              body,
              true,
              'PUT',
            );
          } catch (error) {
            putError = error;
          }
        }
        // Conciliar incluso si se perdió la respuesta. Nunca crear otro UUID.
        let confirmed;
        try {
          confirmed = await getPrinter();
        } catch {
          throw new Error(
            'No se pudo confirmar el cambio. Actualiza las impresoras antes de volver a editar.',
          );
        }
        if (confirmed.name !== name) {
          if (putError) throw putError;
          throw new Error(
            'El cambio no quedó confirmado. Actualiza las impresoras para revisar el nombre.',
          );
        }
        const registryPath = path.join(directory, 'printers.json');
        try {
          const registry = JSON.parse(await readFile(registryPath, 'utf8'));
          if (registry.schemaVersion !== 1 || !Array.isArray(registry.printers))
            throw new Error('Registro local inválido.');
          const entry = registry.printers.find(
            (p) => p.agentId === state.agentId && p.printerId === confirmed.id,
          );
          if (entry) {
            entry.body = {
              name: confirmed.name,
              localQueueName: confirmed.localQueueName,
              profile: confirmed.profile,
              isActive: confirmed.isActive,
            };
            entry.status = 'REGISTERED';
            await write(registry, registryPath);
          }
        } catch (error) {
          if (error.code !== 'ENOENT')
            throw new Error(
              'El nombre cambió en Sazora, pero no se pudo actualizar su registro local. Actualiza para comprobarlo.',
            );
        }
        context = null;
        return {
          printerId: confirmed.id,
          name: confirmed.name,
          localQueueName: confirmed.localQueueName,
        };
      }),
    read: async () => view(await read()),
    enroll: (input) =>
      exclusive(async () => {
        available();
        const origin = normalizeOrigin(input.origin);
        const name = typeof input.name === 'string' ? input.name.trim() : '';
        const code =
          typeof input.enrollmentCode === 'string'
            ? input.enrollmentCode.trim()
            : '';
        if (!name || name.length > 120)
          throw new Error(
            'Introduce un nombre de equipo de hasta 120 caracteres.',
          );
        if (!/^[A-Za-z0-9_-]{43}$/.test(code))
          throw new Error(
            `El código debe tener exactamente 43 caracteres (recibidos: ${code.length}). Copia únicamente el valor completo de enrollmentCode, sin comillas, barras ni espacios.`,
          );
        const previous = await read();
        if (previous?.status === 'PAIRED')
          throw new Error(
            'Este equipo ya está emparejado. Revócalo en Sazora antes de reemplazarlo.',
          );
        const state = {
          installationId: previous?.installationId || randomUUID(),
          origin,
          name,
          status: 'ENROLLMENT_UNCERTAIN',
        };
        context = null;
        // Persistir identidad e intención antes de consumir el código de un solo uso.
        await write(state);
        let data;
        try {
          data = await request(
            state,
            '/api/print-agents/enroll',
            {
              enrollmentCode: code,
              installationId: state.installationId,
              name,
            },
            false,
          );
        } catch (error) {
          if (
            error.enrollmentRejected &&
            previous?.status !== 'ENROLLMENT_UNCERTAIN'
          ) {
            await write({ ...state, status: 'ENROLLMENT_REJECTED' });
          }
          throw error;
        }
        const uuid =
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        if (
          !uuid.test(data.agentId) ||
          !/^\d+$/.test(data.businessId) ||
          !/^\d+$/.test(data.locationId) ||
          typeof data.deviceCredential !== 'string' ||
          !data.deviceCredential
        )
          throw new Error(
            'Alta con respuesta incompleta. Revisa y revoca el agente en Sazora antes de generar otro código.',
          );
        await write({
          ...state,
          status: 'PAIRED',
          agentId: data.agentId,
          businessId: data.businessId,
          locationId: data.locationId,
          encryptedCredential: secureStorage
            .encryptString(data.deviceCredential)
            .toString('base64'),
        });
        return view(await read());
      }),
    refresh: () =>
      exclusive(async () => {
        const state = await read();
        if (!state) throw new Error('Primero empareja este equipo.');
        context = null;
        const data = await request(state, '/api/print-agent/context');
        if (
          data.contractVersion !== 1 ||
          !data.agent ||
          !Array.isArray(data.destinations) ||
          !Array.isArray(data.printers) ||
          !Array.isArray(data.bindings)
        )
          throw new Error('Versión o estructura de contexto no compatible.');
        if (
          String(data.agent.agentId ?? data.agent.id) !== state.agentId ||
          String(data.agent.businessId) !== state.businessId ||
          String(data.agent.locationId) !== state.locationId
        )
          throw new Error(
            'El contexto no corresponde al agente y sede emparejados.',
          );
        // Proyección explícita: nunca reenviar credenciales o campos desconocidos al renderer.
        const destination = (d) => ({
          kind: d.kind,
          preparationAreaId: d.preparationAreaId,
          name: typeof d.name === 'string' ? d.name : undefined,
        });
        context = {
          contractVersion: 1,
          queriedAt: new Date().toISOString(),
          destinations: data.destinations.map(destination),
          printers: data.printers.map((p) => ({
            printerId: p.printerId ?? p.id,
            name: p.name,
            localQueueName: p.localQueueName,
            isActive: p.isActive,
          })),
          bindings: data.bindings.map((b) => ({
            printerId: b.printerId,
            destination: destination(b.destination || b),
          })),
        };
        return view(state);
      }),
  };
}
module.exports = { createRemoteConnection, normalizeOrigin };
