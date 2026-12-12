const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  createAutomaticPrinting,
} = require('../src/desktop/main/automatic-printing.cjs');
function harness(cycle) {
  const tasks = [];
  const automatic = createAutomaticPrinting({
    cycle,
    random: () => 0.5,
    schedule: (fn, delay) => {
      const item = { fn, delay, cancelled: false };
      tasks.push(item);
      return item;
    },
    cancel: (item) => {
      item.cancelled = true;
    },
  });
  return {
    automatic,
    tasks,
    next: async () => {
      const task = tasks.shift();
      assert.ok(task);
      if (!task.cancelled) await task.fn();
      return task;
    },
  };
}
test('automático consulta sin solaparse, procesa sucesivos trabajos y se detiene explícitamente', async () => {
  let calls = 0;
  const h = harness(async (allow) => {
    assert.equal(allow(), true);
    calls++;
    return {
      status: calls === 1 ? 'EMPTY' : 'EXECUTION_FINISHED',
      reportPending: false,
    };
  });
  assert.equal(h.automatic.status().enabled, false);
  assert.equal(calls, 0);
  h.automatic.start();
  h.automatic.start();
  assert.equal(h.tasks.length, 1);
  await h.next();
  assert.equal(calls, 1);
  assert.equal(h.tasks[0].delay, 1125);
  await h.next();
  assert.equal(calls, 2);
  assert.equal(h.tasks[0].delay, 0);
  assert.equal(h.automatic.status().phase, 'WAITING');
  h.automatic.stop();
  await h.next();
  assert.equal(calls, 2);
  assert.equal(h.tasks.length, 0);
});
test('detener durante recepción retira el permiso de iniciar un envío y espera al ciclo actual', async () => {
  let unblock;
  let canSend;
  const h = harness(async (allow) => {
    await new Promise((resolve) => {
      unblock = resolve;
    });
    canSend = allow();
    return { status: 'PREPARED' };
  });
  h.automatic.start();
  const running = h.next();
  await Promise.resolve();
  assert.equal(h.automatic.status().inFlight, true);
  h.automatic.stop();
  assert.equal(h.automatic.status().phase, 'STOPPING');
  assert.throws(() => h.automatic.start(), /Espera/);
  unblock();
  await running;
  assert.equal(canSend, false);
  assert.equal(h.automatic.status().phase, 'STOPPED');
  assert.equal(h.tasks.length, 0);
});
test('red caída usa espera creciente; un resultado incierto o error de credencial detiene el modo', async () => {
  let calls = 0;
  const h = harness(async () => {
    calls++;
    if (calls <= 2)
      throw Object.assign(new Error('offline'), { transient: true });
    return {
      status: 'OUTCOME_UNKNOWN',
      message: 'Revisar papel',
      requiresReview: true,
    };
  });
  h.automatic.start();
  await h.next();
  assert.equal(h.tasks[0].delay, 6500);
  assert.equal(h.automatic.status().phase, 'RECONNECTING');
  await h.next();
  assert.equal(h.tasks[0].delay, 12500);
  await h.next();
  assert.equal(h.automatic.status().enabled, false);
  assert.equal(h.automatic.status().phase, 'ATTENTION');
  assert.equal(h.tasks.length, 0);
  const revoked = harness(async () => {
    throw Object.assign(new Error('Credencial revocada'), {
      code: 'PRINT_AGENT_CREDENTIAL_INVALID',
    });
  });
  revoked.automatic.start();
  await revoked.next();
  assert.equal(revoked.automatic.status().phase, 'ATTENTION');
  assert.equal(revoked.tasks.length, 0);
});
test('un reporte pendiente se conserva; reiniciar el controlador no activa impresión', async () => {
  const h = harness(async () => ({
    status: 'EXECUTION_FINISHED',
    reportPending: true,
  }));
  h.automatic.start();
  await h.next();
  assert.match(h.automatic.status().message, /sin volver a imprimir/);
  assert.equal(h.tasks[0].delay, 3500);
  h.automatic.stop();
  const restarted = harness(async () => {
    throw new Error('No debe llamarse');
  });
  assert.equal(restarted.automatic.status().enabled, false);
  assert.equal(restarted.tasks.length, 0);
});
