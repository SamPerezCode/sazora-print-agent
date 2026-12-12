import { useState, useEffect } from 'react';
import type { AreaCatalog } from '../../../../core/printers/catalog.types.js';

import type { LocalConfig } from '../../../../infrastructure/config/local-config-store.js';

function destinationLabel(
  destination: LocalConfig['printers'][number]['destinations'][number],
  catalog: AreaCatalog | null,
): string {
  if (destination.kind === 'CUSTOMER_DOCUMENTS')
    return 'Caja / comprobantes y precuentas';
  const area = catalog?.preparationAreas.find(
    (item) => item.id === destination.preparationAreaId,
  );
  if (!catalog)
    return `Área ID ${destination.preparationAreaId} · catálogo no disponible`;
  if (!area)
    return `Área ID ${destination.preparationAreaId} · retirada/no disponible, revisar`;
  return `${area.name}${area.isActive ? '' : ' · inactiva, revisar'}`;
}

export function LocalConfigPanel() {
  const [catalog, setCatalog] = useState<AreaCatalog | null>(null);
  const [catalogError, setCatalogError] = useState('');
  useEffect(() => {
    const updated = () => {
      setCatalog(null);
      setCatalogError(
        'El catálogo cambió. Pulsa Consultar configuración para actualizar los nombres.',
      );
    };
    window.addEventListener('sazora:catalog-updated', updated);
    const configUpdated = () => {
      setConfig(null);
      setInstalledQueues(null);
      setCatalogError(
        'Las asignaciones cambiaron. Pulsa Consultar configuración para actualizar.',
      );
    };
    window.addEventListener('sazora:config-updated', configUpdated);
    return () => {
      window.removeEventListener('sazora:catalog-updated', updated);
      window.removeEventListener('sazora:config-updated', configUpdated);
    };
  }, []);
  const [config, setConfig] = useState<LocalConfig | null>(null);
  const [installedQueues, setInstalledQueues] = useState<string[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [queueError, setQueueError] = useState<string | null>(null);

  async function refresh(): Promise<void> {
    if (loading) {
      return;
    }

    setLoading(true);
    setError(null);
    setQueueError(null);
    setConfig(null);
    setCatalog(null);
    setCatalogError('');
    setInstalledQueues(null);

    try {
      const api = window.sazoraAgent;

      if (!api) {
        throw new Error('Abre esta pantalla desde Electron.');
      }

      const response = await api.readConfig();

      if (!response.ok) {
        throw new Error(response.error);
      }

      setConfig(response.config);
      try {
        const catalogResponse = await api.readCatalog();
        if (!catalogResponse.ok) throw new Error(catalogResponse.error);
        setCatalog(catalogResponse.snapshot.catalog);
      } catch (caught) {
        setCatalogError(
          caught instanceof Error ? caught.message : String(caught),
        );
      }

      try {
        const printersResponse = await api.listPrinters();

        if (printersResponse.ok) {
          setInstalledQueues(
            printersResponse.printers.map((printer) => printer.name),
          );
        } else {
          setQueueError(printersResponse.error);
        }
      } catch (caught: unknown) {
        setQueueError(
          caught instanceof Error
            ? caught.message
            : 'No se pudieron comparar las colas de Windows.',
        );
      }
    } catch (caught: unknown) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'No se pudo consultar la configuración.',
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="mt-5 rounded-xl border bg-card p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold">Configuración local guardada</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Lectura del archivo real del piloto. No modifica asignaciones.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void refresh()}
          disabled={loading}
          className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {loading ? 'Consultando...' : 'Consultar configuración'}
        </button>
      </div>

      <div className="mt-5 space-y-4" aria-live="polite" aria-busy={loading}>
        {catalogError && (
          <p role="alert" className="text-sm text-destructive">
            {catalogError}
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        {queueError && (
          <p role="alert" className="text-sm text-destructive">
            Configuración leída, pero no se pudo comprobar la cola: {queueError}
          </p>
        )}

        {config?.printers.length === 0 && (
          <p>No hay impresoras registradas en la configuración.</p>
        )}

        {config?.printers.map((printer) => {
          const queueFound = installedQueues?.some(
            (name) =>
              name.toLowerCase() === printer.windowsQueueName.toLowerCase(),
          );

          return (
            <article key={printer.id} className="rounded-lg border p-4">
              <h3 className="font-bold">{printer.name}</h3>

              <dl className="mt-3 grid gap-2 text-sm">
                <div>
                  <dt className="text-muted-foreground">Identificador local</dt>
                  <dd>{printer.id}</dd>
                </div>

                <div>
                  <dt className="text-muted-foreground">Cola de Windows</dt>
                  <dd className="whitespace-pre-wrap">
                    {printer.windowsQueueName}
                  </dd>
                </div>

                <div>
                  <dt className="text-muted-foreground">Comprobación</dt>
                  <dd>
                    {installedQueues === null
                      ? 'Cola todavía no comprobada'
                      : queueFound
                        ? 'Cola encontrada en Windows; estado físico desconocido'
                        : 'La cola configurada no aparece en Windows'}
                  </dd>
                </div>

                <div>
                  <dt className="text-muted-foreground">Perfil</dt>
                  <dd>
                    {printer.profile.id}
                    {printer.profile.experimental ? ' · Experimental' : ''}
                  </dd>
                </div>

                <div>
                  <dt className="text-muted-foreground">Medidas</dt>
                  <dd>
                    Papel físico: {printer.profile.physicalPaperWidthMm} mm.
                    Página PDF: {printer.profile.pdfPageWidthMm} mm. Ancho
                    imprimible: {printer.profile.printableWidthMm} mm.
                    Resolución: {printer.profile.dpi} DPI.
                  </dd>
                </div>
              </dl>

              <h4 className="mt-4 text-sm font-semibold">Destinos asignados</h4>

              {printer.destinations.length === 0 ? (
                <p className="mt-2 text-sm text-muted-foreground">
                  Sin destinos asignados.
                </p>
              ) : (
                <ul className="mt-2 flex flex-wrap gap-2">
                  {printer.destinations.map((destination) => (
                    <li
                      key={
                        destination.kind === 'CUSTOMER_DOCUMENTS'
                          ? destination.kind
                          : `${destination.kind}:${destination.preparationAreaId}`
                      }
                      className="rounded-full bg-muted px-3 py-1 text-xs"
                    >
                      {destinationLabel(destination, catalog)}
                    </li>
                  ))}
                </ul>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
