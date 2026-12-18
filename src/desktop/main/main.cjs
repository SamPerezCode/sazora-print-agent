const {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  safeStorage,
} = require('electron');
const path = require('node:path');
const { mkdirSync } = require('node:fs');
const { pathToFileURL } = require('node:url');
const { open: openFile } = require('node:fs/promises');
const { randomUUID } = require('node:crypto');
const development = process.argv.includes('--dev');
if (process.platform === 'win32') app.setAppUserModelId('co.sazora.printagent');

// Una instalación debe escribir en el perfil del usuario, nunca en Program Files.
if (app.isPackaged) {
  mkdirSync(app.getPath('userData'), { recursive: true });
  process.chdir(app.getPath('userData'));
  process.env.SAZORA_RESOURCE_ROOT = path.join(app.getAppPath(), 'resources');
}

const rendererPath = path.join(__dirname, '../../../dist/renderer/index.html');

const rendererUrl = development
  ? 'http://127.0.0.1:5173/'
  : pathToFileURL(rendererPath).href;

let mainWindow = null;
let automaticPrinting = null;

function validateSender(event) {
  if (
    !mainWindow ||
    event.sender !== mainWindow.webContents ||
    !event.senderFrame ||
    event.senderFrame !== mainWindow.webContents.mainFrame ||
    event.senderFrame.url !== rendererUrl
  ) {
    throw new Error('Solicitud de interfaz no autorizada.');
  }
}
let pilotPrintBusy = false;
let pendingCatalog = null;

async function getCatalogService() {
  const modulePath = path.join(
    __dirname,
    '../../../dist/core/infrastructure/config/catalog-service.js',
  );
  return (await import(pathToFileURL(modulePath).href)).catalogService;
}

