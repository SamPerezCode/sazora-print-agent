const { randomUUID, randomBytes, createHash } = require('node:crypto');
const { mkdir, open, readFile, rename } = require('node:fs/promises');
const path = require('node:path');
const { PDFDocument } = require('pdf-lib');
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const maxPdfBytes = 10 * 1024 * 1024;
function createRemoteInbox({
  directory,
  secureStorage,
  getSession,
  request,
  download,
  getPrinters,
  acquirePrinterLock = async () => {
    throw new Error('El bloqueo de impresora no está disponible.');
  },
  printPdf = async () => {
    throw new Error('El adaptador de impresión no está disponible.');
  },
}) {
  const root = path.join(directory, 'inbox');
  const activeFile = path.join(root, 'active.json');
  async function write(file, value) {
    await mkdir(root, { recursive: true });
    const temp = `${file}.${randomUUID()}.tmp`;
    const handle = await open(temp, 'wx', 0o600);
    try {
      await handle.writeFile(
        Buffer.isBuffer(value) ? value : JSON.stringify(value),
      );
      await handle.sync();
    } finally {
      await handle.close();
    }
    await rename(temp, file);
  }
  async function read() {
    try {
      const value = JSON.parse(await readFile(activeFile, 'utf8'));
      if (
        value.schemaVersion !== 1 ||
        !uuid.test(value.claimRequestId) ||
        typeof value.agentId !== 'string' ||
        typeof value.encryptedLeaseToken !== 'string' ||
        (value.job && !uuid.test(value.job.jobId))
      )
        throw new Error('Registro inválido');
      return value;
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw new Error(
        'No se pudo leer la recepción anterior. No se reclamará otro trabajo.',
      );
    }
  }
  function view(record) {
    if (!record)
      return {
        status: 'IDLE',
        message: 'Todavía no has recibido documentos en este equipo.',
      };
    const job =
      record.job?.destination &&
      record.job?.source &&
      record.job?.execution &&
      record.job?.document
        ? record.job
        : null;
    return {
      status:
        record.dispatchIntent && !record.resultBody
          ? 'REVIEW_REQUIRED'
          : record.status,
      message:
        record.dispatchIntent && !record.resultBody
          ? 'El envío pudo haber comenzado. Comprueba papel y cola; no se repetirá automáticamente.'
          : record.message || '',
      reportPending: !!record.resultBody && !record.resultAcknowledged,
      requiresReview:
        !!record.lockReleaseFailed ||
        record.status === 'OUTCOME_UNKNOWN' ||
        (!!record.dispatchIntent && !record.resultBody),
      job: job
        ? {
            jobId: job.jobId,
            destination:
              record.destinationLabel ||
              (job.destination.kind === 'CUSTOMER_DOCUMENTS'
                ? 'Caja / documentos'
                : 'Área de preparación'),
            sourceType: job.source.type,
            queueName: job.execution.localQueueName,
            pdfWidth: job.document.pdfPageWidthMm,
            pages: record.pages,
            state: job.state,
            originalJobId: job.originalJobId,
            expiresAt: record.lease?.expiresAt,
          }
        : undefined,
    };
  }
  function validateJob(job, state, context) {
    if (
      !job ||
      job.contractVersion !== 1 ||
      !uuid.test(job.jobId) ||
      job.agentId !== state.agentId ||
      job.businessId !== state.businessId ||
      job.locationId !== state.locationId ||
      !uuid.test(job.printerId)
    )
      throw new Error(
        'El trabajo no corresponde al equipo y sede autorizados.',
      );
    const d = job.destination;
    if (
      !d ||
      !context.destinations.some(
        (x) =>
          x.kind === d.kind &&
          (d.kind === 'CUSTOMER_DOCUMENTS' ||
            x.preparationAreaId === d.preparationAreaId),
      )
    )
      throw new Error('El destino no está autorizado.');
    const p = context.printers.find(
      (p) => (p.id ?? p.printerId) === job.printerId,
    );
    const e = job.execution;
    const doc = job.document;
    if (
      !p ||
      !p.isActive ||
      !e ||
      e.copies !== 1 ||
      e.localQueueName !== p.localQueueName ||
      e.profileId !== p.profile?.profileId ||
      e.physicalPaperWidthMm !== p.profile?.physicalPaperWidthMm ||
      e.printableWidthMm !== p.profile?.printableWidthMm ||
      e.dpi !== p.profile?.dpi
    )
      throw new Error(
        'La configuración del trabajo no coincide con la impresora registrada.',
      );
    if (
      !doc ||
      doc.mediaType !== 'application/pdf' ||
      !Number.isInteger(doc.byteLength) ||
      doc.byteLength < 1 ||
      doc.byteLength > maxPdfBytes ||
      !/^[a-f0-9]{64}$/.test(doc.sha256) ||
      ![58, 72, 80].includes(doc.pdfPageWidthMm) ||
      !p.profile.acceptedPdfWidthsMm?.includes(doc.pdfPageWidthMm) ||
      doc.downloadPath !== `/api/print-agent/jobs/${job.jobId}/document`
    )
      throw new Error(
        'El formato PDF no es compatible con la impresora o el manifiesto es inválido.',
      );
    if (
      !job.source ||
      ![
        'PREBILL',
        'SALE_RECEIPT',
        'ADVANCE_PAYMENT_RECEIPT',
        'KITCHEN_TICKET_PRINT',
      ].includes(job.source.type)
    )
      throw new Error('Tipo de documento no reconocido.');
  }
  async function session() {
    const state = await getSession();
    if (!state || state.status !== 'PAIRED')
      throw new Error('Conecta primero este equipo con Sazora.');
    if (!secureStorage.isEncryptionAvailable())
      throw new Error('El almacenamiento seguro no está disponible.');
    return state;
  }
  function outcomeBody(outcome) {
    return {
      outcome,
      auxiliary: {
        status:
          outcome === 'EXECUTION_FINISHED'
            ? 'COMPLETED'
            : outcome === 'FAILED_BEFORE_SEND'
              ? 'NOT_STARTED'
              : 'UNKNOWN',
        exitCode: outcome === 'EXECUTION_FINISHED' ? 0 : null,
      },
      spooler: { status: 'NOT_OBSERVED', jobId: null },
      physical: { status: 'UNVERIFIED' },
      error:
        outcome === 'EXECUTION_FINISHED'
          ? null
          : {
              code:
                outcome === 'FAILED_BEFORE_SEND'
                  ? 'LOCAL_PREPARATION_FAILED'
                  : 'DISPATCH_UNCERTAIN',
              message:
                outcome === 'FAILED_BEFORE_SEND'
                  ? 'No fue posible preparar el envío'
                  : 'Se requiere verificar papel y cola',
            },
      reportedAt: new Date().toISOString(),
    };
  }
  async function report(record, state) {
    if (!record.resultBody && record.dispatchIntent) {
      record.resultBody = outcomeBody('OUTCOME_UNKNOWN');
      record.status = 'OUTCOME_UNKNOWN';
      record.message =
        'Resultado incierto. Comprueba papel y cola; la impresora permanece bloqueada.';
      if (record.lockReleaseFailed)
        record.message += ' El bloqueo local requiere revisión.';
      await write(activeFile, record);
    }
    if (!record.resultBody || record.resultAcknowledged) return view(record);
    try {
      if (record.resultBody.outcome === 'OUTCOME_UNKNOWN') {
        const current = await request(
          state,
          `/api/print-agent/jobs/${record.job.jobId}`,
        );
        if (
          current.job?.jobId !== record.job.jobId ||
          current.job?.agentId !== state.agentId
        )
          throw new Error('No se pudo conciliar el envío.');
      }
      const result = await request(
        state,
        `/api/print-agent/jobs/${record.job.jobId}/attempts/${record.lease.attemptId}/result`,
        record.resultBody,
        true,
        'PUT',
      );
      if (
        result.job?.jobId !== record.job.jobId ||
        result.job?.agentId !== state.agentId ||
        result.job?.businessId !== state.businessId ||
        result.job?.locationId !== state.locationId
      )
        throw new Error('Respuesta de reporte inválida');
      record.resultAcknowledged = true;
      record.job.state = result.job.state;
      record.message =
        record.resultBody.outcome === 'EXECUTION_FINISHED'
          ? 'El auxiliar terminó y Sazora recibió el resultado. Comprueba el papel.'
          : record.resultBody.outcome === 'FAILED_BEFORE_SEND'
            ? 'El envío se detuvo antes de pedir autorización. No se imprimió.'
            : 'Sazora recibió el resultado incierto. Comprueba papel y cola; no se repetirá la impresión.';
      if (record.lockReleaseFailed)
        record.message += ' El bloqueo local requiere revisión.';
      await write(activeFile, record);
    } catch {
      record.message =
        'Resultado guardado en este equipo, pendiente de comunicar a Sazora. Comprobar estado repetirá solo el reporte, nunca la impresión.';
      await write(activeFile, record);
    }
    return view(record);
  }
  return {
    inspect: async (jobId) => {
      if (typeof jobId !== 'string' || !uuid.test(jobId))
        throw new Error('Introduce un identificador de trabajo válido.');
      const state = await session();
      const data = await request(state, `/api/print-agent/jobs/${jobId}`);
      const job = data.job;
      if (
        job?.jobId !== jobId ||
        job?.agentId !== state.agentId ||
        job?.businessId !== state.businessId ||
        job?.locationId !== state.locationId
      )
        throw new Error(
          'El trabajo no corresponde al equipo y sede autorizados.',
        );
      const local = await read();
      const own =
        local?.job?.jobId === jobId && local?.agentId === state.agentId
          ? local
          : null;
      const attempt = Array.isArray(data.attempts)
        ? data.attempts.find((a) => a.attemptId === job.activeAttemptId)
        : null;
      return {
        jobId,
        state: job.state,
        localStatus: own?.status || null,
        hasLocalIntent: !!own?.dispatchIntent,
        activeAttemptId: job.activeAttemptId,
        auxiliaryStatus: attempt?.result?.auxiliary?.status || null,
        spoolerStatus: attempt?.result?.spooler?.status || null,
        physicalStatus: attempt?.result?.physical?.status || null,
        requiresReview:
          ['DISPATCH_AUTHORIZED', 'OUTCOME_UNKNOWN'].includes(job.state) ||
          !!own?.dispatchIntent,
        queueName: job.execution?.localQueueName,
        pdfWidth: job.document?.pdfPageWidthMm,
        byteLength: job.document?.byteLength,
        sha256: job.document?.sha256,
      };
    },
    execute: async (confirm) => {
      const state = await session();
      const record = await read();
      if (
        !record?.job ||
        record.agentId !== state.agentId ||
        !uuid.test(record.lease?.attemptId)
      )
        throw new Error('Primero recibe un documento válido.');
      if (record.dispatchIntent || record.resultBody)
        return report(record, state);
      if (record.status !== 'PREPARED')
        throw new Error(
          'El documento todavía no está preparado para imprimir.',
        );
      if (!(await confirm(view(record))))
        return {
          ...view(record),
          message:
            'Cancelado. No se solicitó autorización ni se envió el documento.',
        };
      try {
        await readFile(
          path.join(
            root,
            `${record.job.jobId}-${record.lease.attemptId}.dispatch`,
          ),
        );
        record.dispatchIntent = { recovered: true };
        return report(record, state);
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
      let lock;
      try {
        await request(state, '/api/print-agent/heartbeat', {});
        const current = await request(
          state,
          `/api/print-agent/jobs/${record.job.jobId}`,
        );
        if (
          current.job?.state !== 'RESERVED' ||
          current.job?.activeAttemptId !== record.lease.attemptId
        )
          throw new Error('La reserva ya no está disponible.');
        const context = await request(state, '/api/print-agent/context');
        validateJob(current.job, state, context);
        if (
          JSON.stringify(current.job.document) !==
            JSON.stringify(record.job.document) ||
          JSON.stringify(current.job.execution) !==
            JSON.stringify(record.job.execution)
        )
          throw new Error('La configuración del documento cambió.');
        if (
          !(await getPrinters()).some(
            (p) => p.name === record.job.execution.localQueueName,
          )
        )
          throw new Error('La cola asignada ya no está instalada.');
        const file = path.join(root, `${record.job.jobId}.pdf`);
        const handle = await open(file, 'r');
        let bytes;
        try {
          const stat = await handle.stat();
          if (
            stat.size !== record.job.document.byteLength ||
            stat.size > maxPdfBytes
          )
            throw new Error('Archivo no disponible');
          bytes = await handle.readFile();
        } finally {
          await handle.close();
        }
        if (
          createHash('sha256').update(bytes).digest('hex') !==
          record.job.document.sha256
        )
          throw new Error('El archivo guardado cambió.');
        const pdf = await PDFDocument.load(bytes);
        if (
          pdf.getPageCount() !== record.pages ||
          pdf
            .getPages()
            .some(
              (p) =>
                p.getRotation().angle !== 0 ||
                Math.abs(
                  (p.getWidth() * 25.4) / 72 -
                    record.job.document.pdfPageWidthMm,
                ) > 0.5,
            )
        )
          throw new Error(
            'El PDF guardado no coincide con el documento verificado.',
          );
        lock = await acquirePrinterLock(record.job.execution.localQueueName);
        const token = secureStorage.decryptString(
          Buffer.from(record.encryptedLeaseToken, 'base64'),
        );
        if (!/^[A-Za-z0-9_-]{43}$/.test(token))
          throw new Error('Reserva local inválida.');
        await request(
          state,
          `/api/print-agent/jobs/${record.job.jobId}/renew`,
          { attemptId: record.lease.attemptId, leaseToken: token },
        );
        const marker = path.join(
          root,
          `${record.job.jobId}-${record.lease.attemptId}.dispatch`,
        );
        let markerHandle;
        try {
          markerHandle = await open(marker, 'wx', 0o600);
        } catch (error) {
          if (error.code === 'EEXIST') {
            record.dispatchIntent = { recovered: true };
            throw new Error('Ya existe una intención de envío.');
          }
          throw error;
        }
        // El marcador exclusivo se considera intención incluso si falla la escritura posterior.
        record.dispatchIntent = {
          requestedAt: new Date().toISOString(),
          attemptId: record.lease.attemptId,
        };
        try {
          await markerHandle.writeFile(JSON.stringify(record.dispatchIntent));
          await markerHandle.sync();
        } finally {
          await markerHandle.close();
        }
        record.status = 'DISPATCH_REQUESTED';
        await write(activeFile, record);
        const authorization = await request(
          state,
          `/api/print-agent/jobs/${record.job.jobId}/attempts/${record.lease.attemptId}/start`,
          { leaseToken: token },
        );
        if (
          authorization.replayed !== false ||
          authorization.jobState !== 'DISPATCH_AUTHORIZED' ||
          authorization.attemptId !== record.lease.attemptId ||
          !Number.isFinite(Date.parse(authorization.dispatchAuthorizedAt))
        )
          throw new Error('No se recibió una primera autorización inequívoca.');
        record.authorizedAt = authorization.dispatchAuthorizedAt;
        record.launchIntentAt = new Date().toISOString();
        await write(activeFile, record);
        let renewing = null;
        let renewalFailed = false;
        const timer = setInterval(() => {
          if (!renewing && !renewalFailed)
            renewing = request(
              state,
              `/api/print-agent/jobs/${record.job.jobId}/renew`,
              { attemptId: record.lease.attemptId, leaseToken: token },
            )
              .catch(() => {
                renewalFailed = true;
              })
              .finally(() => {
                renewing = null;
              });
        }, 30000);
        let result;
        try {
          result = await printPdf({
            printerId: record.job.printerId,
            windowsQueueName: record.job.execution.localQueueName,
            filePath: file,
          });
        } finally {
          clearInterval(timer);
          if (renewing) await renewing;
        }
        record.resultBody = outcomeBody(
          result?.status === 'AUXILIARY_COMPLETED' && !renewalFailed
            ? 'EXECUTION_FINISHED'
            : 'OUTCOME_UNKNOWN',
        );
      } catch (error) {
        record.resultBody = outcomeBody(
          record.dispatchIntent ? 'OUTCOME_UNKNOWN' : 'FAILED_BEFORE_SEND',
        );
        record.message = record.dispatchIntent
          ? 'El documento pudo haberse impreso. Revisa papel y cola.'
          : 'La preparación del envío falló antes de autorizar. Comprueba la reserva y la impresora.';
      }
      record.status = record.resultBody.outcome;
      // Debe persistir antes de liberar bloqueo o reportar; si falla, queda bloqueado.
      await write(activeFile, record);
      if (lock && record.resultBody.outcome !== 'OUTCOME_UNKNOWN') {
        try {
          await lock.release();
          record.lockReleased = true;
          await write(activeFile, record);
        } catch {
          record.lockReleaseFailed = true;
          record.message =
            'Resultado guardado. El bloqueo local requiere revisión; no se eliminó automáticamente.';
          await write(activeFile, record);
        }
      }
      return report(record, state);
    },
    read: async () => {
      const state = await session();
      const record = await read();
      if (record && record.agentId !== state.agentId)
        throw new Error(
          'La recepción guardada pertenece a otro emparejamiento. Requiere revisión.',
        );
      return view(record);
    },
    receive: async () => {
      const state = await session();
      let record = await read();
      if (record && record.agentId !== state.agentId)
        throw new Error(
          'Hay una recepción de otro emparejamiento. Requiere revisión.',
        );
      if (
        (record?.dispatchIntent || record?.resultBody) &&
        record.status !== 'TERMINAL'
      ) {
        if (!record.resultAcknowledged) return report(record, state);
        if (record.resultBody?.outcome === 'OUTCOME_UNKNOWN') {
          const current = await request(
            state,
            `/api/print-agent/jobs/${record.job.jobId}`,
          );
          if (
            current.job?.jobId !== record.job.jobId ||
            current.job?.agentId !== state.agentId ||
            current.job?.businessId !== state.businessId ||
            current.job?.locationId !== state.locationId
          )
            throw new Error('No se pudo conciliar el trabajo.');
          if (
            ['PHYSICALLY_CONFIRMED', 'CANCELLED'].includes(current.job?.state)
          ) {
            record.status = 'TERMINAL';
            record.job.state = current.job.state;
            record.message =
              'Trabajo resuelto en Sazora. Si quedó un bloqueo local, requiere revisión antes de reutilizar esa impresora.';
            await write(activeFile, record);
            return view(record);
          }
          return view(record);
        }
        if (!['TERMINAL'].includes(record.status)) {
          record.status = 'TERMINAL';
          await write(activeFile, record);
          return view(record);
        }
      }
      if (record?.job && !['EXPIRED', 'TERMINAL'].includes(record.status)) {
        await request(state, '/api/print-agent/heartbeat', {});
        const remote = await request(
          state,
          `/api/print-agent/jobs/${record.job.jobId}`,
        );
        if (
          !remote.job ||
          remote.job.jobId !== record.job.jobId ||
          remote.job.agentId !== state.agentId ||
          remote.job.businessId !== state.businessId ||
          remote.job.locationId !== state.locationId
        )
          throw new Error('No se pudo conciliar el trabajo guardado.');
        record.job.state = remote.job.state;
        if (
          remote.job.state === 'QUEUED' ||
          (remote.job.state === 'RESERVED' &&
            remote.job.activeAttemptId !== record.lease?.attemptId)
        )
          record.status = 'EXPIRED';
        else if (
          [
            'CANCELLED',
            'PHYSICALLY_CONFIRMED',
            'FAILED_BEFORE_SEND',
            'EXECUTION_FINISHED',
          ].includes(remote.job.state)
        )
          record.status = 'TERMINAL';
        else if (remote.job.state !== 'RESERVED')
          record.status = 'REVIEW_REQUIRED';
        if (
          ['EXPIRED', 'TERMINAL', 'REVIEW_REQUIRED'].includes(record.status)
        ) {
          record.message =
            record.status === 'EXPIRED'
              ? 'La reserva terminó. No se imprimió desde esta recepción. Puedes buscar otro documento.'
              : 'Trabajo actualizado. No se autorizará ni repetirá ninguna impresión desde esta bandeja.';
          await write(activeFile, record);
          return view(record);
        }
        if (record.status === 'PREPARED') {
          record.message =
            'Documento verificado y recibido por Sazora. Todavía no se ha impreso.';
          await write(activeFile, record);
          return view(record);
        }
      }
      if (!record || ['EMPTY', 'EXPIRED', 'TERMINAL'].includes(record.status)) {
        if (record?.job)
          await write(path.join(root, `${record.claimRequestId}.json`), record);
        record = {
          schemaVersion: 1,
          agentId: state.agentId,
          claimRequestId: randomUUID(),
          encryptedLeaseToken: secureStorage
            .encryptString(randomBytes(32).toString('base64url'))
            .toString('base64'),
          status: 'CLAIM_PENDING',
          createdAt: new Date().toISOString(),
        };
        await write(activeFile, record);
      }
      if (record.status === 'REVIEW_REQUIRED') return view(record);
      const token = secureStorage.decryptString(
        Buffer.from(record.encryptedLeaseToken, 'base64'),
      );
      if (!/^[A-Za-z0-9_-]{43}$/.test(token))
        throw new Error('La reserva local es inválida. No se solicitará otra.');
      if (!record.job) {
        const claim = await request(state, '/api/print-agent/jobs/claim', {
          claimRequestId: record.claimRequestId,
          leaseToken: token,
        });
        if (claim.job === null && claim.lease === null) {
          record.status = 'EMPTY';
          record.message = 'No hay documentos pendientes para este equipo.';
          await write(activeFile, record);
          return view(record);
        }
        if (
          !claim.job ||
          !uuid.test(claim.job.jobId) ||
          !claim.lease ||
          !uuid.test(claim.lease.attemptId) ||
          !Number.isFinite(Date.parse(claim.lease.expiresAt))
        )
          throw new Error(
            'Reserva no reconocida. Se conserva la solicitud para revisión.',
          );
        record.job = claim.job;
        record.lease = claim.lease;
        record.status = 'RESERVED';
        await write(activeFile, record);
      }
      try {
        const context = await request(state, '/api/print-agent/context');
        if (
          context.contractVersion !== 1 ||
          !Array.isArray(context.destinations) ||
          !Array.isArray(context.printers)
        )
          throw new Error('Contexto remoto inválido.');
        validateJob(record.job, state, context);
        record.destinationLabel =
          record.job.destination.kind === 'CUSTOMER_DOCUMENTS'
            ? 'Caja / documentos'
            : context.destinations.find(
                (d) =>
                  d.kind === record.job.destination.kind &&
                  d.preparationAreaId ===
                    record.job.destination.preparationAreaId,
              )?.name || 'Área de preparación';
        if (
          record.job.state !== 'RESERVED' ||
          record.job.activeAttemptId !== record.lease.attemptId
        )
          throw new Error(
            'El trabajo ya no tiene la reserva esperada. Requiere revisión.',
          );
        if (
          !(await getPrinters()).some(
            (p) => p.name === record.job.execution.localQueueName,
          )
        )
          throw new Error('La impresora asignada no aparece en Windows.');
        const renewed = await request(
          state,
          `/api/print-agent/jobs/${record.job.jobId}/renew`,
          { attemptId: record.lease.attemptId, leaseToken: token },
        );
        if (
          renewed.attemptId !== record.lease.attemptId ||
          !Number.isFinite(Date.parse(renewed.expiresAt))
        )
          throw new Error('No se pudo comprobar la renovación de la reserva.');
        record.lease.expiresAt = renewed.expiresAt;
        const doc = record.job.document;
        const bytes = await download(
          state,
          doc.downloadPath,
          maxPdfBytes,
          doc.sha256,
        );
        if (
          bytes.length !== doc.byteLength ||
          createHash('sha256').update(bytes).digest('hex') !== doc.sha256
        )
          throw new Error(
            'El archivo no coincide con el documento solicitado.',
          );
        const pdf = await PDFDocument.load(bytes);
        if (pdf.getPageCount() < 1 || pdf.getPageCount() > 100)
          throw new Error('Número de páginas no compatible.');
        for (const page of pdf.getPages())
          if (
            page.getRotation().angle !== 0 ||
            Math.abs((page.getWidth() * 25.4) / 72 - doc.pdfPageWidthMm) > 0.5
          )
            throw new Error(
              'Las medidas o rotación del PDF no coinciden con el manifiesto.',
            );
        const file = path.join(root, `${record.job.jobId}.pdf`);
        await write(file, bytes);
        if (
          createHash('sha256')
            .update(await readFile(file))
            .digest('hex') !== doc.sha256
        )
          throw new Error('No se pudo verificar el archivo guardado.');
        record.pages = pdf.getPageCount();
        record.receiptBody ||= {
          attemptId: record.lease.attemptId,
          leaseToken: token,
          sha256: doc.sha256,
          persistedAt: new Date().toISOString(),
        };
        // El secreto solo se persiste cifrado: se reconstruye al llamar receipt.
        const persisted = {
          ...record,
          receiptBody: { ...record.receiptBody, leaseToken: undefined },
        };
        await write(activeFile, persisted);
        await request(
          state,
          `/api/print-agent/jobs/${record.job.jobId}/receipt`,
          { ...record.receiptBody, leaseToken: token },
          true,
          'PUT',
        );
        record = persisted;
        record.status = 'PREPARED';
        record.message =
          'Documento recibido y verificado. Todavía no se ha impreso.';
        await write(activeFile, record);
      } catch (error) {
        delete record.receiptBody?.leaseToken;
        record.status = 'PREPARATION_FAILED';
        record.message = error.message;
        await write(activeFile, record);
      }
      return view(record);
    },
  };
}
module.exports = { createRemoteInbox };
