import { useState, type ReactNode } from 'react';
import {
  Home,
  Printer,
  ListChecks,
  Settings,
  Stethoscope,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  HelpCircle,
  Info,
  Clock,
  Power,
  FileDown,
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import {
  assignedPrinter,
  destinationName,
  destinations,
  jobs,
  printerId,
  profile,
  removePrinter,
  savePrinter,
  windowsPrinters,
  type Destination,
  type Job,
  type JobStatus,
  type PrinterConfig,
  type PrinterState,
} from './data';

type Section = 'inicio' | 'impresoras' | 'actividad' | 'config';
type Manual = 'ok' | 'problemas' | 'no-salio' | null;
type LastTest = { printer: string; destino: string; manual: Manual };

const btn =
  'inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50 disabled:cursor-not-allowed';
const primary = `${btn} bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm`;
const outline = `${btn} border border-input bg-card text-foreground hover:bg-muted`;

function Card({
  title,
  children,
  action,
  className,
}: {
  title?: string;
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn('rounded-xl border bg-card p-5 shadow-sm', className)}
    >
      {title && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-bold text-foreground">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

type Tone = 'ok' | 'warn' | 'err' | 'info' | 'neutral';
const toneCls: Record<Tone, string> = {
  ok: 'bg-success-soft text-success',
  warn: 'bg-warning-soft text-warning',
  err: 'bg-danger-soft text-destructive',
  info: 'bg-accent text-accent-foreground',
  neutral: 'bg-muted text-muted-foreground',
};
const toneIcon: Record<Tone, typeof Info> = {
  ok: CheckCircle2,
  warn: AlertTriangle,
  err: XCircle,
  info: Info,
  neutral: HelpCircle,
};
function Pill({ tone, children }: { tone: Tone; children: ReactNode }) {
  const I = toneIcon[tone];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold',
        toneCls[tone],
      )}
    >
      <I className="size-3.5" aria-hidden />
      {children}
    </span>
  );
}
function Notice({ tone, children }: { tone: Tone; children: ReactNode }) {
  const I = toneIcon[tone];
  return (
    <div className={cn('flex gap-2 rounded-lg p-3 text-sm', toneCls[tone])}>
      <I className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div>{children}</div>
    </div>
  );
}
const statusTone = (s: JobStatus): Tone =>
  s === 'Aceptado por la cola de Windows'
    ? 'ok'
    : s === 'Error antes del envío'
      ? 'err'
      : s === 'Resultado incierto'
        ? 'warn'
        : 'neutral';
function Row({ k, v }: { k: string; v: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b py-2 text-sm last:border-0">
      <span className="text-muted-foreground">{k}</span>
      <span className="text-right font-medium">{v}</span>
    </div>
  );
}
function DestinationTags({ ids }: { ids: string[] }) {
  return (
    <div className="flex flex-wrap gap-2">
      {ids.map((id) => {
        const d = destinations.find((item) => item.id === id);
        return (
          <span
            key={id}
            className={cn(
              'rounded-full px-2.5 py-1 text-xs font-semibold',
              d?.tipo === 'documento'
                ? 'bg-accent text-accent-foreground'
                : 'bg-secondary text-secondary-foreground',
            )}
          >
            {destinationName(id)}
          </span>
        );
      })}
    </div>
  );
}

