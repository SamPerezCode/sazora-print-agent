import { useState } from 'react';
const field = 'mt-2 w-full rounded-lg border bg-background p-3';
export function RemotePrinterPanel() {
  const [queues, setQueues] = useState<string[]>([]);
  const [queue, setQueue] = useState('');
  const [name, setName] = useState('');
  const [width, setWidth] = useState(80);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [printerId, setPrinterId] = useState('');
  async function load() {
    if (!window.sazoraAgent || busy) return;
    setBusy(true);
    setMessage('');
    try {
      const state = await window.sazoraAgent.readRemoteConnection();
      if (!state.ok) throw new Error(state.error);
      if (state.connection.status !== 'PAIRED')
        throw new Error('Primero empareja el equipo en Conexión con Sazora.');
      const result = await window.sazoraAgent.listPrinters();
      if (!result.ok) throw new Error(result.error);
      setQueues(result.printers.map((p) => p.name));
      setMessage(
        'Selecciona la impresora física probada. Registrar no imprime ni asigna destinos.',
      );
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
  async function save() {
    if (!window.sazoraAgent || busy) return;
    setBusy(true);
    setMessage('');
    try {
      const result = await window.sazoraAgent.registerRemotePrinter({
        name,
        localQueueName: queue,
        pdfWidth: width,
        compatibilityConfirmed: confirmed,
      });
      if (!result.ok) throw new Error(result.error);
      setPrinterId(result.printer.printerId);
      setMessage(
        `Impresora registrada en Sazora: ${result.printer.name}. No se imprimió.`,
      );
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : 'No se pudo registrar.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="mb-5 rounded-xl border bg-card p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Registrar impresora en Sazora</h2>
          <p className="mt-1 text-muted-foreground">
            Una sola inscripción por impresora física. Varios destinos pueden
            compartirla.
          </p>
        </div>
        <button
          disabled={busy}
          onClick={() => void load()}
          className="rounded-lg border px-4 py-2 font-semibold disabled:opacity-50"
        >
          Buscar impresoras
        </button>
      </div>
      <p className="mt-4 text-sm text-muted-foreground">
        Puedes usar una impresora USB o Ethernet instalada en Windows.
      </p>
      <details className="mt-3 rounded-lg border p-3 text-sm">
        <summary className="cursor-pointer font-semibold">
          ¿Cómo agregar una impresora Ethernet?
        </summary>
        <ol className="mt-3 list-inside list-decimal space-y-2">
          <li>
            Conecta la impresora al router o switch con un cable Ethernet y el
            computador a una red que pueda acceder a ella.
          </li>
          <li>
            Configura una dirección IP estable para la impresora, con ayuda del
            responsable de la red.
          </li>
          <li>
            Instala su controlador y agrégala en Windows como impresora de red.
            Imprime una página de prueba.
          </li>
          <li>
            Pulsa Buscar impresoras, selecciónala, comprueba el formato y
            regístrala en Sazora.
          </li>
          <li>Elige sus destinos en el panel de abajo.</li>
        </ol>
        <p className="mt-3 text-muted-foreground">
          No necesitas introducir la IP en Sazora: la conexión la gestiona
          Windows. Si cambias una impresora existente de USB a Ethernet,
          conserva su registro; no crees dos registros del mismo equipo físico.
          La prueba física por Ethernet aún está pendiente.
        </p>
      </details>
      {queues.length > 0 && !printerId && (
        <form
          className="mt-5 grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <label>
            Impresora física instalada
            <select
              required
              disabled={busy || !!printerId}
              className={field}
              value={queue}
              onChange={(e) => {
                setQueue(e.target.value);
                setConfirmed(false);
              }}
            >
              <option value="">Selecciona la cola de la DIG-E200I</option>
              {queues.map((q) => (
                <option key={q} value={q}>
                  {q}
                </option>
              ))}
            </select>
          </label>
          <label>
            Nombre para reconocerla en Sazora
            <input
              required
              maxLength={120}
              disabled={busy || !!printerId}
              placeholder="Por ejemplo: Caja y Barra"
              className={field}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            Perfil probado de la DIG-E200I
            <select
              disabled={busy || !!printerId}
              className={field}
              value={width}
              onChange={(e) => {
                setWidth(Number(e.target.value));
                setConfirmed(false);
              }}
            >
              <option value={72}>PDF 72 mm · experimental</option>
              <option value={80}>PDF 80 mm · piloto comprobado en papel</option>
            </select>
          </label>
          <details className="text-sm text-muted-foreground">
            <summary className="cursor-pointer">Detalles del perfil</summary>
            <p className="mt-2">
              Papel físico: 80 mm · ancho imprimible: 72 mm · resolución: 203
              DPI. El perfil de 72 mm no habilita documentos remotos de 80 mm.
              No se declara escala exacta.
            </p>
          </details>
          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              checked={confirmed}
              disabled={busy || !!printerId}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            <span>
              Probé la impresión con este formato y esta impresora no está
              registrada en otro equipo.
            </span>
          </label>
          <button
            disabled={busy || !confirmed || !queue || !!printerId}
            className="rounded-lg bg-primary px-4 py-3 font-semibold text-primary-foreground disabled:opacity-50"
          >
            {busy
              ? 'Procesando…'
              : printerId
                ? 'Registro completado'
                : 'Registrar en Sazora'}
          </button>
        </form>
      )}
      {message && (
        <p role="status" className="mt-4 rounded-lg bg-muted p-3">
          {message}
        </p>
      )}
      {printerId && (
        <div className="mt-4 space-y-3">
          <h3 className="font-bold">{name}</h3>
          <p>
            Impresora conectada a Sazora. Elige sus documentos y áreas en el
            panel de destinos de esta pantalla.
          </p>
          <button
            type="button"
            disabled={busy}
            className="rounded-lg border px-4 py-2 font-semibold disabled:opacity-50"
            onClick={() => {
              setPrinterId('');
              setQueue('');
              setName('');
              setWidth(80);
              setConfirmed(false);
              void load();
            }}
          >
            Agregar otra impresora
          </button>
          <details className="rounded-lg border p-3">
            <summary className="cursor-pointer text-sm font-semibold">
              Detalles técnicos para administración
            </summary>
            <div className="mt-3 space-y-3">
              <p>Identificador de impresora:</p>
              <code className="block break-all select-all rounded-lg border p-3">
                {printerId}
              </code>
            </div>
          </details>
        </div>
      )}
    </section>
  );
}
