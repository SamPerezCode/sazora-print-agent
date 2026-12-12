import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, relative } from 'node:path';

test('observaciones manuales independientes, exclusivas y persistentes sin impresión', async () => {
  const originalDirectory = process.cwd();
  const directory = await mkdtemp(join(tmpdir(), 'sazora-manual-test-'));
  try {
    process.chdir(directory);
    await mkdir('data/printer-locks', { recursive: true });
    await writeFile('data/printer-locks/sentinel.lock', 'No liberar');
    await writeFile('data/local-config.json', 'Configuración intacta');
    const { createAttempt, recordAttemptEvent } = await import('../src/infrastructure/storage/attempt-store.js');
    const { saveManualVerification, readManualVerification } = await import('../src/infrastructure/storage/manual-verification-store.js');
    const { listAttemptHistory } = await import('../src/infrastructure/storage/attempt-history.js');
    async function fixture(started = true, result = true) {
      const id = randomUUID();
      await createAttempt({ schemaVersion: 1, attemptId: id, createdAt: new Date().toISOString(), mode: 'LOCAL_PILOT', destination: { kind: 'PREPARATION_AREA', preparationAreaId: '1' }, destinationName: 'Barra prueba', printer: { id: 'test', windowsQueueName: 'NO-PRINT', profileId: 'test' }, document: { fileName: 'test.pdf', sha256: 'a'.repeat(64) } });
      if (started) await recordAttemptEvent(id, { type: 'SEND_STARTED', occurredAt: new Date().toISOString() });
      if (started && result) await recordAttemptEvent(id, { type: 'AUXILIARY_COMPLETED', occurredAt: new Date().toISOString() });
      return id;
    }
    const id = await fixture();
    const files = ['attempt.json', 'send-started.json', 'result.json'];
    const originalFiles = await Promise.all(files.map((file) => readFile(`data/attempts/${id}/${file}`, 'utf8')));
    assert.equal(await readManualVerification(id), undefined);
    const request = { attemptId: id, observation: 'CONFIRMED_OK', note: ' Salió completo ' };
    const [a, b] = await Promise.all([saveManualVerification(request), saveManualVerification(request)]);
    assert.deepEqual(a, b, 'reenvío idempotente y concurrencia conservan la primera fecha');
    assert.equal(a.note, 'Salió completo');
    assert.deepEqual(await readManualVerification(id), a);
    await assert.rejects(() => saveManualVerification({ ...request, observation: 'NOT_CONFIRMED' }), /no se sobrescribirá/i);
    assert.deepEqual(await Promise.all(files.map((file) => readFile(`data/attempts/${id}/${file}`, 'utf8'))), originalFiles);
    let row = (await listAttemptHistory()).find((item) => item.attemptId === id)!;
    assert.equal(row.status, 'AUXILIARY_COMPLETED');
    assert.equal(row.manualVerification!.observation, 'CONFIRMED_OK');
    const notStarted = await fixture(false);
    await assert.rejects(() => saveManualVerification({ ...request, attemptId: notStarted }), /no tiene inicio/);
    await assert.rejects(() => saveManualVerification({ ...request, attemptId: '../outside' }), /Identificador/);
    await assert.rejects(() => saveManualVerification({ ...request, observation: 'AUTO_DEVICE_CONFIRMED' }), /Selecciona/);
    await assert.rejects(() => saveManualVerification({ ...request, note: 'x'.repeat(501) }), /500/);
    await assert.rejects(() => saveManualVerification({ ...request, attemptId: randomUUID() }));
    const uncertain = await fixture(true, false);
    await saveManualVerification({ attemptId: uncertain, observation: 'NOT_CONFIRMED', note: '' });
    row = (await listAttemptHistory()).find((item) => item.attemptId === uncertain)!;
    assert.equal(row.status, 'INICIO_SIN_RESULTADO_REVISAR');
    assert.equal(row.manualVerification!.observation, 'NOT_CONFIRMED');
    const issues = await fixture();
    await saveManualVerification({ attemptId: issues, observation: 'PRINTED_WITH_ISSUES', note: 'Texto recortado' });
    const contested = await fixture();
    const concurrent = await Promise.allSettled([
      saveManualVerification({ ...request, attemptId: contested }),
      saveManualVerification({ ...request, attemptId: contested, observation: 'PRINTED_WITH_ISSUES' }),
    ]);
    assert.equal(concurrent.filter((item) => item.status === 'fulfilled').length, 1);
    assert.equal(concurrent.filter((item) => item.status === 'rejected').length, 1);
    await writeFile(`data/attempts/${id}/manual-verification.json`, '{corrupt');
    row = (await listAttemptHistory()).find((item) => item.attemptId === id)!;
    assert.equal(row.status, 'AUXILIARY_COMPLETED', 'daño de observación no oculta evidencia técnica');
    assert.ok(row.manualVerificationIssue);
    await assert.rejects(() => saveManualVerification(request));
    assert.equal(await readFile('data/printer-locks/sentinel.lock', 'utf8'), 'No liberar');
    assert.equal(await readFile('data/local-config.json', 'utf8'), 'Configuración intacta');
    assert.equal((await readdir(`data/attempts/${issues}`)).filter((name) => name.endsWith('.tmp')).length, 0);
  } finally {
    process.chdir(originalDirectory);
    const target = resolve(directory); const withinTemp = relative(resolve(tmpdir()), target);
    if (!withinTemp || withinTemp.startsWith('..') || !target.includes('sazora-manual-test-')) throw new Error('Ruta de limpieza inválida.');
    await rm(target, { recursive: true, force: true });
  }
});
