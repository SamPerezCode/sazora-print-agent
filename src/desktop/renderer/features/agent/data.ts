export type JobStatus =
  | 'Recibido'
  | 'Reservado'
  | 'Envío iniciado'
  | 'Aceptado por la cola de Windows'
  | 'Error antes del envío'
  | 'Resultado incierto';
export type PrinterState =
  | 'configurada'
  | 'sin-impresoras'
  | 'no-encontrada'
  | 'error-cola'
  | 'fisico-no-disponible';
export type DestinationKind = 'documento' | 'preparacion';
export type Destination = {
  id: string;
  nombre: string;
  corto: string;
  tipo: DestinationKind;
};
export type PrinterConfig = {
  id: string;
  name: string;
  driver: string;
  port: string;
  destinos: string[];
};

export const windowsPrinters = [
  {
    name: 'POS Printer 203DPI Series',
    driver: 'POS-80 Printer Driver v7.17',
    port: 'USB001',
    recommended: true,
  },
  {
    name: 'Microsoft Print to PDF',
    driver: 'Microsoft Print To PDF',
    port: 'PORTPROMPT:',
  },
  {
    name: 'OneNote (Desktop)',
    driver: 'Send to Microsoft OneNote 16 Driver',
    port: 'nul:',
  },
];

export const destinations: Destination[] = [
  {
    id: 'caja',
    nombre: 'Caja / comprobantes y precuentas',
    corto: 'Caja',
    tipo: 'documento',
  },
  {
    id: 'barra-castellana',
    nombre: 'Barra Castellana',
    corto: 'Barra Castellana',
    tipo: 'preparacion',
  },
  { id: 'cocina', nombre: 'Cocina', corto: 'Cocina', tipo: 'preparacion' },
];

export const profile = {
  modelo: 'Digital POS DIG-E200I',
  papel: '80 mm',
  ancho: '72 mm',
  dpi: '203 DPI',
  corte: 'Corte parcial',
  conexion: 'USB · cola de impresión de Windows',
};

export const printerId = (name: string) =>
  `windows-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
export const destinationName = (id: string) =>
  destinations.find((d) => d.id === id)?.nombre ?? id;
export const assignedPrinter = (
  printers: PrinterConfig[],
  destinationId: string,
) => printers.find((p) => p.destinos.includes(destinationId));

export function savePrinter(printers: PrinterConfig[], next: PrinterConfig) {
  const others = printers
    .filter((p) => p.id !== next.id)
    .map((p) => ({
      ...p,
      destinos: p.destinos.filter((d) => !next.destinos.includes(d)),
    }));
  return [...others, { ...next, destinos: [...new Set(next.destinos)] }];
}

export function removePrinter(printers: PrinterConfig[], id: string) {
  return printers.filter((p) => p.id !== id);
}

export type Job = {
  id: string;
  intento: string;
  version: string;
  fecha: string;
  tipo: string;
  destino: string;
  impresora: string;
  estado: JobStatus;
  transporte: string;
  manual?: string;
  error?: string;
  accion?: string;
  timeline: { hora: string; evento: string }[];
};

export const jobs: Job[] = [
  {
    id: 'trb-7f3a',
    intento: 'int-01',
    version: 'doc-prueba v1',
    fecha: '05/12/26 · 16:42',
    tipo: 'Precuenta ficticia',
    destino: 'Caja / comprobantes y precuentas',
    impresora: 'POS Printer 203DPI Series',
    estado: 'Aceptado por la cola de Windows',
    transporte: 'Aceptado por la cola de Windows — simulado',
    manual:
      'Confirmé que salió correctamente (verificación manual del usuario)',
    timeline: [
      { hora: '16:42:01', evento: 'Recibido' },
      { hora: '16:42:01', evento: 'Reservado' },
      { hora: '16:42:02', evento: 'Envío iniciado' },
      { hora: '16:42:02', evento: 'Aceptado por la cola de Windows' },
      { hora: '16:43:10', evento: 'Verificación manual registrada' },
    ],
  },
  {
    id: 'trb-7f44',
    intento: 'int-01',
    version: 'comanda-demo v1',
    fecha: '05/12/26 · 16:43',
    tipo: 'Comanda ficticia',
    destino: 'Barra Castellana',
    impresora: 'POS Printer 203DPI Series',
    estado: 'Reservado',
    transporte:
      'Reservado tras el trabajo anterior de esta misma impresora — simulado',
    timeline: [
      { hora: '16:43:01', evento: 'Recibido' },
      {
        hora: '16:43:01',
        evento: 'Reservado: cola secuencial de la impresora física',
      },
    ],
  },
  {
    id: 'trb-2c91',
    intento: 'int-01',
    version: 'comanda-demo v1',
    fecha: '05/12/26 · 15:10',
    tipo: 'Comanda ficticia',
    destino: 'Cocina',
    impresora: 'Kitchen POS 80',
    estado: 'Error antes del envío',
    transporte: 'No se envió nada a la impresora',
    error: 'No se pudo abrir la cola “Kitchen POS 80”.',
    accion:
      'Revisa la impresora de cocina. La impresora principal puede continuar procesando sus trabajos.',
    timeline: [
      { hora: '15:10:20', evento: 'Recibido' },
      { hora: '15:10:20', evento: 'Reservado' },
      { hora: '15:10:21', evento: 'Error antes del envío' },
    ],
  },
  {
    id: 'trb-9e04',
    intento: 'int-01',
    version: 'comanda-demo v1',
    fecha: '05/12/26 · 14:55',
    tipo: 'Comanda ficticia',
    destino: 'Barra Castellana',
    impresora: 'POS Printer 203DPI Series',
    estado: 'Resultado incierto',
    transporte: 'Se inició el envío, pero no hubo respuesta de la cola',
    error: 'Tiempo de espera agotado tras iniciar el envío.',
    accion:
      'El documento pudo haberse impreso. Revisa la impresora antes de solicitar otra copia; no se reintenta automáticamente.',
    timeline: [
      { hora: '14:55:02', evento: 'Recibido' },
      { hora: '14:55:02', evento: 'Reservado' },
      { hora: '14:55:03', evento: 'Envío iniciado' },
      { hora: '14:55:33', evento: 'Resultado incierto' },
    ],
  },
];
