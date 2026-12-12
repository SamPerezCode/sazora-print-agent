import { useState } from 'react';
import type {
  PilotSampleId,
  PilotSampleAvailability,
} from '../../../../infrastructure/printing/pilot-samples.js';

export function PilotPrintPanel() {
  const [samples, setSamples] = useState<PilotSampleAvailability[]>([]);
  const [sampleId, setSampleId] = useState<PilotSampleId>('customer-prebill');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [reviewRequired, setReviewRequired] = useState(false);
  const selected = samples.find((sample) => sample.id === sampleId);
  const button =
    'rounded-lg border px-4 py-2 text-sm font-semibold disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

  async function loadSamples() {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      if (!window.sazoraAgent)
        throw new Error('Abre esta pantalla desde Electron.');
      const response = await window.sazoraAgent.listPilotSamples();
      if (!response.ok) throw new Error(response.error);
      setSamples(response.samples);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  async function registerBarra() {
    if (busy || reviewRequired) return;
    setBusy(true);
    setMessage('');
    try {
      if (!window.sazoraAgent)
        throw new Error('Abre esta pantalla desde Electron.');
      const response = await window.sazoraAgent.registerBarraSample();
      if (!response.ok) throw new Error(response.error);
      if ('cancelled' in response) {
        setMessage(
          'Selección cancelada. No se registró ni imprimió una muestra.',
        );
        return;
      }
      setSamples(response.samples);
      setSampleId('barra-ticket');
      setMessage(
        'Muestra ficticia de Barra registrada con su huella. No se imprimió.',
      );
    } catch (error) {
      const issue = error instanceof Error ? error.message : String(error);
      // No dejar Caja seleccionada tras un rechazo de la comanda de Barra.
      setSampleId('barra-ticket');
      setSamples((current) => [
        ...current.filter((sample) => sample.id !== 'barra-ticket'),
        {
          id: 'barra-ticket',
          label: 'Comanda ficticia · Barra',
          ready: false,
          issue,
        },
      ]);
      setMessage(`La comanda seleccionada no se registró. ${issue}`);
    } finally {
      setBusy(false);
    }
  }

  async function preparePrint() {
    if (busy || reviewRequired || !selected?.ready) return;
    setBusy(true);
    setMessage('');
    try {
      if (!window.sazoraAgent)
        throw new Error('Abre esta pantalla desde Electron.');
      const response = await window.sazoraAgent.printPilotSample(sampleId);
      if (!response.ok) {
        setReviewRequired(true);
        setMessage(response.error);
        return;
      }
      const result = response.result;
      if (result.status === 'CANCELLED')
        setMessage('Cancelado. No se envió el documento.');
      else if (result.status === 'REVIEW_REQUIRED') {
        setReviewRequired(true);
        setMessage(`${result.message} Intento: ${result.attemptId}`);
      } else
        setMessage(
          `Auxiliar finalizado. Intento: ${result.attemptId}. Comprueba el papel; no es confirmación física automática.`,
        );
    } catch (error) {
      setReviewRequired(true);
      setMessage(
        `No se conoce el resultado de la solicitud. Consulta el historial y la cola antes de repetir. ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-5 rounded-xl border bg-card p-6 shadow-sm">
      <h2 className="text-xl font-bold">Prueba de impresión real</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        Caja y Barra conservan documentos y destinos diferentes. Si comparten
        impresora, cada solicitud envía una sola copia bajo el mismo bloqueo de
        cola.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          className={button}
          onClick={() => void loadSamples()}
        >
          Consultar muestras
        </button>
        <button
          type="button"
          disabled={busy || reviewRequired}
          className={button}
          onClick={() => void registerBarra()}
        >
          Seleccionar PDF ficticio de Barra
        </button>
      </div>
      {samples.length > 0 && (
        <label className="mt-4 block text-sm font-semibold">
          Documento y destino de prueba
          <select
            className="mt-2 block w-full rounded-lg border bg-card p-3"
            value={sampleId}
            disabled={busy || reviewRequired}
            onChange={(event) => {
              setSampleId(event.target.value as PilotSampleId);
              setMessage('');
            }}
          >
            {samples.map((sample) => (
              <option key={sample.id} value={sample.id}>
                {sample.label}
                {sample.pdf ? ` · PDF ${sample.pdf.pageWidthMm} mm` : ''}
                {sample.ready ? '' : ' · pendiente/no disponible'}
              </option>
            ))}
          </select>
        </label>
      )}
      {selected && !selected.ready && (
        <p className="mt-3 text-sm text-destructive" role="status">
          {selected.issue}
        </p>
      )}
      {selected?.pdf && (
        <div className="mt-3 rounded-lg bg-muted p-3 text-sm">
          <p>
            Papel físico del piloto: 80 mm · Página del documento:{' '}
            {selected.pdf.pageWidthMm} mm · Páginas: {selected.pdf.pageCount}.
          </p>
          <p>
            El PDF se conserva intacto. El perfil experimental configurado sigue
            siendo independiente del ancho del archivo.
          </p>
          {selected.pdf.warning && (
            <p className="mt-2 font-semibold">{selected.pdf.warning}</p>
          )}
        </div>
      )}
      <button
        type="button"
        onClick={() => void preparePrint()}
        disabled={busy || reviewRequired || !selected?.ready}
        className={`${button} mt-4 bg-primary text-primary-foreground`}
      >
        {busy ? 'Procesando solicitud...' : 'Preparar impresión de muestra'}
      </button>
      <p className="mt-3 text-xs text-muted-foreground">
        Muestras PDF de 72 u 80 mm sobre papel físico de 80 mm. Seleccionar un
        PDF no imprime. Antes del envío se confirma destino, impresora y archivo
        en una ventana nativa. No hay envío a respaldo ni reintentos
        automáticos.
      </p>
      {reviewRequired && (
        <p className="mt-3 text-sm text-destructive">
          Hay una solicitud que requiere revisión. Cambiar de muestra no
          desbloquea otro envío en esta pantalla.
        </p>
      )}
      {message && (
        <p
          role="status"
          className="mt-4 whitespace-pre-wrap rounded-lg bg-muted p-3 text-sm"
        >
          {message}
        </p>
      )}
    </section>
  );
}