function registerHandlers() {
  const remote = require('./remote-connection.cjs').createRemoteConnection({
    directory: path.join(app.getPath('userData'), 'remote'),
    secureStorage: safeStorage,
    getPrinters: () => require('pdf-to-printer').getPrinters(),
    acquirePrinterLock: async (queue) => {
      const module = await import(
        pathToFileURL(
          path.join(
            __dirname,
            '../../../dist/core/infrastructure/storage/printer-lock.js',
          ),
        ).href
      );
      return module.acquirePrinterLock(queue);
    },
    printPdf: async (request) => {
      const module = await import(
        pathToFileURL(
          path.join(
            __dirname,
            '../../../dist/core/adapters/windows/windows-pdf-printer.js',
          ),
        ).href
      );
      return module.printLocalPdf(request);
    },
  });
  automaticPrinting =
    require('./automatic-printing.cjs').createAutomaticPrinting({
      cycle: (allow) => remote.automaticCycle(allow),
    });
  ipcMain.handle('automatic:status', (event) => {
    validateSender(event);
    return { ok: true, automatic: automaticPrinting.status() };
  });
  ipcMain.handle('automatic:stop', (event) => {
    validateSender(event);
    return { ok: true, automatic: automaticPrinting.stop() };
  });
  ipcMain.handle('automatic:start', async (event) => {
    validateSender(event);
    try {
      if ((await remote.read()).status !== 'PAIRED')
        throw new Error('Primero conecta este equipo con Sazora.');
      const window = mainWindow;
      if (!window || window.isDestroyed())
        throw new Error('La ventana ya no está disponible.');
      const answer = await dialog.showMessageBox(window, {
        type: 'question',
        title: 'Activar impresión automática',
        message: '¿Imprimir automáticamente los documentos de esta sede?',
        detail:
          'Se procesarán los trabajos pendientes y los nuevos, en las impresoras asignadas, sin confirmación por documento. Comprueba papel y conexión. Detener el modo no retira datos ya enviados a la impresora.',
        buttons: ['Cancelar', 'Activar modo automático'],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
      });
      if (
        answer.response !== 1 ||
        window.isDestroyed() ||
        window !== mainWindow
      )
        return { ok: true, automatic: automaticPrinting.status() };
      return { ok: true, automatic: automaticPrinting.start() };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });
  ipcMain.handle('remote:inspect-document', async (event, jobId) => {
    validateSender(event);
    try {
      return { ok: true, inspection: await remote.inspectDocument(jobId) };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });
  ipcMain.handle('remote:execute-document', async (event) => {
    validateSender(event);
    if (
      automaticPrinting.status().enabled ||
      automaticPrinting.status().inFlight
    )
      return {
        ok: false,
        error: 'Detén el modo automático antes de usar la impresión manual.',
      };
    try {
      const inbox = await remote.executeDocument(async (preview) => {
        const window = mainWindow;
        if (!window || window.isDestroyed()) return false;
        const answer = await dialog.showMessageBox(window, {
          title: 'Confirmar impresión',
          type: 'question',
          message: '¿Imprimir una copia de este documento?',
          detail: `Destino: ${preview.job.destination}\nImpresora: ${preview.job.queueName}\nPáginas: ${preview.job.pages}\n\nSe enviará una sola copia del documento original. Comprueba que la impresora esté preparada.`,
          buttons: ['Cancelar', 'Imprimir una copia'],
          defaultId: 0,
          cancelId: 0,
          noLink: true,
        });
        return (
          answer.response === 1 &&
          !window.isDestroyed() &&
          window === mainWindow
        );
      });
      return { ok: true, inbox };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });
  ipcMain.handle('remote:binding-editor', async (event) => {
    validateSender(event);
    try {
      return { ok: true, model: await remote.bindingEditor() };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });
  ipcMain.handle('remote:save-binding', async (event, input) => {
    validateSender(event);
    try {
      return { ok: true, result: await remote.saveBinding(input) };
    } catch (error) {
      return { ok: false, error: error.message, code: error.code };
    }
  });
  ipcMain.handle('remote:register-printer', async (event, input) => {
    validateSender(event);
    try {
      return { ok: true, printer: await remote.registerPrinter(input) };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });
  ipcMain.handle('remote:rename-printer', async (event, input) => {
    validateSender(event);
    try {
      const automatic = automaticPrinting.status();
      if (automatic.enabled || automatic.inFlight)
        throw new Error(
          'Pausa la impresión y espera a que termine el envío antes de editar.',
        );
      return { ok: true, printer: await remote.renamePrinter(input) };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });
  for (const [channel, action] of [
    ['remote:inbox', () => remote.readInbox()],
    ['remote:receive-document', () => remote.receiveDocument()],
  ]) {
    ipcMain.handle(channel, async (event) => {
      validateSender(event);
      if (
        channel === 'remote:receive-document' &&
        (automaticPrinting.status().enabled ||
          automaticPrinting.status().inFlight)
      )
        return {
          ok: false,
          error: 'La recepción está a cargo del modo automático.',
        };
      try {
        return { ok: true, inbox: await action() };
      } catch (error) {
        return { ok: false, error: error.message };
      }
    });
  }
  for (const [channel, action] of [
    ['remote:read', () => remote.read()],
    ['remote:context', () => remote.refresh()],
    ['remote:enroll', (input) => remote.enroll(input)],
  ]) {
    ipcMain.handle(channel, async (event, input) => {
      validateSender(event);
      try {
        return { ok: true, connection: await action(input) };
      } catch (error) {
        return { ok: false, error: error.message };
      }
    });
  }
  ipcMain.handle(
    'attempts:save-manual-verification',
    async (event, request) => {
      validateSender(event);
      try {
        const service = await import(
          pathToFileURL(
            path.join(
              __dirname,
              '../../../dist/core/infrastructure/storage/manual-verification-store.js',
            ),
          ).href
        );
        const parsed = service.parseManualRequest(request);
        await service.assertManualVerificationAllowed(parsed.attemptId);
        const window = mainWindow;
        if (!window || window.isDestroyed())
          throw new Error('La ventana ya no está disponible.');
        const labels = {
          CONFIRMED_OK: 'Salió correctamente',
          PRINTED_WITH_ISSUES: 'Salió con problemas',
          NOT_CONFIRMED: 'No pude confirmarlo',
        };
        const answer = await dialog.showMessageBox(window, {
          type: 'question',
          title: 'Confirmar observación manual',
          message: `¿Guardar: ${labels[parsed.observation]}?`,
          detail: `Intento: ${parsed.attemptId}\nNota: ${parsed.note || '(sin nota)'}\n\nEs una observación tuya, no una confirmación del dispositivo. Se guarda una sola vez, separada del resultado del auxiliar. No imprime, no cambia el resultado ni libera bloqueos.`,
          buttons: ['Cancelar', 'Guardar observación'],
          defaultId: 0,
          cancelId: 0,
          noLink: true,
        });
        if (
          answer.response !== 1 ||
          window.isDestroyed() ||
          window !== mainWindow
        )
          return { ok: true, cancelled: true };
        return {
          ok: true,
          verification: await service.saveManualVerification(parsed),
        };
      } catch (error) {
        return {
          ok: false,
          error: `${error.message} Consulta el historial antes de repetir.`,
        };
      }
    },
  );
  ipcMain.handle('pilot:list-samples', async (event) => {
    validateSender(event);
    try {
      const service = await import(
        pathToFileURL(
          path.join(
            __dirname,
            '../../../dist/core/infrastructure/printing/pilot-samples.js',
          ),
        ).href
      );
      return { ok: true, samples: await service.listPilotSamples() };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });
  ipcMain.handle('pilot:register-barra-sample', async (event) => {
    validateSender(event);
    if (pilotPrintBusy)
      return {
        ok: false,
        error: 'Espera a que termine la operación del piloto.',
      };
    pilotPrintBusy = true;
    try {
      const window = mainWindow;
      const selected = await dialog.showOpenDialog(window, {
        title: 'Seleccionar comanda ficticia de Barra del backend',
        defaultPath: app.getPath('downloads'),
        filters: [{ name: 'PDF de prueba', extensions: ['pdf'] }],
        properties: ['openFile'],
      });
      if (selected.canceled || window.isDestroyed() || window !== mainWindow)
        return { ok: true, cancelled: true };
      const handle = await openFile(selected.filePaths[0], 'r');
      let bytes;
      try {
        const info = await handle.stat();
        const maximum = 20 * 1024 * 1024;
        if (!info.isFile() || info.size === 0 || info.size > maximum)
          throw new Error('Selecciona un PDF de hasta 20 MB.');
        const buffer = Buffer.alloc(maximum + 1);
        const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
        if (bytesRead > maximum) throw new Error('El archivo supera 20 MB.');
        bytes = buffer.subarray(0, bytesRead);
      } finally {
        await handle.close();
      }
      const service = await import(
        pathToFileURL(
          path.join(
            __dirname,
            '../../../dist/core/infrastructure/printing/pilot-samples.js',
          ),
        ).href
      );
      const pdf = await service.validatePilotPdf(bytes);
      const answer = await dialog.showMessageBox(window, {
        type: 'question',
        title: 'Registrar muestra de Barra',
        message:
          '¿Este PDF es la comanda ficticia de Barra generada por el backend?',
        detail: `Archivo: ${path.basename(selected.filePaths[0])}\nPágina PDF: ${pdf.pageWidthMm} mm. Páginas: ${pdf.pageCount}. Papel físico del piloto: 80 mm.\n${pdf.warning ?? ''}\n\nEl contenido y su procedencia deben ser verificados por ti. Se guardará una copia local intacta con su huella para negocio 1 y sede 1, área ID 1. No se imprimirá.`,
        buttons: ['Cancelar', 'Registrar muestra'],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
      });
      if (
        answer.response !== 1 ||
        window.isDestroyed() ||
        window !== mainWindow
      )
        return { ok: true, cancelled: true };
      await service.registerBarraSample(bytes);
      return { ok: true, samples: await service.listPilotSamples() };
    } catch (error) {
      return { ok: false, error: error.message };
    } finally {
      pilotPrintBusy = false;
    }
  });
  ipcMain.handle('destinations:read-editor', async (event) => {
    validateSender(event);
    try {
      const modulePath = path.join(
        __dirname,
        '../../../dist/core/infrastructure/config/destination-assignment-service.js',
      );
      const service = await import(pathToFileURL(modulePath).href);
      return { ok: true, model: await service.readAssignmentEditor() };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });
  ipcMain.handle('destinations:save', async (event, request) => {
    validateSender(event);
    try {
      const modulePath = path.join(
        __dirname,
        '../../../dist/core/infrastructure/config/destination-assignment-service.js',
      );
      const service = await import(pathToFileURL(modulePath).href);
      const plan = await service.prepareDestinationAssignments(request);
      if (plan.changes.length === 0)
        return {
          ok: true,
          changed: false,
          model: await service.readAssignmentEditor(),
        };
      const window = mainWindow;
      if (!window || window.isDestroyed())
        throw new Error('La ventana ya no está disponible.');
      const summary = plan.changes
        .map(
          (change) =>
            `${change.destinationName}: ${change.previousPrinter ?? 'Sin asignar'} → ${change.nextPrinter ?? 'Sin asignar'}`,
        )
        .join('\n');
      const answer = await dialog.showMessageBox(window, {
        type: 'warning',
        title: 'Confirmar asignaciones de destinos',
        message: `¿Guardar los destinos de ${plan.targetName}?`,
        detail: `${summary}\n\nLos destinos trasladados se quitarán de su impresora anterior. Los retirados quedarán sin asignar. No se crearán copias ni se imprimirá.`,
        buttons: ['Cancelar', 'Guardar asignaciones'],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
      });
      if (
        answer.response !== 1 ||
        window.isDestroyed() ||
        window !== mainWindow
      )
        return { ok: true, cancelled: true };
      const result = await service.saveDestinationAssignments(plan.request);
      return { ok: true, ...result };
    } catch (error) {
      return {
        ok: false,
        error: `${error.message} Consulta las asignaciones antes de repetir.`,
      };
    }
  });
  ipcMain.handle('catalog:read', async (event) => {
    validateSender(event);
    try {
      return { ok: true, snapshot: await (await getCatalogService()).read() };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });

  ipcMain.handle('catalog:preview-import', async (event) => {
    validateSender(event);
    pendingCatalog = null;
    try {
      const window = mainWindow;
      const selected = await dialog.showOpenDialog(window, {
        title: 'Importar catálogo reducido del backend',
        filters: [{ name: 'Catálogo JSON', extensions: ['json'] }],
        properties: ['openFile'],
      });
      if (selected.canceled || window.isDestroyed() || window !== mainWindow)
        return { ok: true, cancelled: true };
      const handle = await openFile(selected.filePaths[0], 'r');
      let input;
      try {
        const info = await handle.stat();
        if (!info.isFile() || info.size > 1024 * 1024)
          throw new Error('Selecciona un JSON de hasta 1 MB.');
        const buffer = Buffer.alloc(1024 * 1024 + 1);
        const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
        if (bytesRead > 1024 * 1024) throw new Error('El archivo supera 1 MB.');
        input = JSON.parse(
          buffer
            .subarray(0, bytesRead)
            .toString('utf8')
            .replace(/^\uFEFF/, ''),
        );
      } finally {
        await handle.close();
      }
      const preview = await (await getCatalogService()).preview(input);
      if (window.isDestroyed() || window !== mainWindow)
        return { ok: true, cancelled: true };
      const token = randomUUID();
      pendingCatalog = {
        token,
        preview,
        senderId: event.sender.id,
        expiresAt: Date.now() + 300000,
      };
      return { ok: true, token, preview };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });

  ipcMain.handle('catalog:apply-import', async (event, token) => {
    validateSender(event);
    const pending = pendingCatalog;
    pendingCatalog = null;
    try {
      if (
        !pending ||
        typeof token !== 'string' ||
        pending.token !== token ||
        pending.senderId !== event.sender.id ||
        Date.now() > pending.expiresAt
      )
        throw new Error(
          'Vista previa vencida o inválida. Selecciona nuevamente el archivo.',
        );
      const window = mainWindow;
      const answer = await dialog.showMessageBox(window, {
        type: 'question',
        title: 'Confirmar importación de catálogo',
        message: '¿Actualizar el catálogo de la sede POS-CASTELLANA?',
        detail:
          'No se cambiarán impresoras ni asignaciones. Las áreas nuevas quedarán sin asignar. Las retiradas se señalarán para revisión. No se imprimirá.',
        buttons: ['Cancelar', 'Importar catálogo'],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
      });
      if (
        answer.response !== 1 ||
        window.isDestroyed() ||
        window !== mainWindow
      )
        return { ok: true, cancelled: true };
      const snapshot = await (
        await getCatalogService()
      ).commit(pending.preview);
      return { ok: true, snapshot };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });

  ipcMain.handle('config:read', async (event) => {
    validateSender(event);

    try {
      const modulePath = path.join(
        __dirname,
        '../../../dist/core/infrastructure/config/local-config-store.js',
      );

      const { loadLocalConfig } = await import(pathToFileURL(modulePath).href);

      const config = await loadLocalConfig();

      return {
        ok: true,
        config,
        queriedAt: new Date().toISOString(),
      };
    } catch (error) {
      return {
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : 'No se pudo leer la configuración local.',
      };
    }
  });
  ipcMain.handle('printers:list', async (event) => {
    validateSender(event);

    try {
      if (process.platform !== 'win32') {
        throw new Error('La consulta requiere Windows.');
      }

      // Se ejecuta en el proceso principal, nunca en React.
      const { getPrinters } = require('pdf-to-printer');
      const printers = await getPrinters();

      return {
        ok: true,
        printers: printers.map((printer) => ({
          name: printer.name,
          deviceId: printer.deviceId,
        })),
        queriedAt: new Date().toISOString(),
      };
    } catch (error) {
      return {
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : 'No se pudieron consultar las impresoras.',
      };
    }
  });

  ipcMain.handle('attempts:list', async (event) => {
    validateSender(event);

    try {
      const modulePath = path.join(
        __dirname,
        '../../../dist/core/infrastructure/storage/attempt-history.js',
      );

      const { listAttemptHistory } = await import(
        pathToFileURL(modulePath).href
      );

      return {
        ok: true,
        attempts: await listAttemptHistory(),
        queriedAt: new Date().toISOString(),
      };
    } catch (error) {
      return {
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : 'No se pudo consultar el historial local.',
      };
    }
  });

  ipcMain.handle('pilot:print-sample', async (event, sampleId) => {
    validateSender(event);
    if (sampleId !== 'customer-prebill' && sampleId !== 'barra-ticket')
      return { ok: false, error: 'Selecciona una muestra admitida.' };

    if (pilotPrintBusy) {
      return {
        ok: false,
        error: 'Ya hay una prueba en preparación o ejecución.',
      };
    }

    pilotPrintBusy = true;

    try {
      const modulePath = path.join(
        __dirname,
        '../../../dist/core/infrastructure/printing/print-pilot-sample.js',
      );

      const { printPilotSample } = await import(pathToFileURL(modulePath).href);

      const result = await printPilotSample(async (details) => {
        const window = mainWindow;

        if (!window || window.isDestroyed()) {
          return false;
        }

        const answer = await dialog.showMessageBox(window, {
          type: 'question',
          title: 'Confirmar impresión de prueba',
          message: '¿Enviar una copia de la muestra ficticia?',
          detail:
            `Destino: ${details.destinationName}\n` +
            `Impresora: ${details.printerName}\n` +
            `Archivo: ${details.fileName}\n\n` +
            `Página PDF: ${details.pdfPageWidthMm} mm. Páginas: ${details.pageCount}. Papel físico: 80 mm.\n` +
            `${details.warning ?? ''}\n\n` +
            'Comprueba que no haya trabajos pendientes. ' +
            'No habrá reintentos automáticos.',
          buttons: ['Cancelar', 'Imprimir una copia'],
          defaultId: 0,
          cancelId: 0,
          noLink: true,
        });

        return (
          answer.response === 1 &&
          !window.isDestroyed() &&
          mainWindow === window
        );
      }, sampleId);

      return { ok: true, result };
    } catch (error) {
      return {
        ok: false,
        error:
          'No se pudo completar la solicitud. ' +
          'Consulta el historial antes de repetir. Detalle: ' +
          (error instanceof Error ? error.message : String(error)),
      };
    } finally {
      pilotPrintBusy = false;
    }
  });

  ipcMain.handle('config:read-snapshot', async (event) => {
    validateSender(event);

    try {
      const modulePath = path.join(
        __dirname,
        '../../../dist/core/infrastructure/config/config-service.js',
      );

      const { readConfigSnapshot } = await import(
        pathToFileURL(modulePath).href
      );

      return {
        ok: true,
        snapshot: await readConfigSnapshot(),
      };
    } catch (error) {
      return {
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : 'No se pudo leer la configuración para editar.',
      };
    }
  });

  ipcMain.handle('config:change-printer-queue', async (event, request) => {
    validateSender(event);

    try {
      if (
        typeof request !== 'object' ||
        request === null ||
        typeof request.printerId !== 'string' ||
        request.printerId.length === 0 ||
        typeof request.windowsQueueName !== 'string' ||
        request.windowsQueueName.trim().length === 0 ||
        typeof request.expectedRevision !== 'string' ||
        !/^[a-f0-9]{64}$/i.test(request.expectedRevision)
      ) {
        throw new Error('Solicitud de configuración inválida.');
      }

      const modulePath = path.join(
        __dirname,
        '../../../dist/core/infrastructure/config/config-service.js',
      );

      const { readConfigSnapshot, saveConfigSnapshot } = await import(
        pathToFileURL(modulePath).href
      );

      const current = await readConfigSnapshot();

      if (current.revision !== request.expectedRevision) {
        throw new Error('La configuración cambió. Actualiza antes de guardar.');
      }

      const printer = current.config.printers.find(
        (item) => item.id === request.printerId,
      );

      if (!printer) {
        throw new Error('La impresora registrada ya no existe.');
      }

      const { getPrinters } = require('pdf-to-printer');
      const installed = await getPrinters();

      const selected = installed.find(
        (item) => item.name === request.windowsQueueName,
      );

      if (!selected) {
        throw new Error('La cola seleccionada no aparece en Windows.');
      }

      if (printer.windowsQueueName === selected.name) {
        return {
          ok: true,
          changed: false,
          snapshot: current,
        };
      }

      const window = mainWindow;

      if (!window || window.isDestroyed()) {
        throw new Error('La ventana ya no está disponible.');
      }

      const answer = await dialog.showMessageBox(window, {
        type: 'warning',
        title: 'Confirmar cambio de cola',
        message: `¿Cambiar la cola de "${printer.name}"?`,
        detail:
          `Actual: ${printer.windowsQueueName}\n` +
          `Nueva: ${selected.name}\n\n` +
          'Se conservarán el identificador, los destinos y el perfil. ' +
          'Seleccionar una cola no comprueba que su impresora sea compatible ' +
          'con el perfil experimental DIG-E200I. Esta operación no imprime.',
        buttons: ['Cancelar', 'Guardar cambio'],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
      });

      if (
        answer.response !== 1 ||
        window.isDestroyed() ||
        mainWindow !== window
      ) {
        return { ok: true, cancelled: true };
      }

      // No aceptar un JSON completo desde React.
      // Modificar únicamente la cola de la impresora existente.
      const nextConfig = {
        ...current.config,
        printers: current.config.printers.map((item) =>
          item.id === printer.id
            ? { ...item, windowsQueueName: selected.name }
            : item,
        ),
      };

      const saved = await saveConfigSnapshot(
        nextConfig,
        request.expectedRevision,
      );

      return {
        ok: true,
        changed: true,
        snapshot: saved,
      };
    } catch (error) {
      return {
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : 'No se pudo guardar el cambio.',
      };
    }
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 800,
    minWidth: 900,
    minHeight: 650,
    title: 'Sazora Print Agent',
    icon: path.join(__dirname, '../../../resources/branding/sazora.ico'),
    backgroundColor: '#f3f6fa',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });

  const window = mainWindow;
  window.on('close', (event) => {
    const automatic = automaticPrinting?.status();
    if (automatic?.enabled || automatic?.inFlight) {
      event.preventDefault();
      window.minimize();
    }
  });

  window.webContents.setWindowOpenHandler(() => ({
    action: 'deny',
  }));

  window.webContents.on('will-navigate', (event) => {
    event.preventDefault();
  });

  window.on('closed', () => {
    if (mainWindow === window) {
      mainWindow = null;
    }
  });

  const load = development
    ? window.loadURL(rendererUrl)
    : window.loadFile(rendererPath);

  load.catch((error) => {
    dialog.showErrorBox(
      'No se pudo abrir Sazora Print Agent',
      development
        ? `Primero ejecuta npm run dev:ui.\n\n${error.message}`
        : `Primero ejecuta npm run build:ui.\n\n${error.message}`,
    );

    window.close();
  });
}

const hasLock = app.requestSingleInstanceLock();

if (!hasLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) {
        mainWindow.restore();
      }

      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    registerHandlers();
    createWindow();
  });

  app.on('window-all-closed', () => {
    app.quit();
  });
}