export function PrintAgent() {
  const [section, setSection] = useState<Section>('inicio');
  const [collapsed, setCollapsed] = useState(false);
  const [printers, setPrinters] = useState<PrinterConfig[]>([]);
  const [lastTest, setLastTest] = useState<LastTest | null>(null);
  const [testId, setTestId] = useState<string | null>(null);
  const [diagId, setDiagId] = useState<string | null | undefined>(undefined);
  const [desktopOpen, setDesktopOpen] = useState(false);
  const testPrinter = printers.find((p) => p.id === testId);
  const diagPrinter = printers.find((p) => p.id === diagId);

  const nav = [
    { id: 'inicio' as const, label: 'Inicio', icon: Home },
    { id: 'impresoras' as const, label: 'Impresoras', icon: Printer },
    { id: 'actividad' as const, label: 'Actividad', icon: ListChecks },
    { id: 'config' as const, label: 'Configuración', icon: Settings },
  ];
  const titles: Record<Section, [string, string]> = {
    inicio: ['Inicio', 'Estado del agente de impresión'],
    impresoras: ['Impresoras', 'Impresoras físicas y asignaciones por destino'],
    actividad: ['Actividad', 'Trabajos de impresión recientes'],
    config: ['Configuración', 'Equipo, entorno y diagnóstico'],
  };

  return (
    <div className="flex h-screen min-h-[600px] gap-3 bg-background p-3 font-sans text-foreground">
      <aside
        className={cn(
          'flex shrink-0 flex-col rounded-2xl bg-sidebar p-3 text-sidebar-foreground transition-all',
          collapsed ? 'w-16' : 'w-56',
        )}
      >
        <div className="mb-4 flex items-center justify-between px-1">
          {!collapsed && (
            <div>
              <div className="text-xl font-extrabold leading-none text-primary">
                𝓢
              </div>
              <div className="text-xs font-bold tracking-wider text-sidebar-accent-foreground">
                SAZORA
              </div>
              <div className="text-[11px] opacity-80">Print Agent</div>
            </div>
          )}
          <button
            className="rounded p-1 hover:bg-sidebar-accent focus-visible:outline-2 focus-visible:outline-ring"
            onClick={() => setCollapsed(!collapsed)}
            aria-label={collapsed ? 'Expandir menú' : 'Contraer menú'}
          >
            {collapsed ? (
              <ChevronRight className="size-4" />
            ) : (
              <ChevronLeft className="size-4" />
            )}
          </button>
        </div>
        <nav className="flex flex-col gap-1" aria-label="Secciones">
          {nav.map((n) => (
            <button
              key={n.id}
              onClick={() => setSection(n.id)}
              aria-current={section === n.id ? 'page' : undefined}
              title={n.label}
              className={cn(
                'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-ring',
                section === n.id
                  ? 'bg-sidebar-primary text-sidebar-primary-foreground shadow'
                  : 'hover:bg-sidebar-accent',
              )}
            >
              <n.icon className="size-4 shrink-0" aria-hidden />
              {!collapsed && n.label}
            </button>
          ))}
        </nav>
        <div className="mt-auto space-y-2">
          <button
            onClick={() => setDiagId(null)}
            title="Diagnóstico"
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm hover:bg-sidebar-accent focus-visible:outline-2 focus-visible:outline-ring"
          >
            <Stethoscope className="size-4 shrink-0" aria-hidden />
            {!collapsed && 'Diagnóstico'}
          </button>
          <div className="rounded-xl border border-sidebar-border p-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="grid size-7 shrink-0 place-items-center rounded-md bg-primary text-[10px] font-bold text-primary-foreground">
                PL
              </span>
              {!collapsed && (
                <div>
                  <div className="font-bold text-sidebar-accent-foreground">
                    Piloto local
                  </div>
                  <div className="opacity-80">CAJA-DEMO-01</div>
                </div>
              )}
            </div>
          </div>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card px-6 py-4 shadow-sm">
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-extrabold">
              {titles[section][0]}
            </h1>
            <p className="text-sm text-muted-foreground">
              {titles[section][1]}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-accent px-3 py-1 text-xs font-bold text-accent-foreground">
              Piloto local
            </span>
            <span className="text-xs text-muted-foreground">
              Datos de demostración. Este prototipo no imprime
            </span>
          </div>
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto pb-4">
          {section === 'inicio' && (
            <Inicio
              printers={printers}
              lastTest={lastTest}
              go={setSection}
              openTest={setTestId}
            />
          )}
          {section === 'impresoras' && (
            <Impresoras
              printers={printers}
              onSave={(p) => setPrinters((all) => savePrinter(all, p))}
              onRemove={(id) => setPrinters((all) => removePrinter(all, id))}
              openTest={setTestId}
              openDiag={setDiagId}
            />
          )}
          {section === 'actividad' && <Actividad />}
          {section === 'config' && (
            <Configuracion
              printers={printers}
              openDiag={() => setDiagId(null)}
              openDesktop={() => setDesktopOpen(true)}
            />
          )}
        </main>
      </div>
      {testPrinter && (
        <TestModal
          key={testPrinter.id}
          open
          onOpenChange={(o) => !o && setTestId(null)}
          config={testPrinter}
          onResult={(manual, destino) =>
            setLastTest({ printer: testPrinter.name, destino, manual })
          }
        />
      )}
      <DiagModal
        open={diagId !== undefined}
        onOpenChange={(o) => !o && setDiagId(undefined)}
        printers={printers}
        selected={diagPrinter}
      />
      <DesktopModal open={desktopOpen} onOpenChange={setDesktopOpen} />
    </div>
  );
}

const manualText: Record<Exclude<Manual, null>, [string, Tone]> = {
  ok: ['Confirmé que salió correctamente', 'ok'],
  problemas: ['Salió con problemas', 'warn'],
  'no-salio': ['No salió / no puedo confirmarlo', 'err'],
};

