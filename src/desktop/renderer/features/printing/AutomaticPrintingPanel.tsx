import { useEffect, useState } from 'react';
import { Power, PauseCircle, CheckCircle2, AlertTriangle } from 'lucide-react';
import type { AutomaticStatus } from '../../agent-api.js';
export function AutomaticPrintingPanel({
  onStatus,
  canStart = true,
}: {
  onStatus: (status: AutomaticStatus) => void;
  canStart?: boolean;
}) {
  const [status, setStatus] = useState<AutomaticStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  function accept(next: AutomaticStatus) {
    setStatus(next);
    onStatus(next);
  }
  useEffect(() => {
    let alive = true;
    let polling = false;
    async function refresh() {
      if (polling || !window.sazoraAgent) return;
      polling = true;
      try {
        const result = await window.sazoraAgent.automaticStatus();
        if (alive && result.ok) {
          setStatus(result.automatic);
          onStatus(result.automatic);
        }
      } catch {
        if (alive) setError('No se pudo consultar el estado del agente.');
      } finally {
        polling = false;
      }
    }
    void refresh();
    const timer = setInterval(() => void refresh(), 1500);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [onStatus]);
  async function toggle() {
    if (!window.sazoraAgent || busy) return;
    setBusy(true);
    setError('');
    try {
      const result = status?.enabled
        ? await window.sazoraAgent.stopAutomatic()
        : await window.sazoraAgent.startAutomatic();
      if (!result.ok) throw new Error(result.error);
      accept(result.automatic);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cambiar el modo.');
    } finally {
      setBusy(false);
    }
  }
  const attention = status?.phase === 'ATTENTION';
  return (
    <section className="mb-5 rounded-xl border bg-card p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-bold">
            {attention ? (
              <AlertTriangle size={22} />
            ) : status?.enabled ? (
              <CheckCircle2 size={22} />
            ) : (
              <Power size={22} />
            )}{' '}
            {status?.enabled
              ? 'Impresión activa'
              : attention
                ? 'La impresión necesita atención'
                : 'Impresión pausada'}
          </h2>
          <p className="mt-2 text-muted-foreground">
            Envía pedidos, precuentas y comprobantes desde Sazora Web. Este
            equipo se encarga de imprimirlos.
          </p>
        </div>
        <button
          disabled={
            busy ||
            !status ||
            (!status.enabled && (status.inFlight || !canStart))
          }
          onClick={() => void toggle()}
          className={`flex items-center gap-2 rounded-lg px-4 py-3 font-semibold disabled:opacity-50 ${status?.enabled ? 'border bg-background' : 'bg-primary text-primary-foreground'}`}
        >
          {status?.enabled ? <PauseCircle size={18} /> : <Power size={18} />}{' '}
          {busy
            ? 'Procesando…'
            : status?.enabled
              ? 'Pausar impresión'
              : status?.inFlight
                ? 'Terminando envío…'
                : 'Activar impresión'}
        </button>
      </div>
      <p role="status" className="mt-4 rounded-lg bg-muted p-3">
        {!canStart && !status?.enabled
          ? 'Conecta este equipo con Sazora para activar la impresión.'
          : status?.message || 'Consultando estado…'}
      </p>
      {error && (
        <p role="alert" className="mt-3">
          {error}
        </p>
      )}
      <p className="mt-3 text-sm text-muted-foreground">
        {status?.enabled
          ? 'Todo listo. Puedes minimizar esta ventana y seguir trabajando en Sazora.'
          : 'Al activar, también se procesan los documentos pendientes de esta sede.'}
      </p>
      <details className="mt-3 text-sm text-muted-foreground">
        <summary className="cursor-pointer">
          Cerrar la ventana y volver a abrir
        </summary>
        <p className="mt-2">
          Mientras la impresión esté activa, cerrar la ventana la minimiza. Para
          salir, pausa la impresión y espera a que termine el envío. Al iniciar
          el programa otra vez, activa la impresión.
        </p>
      </details>
    </section>
  );
}
