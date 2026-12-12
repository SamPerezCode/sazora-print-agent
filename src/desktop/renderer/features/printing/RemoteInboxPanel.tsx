import { useEffect, useState } from 'react';
import { AutomaticPrintingPanel } from './AutomaticPrintingPanel.js';
import { Download, CheckCircle2, AlertTriangle } from 'lucide-react';
import type {
  AutomaticStatus,
  RemoteInbox,
  RemoteInspection,
} from '../../agent-api.js';
const sources: Record<string, string> = {
  PREBILL: 'Precuenta',
  SALE_RECEIPT: 'Comprobante',
  ADVANCE_PAYMENT_RECEIPT: 'Comprobante de anticipo',
  KITCHEN_TICKET_PRINT: 'Comanda',
};
const statuses: Record<string, string> = {
  IDLE: 'Sin documentos recibidos',
  EMPTY: 'Sin documentos pendientes',
  CLAIM_PENDING: 'Recepción pendiente de comprobar',
  RESERVED: 'Documento reservado',
  PREPARED: 'Documento verificado · sin imprimir',
  PREPARATION_FAILED: 'No se pudo preparar el documento',
  EXPIRED: 'Reserva finalizada',
  TERMINAL: 'Trabajo actualizado',
  REVIEW_REQUIRED: 'Requiere revisión',
  DISPATCH_REQUESTED: 'Envío iniciado · pendiente de comprobar',
  EXECUTION_FINISHED: 'Envío finalizado · comprueba el papel',
  OUTCOME_UNKNOWN: 'Resultado incierto · requiere revisión',
  FAILED_BEFORE_SEND: 'No se envió a la impresora',
  QUEUED: 'En espera de recepción',
  DISPATCH_AUTHORIZED: 'Envío autorizado · requiere comprobar el diario',
  PHYSICALLY_CONFIRMED: 'Papel confirmado en Sazora',
  CANCELLED: 'Cancelado',
};
export function RemoteInboxPanel({
  connected = true,
}: {
  connected?: boolean;
}) {
  const [inbox, setInbox] = useState<RemoteInbox | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [jobId, setJobId] = useState('');
  const [inspection, setInspection] = useState<RemoteInspection | null>(null);
  const [automatic, setAutomatic] = useState<AutomaticStatus | null>(null);
  const automaticBusy = !!automatic?.enabled || !!automatic?.inFlight;
  useEffect(() => {
    if (
      automatic?.inbox &&
      (automatic.enabled ||
        automatic.inFlight ||
        automatic.phase === 'ATTENTION')
    )
      setInbox(automatic.inbox);
  }, [automatic]);
  async function inspect() {
    if (busy || automaticBusy || !window.sazoraAgent) return;
    setBusy(true);
    setError('');
    setInspection(null);
    try {
      const result = await window.sazoraAgent.inspectRemoteDocument(
        jobId.trim(),
      );
      if (!result.ok) throw new Error(result.error);
      setInspection(result.inspection);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'No se pudo consultar el trabajo.',
      );
    } finally {
      setBusy(false);
    }
  }
  async function run(action: 'receive' | 'read' | 'execute') {
    if (busy || automaticBusy || !window.sazoraAgent) return;
    setBusy(true);
    setError('');
    try {
      const result =
        action === 'execute'
          ? await window.sazoraAgent.executeRemoteDocument()
          : action === 'receive'
            ? await window.sazoraAgent.receiveRemoteDocument()
            : await window.sazoraAgent.readRemoteInbox();
      if (!result.ok) throw new Error(result.error);
      setInbox(result.inbox);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'No se pudo consultar la bandeja.',
      );
    } finally {
      setBusy(false);
    }
  }
  const prepared = inbox?.status === 'PREPARED';
  const pending =
    !!inbox && !['IDLE', 'EMPTY', 'EXPIRED', 'TERMINAL'].includes(inbox.status);
  return (
    <>
      <AutomaticPrintingPanel onStatus={setAutomatic} canStart={connected} />
      {inbox?.job && (
        <section
          className="mb-5 rounded-xl border bg-card p-5"
          aria-label="Último documento"
        >
          <p className="text-sm text-muted-foreground">
            Último documento procesado
          </p>
          <div className="mt-2 flex flex-wrap justify-between gap-3">
            <strong>
              {sources[inbox.job.sourceType] || 'Documento'} ·{' '}
              {inbox.job.destination}
            </strong>
            <span className="text-sm">
              {statuses[inbox.status] || 'Requiere revisión'}
            </span>
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            {inbox.job.queueName}
          </p>
        </section>
      )}
      <details className="mb-5 rounded-xl border bg-card p-5">
        <summary className="cursor-pointer font-semibold">
          Recepción manual y diagnóstico
        </summary>
        <p className="mt-3 text-sm text-muted-foreground">
          Para soporte o una recepción manual. Pausa la impresión automática
          antes de usar estas acciones.
        </p>
        <section className="mb-5 rounded-xl border bg-card p-6 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="flex items-center gap-2 text-xl font-bold">
                <Download size={22} /> Recepción de documentos
              </h2>
              <p className="mt-2 text-muted-foreground">
                Recibe y comprueba el documento destinado a este equipo.
              </p>
            </div>
            <button
              disabled={busy || automaticBusy}
              onClick={() => void run('read')}
              hidden={automaticBusy}
              className="rounded-lg border px-4 py-2 font-semibold disabled:opacity-50"
            >
              Ver recepción guardada
            </button>
          </div>
          <details
            hidden={automaticBusy}
            className="mt-5 rounded-xl border p-4"
          >
            <summary className="cursor-pointer font-semibold">
              Consultar un trabajo específico
            </summary>
            <form
              className="mt-3 flex flex-wrap items-end gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                void inspect();
              }}
            >
              <label className="min-w-0 flex-1">
                Identificador del trabajo
                <input
                  required
                  disabled={busy || automaticBusy}
                  value={jobId}
                  onChange={(e) => {
                    setJobId(e.target.value);
                    setInspection(null);
                  }}
                  className="mt-2 w-full rounded-lg border bg-background p-3"
                  placeholder="Pega el jobId entregado por Sazora"
                />
              </label>
              <button
                disabled={busy || automaticBusy}
                className="rounded-lg border px-4 py-3 font-semibold disabled:opacity-50"
              >
                Consultar estado
              </button>
            </form>
            {inspection && (
              <div className="mt-3 space-y-2 rounded-lg bg-muted p-3">
                <p role="status" className="font-semibold">
                  {statuses[inspection.state] || inspection.state}
                </p>
                <p>
                  {inspection.queueName} · PDF {inspection.pdfWidth} mm ·{' '}
                  {inspection.byteLength} bytes
                </p>
                <p className="text-sm">
                  {inspection.requiresReview
                    ? 'Ya hay evidencia de posible envío. No vuelvas a imprimir; usa Comprobar estado para conciliar el diario local.'
                    : inspection.state === 'QUEUED'
                      ? 'Este trabajo está en espera. Puedes continuar con Recibir siguiente documento.'
                      : 'Consulta el estado y la recepción local antes de actuar. No se creó ni modificó ningún trabajo.'}
                </p>
                <details className="text-sm">
                  <summary className="cursor-pointer">
                    Evidencia técnica
                  </summary>
                  <p className="mt-2">
                    Auxiliar: {inspection.auxiliaryStatus || 'Sin resultado'} ·
                    Spooler: {inspection.spoolerStatus || 'Sin evidencia'} ·
                    Papel: {inspection.physicalStatus || 'Sin evidencia'}
                  </p>
                  <p>
                    Diario local:{' '}
                    {inspection.localStatus || 'Sin recepción de este trabajo'}
                  </p>
                  <p className="break-all">SHA-256: {inspection.sha256}</p>
                </details>
              </div>
            )}
            <p className="mt-3 text-sm text-muted-foreground">
              Consulta de solo lectura. No reserva, no descarga ni imprime.
            </p>
          </details>
          <div className="mt-5 rounded-xl bg-muted p-4">
            <p className="flex items-center gap-2 font-semibold">
              {prepared ? <CheckCircle2 size={18} /> : <Download size={18} />}{' '}
              {inbox
                ? statuses[inbox.status] || 'Requiere revisión'
                : 'Bandeja lista para consultar'}
            </p>
            <p className="mt-2 text-sm">
              {inbox?.message ||
                'Los documentos se envían desde Sazora Web. Para recibirlos sin pasos manuales, activa la impresión en Inicio.'}
            </p>
          </div>
          {inbox?.job && (
            <div className="mt-4 grid gap-3 rounded-xl border p-4 sm:grid-cols-2">
              <div>
                <p className="text-sm text-muted-foreground">Documento</p>
                <strong>
                  {sources[inbox.job.sourceType] || 'Documento'}
                  {inbox.job.originalJobId ? ' · Copia solicitada' : ''}
                </strong>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Destino</p>
                <strong>{inbox.job.destination}</strong>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">
                  Impresora asignada
                </p>
                <p>{inbox.job.queueName}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Formato</p>
                <p>
                  {inbox.job.pdfWidth} mm
                  {inbox.job.pages ? ` · ${inbox.job.pages} página(s)` : ''}
                </p>
              </div>
              {['PREPARED', 'RESERVED', 'PREPARATION_FAILED'].includes(
                inbox.status,
              ) && (
                <p className="text-sm text-muted-foreground sm:col-span-2">
                  Reserva hasta {new Date(inbox.job.expiresAt).toLocaleString()}
                  . Si termina sin imprimir, el servidor puede volver a poner el
                  documento en espera.
                </p>
              )}
              <details className="text-sm sm:col-span-2">
                <summary className="cursor-pointer">Detalles técnicos</summary>
                <p className="mt-2 break-all">
                  Trabajo: {inbox.job.jobId} · Estado remoto: {inbox.job.state}
                </p>
              </details>
            </div>
          )}
          {error && (
            <p
              role="alert"
              className="mt-4 flex items-start gap-2 rounded-lg border p-3"
            >
              <AlertTriangle size={18} />
              {error}
            </p>
          )}
          <button
            disabled={busy || automaticBusy}
            onClick={() => void run('receive')}
            hidden={automaticBusy}
            className="mt-5 rounded-lg bg-primary px-4 py-3 font-semibold text-primary-foreground disabled:opacity-50"
          >
            {busy
              ? 'Consultando Sazora…'
              : pending
                ? 'Comprobar estado'
                : 'Recibir siguiente documento'}
          </button>
          {prepared && !automaticBusy && (
            <button
              disabled={busy}
              onClick={() => void run('execute')}
              className="ml-3 mt-5 rounded-lg bg-primary px-4 py-3 font-semibold text-primary-foreground disabled:opacity-50"
            >
              {busy ? 'Procesando…' : 'Imprimir una copia'}
            </button>
          )}
          {inbox?.reportPending && (
            <p className="mt-3 text-sm">
              El resultado está guardado en el equipo. Pulsa Comprobar estado
              para comunicarlo a Sazora sin volver a imprimir.
            </p>
          )}
          <p className="mt-4 text-sm text-muted-foreground">
            En modo manual, recibir y consultar no imprimen. Imprimir una copia
            pide confirmación antes del envío. No se repite automáticamente un
            envío incierto. Que el auxiliar finalice no confirma salida de
            papel.
          </p>
        </section>
      </details>
    </>
  );
}
