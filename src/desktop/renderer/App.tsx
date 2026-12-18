import { useEffect, useState } from 'react';
import { Home, Printer, Settings, CircleHelp, Wrench } from 'lucide-react';
import { RemoteConnectionPanel } from './features/config/RemoteConnectionPanel.js';
import { RemotePrinterPanel } from './features/config/RemotePrinterPanel.js';
import { RemoteDestinationsPanel } from './features/config/RemoteDestinationsPanel.js';
import { RegisteredPrintersPanel } from './features/config/RegisteredPrintersPanel.js';
import { RemoteInboxPanel } from './features/printing/RemoteInboxPanel.js';
import { WindowsPrintersPanel } from './features/printers/WindowsPrintersPanel.js';
import { LocalConfigPanel } from './features/config/LocalConfigPanel.js';
import { AttemptHistoryPanel } from './features/activity/AttemptHistoryPanel.js';
import { PilotPrintPanel } from './features/printing/PilotPrintPanel.js';
import { PrinterQueueEditor } from './features/config/PrinterQueueEditor.js';
import { CatalogPanel } from './features/config/CatalogPanel.js';
import { DestinationAssignmentEditor } from './features/config/DestinationAssignmentEditor.js';
import { HelpPanel } from './features/agent/HelpPanel.js';
import type { RemoteConnection } from './agent-api.js';
import sazoraLogo from '../../../resources/branding/sazora.png';

const pages = [
  {
    id: 'inicio',
    label: 'Inicio',
    icon: Home,
    description: 'Controla la impresión de esta sede.',
  },
  {
    id: 'impresoras',
    label: 'Impresoras y destinos',
    icon: Printer,
    description: 'Elige dónde se imprimen Caja, Barra y Cocina.',
  },
  {
    id: 'conexion',
    label: 'Conexión',
    icon: Settings,
    description: 'Vincula este computador con tu sede de Sazora.',
  },
  {
    id: 'ayuda',
    label: 'Ayuda',
    icon: CircleHelp,
    description: 'Configuración, uso diario y solución de problemas.',
  },
  {
    id: 'avanzado',
    label: 'Herramientas avanzadas',
    icon: Wrench,
    description: 'Diagnóstico y pruebas locales para soporte.',
  },
];

