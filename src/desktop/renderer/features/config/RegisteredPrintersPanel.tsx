import { useState } from 'react';
import type { RemoteConnection } from '../../agent-api.js';

type Printer = NonNullable<RemoteConnection['context']>['printers'][number];
export function RegisteredPrintersPanel() {
  const [printers, setPrinters] = useState<Printer[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<Printer | null>(null);
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  async function load() {
    if (!window.sazoraAgent || busy) return;
    setBusy(true);
    setMessage('');
    try {
      const response = await window.sazoraAgent.refreshRemoteContext();
      if (!response.ok) throw new Error(response.error);
      setPrinters(response.connection.context?.printers ?? []);
      setLoaded(true);
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'No se pudieron consultar las impresoras.',
      );
    } finally {
      setBusy(false);
    }
  }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!window.sazoraAgent || busy || !editing) return;
    setBusy(true);
    setMessage('');
    try {
      const result = await window.sazoraAgent.renameRemotePrinter({
        printerId: editing.printerId,
        expectedName: editing.name,
        name,
      });
      if (!result.ok) throw new Error(result.error);
      setPrinters((previous) =>
        previous.map((p) =>
          p.printerId === result.printer.printerId
            ? { ...p, name: result.printer.name }
            : p,
        ),
      );
      setEditing(null);
      setMessage(
        'Nombre actualizado. Pulsa Actualizar destinos para verlo en las asignaciones.',
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'No se pudo confirmar el cambio. Actualiza la lista antes de volver a editar.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="mb-5 rounded-xl border bg-card p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Impresoras registradas</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Cambia el nombre que ves en Sazora sin registrar otra impresora.
            Pausa primero la impresión.
          </p>
        </div>
        <button
          type="button"
          disabled={busy || !!editing}
          onClick={() => void load()}
          className="rounded-lg border px-4 py-2 font-semibold disabled:opacity-50"
        >
          {busy ? 'Procesando…' : 'Actualizar impresoras'}
        </button>
      </div>
      {!loaded && (
        <p className="mt-4 text-sm text-muted-foreground">
          Pulsa Actualizar impresoras para ver las de este equipo.
        </p>
      )}
      {loaded && printers.length === 0 && (
        <p className="mt-4">
          Este equipo todavía no tiene impresoras registradas.
        </p>
      )}
      <div className="mt-4 space-y-3">
        {printers.map((printer) => (
          <div key={printer.printerId} className="rounded-lg border p-4">
            {editing?.printerId === printer.printerId ? (
              <form onSubmit={(e) => void save(e)} className="space-y-3">
                <label className="block font-semibold">
                  Nombre para reconocerla en Sazora
                  <input
                    autoFocus
                    required
                    maxLength={120}
                    value={name}
                    disabled={busy}
                    onChange={(e) => setName(e.target.value)}
                    className="mt-2 w-full rounded-lg border bg-background p-3"
                  />
                </label>
                <p className="text-sm text-muted-foreground">
                  Se conserva la conexión de Windows, el formato y los destinos
                  asignados.
                </p>
                <div className="flex gap-3">
                  <button
                    type="submit"
                    disabled={
                      busy || !name.trim() || name.trim() === editing.name
                    }
                    className="rounded-lg bg-primary px-4 py-2 font-semibold text-primary-foreground disabled:opacity-50"
                  >
                    Guardar nombre
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setEditing(null);
                      setMessage('');
                    }}
                    className="rounded-lg border px-4 py-2"
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <strong>{printer.name}</strong>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {printer.localQueueName} ·{' '}
                    {printer.isActive ? 'Activa' : 'Inactiva'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy || !!editing}
                  onClick={() => {
                    setEditing(printer);
                    setName(printer.name);
                    setMessage('');
                  }}
                  className="rounded-lg border px-4 py-2 font-semibold disabled:opacity-50"
                >
                  Editar nombre
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
      {message && (
        <p role="status" className="mt-4 rounded-lg bg-muted p-3">
          {message}
        </p>
      )}
    </section>
  );
}
