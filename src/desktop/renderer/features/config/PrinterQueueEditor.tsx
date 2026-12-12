import { useState } from 'react';

import type { ConfigSnapshot } from '../../../../infrastructure/config/config-service.js';

import type { InstalledPrinter } from '../../agent-api.js';

export function PrinterQueueEditor() {
  const [snapshot, setSnapshot] = useState<ConfigSnapshot | null>(null);
  const [queues, setQueues] = useState<InstalledPrinter[]>([]);
  const [printerId, setPrinterId] = useState('');
  const [queueName, setQueueName] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);

  const selectedPrinter = snapshot?.config.printers.find(
    (printer) => printer.id === printerId,
  );

  const alreadyAssigned = snapshot?.config.printers.some(
    (printer) =>
      printer.id !== printerId &&
      printer.windowsQueueName.toLowerCase() === queueName.toLowerCase(),
  );

  const canSave =
    !busy &&
    selectedPrinter !== undefined &&
    queueName.length > 0 &&
    selectedPrinter.windowsQueueName !== queueName &&
    !alreadyAssigned &&
    queues.some((queue) => queue.name === queueName);

  async function load(): Promise<void> {
    if (busy) {
      return;
    }

    setBusy(true);
    setError(null);
    setMessage('');
    setSnapshot(null);
    setQueues([]);
    setPrinterId('');
    setQueueName('');

    try {
      const api = window.sazoraAgent;

      if (!api) {
        throw new Error('Abre esta pantalla desde Electron.');
      }

      const [configResponse, printersResponse] = await Promise.all([
        api.readConfigSnapshot(),
        api.listPrinters(),
      ]);

      if (!configResponse.ok) {
        throw new Error(configResponse.error);
      }

      if (!printersResponse.ok) {
        throw new Error(printersResponse.error);
      }

      const first = configResponse.snapshot.config.printers[0];

      setSnapshot(configResponse.snapshot);
      setQueues(printersResponse.printers);
      setPrinterId(first?.id ?? '');
      setQueueName(first?.windowsQueueName ?? '');
    } catch (caught: unknown) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'No se pudieron cargar las opciones.',
      );
    } finally {
      setBusy(false);
    }
  }

  function selectPrinter(id: string): void {
    const printer = snapshot?.config.printers.find((item) => item.id === id);

    setPrinterId(id);
    setQueueName(printer?.windowsQueueName ?? '');
    setMessage('');
    setError(null);
  }

  async function save(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();

    if (!canSave || !snapshot) {
      return;
    }

    setBusy(true);
    setError(null);
    setMessage('');

    try {
      const api = window.sazoraAgent;

      if (!api) {
        throw new Error('El puente de Electron no está disponible.');
      }

      const response = await api.changePrinterQueue({
        printerId,
        windowsQueueName: queueName,
        expectedRevision: snapshot.revision,
      });

      if (!response.ok) {
        throw new Error(response.error);
      }

      if ('cancelled' in response) {
        setMessage('Cambio cancelado. No se modificó la configuración.');
        return;
      }

      setSnapshot(response.snapshot);

      const savedPrinter = response.snapshot.config.printers.find(
        (printer) => printer.id === printerId,
      );

      setQueueName(savedPrinter?.windowsQueueName ?? '');

      setMessage(
        response.changed
          ? 'Cola guardada. Se conservaron el ID, el perfil y los destinos. No se imprimió.'
          : 'La configuración ya tenía esa cola. No hubo cambios.',
      );
    } catch (caught: unknown) {
      setError(
        (caught instanceof Error
          ? caught.message
          : 'No se pudo confirmar el guardado.') +
          ' Usa “Cargar configuración” para consultar el estado actual antes de repetir.',
      );

      // Exigir una lectura nueva antes de volver a guardar.
      setSnapshot(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-5 rounded-xl border bg-card p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold">Editar cola de Windows</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Cambia la conexión de una impresora registrada sin alterar sus
            destinos.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void load()}
          disabled={busy}
          className="rounded-lg border px-4 py-2 text-sm font-semibold disabled:opacity-50"
        >
          {busy ? 'Procesando...' : 'Cargar configuración'}
        </button>
      </div>

      {snapshot && snapshot.config.printers.length === 0 && (
        <p className="mt-4 text-sm">
          No hay impresoras registradas para editar.
        </p>
      )}

      {snapshot && snapshot.config.printers.length > 0 && (
        <form onSubmit={(event) => void save(event)} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="registered-printer"
              className="text-sm font-semibold"
            >
              Impresora registrada
            </label>

            <select
              id="registered-printer"
              value={printerId}
              onChange={(event) => selectPrinter(event.target.value)}
              disabled={busy}
              className="mt-2 block w-full rounded-lg border bg-card px-3 py-2 text-sm"
            >
              {snapshot.config.printers.map((printer) => (
                <option key={printer.id} value={printer.id}>
                  {printer.name} · {printer.id}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="windows-queue" className="text-sm font-semibold">
              Cola instalada en Windows
            </label>

            <select
              id="windows-queue"
              value={queueName}
              onChange={(event) => {
                setQueueName(event.target.value);
                setMessage('');
              }}
              disabled={busy}
              className="mt-2 block w-full rounded-lg border bg-card px-3 py-2 text-sm"
            >
              <option value="">Selecciona una cola</option>

              {selectedPrinter &&
                !queues.some(
                  (queue) => queue.name === selectedPrinter.windowsQueueName,
                ) && (
                  <option value={selectedPrinter.windowsQueueName} disabled>
                    {selectedPrinter.windowsQueueName} · no encontrada
                  </option>
                )}

              {queues.map((queue) => (
                <option key={queue.deviceId} value={queue.name}>
                  {queue.name}
                </option>
              ))}
            </select>
          </div>

          {selectedPrinter && (
            <div className="rounded-lg bg-muted p-3 text-sm">
              <p>Cola guardada: {selectedPrinter.windowsQueueName}</p>
              <p className="mt-1">
                Perfil conservado: {selectedPrinter.profile.id}
              </p>
              <p className="mt-1">
                Destinos conservados: {selectedPrinter.destinations.length}
              </p>
            </div>
          )}

          {alreadyAssigned && (
            <p role="alert" className="text-sm text-destructive">
              Esa cola ya pertenece a otra impresora registrada.
            </p>
          )}

          <p className="text-sm text-muted-foreground">
            Seleccionar una cola no comprueba compatibilidad con el perfil. Para
            este piloto usa la cola de la DIG-E200I; las impresoras virtuales
            podrían solicitar una ubicación de archivo al imprimir.
          </p>

          <button
            type="submit"
            disabled={!canSave}
            className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            Guardar cambio de cola
          </button>
        </form>
      )}

      <div className="mt-4" aria-live="polite">
        {message && (
          <p className="rounded-lg bg-muted p-3 text-sm">{message}</p>
        )}

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}
