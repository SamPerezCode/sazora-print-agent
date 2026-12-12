function createAutomaticPrinting({
  cycle,
  schedule = setTimeout,
  cancel = clearTimeout,
  random = Math.random,
}) {
  let enabled = false;
  let inFlight = false;
  let timer;
  let generation = 0;
  let failures = 0;
  let phase = 'STOPPED';
  let message = 'Impresión automática detenida.';
  let lastCheckAt = null;
  let latest = null;
  function status() {
    return { enabled, inFlight, phase, message, lastCheckAt, inbox: latest };
  }
  function stop() {
    enabled = false;
    generation++;
    if (timer) cancel(timer);
    timer = null;
    phase = inFlight ? 'STOPPING' : 'STOPPED';
    message = inFlight
      ? 'Deteniendo. El envío que ya comenzó debe terminar; no se tomarán documentos nuevos.'
      : 'Impresión automática detenida.';
    return status();
  }
  function enqueue(delay) {
    timer = schedule(() => {
      timer = null;
      return tick();
    }, delay);
  }
  async function tick() {
    if (!enabled || inFlight) return;
    inFlight = true;
    const current = generation;
    let nextDelay = 1000 + Math.floor(random() * 250);
    phase = 'PROCESSING';
    message = 'Consultando y procesando documentos de Sazora…';
    try {
      const result = await cycle(() => enabled && generation === current);
      if (result) {
        latest = result;
        lastCheckAt = new Date().toISOString();
      }
      failures = 0;
      if (result?.reportPending) {
        nextDelay = 3000 + Math.floor(random() * 1000);
      } else if (
        ['EXECUTION_FINISHED', 'TERMINAL', 'EXPIRED'].includes(result?.status)
      ) {
        nextDelay = 0;
      }
      if (enabled && generation === current) {
        if (
          result?.requiresReview ||
          [
            'OUTCOME_UNKNOWN',
            'REVIEW_REQUIRED',
            'PREPARATION_FAILED',
            'FAILED_BEFORE_SEND',
          ].includes(result?.status)
        ) {
          enabled = false;
          generation++;
          phase = 'ATTENTION';
          message =
            result.message ||
            'Un documento requiere revisión. No se repetirá automáticamente.';
        } else {
          phase = 'WAITING';
          message = result?.reportPending
            ? 'Resultado guardado. Se intentará comunicarlo sin volver a imprimir.'
            : 'Activo. Esperando documentos de esta sede.';
        }
      }
    } catch (error) {
      failures++;
      if (enabled && generation === current) {
        if (error?.transient || error?.code === 'REMOTE_BUSY') {
          nextDelay =
            Math.min(30000, 3000 * 2 ** Math.min(failures, 4)) +
            Math.floor(random() * 1000);
          phase = 'RECONNECTING';
          message =
            'Sin respuesta por el momento. Se volverá a consultar conservando los registros del envío.';
        } else {
          enabled = false;
          generation++;
          phase = 'ATTENTION';
          message =
            error?.message ||
            'Revisa la conexión y el documento antes de continuar.';
        }
      }
    } finally {
      inFlight = false;
      if (!enabled && phase === 'STOPPING') {
        phase = 'STOPPED';
        message = 'Impresión automática detenida.';
      }
      if (enabled) enqueue(nextDelay);
    }
  }
  function start() {
    if (enabled) return status();
    if (inFlight)
      throw new Error('Espera a que termine la operación anterior.');
    enabled = true;
    generation++;
    failures = 0;
    phase = 'WAITING';
    message = 'Activo. Esperando documentos de esta sede.';
    enqueue(0);
    return status();
  }
  return { start, stop, status };
}
module.exports = { createAutomaticPrinting };
