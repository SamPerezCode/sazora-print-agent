import { useState } from 'react';

import type { AttemptHistoryRow } from '../../../../infrastructure/storage/attempt-history.js';
import { observationLabels, type ManualObservation } from '../../../../core/jobs/manual-verification.types.js';

const statusLabels: Record<AttemptHistoryRow['status'], string> = {
  SIN_MARCA_DE_ENVIO: 'Sin marca de envío',
  INICIO_SIN_RESULTADO_REVISAR: 'Inicio sin resultado · revisar',
  AUXILIARY_COMPLETED: 'Auxiliar finalizado',
  OUTCOME_UNKNOWN: 'Resultado incierto · revisar',
  FAILED_BEFORE_SEND: 'Fallo antes del envío',
  REGISTRO_INVALIDO_REVISAR: 'Registro incompleto o inválido · revisar',
};

export function AttemptHistoryPanel() {
  const [attempts, setAttempts] = useState<AttemptHistoryRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<AttemptHistoryRow | null>(null);
  const [observation, setObservation] = useState<ManualObservation | ''>('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  async function saveObservation(event: React.FormEvent) {
    event.preventDefault();
    if (!editing || !observation || saving || loading) return;
    setSaving(true); setError(null); setMessage('');
    try {
      if (!window.sazoraAgent) throw new Error('Abre la aplicación desde Electron.');
      const response = await window.sazoraAgent.saveManualVerification({ attemptId: editing.attemptId, observation, note });
      if (!response.ok) throw new Error(response.error);
      if ('cancelled' in response) { setMessage('Cancelado. No se guardó una observación.'); return; }
      setAttempts((current) => current.map((attempt) => attempt.attemptId === response.verification.attemptId ? { ...attempt, manualVerification: response.verification } : attempt));
      setEditing(null); setMessage('Verificación manual guardada. El resultado del auxiliar permanece intacto. No se imprimió ni se liberaron bloqueos.');
    } catch (caught) {
      setEditing(null);
      setError(`${caught instanceof Error ? caught.message : String(caught)} Actualiza el historial para comprobar el registro.`);
    } finally { setSaving(false); }
  }

  async function refresh(): Promise<void> {
    if (loading || saving) {
      return;
    }

    setLoading(true);
    setLoaded(false);
    setError(null);
    setAttempts([]);
    setEditing(null); setMessage('');

    try {
      const api = window.sazoraAgent;

      if (!api) {
        throw new Error('Abre la aplicación desde Electron.');
      }

      const response = await api.listAttempts();

      if (!response.ok) {
        throw new Error(response.error);
      }

      setAttempts(response.attempts);
      setLoaded(true);
    } catch (caught: unknown) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'No se pudo consultar el historial.',
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="mt-5 rounded-xl border bg-card p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold">Actividad local</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Intentos guardados en este equipo.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void refresh()}
          disabled={loading || saving}
          className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {loading ? 'Consultando...' : 'Consultar historial'}
        </button>
      </div>

      <div className="mt-5" aria-live="polite" aria-busy={loading}>
        {message && <p role="status" className="mb-4 rounded-lg bg-muted p-3 text-sm">{message}</p>}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        {loaded && attempts.length === 0 && <p>No hay intentos registrados.</p>}

        {attempts.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b">
                  <th className="p-3">Fecha / intento</th>
                  <th className="p-3">Destino / impresora</th>
                  <th className="p-3">Documento</th>
                  <th className="p-3">Resultado</th>
                  <th className="p-3">Verificación manual del papel</th>
                </tr>
              </thead>

              <tbody>
                {attempts.map((attempt) => (
                  <tr key={attempt.attemptId} className="border-b align-top">
                    <td className="p-3">
                      <p>
                        {attempt.createdAt
                          ? new Date(attempt.createdAt).toLocaleString('es-CO')
                          : 'Fecha no disponible'}
                      </p>
                      <p className="mt-1 break-all text-xs text-muted-foreground">
                        {attempt.attemptId}
                      </p>
                    </td>

                    <td className="p-3">
                      <p>{attempt.destination || 'No disponible'}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {attempt.printerName || 'No disponible'}
                      </p>
                    </td>

                    <td className="break-all p-3">
                      {attempt.fileName || 'No disponible'}
                    </td>

                    <td className="p-3 font-semibold">
                      {statusLabels[attempt.status]}
                    </td>
                    <td className="p-3">
                      {attempt.manualVerificationIssue ? <p className="text-xs text-destructive">{attempt.manualVerificationIssue}</p> : attempt.manualVerification ? <div><p className="font-semibold">{observationLabels[attempt.manualVerification.observation]}</p><p className="mt-1 text-xs text-muted-foreground">Observación del usuario · {new Date(attempt.manualVerification.recordedAt).toLocaleString('es-CO')}</p>{attempt.manualVerification.note && <p className="mt-1 whitespace-pre-wrap text-xs">{attempt.manualVerification.note}</p>}</div> : ['AUXILIARY_COMPLETED', 'OUTCOME_UNKNOWN', 'INICIO_SIN_RESULTADO_REVISAR'].includes(attempt.status) ? <button type="button" disabled={saving || loading} onClick={() => { setEditing(attempt); setObservation(''); setNote(''); setMessage(''); setError(null); }} className="rounded-lg border px-3 py-2 text-xs font-semibold disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">Registrar verificación</button> : <span className="text-xs text-muted-foreground">No aplica: sin envío válido registrado</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {editing && <form onSubmit={(event) => void saveObservation(event)} className="mt-5 space-y-3 rounded-lg border p-4">
        <h3 className="font-bold">Verificar papel · {editing.destination}</h3>
        <p className="break-all text-xs text-muted-foreground">Intento: {editing.attemptId} · {editing.printerName}</p>
        <label className="block text-sm font-semibold" htmlFor="manual-observation">¿Qué observaste en este intento?</label>
        <select id="manual-observation" value={observation} disabled={saving} onChange={(event) => setObservation(event.target.value as ManualObservation | '')} className="block w-full rounded-lg border bg-card p-3 text-sm" required>
          <option value="">Selecciona una observación</option>
          {(Object.keys(observationLabels) as ManualObservation[]).map((value) => <option key={value} value={value}>{observationLabels[value]}</option>)}
        </select>
        <label className="block text-sm font-semibold" htmlFor="manual-note">Nota opcional · máximo 500 caracteres</label>
        <textarea id="manual-note" value={note} disabled={saving} maxLength={500} onChange={(event) => setNote(event.target.value)} rows={3} className="block w-full rounded-lg border bg-card p-3 text-sm" placeholder="Por ejemplo: salió completo; había papel adelantado." />
        <p className="text-xs text-muted-foreground">Se guarda una única observación por intento. No es confirmación automática del dispositivo, no cambia el estado técnico y no permite reimprimir ni quitar bloqueos.</p>
        <div className="flex gap-2"><button type="button" disabled={saving} onClick={() => setEditing(null)} className="rounded-lg border px-4 py-2 text-sm">Cancelar</button><button type="submit" disabled={saving || !observation} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">{saving ? 'Guardando...' : 'Guardar verificación'}</button></div>
      </form>}

      <p className="mt-5 rounded-lg bg-muted p-3 text-sm">
        “Auxiliar finalizado” no confirma salida de papel. Los registros sin
        envío no son trabajos pendientes. Esta pantalla no reintenta ni
        reimprime documentos. La verificación manual se conserva por separado y no resuelve automáticamente resultados inciertos.
      </p>
    </section>
  );
}
