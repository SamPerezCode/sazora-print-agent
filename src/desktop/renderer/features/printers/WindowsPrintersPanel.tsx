import { useState } from 'react';

import type { InstalledPrinter } from '../../agent-api.js';

export function WindowsPrintersPanel() {
  const [printers, setPrinters] = useState<InstalledPrinter[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [queriedAt, setQueriedAt] = useState<string | null>(null);

  async function refresh(): Promise<void> {
    if (loading) {
      return;
    }

    setLoading(true);
    setError(null);
    setPrinters([]);
    setQueriedAt(null);

    try {
      const api = window.sazoraAgent;

      if (!api) {
        throw new Error(
          'El puente de escritorio no está disponible. Abre la aplicación con Electron.',
        );
      }

      const response = await api.listPrinters();

      if (!response.ok) {
        throw new Error(response.error);
      }

      setPrinters(response.printers);
      setQueriedAt(response.queriedAt);
    } catch (caught: unknown) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'No se pudieron consultar las impresoras.',
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="rounded-xl border bg-card p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold">Impresoras de Windows</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Consulta real del equipo. No modifica la configuración ni imprime.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void refresh()}
          disabled={loading}
          className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {loading ? 'Consultando...' : 'Consultar impresoras'}
        </button>
      </div>

      <div className="mt-5" aria-live="polite" aria-busy={loading}>
        {error && (
          <p
            role="alert"
            className="rounded-lg border border-destructive p-3 text-sm text-destructive"
          >
            {error}
          </p>
        )}

        {!error && !queriedAt && !loading && (
          <p className="text-sm text-muted-foreground">
            Pulsa “Consultar impresoras” para obtener la lista del equipo.
          </p>
        )}

        {queriedAt && (
          <>
            <p className="mb-3 text-xs text-muted-foreground">
              Consulta realizada: {new Date(queriedAt).toLocaleString('es-CO')}
            </p>

            {printers.length === 0 ? (
              <p>Windows no devolvió impresoras instaladas.</p>
            ) : (
              <ul className="space-y-3">
                {printers.map((printer) => (
                  <li key={printer.deviceId} className="rounded-lg border p-4">
                    <p className="font-semibold">{printer.name}</p>
                    <p className="mt-1 break-all text-xs text-muted-foreground">
                      Identificador local: {printer.deviceId}
                    </p>
                    <p className="mt-2 text-xs text-muted-foreground">
                      Instalada en Windows. Estado físico no comprobado.
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>

      <p className="mt-5 rounded-lg bg-muted p-3 text-sm">
        Una impresora instalada puede aparecer aunque esté apagada o
        desconectada. Esta consulta no confirma papel disponible.
      </p>
    </section>
  );
}
