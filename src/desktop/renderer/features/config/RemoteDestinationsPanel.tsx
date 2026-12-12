import { useState } from 'react';
import type {
  RemoteBindingRequest,
  RemoteConnection,
  RemoteDestination,
} from '../../agent-api.js';
const key = (d: RemoteDestination) => `${d.kind}:${d.preparationAreaId || ''}`;
const label = (d: RemoteDestination) =>
  d.kind === 'CUSTOMER_DOCUMENTS'
    ? 'Caja / comprobantes y precuentas'
    : d.name || 'Área de preparación';
type Row = {
  destination: RemoteDestination;
  saved: string | null;
  selected: string | null;
  conflict: boolean;
  message: string;
  pending?: RemoteBindingRequest;
};
export function RemoteDestinationsPanel() {
  const [connection, setConnection] = useState<RemoteConnection | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState('');
  const [message, setMessage] = useState('');
  function merge(
    next: RemoteConnection,
    previous: Row[],
    pending?: RemoteBindingRequest | null,
  ) {
    return (next.context?.destinations || []).map((destination) => {
      const saved =
        next.context?.bindings.find(
          (b) => key(b.destination) === key(destination),
        )?.printerId ?? null;
      const old = previous.find((r) => key(r.destination) === key(destination));
      const unresolved =
        pending && key(pending.destination) === key(destination)
          ? pending
          : old?.pending;
      if (unresolved)
        return {
          destination,
          saved,
          selected: unresolved.printerId,
          conflict: false,
          message:
            'Guardado pendiente de comprobar. Repetir conserva la solicitud original.',
          pending: unresolved,
        };
      const dirty = old && (old.selected !== old.saved || old.conflict);
      return {
        destination,
        saved,
        selected: dirty ? old.selected : saved,
        conflict: !!dirty && (old.saved !== saved || old.conflict),
        message:
          dirty && old.saved !== saved
            ? 'La asignación cambió mientras editabas. Revisa y confirma tu selección.'
            : old?.message || '',
      };
    });
  }
  async function refresh() {
    if (!window.sazoraAgent || loading || saving) return;
    setLoading(true);
    setMessage('');
    try {
      const response = await window.sazoraAgent.readRemoteBindingEditor();
      if (!response.ok) throw new Error(response.error);
      const next = response.model.connection;
      const pending =
        response.model.pending?.agentId === next.agentId
          ? response.model.pending.body
          : null;
      setConnection(next);
      setRows((previous) => merge(next, previous, pending));
      setMessage(
        'Destinos actualizados. Las selecciones sin guardar se conservan para revisión.',
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'No se pudieron consultar los destinos.',
      );
    } finally {
      setLoading(false);
    }
  }
  async function save(row: Row) {
    if (!window.sazoraAgent || saving || loading || row.conflict) return;
    const id = key(row.destination);
    setSaving(id);
    const destination: RemoteDestination =
      row.destination.kind === 'CUSTOMER_DOCUMENTS'
        ? { kind: row.destination.kind }
        : {
            kind: row.destination.kind,
            preparationAreaId: row.destination.preparationAreaId!,
          };
    const body = row.pending || {
      destination,
      printerId: row.selected,
      expectedPrinterId: row.saved,
    };
    try {
      const response = await window.sazoraAgent.saveRemoteBinding(body);
      if (!response.ok) {
        if (response.code === 'PRINT_AGENT_CREDENTIAL_INVALID') {
          setConnection(null);
          setRows([]);
          setMessage(response.error);
        } else {
          let next: RemoteConnection | undefined;
          try {
            const refreshed =
              await window.sazoraAgent.readRemoteBindingEditor();
            if (refreshed.ok) {
              next = refreshed.model.connection;
              setConnection(next);
            }
          } catch {
            /* Conservar selección; actualización manual disponible. */
          }
          setRows((previous) =>
            (next ? merge(next, previous) : previous).map((r) =>
              key(r.destination) === id
                ? {
                    ...r,
                    message: response.error,
                    conflict:
                      r.conflict ||
                      response.code === 'PRINT_DESTINATION_BINDING_CONFLICT' ||
                      response.code === 'PRINT_DESTINATION_OWNER_CONFLICT',
                    pending: undefined,
                  }
                : r,
            ),
          );
        }
        return;
      }
      const result = response.result;
      if (result.connection) setConnection(result.connection);
      setRows((previous) => {
        const updated = previous.map((r) =>
          key(r.destination) === id
            ? result.status === 'UNCERTAIN'
              ? { ...r, pending: body, message: result.message }
              : {
                  ...r,
                  saved: result.printerId,
                  selected: result.printerId,
                  conflict: false,
                  pending: undefined,
                  message: result.message,
                }
            : r,
        );
        return result.connection
          ? merge(result.connection, updated).map((r) =>
              key(r.destination) === id ? { ...r, message: result.message } : r,
            )
          : updated;
      });
    } catch {
      setRows((previous) =>
        previous.map((r) =>
          key(r.destination) === id
            ? {
                ...r,
                pending: body,
                message:
                  'Resultado pendiente de comprobar. Actualiza los destinos antes de continuar.',
              }
            : r,
        ),
      );
    } finally {
      setSaving('');
    }
  }
  const pendingKey = rows.find((r) => r.pending);
  return (
    <section className="mb-5 rounded-xl border bg-card p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">¿Qué imprime cada impresora?</h2>
          <p className="mt-1 text-muted-foreground">
            Elige una impresora por destino. Caja y varias áreas pueden
            compartirla.
          </p>
        </div>
        <button
          disabled={loading || !!saving}
          onClick={() => void refresh()}
          className="rounded-lg border px-4 py-2 font-semibold disabled:opacity-50"
        >
          {loading ? 'Consultando…' : 'Actualizar destinos'}
        </button>
      </div>
      {message && (
        <p role="status" className="mt-4 rounded-lg bg-muted p-3">
          {message}
        </p>
      )}
      {connection && (
        <div className="mt-5 space-y-3">
          {rows.map((row) => {
            const id = key(row.destination);
            const assigned = connection.context?.printers.find(
              (p) => p.printerId === row.saved,
            );
            return (
              <div key={id} className="rounded-xl border p-4">
                <div className="flex flex-wrap items-end gap-4">
                  <div className="min-w-0 flex-1">
                    <label
                      className="font-semibold"
                      htmlFor={`destination-${id}`}
                    >
                      {label(row.destination)}
                    </label>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {assigned
                        ? `Guardado: ${assigned.name}`
                        : row.saved
                          ? 'La impresora guardada ya no está disponible'
                          : 'Sin asignación visible para este equipo'}
                    </p>
                    <select
                      id={`destination-${id}`}
                      disabled={loading || saving === id || !!row.pending}
                      className="mt-3 w-full rounded-lg border bg-background p-3"
                      value={row.selected || ''}
                      onChange={(e) =>
                        setRows((previous) =>
                          previous.map((r) =>
                            key(r.destination) === id
                              ? { ...r, selected: e.target.value || null }
                              : r,
                          ),
                        )
                      }
                    >
                      <option value="">Sin asignar</option>
                      {connection.context?.printers
                        .filter(
                          (p) => p.isActive || p.printerId === row.selected,
                        )
                        .map((p) => (
                          <option
                            key={p.printerId}
                            value={p.printerId}
                            disabled={!p.isActive}
                          >
                            {p.name}
                            {p.isActive ? '' : ' (inactiva)'}
                          </option>
                        ))}
                      {row.selected &&
                        !connection.context?.printers.some(
                          (p) => p.printerId === row.selected,
                        ) && (
                          <option value={row.selected} disabled>
                            Impresora no disponible
                          </option>
                        )}
                    </select>
                  </div>
                  <button
                    disabled={
                      loading ||
                      !!saving ||
                      row.conflict ||
                      (!row.pending && row.selected === row.saved) ||
                      (!!pendingKey && pendingKey !== row)
                    }
                    onClick={() => void save(row)}
                    className="rounded-lg bg-primary px-4 py-3 font-semibold text-primary-foreground disabled:opacity-50"
                  >
                    {saving === id
                      ? 'Guardando…'
                      : row.pending
                        ? 'Repetir guardado original'
                        : 'Guardar'}
                  </button>
                </div>
                {row.message && (
                  <p role="status" className="mt-3 text-sm">
                    {row.message}
                  </p>
                )}
                {row.conflict && (
                  <button
                    className="mt-3 rounded-lg border px-3 py-2 text-sm"
                    disabled={loading || !!saving}
                    onClick={() =>
                      setRows((previous) =>
                        previous.map((r) =>
                          key(r.destination) === id
                            ? {
                                ...r,
                                selected: r.saved,
                                conflict: false,
                                message:
                                  'Selecciona de nuevo después de actualizar los destinos.',
                              }
                            : r,
                        ),
                      )
                    }
                  >
                    Descartar selección y revisar
                  </button>
                )}
              </div>
            );
          })}
          {rows.length === 0 && <p>No hay destinos autorizados disponibles.</p>}
        </div>
      )}
      <p className="mt-4 text-sm text-muted-foreground">
        Cada destino se guarda por separado. Guardar no imprime. Un destino
        puede pertenecer a otro equipo aunque aquí no aparezca asignado.
      </p>
    </section>
  );
}
