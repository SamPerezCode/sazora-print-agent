import { useEffect, useState } from 'react';
import type { AssignmentEditorModel } from '../../../../infrastructure/config/destination-assignment-service.js';
import type { PrintDestination } from '../../../../core/printers/printer.types.js';
import { scopedDestinationKey } from '../../../../infrastructure/config/pilot-catalog.js';

export function DestinationAssignmentEditor() {
  const [model, setModel] = useState<AssignmentEditorModel | null>(null);
  const [printerId, setPrinterId] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [stale, setStale] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const button =
    'rounded-lg border px-4 py-2 text-sm font-semibold disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
  const catalog = model?.catalogSnapshot.catalog;
  const target = model?.configSnapshot.config.printers.find(
    (printer) => printer.id === printerId,
  );
  const key = (destination: PrintDestination) =>
    scopedDestinationKey(catalog!, destination);

  useEffect(() => {
    const changed = () => {
      setStale(true);
      setMessage(
        'Los datos cambiaron. Vuelve a cargar las asignaciones antes de guardar.',
      );
    };
    window.addEventListener('sazora:catalog-updated', changed);
    window.addEventListener('sazora:config-updated', changed);
    return () => {
      window.removeEventListener('sazora:catalog-updated', changed);
      window.removeEventListener('sazora:config-updated', changed);
    };
  }, []);

  function install(next: AssignmentEditorModel, id?: string) {
    const printer =
      next.configSnapshot.config.printers.find((item) => item.id === id) ??
      next.configSnapshot.config.printers[0];
    setModel(next);
    setPrinterId(printer?.id ?? '');
    setSelected(
      printer?.destinations.map((destination) =>
        scopedDestinationKey(next.catalogSnapshot.catalog, destination),
      ) ?? [],
    );
    setStale(false);
  }

  async function load() {
    if (busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    setModel(null);
    try {
      if (!window.sazoraAgent)
        throw new Error('Abre esta pantalla desde Electron.');
      const response = await window.sazoraAgent.readAssignmentEditor();
      if (!response.ok) throw new Error(response.error);
      install(response.model);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !model || stale || !target) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (!window.sazoraAgent) throw new Error('Puente no disponible.');
      const response = await window.sazoraAgent.saveDestinations({
        printerId,
        destinationIds: selected,
        expectedRevision: model.configSnapshot.revision,
        expectedCatalogRevision: model.catalogSnapshot.revision,
      });
      if (!response.ok) throw new Error(response.error);
      if ('cancelled' in response) {
        setMessage('Guardado cancelado. No se modificaron las asignaciones.');
        return;
      }
      window.dispatchEvent(new Event('sazora:config-updated'));
      install(response.model, printerId);
      setMessage(
        response.changed
          ? 'Asignaciones guardadas. No se imprimió. Los otros paneles deben volver a consultarse.'
          : 'No hubo cambios.',
      );
    } catch (caught) {
      setStale(true);
      setError(
        `${caught instanceof Error ? caught.message : String(caught)} Vuelve a cargar las asignaciones.`,
      );
    } finally {
      setBusy(false);
    }
  }

  const options: {
    id: string;
    name: string;
    destination: PrintDestination;
    active: boolean;
    group: string;
  }[] = [];
  if (catalog && target) {
    const customer: PrintDestination = { kind: 'CUSTOMER_DOCUMENTS' };
    options.push({
      id: key(customer),
      name: 'Caja / comprobantes y precuentas',
      destination: customer,
      active: true,
      group: 'Documentos de caja',
    });
    for (const area of catalog.preparationAreas) {
      const destination: PrintDestination = {
        kind: 'PREPARATION_AREA',
        preparationAreaId: area.id,
      };
      options.push({
        id: key(destination),
        name: area.name,
        destination,
        active: area.isActive,
        group: 'Áreas de preparación',
      });
    }
    for (const destination of target.destinations) {
      if (!options.some((option) => option.id === key(destination)))
        options.push({
          id: key(destination),
          name: `Área ID ${destination.kind === 'PREPARATION_AREA' ? destination.preparationAreaId : ''} · retirada del catálogo`,
          destination,
          active: false,
          group: 'Áreas de preparación',
        });
    }
  }
  const originalIds = target?.destinations.map(key) ?? [];
  const changed =
    selected.length !== originalIds.length ||
    selected.some((id) => !originalIds.includes(id));
  const removed = options.filter(
    (option) =>
      originalIds.includes(option.id) && !selected.includes(option.id),
  );
  const additions = options.filter(
    (option) =>
      !originalIds.includes(option.id) && selected.includes(option.id),
  );

  return (
    <section className="mt-5 rounded-xl border bg-card p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold">
            Asignar destinos a una impresora
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Varios destinos pueden compartir impresora. Cada destino tiene una
            sola asignación.
          </p>
        </div>
        <button disabled={busy} className={button} onClick={() => void load()}>
          {busy ? 'Procesando...' : 'Cargar asignaciones'}
        </button>
      </div>
      {catalog && (
        <p className="mt-3 text-sm">
          Negocio {catalog.businessId} · Sede {catalog.locationId} ·{' '}
          {catalog.locationName}
        </p>
      )}
      {model?.configSnapshot.config.printers.length === 0 && (
        <p className="mt-4">Primero debes registrar una impresora.</p>
      )}
      {target && model && (
        <form onSubmit={(event) => void save(event)} className="mt-5 space-y-4">
          <label className="block text-sm font-semibold">
            Impresora física registrada
            <select
              disabled={busy || stale}
              className="mt-2 block w-full rounded-lg border bg-card p-3"
              value={printerId}
              onChange={(event) => {
                install(model, event.target.value);
                setMessage('');
                setError('');
              }}
            >
              {model.configSnapshot.config.printers.map((printer) => (
                <option key={printer.id} value={printer.id}>
                  {printer.name} · {printer.windowsQueueName}
                </option>
              ))}
            </select>
          </label>
          <div className="grid gap-4 md:grid-cols-2">
            {['Documentos de caja', 'Áreas de preparación'].map((group) => (
              <fieldset
                key={group}
                disabled={busy || stale}
                className="space-y-2"
              >
                <legend className="mb-2 text-sm font-semibold">{group}</legend>
                {options
                  .filter((option) => option.group === group)
                  .map((option) => {
                    const owner = model.configSnapshot.config.printers.find(
                      (printer) =>
                        printer.destinations.some(
                          (destination) => key(destination) === option.id,
                        ),
                    );
                    const retainable = originalIds.includes(option.id);
                    return (
                      <label
                        key={option.id}
                        className="flex items-start gap-3 rounded-lg border p-3 text-sm"
                      >
                        <input
                          type="checkbox"
                          className="mt-1"
                          checked={selected.includes(option.id)}
                          disabled={!option.active && !retainable}
                          onChange={(event) =>
                            setSelected((current) =>
                              event.target.checked
                                ? [...current, option.id]
                                : current.filter((id) => id !== option.id),
                            )
                          }
                        />
                        <span>
                          <span className="block font-semibold">
                            {option.name}
                          </span>
                          <span className="block text-xs text-muted-foreground">
                            {owner
                              ? owner.id === target.id
                                ? 'Asignado a esta impresora'
                                : `Asignado a ${owner.name}; seleccionarlo solicita traslado`
                              : 'Sin asignar'}
                          </span>
                          {!option.active && (
                            <span className="block text-xs text-destructive">
                              No disponible para nuevas asignaciones. Puedes
                              conservar o quitar esta referencia.
                            </span>
                          )}
                        </span>
                      </label>
                    );
                  })}
              </fieldset>
            ))}
          </div>
          {changed && (
            <div className="rounded-lg bg-muted p-3 text-sm">
              <p className="font-semibold">Cambios pendientes</p>
              <ul className="mt-2 list-disc pl-5">
                {additions.map((option) => (
                  <li key={option.id}>
                    Asignar {option.name} a {target.name}. Si pertenece a otra
                    impresora, se trasladará.
                  </li>
                ))}
                {removed.map((option) => (
                  <li key={option.id}>
                    Quitar {option.name}: quedará sin asignar.
                  </li>
                ))}
              </ul>
              {selected.length === 0 && (
                <p className="mt-2 font-semibold">
                  Esta impresora quedará sin destinos.
                </p>
              )}
            </div>
          )}
          <button
            type="submit"
            disabled={busy || stale || !changed}
            className={`${button} bg-primary text-primary-foreground`}
          >
            Guardar destinos
          </button>
        </form>
      )}
      <div className="mt-4 text-sm" aria-live="polite" aria-busy={busy}>
        {message && <p>{message}</p>}
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
      </div>
      <p className="mt-4 rounded-lg bg-muted p-3 text-sm">
        Guardar solicita confirmación y no imprime. No hay copias automáticas ni
        impresora de respaldo para destinos sin asignar.
      </p>
    </section>
  );
}