export function App() {
  const [page, setPage] = useState('inicio');
  const [connection, setConnection] = useState<RemoteConnection | null>(null);
  const [connectionError, setConnectionError] = useState('');
  async function readConnection() {
    if (!window.sazoraAgent) return;
    try {
      const result = await window.sazoraAgent.readRemoteConnection();
      if (!result.ok) throw new Error(result.error);
      setConnection(result.connection);
      setConnectionError('');
    } catch {
      setConnectionError(
        'No se pudo leer la conexión. Revisa la sección Conexión.',
      );
    }
  }
  useEffect(() => {
    void readConnection();
  }, [page]);
  const paired = connection?.status === 'PAIRED';
  const current = pages.find((p) => p.id === page)!;
  return (
    <div className="min-h-screen bg-background text-foreground md:flex">
      <aside className="flex shrink-0 flex-col bg-sidebar p-4 text-sidebar-foreground md:sticky md:top-0 md:h-screen md:w-60">
        <div className="flex items-center gap-3 px-3 py-6">
          <span
            className="relative h-18 w-10 shrink-0 overflow-hidden"
            aria-hidden="true"
          >
            <img
              src={sazoraLogo}
              alt=""
              className="absolute -left-11 -top-5 w-32 max-w-none"
            />
          </span>
          <div>
            <div className="font-bold tracking-wide">SAZORA</div>
            <p className="text-sm opacity-75">Agente de impresión</p>
          </div>
        </div>
        <nav
          className="flex flex-wrap gap-1 md:flex-col"
          aria-label="Navegación principal"
        >
          {pages.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-current={page === p.id ? 'page' : undefined}
              onClick={() => setPage(p.id)}
              className={`flex items-center gap-3 rounded-xl px-4 py-3 text-left text-sm font-semibold ${p.id === 'avanzado' ? 'mt-4 opacity-80' : ''} ${page === p.id ? 'bg-primary text-primary-foreground' : 'hover:bg-sidebar-accent'}`}
            >
              <p.icon size={18} aria-hidden="true" />
              {p.label}
            </button>
          ))}
        </nav>
        <div className="mt-auto border-t border-sidebar-border px-3 pt-5 text-sm">
          <p className="font-semibold">
            {paired ? connection.name : 'Este computador'}
          </p>
          <p className="mt-1 opacity-75">
            {paired ? 'Vinculado con Sazora' : 'Conexión por configurar'}
          </p>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-5 lg:p-8">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">{current.label}</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {current.description}
            </p>
          </div>
          {page !== 'ayuda' && (
            <button
              type="button"
              onClick={() => setPage('ayuda')}
              className="flex items-center gap-2 rounded-lg border bg-card px-4 py-2 text-sm font-semibold"
            >
              <CircleHelp size={16} />
              Cómo funciona
            </button>
          )}
        </header>
        {connectionError && (
          <p role="alert" className="mb-4 rounded-lg border p-3">
            {connectionError}
          </p>
        )}
        <div hidden={page !== 'inicio'}>
          {!paired && (
            <section className="mb-5 rounded-xl border bg-card p-6 shadow-sm">
              <h2 className="text-xl font-bold">
                Prepara este equipo en tres pasos
              </h2>
              <ol className="my-4 list-inside list-decimal space-y-2">
                <li>Conecta el computador con tu sede.</li>
                <li>Registra la impresora y elige sus destinos.</li>
                <li>Activa la impresión automática.</li>
              </ol>
              <button
                type="button"
                onClick={() => setPage('conexion')}
                className="rounded-lg bg-primary px-4 py-3 font-semibold text-primary-foreground"
              >
                1. Conectar con Sazora
              </button>
              <button
                type="button"
                onClick={() => setPage('impresoras')}
                className="ml-3 rounded-lg border px-4 py-3 font-semibold"
              >
                2. Configurar impresoras
              </button>
            </section>
          )}
          <RemoteInboxPanel connected={paired} />
          <div className="grid gap-4 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setPage('impresoras')}
              className="rounded-xl border bg-card p-5 text-left"
            >
              <span className="font-semibold">¿Dónde sale cada documento?</span>
              <span className="mt-1 block text-sm text-muted-foreground">
                Consulta o cambia los destinos de tus impresoras.
              </span>
            </button>
            <button
              type="button"
              onClick={() => setPage('ayuda')}
              className="rounded-xl border bg-card p-5 text-left"
            >
              <span className="font-semibold">¿No salió el papel?</span>
              <span className="mt-1 block text-sm text-muted-foreground">
                Revisa conexión, papel y estado del envío antes de repetirlo.
              </span>
            </button>
          </div>
        </div>
        <div hidden={page !== 'conexion'}>
          <RemoteConnectionPanel />
        </div>
        <div hidden={page !== 'impresoras'}>
          <p className="mb-5 rounded-lg bg-muted p-4 text-sm">
            Para cambiar impresoras o destinos, pausa primero la impresión desde
            Inicio. Registra cada impresora una sola vez; después asígnale uno o
            varios destinos.
          </p>
          <RemoteDestinationsPanel />
          <RegisteredPrintersPanel />
          <details className="mb-5 rounded-xl border bg-card p-5">
            <summary className="cursor-pointer font-semibold">
              Agregar una impresora USB o de red
            </summary>
            <div className="mt-4">
              <RemotePrinterPanel />
            </div>
          </details>
        </div>
        <div hidden={page !== 'ayuda'}>
          <HelpPanel />
        </div>
        <div hidden={page !== 'avanzado'}>
          <p className="mb-5 rounded-lg bg-muted p-4 text-sm">
            Estas herramientas son para soporte. Las pruebas locales son
            independientes de las impresoras y los destinos guardados en Sazora.
          </p>
          <details className="mb-4 rounded-xl border bg-card p-5">
            <summary className="cursor-pointer font-semibold">
              Impresoras de Windows y configuración del piloto
            </summary>
            <div className="mt-4">
              <WindowsPrintersPanel />
              <LocalConfigPanel />
              <PrinterQueueEditor />
            </div>
          </details>
          <details className="mb-4 rounded-xl border bg-card p-5">
            <summary className="cursor-pointer font-semibold">
              Historial de pruebas locales
            </summary>
            <div className="mt-4">
              <AttemptHistoryPanel />
            </div>
          </details>
          <details className="mb-4 rounded-xl border bg-card p-5">
            <summary className="cursor-pointer font-semibold">
              Catálogo y muestras del piloto
            </summary>
            <div className="mt-4">
              <CatalogPanel />
              <DestinationAssignmentEditor />
              <PilotPrintPanel />
            </div>
          </details>
        </div>
      </main>
    </div>
  );
}