function Inicio({
  printers,
  lastTest,
  go,
  openTest,
}: {
  printers: PrinterConfig[];
  lastTest: LastTest | null;
  go: (s: Section) => void;
  openTest: (id: string) => void;
}) {
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Card title="Motor del agente">
        <Pill tone="ok">En ejecución</Pill>
        <p className="mt-2 text-xs text-muted-foreground">
          Dato simulado: el prototipo no consulta un servicio real.
        </p>
      </Card>
      <Card title="Backend Sazora">
        <Pill tone="neutral">Sin vincular</Pill>
        <p className="mt-2 text-xs text-muted-foreground">
          Las áreas y documentos definitivos procederán del backend.
        </p>
      </Card>
      <Card
        title={`Impresoras físicas (${printers.length})`}
        className="lg:col-span-2"
        action={
          <button className={outline} onClick={() => go('impresoras')}>
            Gestionar impresoras
          </button>
        }
      >
        {printers.length ? (
          <div className="space-y-4">
            {printers.map((p) => (
              <div key={p.id} className="rounded-lg border p-3">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <b className="text-sm">{p.name}</b>
                    <span className="ml-2 text-xs text-muted-foreground">
                      {p.port} · un agente responsable
                    </span>
                  </div>
                  <button
                    className={cn(outline, 'px-3 py-1 text-xs')}
                    onClick={() => openTest(p.id)}
                  >
                    Preparar prueba
                  </button>
                </div>
                <DestinationTags ids={p.destinos} />
              </div>
            ))}
          </div>
        ) : (
          <Notice tone="info">
            Aún no hay impresoras configuradas. Registra cada equipo físico una
            sola vez y asígnale uno o varios destinos.
          </Notice>
        )}
      </Card>
      <Card title="Última prueba del agente">
        {lastTest ? (
          <div className="space-y-2">
            <Pill tone="ok">Aceptado por la cola de Windows — simulado</Pill>
            <Row k="Destino solicitado" v={lastTest.destino} />
            <Row k="Impresora física utilizada" v={lastTest.printer} />
            <div className="pt-2 text-sm">
              {lastTest.manual ? (
                <>
                  Verificación manual:{' '}
                  <Pill tone={manualText[lastTest.manual][1]}>
                    {manualText[lastTest.manual][0]}
                  </Pill>
                </>
              ) : (
                <span className="text-muted-foreground">
                  Sin verificación manual registrada.
                </span>
              )}
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            Todavía no se ha preparado ninguna prueba desde el agente.
          </p>
        )}
      </Card>
      <Card
        title="Actividad reciente"
        action={
          <button className={outline} onClick={() => go('actividad')}>
            Ver actividad
          </button>
        }
      >
        <ul className="space-y-2">
          {jobs.slice(0, 3).map((j) => (
            <li
              key={j.id}
              className="flex items-center justify-between gap-2 text-sm"
            >
              <span className="text-muted-foreground">
                {j.destino} → {j.impresora}
              </span>
              <Pill tone={statusTone(j.estado)}>{j.estado}</Pill>
            </li>
          ))}
        </ul>
      </Card>
      <Card title="Comportamiento simulado" className="lg:col-span-2">
        <p className="text-sm">
          Cada impresora procesa sus trabajos en secuencia, aunque vengan de
          Caja, Barra u otras áreas. Compartir impresora no duplica trabajos; un
          problema solo detiene la cola del equipo afectado.
        </p>
        <p className="mt-2 text-xs text-muted-foreground">
          “Aceptado por Windows” no confirma la impresión física. Un resultado
          incierto nunca se reintenta automáticamente.
        </p>
      </Card>
    </div>
  );
}

const states: { id: PrinterState; label: string }[] = [
  { id: 'configurada', label: 'Normal' },
  { id: 'sin-impresoras', label: 'Sin impresoras' },
  { id: 'no-encontrada', label: 'No encontrada' },
  { id: 'error-cola', label: 'Error de cola' },
  { id: 'fisico-no-disponible', label: 'Estado físico' },
];

