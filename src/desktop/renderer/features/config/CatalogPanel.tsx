import { useEffect, useState } from 'react';
import type {
  CatalogSnapshot,
  CatalogPreview,
} from '../../../../core/printers/catalog.types.js';
import type { LocalConfig } from '../../../../infrastructure/config/local-config-store.js';

const labels = {
  NEW: 'Nueva',
  RENAMED: 'Nombre actualizado',
  REACTIVATED: 'Reactivada',
  INACTIVE: 'Inactiva',
  REMOVED: 'Retirada de la sede',
  UNCHANGED: 'Sin cambios',
};

export function CatalogPanel() {
  useEffect(() => {
    const updated = () => {
      setSnapshot(null);
      setConfig(null);
      setPreview(null);
      setMessage(
        'Las asignaciones cambiaron. Pulsa Consultar catálogo para actualizar.',
      );
    };
    window.addEventListener('sazora:config-updated', updated);
    return () => window.removeEventListener('sazora:config-updated', updated);
  }, []);
  const [snapshot, setSnapshot] = useState<CatalogSnapshot | null>(null);
  const [config, setConfig] = useState<LocalConfig | null>(null);
  const [preview, setPreview] = useState<{
    token: string;
    data: CatalogPreview;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const button =
    'rounded-lg border px-4 py-2 text-sm font-semibold disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

  async function load() {
    if (busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    setSnapshot(null);
    setConfig(null);
    setPreview(null);
    try {
      const api = window.sazoraAgent;
      if (!api) throw new Error('Abre esta pantalla desde Electron.');
      const catalog = await api.readCatalog();
      const configuration = await api.readConfig();
      if (!catalog.ok) throw new Error(catalog.error);
      if (!configuration.ok) throw new Error(configuration.error);
      setSnapshot(catalog.snapshot);
      setConfig(configuration.config);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  }

  async function choose() {
    if (busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    setPreview(null);
    try {
      if (!window.sazoraAgent) throw new Error('Puente no disponible.');
      const response = await window.sazoraAgent.previewCatalogImport();
      if (!response.ok) throw new Error(response.error);
      if ('cancelled' in response) {
        setMessage('Selección cancelada. Catálogo sin cambios.');
        return;
      }
      setPreview({ token: response.token, data: response.preview });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  }

  async function apply() {
    if (busy || !preview) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (!window.sazoraAgent) throw new Error('Puente no disponible.');
      const response = await window.sazoraAgent.applyCatalogImport(
        preview.token,
      );
      if (!response.ok) throw new Error(response.error);
      if ('cancelled' in response) {
        setMessage('Importación cancelada. Catálogo sin cambios.');
        return;
      }
      setSnapshot(response.snapshot);
      setMessage(
        'Catálogo actualizado. Las asignaciones no cambiaron. Pulsa Consultar catálogo para actualizar la tabla.',
      );
      window.dispatchEvent(new Event('sazora:catalog-updated'));
    } catch (caught) {
      setError(
        `${caught instanceof Error ? caught.message : String(caught)} Consulta el catálogo antes de repetir.`,
      );
    } finally {
      setPreview(null);
      setBusy(false);
    }
  }

  const areas = snapshot?.catalog.preparationAreas ?? [];
  const assignedAreaIds =
    config?.printers.flatMap((printer) =>
      printer.destinations.flatMap((destination) =>
        destination.kind === 'PREPARATION_AREA'
          ? [destination.preparationAreaId]
          : [],
      ),
    ) ?? [];
  const retiredIds = [...new Set(assignedAreaIds)].filter(
    (id) => !areas.some((area) => area.id === id),
  );
  const rows = snapshot
    ? [
        {
          key: 'CUSTOMER_DOCUMENTS',
          name: 'Caja / comprobantes y precuentas',
          status: 'Destino documental',
          areaId: null,
        },
        ...areas.map((area) => ({
          key: `AREA:${area.id}`,
          name: area.name,
          status: area.isActive ? 'Activa' : 'Inactiva · revisar asignación',
          areaId: area.id,
        })),
        ...retiredIds.map((id) => ({
          key: `AREA:${id}`,
          name: `Área ID ${id}`,
          status: 'Retirada/no disponible · revisar asignación',
          areaId: id,
        })),
      ]
    : [];

  return (
    <section className="mt-5 rounded-xl border bg-card p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold">Catálogo de destinos</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Copia local importada manualmente. Sin sincronización ni
            autenticación con Sazora.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            className={button}
            disabled={busy}
            onClick={() => void load()}
          >
            Consultar catálogo
          </button>
          <button
            className={button}
            disabled={busy}
            onClick={() => void choose()}
          >
            Importar JSON del backend
          </button>
        </div>
      </div>
      {snapshot && (
        <>
          <p className="mt-4 text-sm">
            Negocio {snapshot.catalog.businessId} · Sede{' '}
            {snapshot.catalog.locationId} · {snapshot.catalog.locationName} (
            {snapshot.catalog.locationCode})
          </p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b">
                  <th className="p-2">Destino</th>
                  <th className="p-2">Disponibilidad</th>
                  <th className="p-2">Asignación guardada</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const owner = config?.printers.find((printer) =>
                    printer.destinations.some((destination) =>
                      row.areaId === null
                        ? destination.kind === 'CUSTOMER_DOCUMENTS'
                        : destination.kind === 'PREPARATION_AREA' &&
                          destination.preparationAreaId === row.areaId,
                    ),
                  );
                  return (
                    <tr key={row.key} className="border-b">
                      <td className="p-2">
                        {row.name}
                        {row.areaId && (
                          <span className="block text-xs text-muted-foreground">
                            ID {row.areaId}
                          </span>
                        )}
                      </td>
                      <td className="p-2">{row.status}</td>
                      <td className="p-2">{owner?.name ?? 'Sin asignar'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
      {preview && (
        <div className="mt-5 rounded-lg border p-4">
          <h3 className="font-semibold">Vista previa · todavía no se guardó</h3>
          <p className="mt-2 text-sm">
            Archivo completo de áreas de esta sede. Las áreas omitidas se
            consideran retiradas; las asignaciones se conservan para revisión.
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr>
                  <th className="p-2">Área</th>
                  <th className="p-2">Cambio</th>
                  <th className="p-2">Impresora actual</th>
                </tr>
              </thead>
              <tbody>
                {preview.data.changes.map((change) => (
                  <tr key={change.id} className="border-t">
                    <td className="p-2">
                      {change.name} · ID {change.id}
                      {change.previousName &&
                        change.previousName !== change.name && (
                          <span className="block">
                            Antes: {change.previousName}
                          </span>
                        )}
                    </td>
                    <td className="p-2">{labels[change.change]}</td>
                    <td className="p-2">
                      {change.assignedPrinters.join(', ') || 'Sin asignar'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4 flex gap-2">
            <button
              disabled={busy}
              className={button}
              onClick={() => {
                setPreview(null);
                setMessage('Vista previa descartada. No se guardó.');
              }}
            >
              Descartar
            </button>
            <button
              disabled={busy}
              className={`${button} bg-primary text-primary-foreground`}
              onClick={() => void apply()}
            >
              Confirmar importación
            </button>
          </div>
        </div>
      )}
      <div aria-live="polite" aria-busy={busy} className="mt-4 text-sm">
        {busy && <p>Procesando...</p>}
        {message && <p>{message}</p>}
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
      </div>
      <p className="mt-4 rounded-lg bg-muted p-3 text-sm">
        Importar no imprime ni reasigna destinos. Un área nueva queda sin
        asignar. Una retirada conserva su referencia para revisión; no se envía
        a una impresora de respaldo.
      </p>
    </section>
  );
}
