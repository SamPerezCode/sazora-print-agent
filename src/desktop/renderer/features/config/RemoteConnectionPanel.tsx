import { useEffect, useState } from 'react';
import type {
  RemoteConnection,
  RemoteDestination,
  RemoteResponse,
} from '../../agent-api.js';

const button =
  'rounded-lg bg-primary px-4 py-2 font-semibold text-primary-foreground disabled:opacity-50';
const field = 'mt-2 w-full rounded-lg border bg-background p-3';
function label(d: RemoteDestination) {
  return d.kind === 'CUSTOMER_DOCUMENTS'
    ? 'Caja / comprobantes y precuentas'
    : d.name || 'Área de preparación';
}
function key(d: RemoteDestination) {
  return `${d.kind}:${d.preparationAreaId || ''}`;
}
export function RemoteConnectionPanel() {
  const [connection, setConnection] = useState<RemoteConnection | null>(null);
  const [origin, setOrigin] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  function accept(result: RemoteResponse) {
    if (!result.ok) {
      setMessage(result.error);
      return;
    }
    setConnection(result.connection);
    setOrigin(result.connection.origin);
    setName(result.connection.name);
  }
  useEffect(() => {
    void window.sazoraAgent
      ?.readRemoteConnection()
      .then(accept)
      .catch(() => setMessage('No se pudo leer la conexión.'));
  }, []);
  async function run(enroll: boolean) {
    const api = window.sazoraAgent;
    if (!api || busy) return;
    setBusy(true);
    setMessage('');
    try {
      const result = enroll
        ? await api.enrollRemote({ origin, name, enrollmentCode: code })
        : await api.refreshRemoteContext();
      setCode('');
      accept(result);
      if (result.ok)
        setMessage(
          enroll
            ? 'Equipo emparejado. Consulta ahora la sede autorizada.'
            : 'Contexto actualizado desde Sazora.',
        );
      else {
        const state = await api.readRemoteConnection();
        if (state.ok) accept(state);
      }
    } catch {
      setCode('');
      setMessage(
        'No se pudo completar la operación. Consulta el estado antes de repetir el alta.',
      );
    } finally {
      setBusy(false);
    }
  }
  const paired = connection?.status === 'PAIRED';
  return (
    <section className="mb-5 rounded-xl border bg-card p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Conectar con Sazora</h2>
          <p className="mt-1 text-muted-foreground">
            Empareja este equipo con su sede mediante un código temporal.
          </p>
        </div>
        <span className="rounded-full bg-muted px-3 py-1 text-sm">
          {paired
            ? 'Emparejado'
            : connection?.status === 'REPAIR_REQUIRED'
              ? 'Volver a emparejar'
              : connection?.status === 'ENROLLMENT_UNCERTAIN'
                ? 'Alta pendiente de revisión'
                : 'Sin conexión configurada'}
        </span>
      </div>
      {!paired && (
        <form
          className="mt-5 grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void run(true);
          }}
        >
          <label>
            Origen HTTPS del backend
            <input
              required
              type="url"
              placeholder="Origen del backend, sin /api"
              value={origin}
              onChange={(e) => setOrigin(e.target.value)}
              disabled={busy}
              className={field}
            />
          </label>
          <label>
            Nombre de este equipo
            <input
              required
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={busy}
              className={field}
            />
          </label>
          <label>
            Código temporal de emparejamiento
            <input
              required
              type="password"
              autoComplete="off"
              maxLength={256}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              disabled={busy}
              className={field}
            />
            <span className="mt-1 block text-sm text-muted-foreground">
              {code.trim().length} de 43 caracteres. Copia el valor completo de
              enrollmentCode.
            </span>
          </label>
          {connection?.status === 'ENROLLMENT_UNCERTAIN' && (
            <p role="alert">
              El alta anterior pudo llegar al servidor. Revisa los agentes en
              Sazora, revoca el correspondiente y genera un código nuevo antes
              de volver a emparejar.
            </p>
          )}
          <p className="text-sm text-muted-foreground">
            Pide al administrador un código temporal de Sazora. No introduzcas
            tu contraseña ni tu token personal.
          </p>
          <button disabled={busy} className={button}>
            {busy ? 'Conectando…' : 'Emparejar equipo'}
          </button>
        </form>
      )}
      {paired && (
        <div className="mt-5 space-y-3">
          <p>{connection.name}</p>
          <details className="text-sm text-muted-foreground">
            <summary className="cursor-pointer">Detalles del equipo</summary>
            <p className="mt-2">{connection.origin}</p>
            <p>
              Negocio {connection.businessId} · Sede {connection.locationId}
            </p>
            <p className="mt-2 break-all">Agente: {connection.agentId}</p>
          </details>
          <button
            className={button}
            disabled={busy}
            onClick={() => void run(false)}
          >
            {busy ? 'Consultando…' : 'Consultar sede y asignaciones'}
          </button>
        </div>
      )}
      {message && (
        <p role="status" className="mt-4 rounded-lg bg-muted p-3">
          {message}
        </p>
      )}
      {connection?.context && (
        <div className="mt-5 space-y-5">
          <h3 className="font-bold">Destinos autorizados por Sazora</h3>
          {connection.context.destinations.length === 0 && (
            <p>No hay destinos disponibles.</p>
          )}
          {connection.context.destinations.map((d) => {
            const binding = connection.context!.bindings.find(
              (b) => key(b.destination) === key(d),
            );
            const printer = connection.context!.printers.find(
              (p) => p.printerId === binding?.printerId,
            );
            return (
              <div
                key={key(d)}
                className="flex flex-wrap justify-between gap-2 rounded-lg border p-3"
              >
                <span>{label(d)}</span>
                <span>
                  {printer
                    ? `${printer.name} · ${printer.localQueueName}`
                    : binding
                      ? 'Impresora no disponible'
                      : 'Sin asignar'}
                </span>
              </div>
            );
          })}
          <h3 className="font-bold">Impresoras de la sede</h3>
          {connection.context.printers.map((p) => (
            <p key={p.printerId}>
              {p.name} · {p.localQueueName} ·{' '}
              {p.isActive ? 'Activa' : 'Inactiva'}
            </p>
          ))}
          <p className="text-sm text-muted-foreground">
            Consulta: {new Date(connection.context.queriedAt).toLocaleString()}.
            Puedes configurar estas asignaciones en Impresoras y destinos.
          </p>
        </div>
      )}
      <p className="mt-5 text-sm text-muted-foreground">
        Después de configurar las impresoras, ve a Inicio y activa la impresión.
      </p>
    </section>
  );
}