function Impresoras({
  printers,
  onSave,
  onRemove,
  openTest,
  openDiag,
}: {
  printers: PrinterConfig[];
  onSave: (p: PrinterConfig) => void;
  onRemove: (id: string) => void;
  openTest: (id: string) => void;
  openDiag: (id: string) => void;
}) {
  const [sim, setSim] = useState<PrinterState>('configurada');
  const [wizard, setWizard] = useState(printers.length === 0);
  const [step, setStep] = useState(1);
  const [sel, setSel] = useState('');
  const [dests, setDests] = useState<string[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [removeId, setRemoveId] = useState<string | null>(null);
  const selected = windowsPrinters.find((p) => p.name === sel);
  const editing = printers.find((p) => p.id === editingId);
  const draft: PrinterConfig | null = selected
    ? {
        id: editingId ?? printerId(selected.name),
        name: selected.name,
        driver: selected.driver,
        port: selected.port,
        destinos: dests,
      }
    : null;
  const list = sim === 'sin-impresoras' ? [] : windowsPrinters;
  const removing = printers.find((p) => p.id === removeId);
  const transfers = draft
    ? printers
        .filter((p) => p.id !== draft.id)
        .flatMap((p) =>
          p.destinos
            .filter((d) => draft.destinos.includes(d))
            .map((d) => ({ destino: destinationName(d), desde: p.name })),
        )
    : [];
  const added =
    draft?.destinos.filter((d) => !editing?.destinos.includes(d)) ?? [];
  const removed =
    editing?.destinos.filter((d) => !draft?.destinos.includes(d)) ?? [];

  const startWizard = (p?: PrinterConfig, at = 1) => {
    setEditingId(p?.id ?? null);
    setSel(p?.name ?? '');
    setDests(p ? [...p.destinos] : []);
    setStep(at);
    setErr('');
    setWizard(true);
  };
  const choosePrinter = (name: string) => {
    const existing = printers.find((p) => p.name === name);
    setSel(name);
    setEditingId(existing?.id ?? null);
    setDests(existing ? [...existing.destinos] : []);
    setErr('');
  };
  const next = () => {
    if (step === 1 && !selected)
      return setErr('Selecciona una impresora para continuar.');
    if (step === 2 && dests.length === 0)
      return setErr('Selecciona al menos un destino para continuar.');
    setErr('');
    setStep(step + 1);
  };
  const commit = () => {
    if (!draft) return;
    onSave(draft);
    setConfirm(false);
    setWizard(false);
    setErr('');
  };
  const requestSave = () => {
    if (transfers.length) setConfirm(true);
    else commit();
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed bg-card px-4 py-2 text-xs">
        <span className="font-semibold text-muted-foreground">
          Simular estado (demo):
        </span>
        {states.map((s) => (
          <button
            key={s.id}
            onClick={() => setSim(s.id)}
            aria-pressed={sim === s.id}
            className={cn(
              'rounded-full border px-3 py-1 focus-visible:outline-2 focus-visible:outline-ring',
              sim === s.id &&
                'border-primary bg-accent font-semibold text-accent-foreground',
            )}
          >
            {s.label}
          </button>
        ))}
      </div>
      {sim === 'no-encontrada' && (
        <Notice tone="err">
          <b>Impresora no encontrada.</b> Revisa el cable USB y que esté
          encendida; luego vuelve a seleccionarla.
        </Notice>
      )}
      {sim === 'error-cola' && (
        <Notice tone="err">
          <b>Error de acceso a la cola.</b> Solo se ven afectados los trabajos
          de esta impresora; las demás pueden continuar.
        </Notice>
      )}
      {sim === 'fisico-no-disponible' && (
        <Notice tone="info">
          <b>Estado físico no disponible.</b> Verifica el papel a simple vista
          antes de imprimir.
        </Notice>
      )}

      {!wizard && (
        <>
          <div className="flex justify-end">
            <button className={primary} onClick={() => startWizard()}>
              <Plus className="size-4" />
              Añadir impresora
            </button>
          </div>
          {printers.length === 0 && (
            <Card>
              <Notice tone="info">
                No hay impresoras registradas. Usa “Añadir impresora” para
                empezar.
              </Notice>
            </Card>
          )}
          {printers.map((p) => (
            <Card
              key={p.id}
              title={p.name}
              action={<Pill tone="ok">Configurada · simulado</Pill>}
            >
              <div className="grid gap-x-8 md:grid-cols-2">
                <div>
                  <Row
                    k="Conexión y puerto"
                    v={`${profile.conexion} · ${p.port}`}
                  />
                  <Row k="Controlador" v={p.driver} />
                  <Row k="Agente responsable" v="CAJA-DEMO-01" />
                </div>
                <div>
                  <Row k="Perfil" v={profile.modelo} />
                  <Row
                    k="Papel / imprimible"
                    v={`${profile.papel} / ${profile.ancho}`}
                  />
                  <Row k="Resolución" v={profile.dpi} />
                </div>
              </div>
              <div className="my-3">
                <p className="mb-2 text-xs font-semibold text-muted-foreground">
                  DESTINOS ASIGNADOS
                </p>
                <DestinationTags ids={p.destinos} />
              </div>
              <div className="flex flex-wrap gap-2 border-t pt-3">
                <button className={outline} onClick={() => startWizard(p, 2)}>
                  Editar destinos
                </button>
                <button className={outline} onClick={() => startWizard(p, 1)}>
                  Editar configuración
                </button>
                <button className={primary} onClick={() => openTest(p.id)}>
                  Preparar prueba
                </button>
                <button className={outline} onClick={() => openDiag(p.id)}>
                  Diagnóstico
                </button>
                <button
                  className={cn(outline, 'ml-auto text-destructive')}
                  onClick={() => setRemoveId(p.id)}
                >
                  <Trash2 className="size-4" />
                  Quitar
                </button>
              </div>
            </Card>
          ))}
        </>
      )}

      {wizard && (
        <Card
          title={editing ? `Editar ${editing.name}` : 'Registrar impresora'}
          action={
            <span className="text-xs text-muted-foreground">
              Paso {step} de 4
            </span>
          }
        >
          <ol className="mb-4 flex gap-2 text-xs">
            {['Impresora', 'Destinos', 'Perfil', 'Guardar'].map((l, i) => (
              <li
                key={l}
                className={cn(
                  'flex-1 rounded-full py-1 text-center font-semibold',
                  i + 1 <= step
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted text-muted-foreground',
                )}
              >
                {i + 1}. {l}
              </li>
            ))}
          </ol>
          {step === 1 &&
            (list.length === 0 ? (
              <Notice tone="warn">
                <b>Sin impresoras detectadas.</b> Instala la impresora en
                Windows y vuelve aquí.
              </Notice>
            ) : (
              <fieldset aria-describedby={err ? 'err' : undefined}>
                <legend className="mb-2 text-sm font-semibold">
                  Impresoras instaladas en Windows (lista simulada)
                </legend>
                <div className="space-y-2">
                  {list.map((p) => {
                    const existing = printers.some(
                      (item) => item.name === p.name,
                    );
                    return (
                      <label
                        key={p.name}
                        className={cn(
                          'flex cursor-pointer items-start gap-3 rounded-lg border p-3 focus-within:outline-2 focus-within:outline-ring',
                          sel === p.name && 'border-primary bg-accent',
                        )}
                      >
                        <input
                          type="radio"
                          name="printer"
                          className="mt-1 accent-primary"
                          checked={sel === p.name}
                          onChange={() => choosePrinter(p.name)}
                        />
                        <div className="text-sm">
                          <div className="font-semibold">
                            {p.name}{' '}
                            {existing && (
                              <span className="ml-1 text-xs text-accent-foreground">
                                · registrada: se abrirá su edición
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            Controlador: {p.driver} · Puerto: {p.port}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  Cada impresora física se registra una sola vez y tiene un
                  único agente responsable.
                </p>
              </fieldset>
            ))}
          {step === 2 && (
            <fieldset aria-describedby="destinos-ayuda err">
              <legend className="mb-2 text-sm font-semibold">
                Destinos que utilizarán esta impresora
              </legend>
              <p
                id="destinos-ayuda"
                className="mb-3 text-sm text-muted-foreground"
              >
                Selecciona los destinos que utilizarán esta impresora. Varios
                destinos pueden compartirla; cada destino solo puede tener una
                impresora asignada.
              </p>
              <div className="grid gap-4 md:grid-cols-2">
                {(['documento', 'preparacion'] as const).map((kind) => (
                  <div key={kind}>
                    <h3 className="mb-2 text-sm font-bold">
                      {kind === 'documento'
                        ? 'Documentos de caja'
                        : 'Áreas de preparación'}
                    </h3>
                    <div className="space-y-2">
                      {destinations
                        .filter((d) => d.tipo === kind)
                        .map((d) => {
                          const assigned = assignedPrinter(printers, d.id);
                          const own = assigned?.id === editingId;
                          const status = !assigned
                            ? 'Sin asignar'
                            : own
                              ? 'Asignado a esta impresora'
                              : `Asignado a otra impresora: ${assigned.name}`;
                          return (
                            <label
                              key={d.id}
                              className={cn(
                                'flex cursor-pointer items-start gap-3 rounded-lg border p-3 focus-within:outline-2 focus-within:outline-ring',
                                dests.includes(d.id) &&
                                  'border-primary bg-accent',
                              )}
                            >
                              <input
                                type="checkbox"
                                className="mt-1 accent-primary"
                                checked={dests.includes(d.id)}
                                onChange={() =>
                                  setDests((all) =>
                                    all.includes(d.id)
                                      ? all.filter((id) => id !== d.id)
                                      : [...all, d.id],
                                  )
                                }
                              />
                              <span>
                                <span className="block text-sm font-semibold">
                                  {d.nombre}
                                </span>
                                <span className="text-xs text-muted-foreground">
                                  {status}
                                </span>
                              </span>
                            </label>
                          );
                        })}
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-3">
                <Notice tone="info">
                  Si seleccionas un destino de otra impresora, se pedirá
                  confirmación antes de trasladarlo. No se crean copias
                  automáticas.
                </Notice>
              </div>
            </fieldset>
          )}
          {step === 3 && (
            <div>
              <p className="mb-2 text-sm font-semibold">
                Perfil del equipo del piloto
              </p>
              {Object.entries({
                Modelo: profile.modelo,
                Conexión: profile.conexion,
                Papel: profile.papel,
                'Ancho imprimible': profile.ancho,
                Resolución: profile.dpi,
                Corte: profile.corte,
              }).map(([k, v]) => (
                <Row key={k} k={k} v={v} />
              ))}
            </div>
          )}
          {step === 4 && draft && (
            <div className="space-y-3">
              <div>
                <Row k="Impresora física" v={draft.name} />
                <Row
                  k="Conexión y puerto"
                  v={`${profile.conexion} · ${draft.port}`}
                />
                <Row k="Perfil" v={`${profile.modelo} · ${profile.papel}`} />
              </div>
              <div>
                <p className="mb-2 text-sm font-semibold">Todos sus destinos</p>
                <DestinationTags ids={draft.destinos} />
              </div>
              <div className="rounded-lg border p-3 text-sm">
                <p className="mb-1 font-semibold">
                  Cambios de asignación pendientes
                </p>
                {added.length === 0 && removed.length === 0 ? (
                  <p className="text-muted-foreground">Sin cambios.</p>
                ) : (
                  <ul className="list-disc space-y-1 pl-5">
                    {added.map((d) => (
                      <li key={`a-${d}`}>
                        Asignar {destinationName(d)} a esta impresora.
                      </li>
                    ))}
                    {removed.map((d) => (
                      <li key={`r-${d}`}>
                        Quitar {destinationName(d)}: quedará sin asignar.
                      </li>
                    ))}
                  </ul>
                )}
                {transfers.length > 0 && (
                  <p className="mt-2 font-medium text-warning">
                    Los traslados desde otras impresoras requieren confirmación.
                  </p>
                )}
              </div>
              <Notice tone="info">
                Guardar configuración nunca imprime. La prueba se prepara
                después, de forma explícita.
              </Notice>
            </div>
          )}
          {err && (
            <p
              id="err"
              role="alert"
              className="mt-2 text-sm font-medium text-destructive"
            >
              {err}
            </p>
          )}
          <div className="mt-4 flex justify-between gap-2">
            <button
              className={outline}
              onClick={() => (step > 1 ? setStep(step - 1) : setWizard(false))}
              disabled={step === 1 && printers.length === 0}
            >
              {step > 1 ? 'Atrás' : 'Cancelar'}
            </button>
            {step < 4 ? (
              <button
                className={primary}
                onClick={next}
                disabled={step === 1 && list.length === 0}
              >
                Continuar
              </button>
            ) : (
              <button className={primary} onClick={requestSave}>
                Guardar configuración
              </button>
            )}
          </div>
        </Card>
      )}

      {!wizard && (
        <Card title="Asignaciones por destino">
          <div className="grid gap-5 md:grid-cols-2">
            {(['documento', 'preparacion'] as const).map((kind) => (
              <div key={kind}>
                <h3 className="mb-2 text-sm font-bold">
                  {kind === 'documento'
                    ? 'Documentos de caja'
                    : 'Áreas de preparación'}
                </h3>
                {destinations
                  .filter((d) => d.tipo === kind)
                  .map((d) => (
                    <Row
                      key={d.id}
                      k={d.nombre}
                      v={assignedPrinter(printers, d.id)?.name ?? 'Sin asignar'}
                    />
                  ))}
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Las áreas mostradas son ejemplos; sus nombres e identificadores
            llegarán del backend. El diseño admite más áreas sin cambiar el
            modelo.
          </p>
        </Card>
      )}

      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmar traslado de destinos</DialogTitle>
            <DialogDescription>
              Cada destino tendrá una única impresora asignada.
            </DialogDescription>
          </DialogHeader>
          <ul className="list-disc space-y-2 pl-5 text-sm">
            {transfers.map((t) => (
              <li key={t.destino}>
                <b>{t.destino}</b> se trasladará de {t.desde} a {draft?.name}.
              </li>
            ))}
          </ul>
          <Notice tone="warn">
            Al confirmar, el destino se quitará de su impresora anterior. No se
            generarán copias adicionales.
          </Notice>
          <DialogFooter>
            <button className={outline} onClick={() => setConfirm(false)}>
              Cancelar
            </button>
            <button className={primary} onClick={commit}>
              Confirmar traslado y guardar
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!removing} onOpenChange={(o) => !o && setRemoveId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Quitar impresora</DialogTitle>
            <DialogDescription>{removing?.name}</DialogDescription>
          </DialogHeader>
          {removing && (
            <>
              <p className="text-sm">
                Estos destinos quedarán <b>sin asignar</b>:
              </p>
              <DestinationTags ids={removing.destinos} />
              <Notice tone="warn">
                No se reasignarán automáticamente a ninguna otra impresora.
              </Notice>
            </>
          )}
          <DialogFooter>
            <button className={outline} onClick={() => setRemoveId(null)}>
              Cancelar
            </button>
            <button
              className={cn(
                primary,
                'bg-destructive text-destructive-foreground',
              )}
              onClick={() => {
                if (removing) onRemove(removing.id);
                setRemoveId(null);
                if (printers.length === 1) setWizard(true);
              }}
            >
              Quitar impresora
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Ticket({
  destino,
  printerName,
}: {
  destino: Destination;
  printerName: string;
}) {
  const caja = destino.tipo === 'documento';
  return (
    <div className="mx-auto w-[272px] bg-card p-4 font-mono text-[12px] leading-snug text-foreground shadow-md ring-1 ring-border">
      <div className="text-center">
        <div className="text-base font-bold">SAZORA</div>
        <div className="font-bold">
          {caja ? 'PRECUENTA FICTICIA' : 'COMANDA FICTICIA'}
        </div>
        <div className="text-[11px]">
          DOCUMENTO DE PRUEBA — SIN VALOR COMERCIAL
        </div>
      </div>
      <div className="my-2 border-t border-dashed border-current" />
      <div>Destino: {destino.nombre}</div>
      <div>Impresora: {printerName}</div>
      <div className="my-2 border-t border-dashed border-current" />
      {caja ? (
        <>
          <div>Mesa: 12</div>
          <div>2 × Producto de muestra</div>
          <div>1 × Bebida ficticia</div>
          <div className="font-bold">Total de muestra: $ 24.000</div>
        </>
      ) : (
        <>
          <div>Pedido: DEMO-1042 · Mesa 12</div>
          <div>2 × Producto de muestra</div>
          <div className="font-bold">ADVERTENCIA: SIN CEBOLLA</div>
          <div className="font-bold">ALERGIA: FRUTOS SECOS</div>
        </>
      )}
      <div className="my-2 border-t border-dashed border-current" />
      <div className="text-center font-bold">FIN DE PRUEBA</div>
      <div className="mt-2 text-center text-[10px] opacity-60">
        Contenido orientativo: el definitivo procederá del backend
      </div>
    </div>
  );
}

function TestModal({
  open,
  onOpenChange,
  config,
  onResult,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  config: PrinterConfig;
  onResult: (m: Manual, destino: string) => void;
}) {
  const [destinoId, setDestinoId] = useState(config.destinos[0] ?? 'caja');
  const [sent, setSent] = useState(false);
  const [manual, setManual] = useState<Manual>(null);
  const destino =
    destinations.find((d) => d.id === destinoId) ?? destinations[0]!;
  const close = (o: boolean) => {
    onOpenChange(o);
    if (!o) {
      setSent(false);
      setManual(null);
    }
  };
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Preparar prueba</DialogTitle>
          <DialogDescription>
            Elige un solo destino. La prueba genera un único trabajo simulado.
          </DialogDescription>
        </DialogHeader>
        <label className="text-sm font-medium">
          Destino solicitado
          <select
            className="mt-1 w-full rounded-lg border border-input bg-card px-3 py-2 text-sm"
            value={destinoId}
            onChange={(e) => {
              setDestinoId(e.target.value);
              setSent(false);
              setManual(null);
              onResult(
                null,
                destinations.find((d) => d.id === e.target.value)?.nombre ?? '',
              );
            }}
          >
            {config.destinos.map((id) => (
              <option key={id} value={id}>
                {destinationName(id)}
              </option>
            ))}
          </select>
        </label>
        <div className="grid gap-4 md:grid-cols-[auto_1fr]">
          <div className="rounded-lg bg-muted p-3">
            <Ticket destino={destino} printerName={config.name} />
            <p className="mt-2 text-center text-xs text-muted-foreground">
              Vista previa orientativa · papel 80 mm
            </p>
          </div>
          <div className="space-y-3">
            <div>
              <Row k="Destino solicitado" v={destino.nombre} />
              <Row k="Impresora física utilizada" v={config.name} />
            </div>
            <Notice tone="info">
              Compartir esta impresora con otros destinos no crea copias. El
              contenido definitivo procederá del backend.
            </Notice>
            {!sent ? (
              <button
                className={primary}
                onClick={() => {
                  setSent(true);
                  onResult(null, destino.nombre);
                }}
              >
                Simular envío de prueba
              </button>
            ) : (
              <>
                <Pill tone="ok">
                  Aceptado por la cola de Windows — simulado
                </Pill>
                <p className="text-sm text-muted-foreground">
                  Windows recibió el trabajo, pero esto no confirma que haya
                  salido papel.
                </p>
                <fieldset>
                  <legend className="mb-2 text-sm font-semibold">
                    Verificación manual: ¿qué viste en la impresora?
                  </legend>
                  <div className="flex flex-col gap-2">
                    {(Object.keys(manualText) as Exclude<Manual, null>[]).map(
                      (k) => (
                        <button
                          key={k}
                          aria-pressed={manual === k}
                          onClick={() => {
                            setManual(k);
                            onResult(k, destino.nombre);
                          }}
                          className={cn(
                            outline,
                            'justify-start',
                            manual === k &&
                              'border-primary bg-accent text-accent-foreground',
                          )}
                        >
                          {manualText[k][0]}
                        </button>
                      ),
                    )}
                  </div>
                </fieldset>
                {manual && (
                  <p role="status" className="text-sm font-medium text-success">
                    Verificación manual registrada.
                  </p>
                )}
              </>
            )}
          </div>
        </div>
        <DialogFooter>
          <button className={outline} onClick={() => close(false)}>
            Cerrar
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Actividad() {
  const [st, setSt] = useState('todos');
  const [de, setDe] = useState('todos');
  const [empty, setEmpty] = useState(false);
  const [open, setOpen] = useState<Job | null>(null);
  const rows = empty
    ? []
    : jobs.filter(
        (j) =>
          (st === 'todos' || j.estado === st) &&
          (de === 'todos' || j.destino === de),
      );
  const sel =
    'mt-1 w-full rounded-lg border border-input bg-card px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-ring';
  return (
    <div className="space-y-3">
      <Notice tone="info">
        Ejemplos simulados: cada destino produce un único trabajo. Los trabajos
        de una misma impresora física se procesan secuencialmente, aunque
        procedan de destinos distintos.
      </Notice>
      <Card>
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <label className="text-sm font-medium">
            Estado
            <select
              className={sel}
              value={st}
              onChange={(e) => setSt(e.target.value)}
            >
              <option value="todos">Todos</option>
              {[
                'Recibido',
                'Reservado',
                'Envío iniciado',
                'Aceptado por la cola de Windows',
                'Error antes del envío',
                'Resultado incierto',
              ].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium">
            Destino
            <select
              className={sel}
              value={de}
              onChange={(e) => setDe(e.target.value)}
            >
              <option value="todos">Todos</option>
              {[...new Set(jobs.map((j) => j.destino))].map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </label>
          <button className={outline} onClick={() => setEmpty(!empty)}>
            {empty ? 'Ver datos de ejemplo' : 'Simular lista vacía'}
          </button>
        </div>
      </Card>
      <div className="overflow-x-auto rounded-xl border bg-card shadow-sm">
        <table className="w-full text-sm">
          <thead className="bg-muted text-left text-xs text-muted-foreground">
            <tr>
              {[
                'Fecha y hora',
                'ID',
                'Documento',
                'Destino',
                'Impresora física',
                'Estado',
                '',
              ].map((h) => (
                <th key={h} className="px-4 py-3 font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((j) => (
              <tr key={j.id} className="border-t">
                <td className="px-4 py-3">{j.fecha}</td>
                <td className="px-4 py-3 font-mono">{j.id}</td>
                <td className="px-4 py-3">{j.tipo}</td>
                <td className="px-4 py-3">{j.destino}</td>
                <td className="px-4 py-3">{j.impresora}</td>
                <td className="px-4 py-3">
                  <Pill tone={statusTone(j.estado)}>{j.estado}</Pill>
                </td>
                <td className="px-4 py-3 text-right">
                  <button
                    className={cn(outline, 'px-3 py-1 text-xs')}
                    onClick={() => setOpen(j)}
                  >
                    Ver trabajo {j.id}
                  </button>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td
                  colSpan={7}
                  className="px-4 py-10 text-center text-muted-foreground"
                >
                  No hay trabajos que mostrar.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          {open && (
            <>
              <DialogHeader>
                <DialogTitle>Trabajo {open.id}</DialogTitle>
                <DialogDescription>
                  {open.tipo} · {open.fecha}
                </DialogDescription>
              </DialogHeader>
              <div>
                <Row k="Destino solicitado" v={open.destino} />
                <Row k="Impresora física utilizada" v={open.impresora} />
                <Row k="Trabajo / intento" v={`${open.id} / ${open.intento}`} />
                <Row k="Versión del documento" v={open.version} />
                <Row
                  k="Estado"
                  v={<Pill tone={statusTone(open.estado)}>{open.estado}</Pill>}
                />
                <Row k="Resultado del transporte" v={open.transporte} />
                <Row k="Confirmación del dispositivo" v="No disponible" />
                <Row
                  k="Verificación manual"
                  v={open.manual ?? 'Sin registrar'}
                />
              </div>
              <div>
                <h3 className="mb-2 text-sm font-bold">Línea de tiempo</h3>
                <ol className="space-y-2 border-l-2 border-border pl-4">
                  {open.timeline.map((t, i) => (
                    <li key={i} className="text-sm">
                      <Clock
                        className="mr-1 inline size-3.5 text-muted-foreground"
                        aria-hidden
                      />
                      <span className="font-mono text-xs text-muted-foreground">
                        {t.hora}
                      </span>{' '}
                      · {t.evento}
                    </li>
                  ))}
                </ol>
              </div>
              {open.error && (
                <Notice
                  tone={open.estado === 'Resultado incierto' ? 'warn' : 'err'}
                >
                  <b>{open.error}</b>
                  <br />
                  {open.accion}
                </Notice>
              )}
              {open.estado === 'Resultado incierto' && (
                <Notice tone="info">
                  No se reintenta automáticamente un resultado incierto.
                </Notice>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Configuracion({
  printers,
  openDiag,
  openDesktop,
}: {
  printers: PrinterConfig[];
  openDiag: () => void;
  openDesktop: () => void;
}) {
  const [auto, setAuto] = useState(false);
  const [exp, setExp] = useState(false);
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Card title="Equipo">
        <Row k="Nombre del equipo" v="CAJA-DEMO-01" />
        <Row k="Versión del agente" v="0.1.0-piloto (ficticia)" />
        <Row k="Entorno" v="Piloto local" />
        <Row k="Sistema" v="Windows" />
      </Card>
      <Card title="Impresoras locales">
        {printers.length ? (
          printers.map((p) => (
            <div key={p.id} className="mb-3 last:mb-0">
              <Row k={p.name} v={`${p.destinos.length} destino(s)`} />
              <DestinationTags ids={p.destinos} />
            </div>
          ))
        ) : (
          <p className="text-sm text-muted-foreground">Sin configurar.</p>
        )}
      </Card>
      <Card title="Vinculación con sede">
        <button className={outline} disabled>
          Vincular con una sede
        </button>
        <p className="mt-2 text-xs text-muted-foreground">
          Función futura: permitirá recibir trabajos y áreas desde Sazora.
        </p>
      </Card>
      <Card title="Arranque automático">
        <label className="flex items-center gap-3 text-sm">
          <Switch checked={auto} onCheckedChange={setAuto} />
          Iniciar el agente con Windows
        </label>
        <p className="mt-2 text-xs text-muted-foreground">
          No implementado: el interruptor es solo visual.
        </p>
      </Card>
      <Card title="Diagnóstico y comportamiento" className="lg:col-span-2">
        <div className="flex flex-wrap gap-2">
          <button className={outline} onClick={openDiag}>
            <Stethoscope className="size-4" />
            Abrir diagnóstico
          </button>
          <button className={outline} onClick={() => setExp(true)}>
            <FileDown className="size-4" />
            Exportar diagnóstico
          </button>
          <button className={outline} onClick={openDesktop}>
            <Power className="size-4" />
            Comportamiento de escritorio
          </button>
        </div>
        {exp && (
          <div className="mt-3">
            <Notice tone="info">
              Exportación simulada: no se generó ningún archivo ni diagnóstico
              real.
            </Notice>
          </div>
        )}
      </Card>
    </div>
  );
}

function DiagModal({
  open,
  onOpenChange,
  printers,
  selected,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  printers: PrinterConfig[];
  selected: PrinterConfig | undefined;
}) {
  const shown = selected ? [selected] : printers;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            Diagnóstico{selected ? `: ${selected.name}` : ''}
          </DialogTitle>
          <DialogDescription>
            Valores y comportamientos simulados del piloto local.
          </DialogDescription>
        </DialogHeader>
        <Row
          k="Motor del agente"
          v={<Pill tone="ok">En ejecución (simulado)</Pill>}
        />
        <Row
          k="Acceso a la cola de Windows"
          v={<Pill tone="ok">Disponible (simulado)</Pill>}
        />
        <Row k="Impresoras configuradas" v={printers.length} />
        <Row
          k="Conexión con backend"
          v={<Pill tone="neutral">No configurada</Pill>}
        />
        {shown.map((p) => (
          <div key={p.id} className="rounded-lg border p-3">
            <div className="mb-2 text-sm font-bold">{p.name}</div>
            <DestinationTags ids={p.destinos} />
            <p className="mt-2 text-xs text-muted-foreground">
              Cola secuencial propia. Un error aquí no detiene otras impresoras.
            </p>
          </div>
        ))}
        <Notice tone="info">
          Compartir impresora no duplica trabajos. “Aceptado por Windows” no
          confirma impresión física y un resultado incierto no se reintenta
          automáticamente.
        </Notice>
      </DialogContent>
    </Dialog>
  );
}

function DesktopModal({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const [confirm, setConfirm] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        setConfirm(false);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Comportamiento previsto en escritorio</DialogTitle>
          <DialogDescription>
            Así funcionará la versión instalada. Este prototipo web aún no lo
            implementa.
          </DialogDescription>
        </DialogHeader>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>Cerrar la ventana cierra solo la interfaz.</li>
          <li>El motor seguirá en segundo plano como servicio.</li>
          <li>“Detener agente” pedirá confirmación.</li>
        </ul>
        {!confirm ? (
          <button
            className={cn(outline, 'text-destructive')}
            onClick={() => setConfirm(true)}
          >
            <Power className="size-4" />
            Detener agente
          </button>
        ) : (
          <Notice tone="warn">
            En el prototipo no se detiene ningún servicio.
          </Notice>
        )}
      </DialogContent>
    </Dialog>
  );
}
