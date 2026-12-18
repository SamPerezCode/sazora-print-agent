export const helpTopics = [
  {
    title: 'Cambiar el nombre de una impresora',
    text: 'Pausa la impresión desde Inicio. En Impresoras y destinos, busca Impresoras registradas y pulsa Actualizar impresoras. Selecciona Editar nombre, escribe el nombre y guarda. Después pulsa Actualizar destinos para verlo en las asignaciones. Se conserva la misma impresora, conexión y formato; no necesitas registrarla nuevamente. Si no se confirma el cambio, actualiza la lista para comprobarlo antes de volver a editar.',
  },
  {
    title: '1. Conectar un computador nuevo',
    text: 'Instala el controlador de la impresora en Windows y comprueba que aparezca allí. En Conexión, escribe la dirección HTTPS de tu API, un nombre para este computador y el código temporal que genere el administrador en Sazora. El código se usa completo y vence; no es tu contraseña ni tu token personal. Cada computador necesita su propio emparejamiento.',
  },
  {
    title: '2. Agregar impresoras y elegir destinos',
    text: 'En Impresoras y destinos, abre Agregar una impresora, pulsa Buscar impresoras y selecciona la que instalaste en Windows. Ponle un nombre como Caja o Barra. Selecciona únicamente el formato que hayas comprobado en papel. Después actualiza los destinos, elige la impresora para cada uno y guarda el cambio. Caja y Barra pueden compartir impresora o tener una cada una.',
  },
  {
    title: '3. Imprimir durante la jornada',
    text: 'En Inicio, pulsa Activar impresión y confirma. Trabaja desde Sazora Web: las comandas, precuentas y comprobantes que Web envíe a imprimir llegarán al agente sin aceptar cada documento. Mantén el computador encendido, conectado a Internet y la impresora con papel. Puedes minimizar el agente. Al volver a abrir el programa debes activar la impresión nuevamente.',
  },
  {
    title: '4. Pausar, minimizar y salir',
    text: 'Pausar impresión evita que empiecen nuevos envíos; el envío que ya comenzó debe terminar. Mientras está activo, la X de la ventana la minimiza. Para cerrar por completo, pausa, espera a que termine el envío y cierra. Pausar no cancela los documentos que esperan en Sazora; al activar se procesan los pendientes.',
  },
  {
    title: '5. Cuando no sale papel',
    text: 'Comprueba que Inicio indique que la impresión está activa, que Windows detecte la impresora y que tenga papel y conexión. Revisa el destino asignado. Si aparece Resultado incierto, comprueba el papel y solicita revisión en Sazora antes de volver a imprimir. Un envío finalizado indica que terminó el programa de impresión; por sí solo no confirma la salida física del papel. No repitas el pedido ni el cobro para recuperar una impresión.',
  },
  {
    title: '6. Conectar por Ethernet',
    text: 'Conecta la impresora al router o switch, configura una IP estable e instálala en Windows con su controlador. Cuando Windows pueda imprimir, búscala en el agente y configura sus destinos. El agente usa la impresora de Windows; no necesita que escribas su IP. No registres dos veces el mismo equipo físico. La validación física con Ethernet sigue pendiente.',
  },
  {
    title: '7. Consultas manuales y soporte',
    text: 'En Inicio, abre Recepción manual y diagnóstico para leer el documento guardado o consultar un trabajo por su identificador. Consultar no imprime. Con la impresión pausada puedes recibir un documento y enviarlo mediante una confirmación. Herramientas avanzadas contiene las muestras y el historial del piloto, que no es el historial de todos los documentos de Sazora.',
  },
  {
    title: '8. Cambiar de computador o reinstalar',
    text: 'Empareja el equipo nuevo con un código propio y registra allí sus impresoras. No copies las credenciales ni la carpeta de datos de otro computador: Windows protege las credenciales para su usuario. Antes de retirar el computador anterior, pausa su impresión y coordina la reasignación con el administrador. Conserva los registros si hay envíos pendientes de revisión.',
  },
];
export function HelpPanel() {
  return (
    <section className="space-y-4">
      <div className="rounded-xl border bg-card p-6">
        <h2 className="text-xl font-bold">Guía del agente de impresión</h2>
        <p className="mt-2 text-muted-foreground">
          Configúralo una vez y usa Inicio durante la jornada. Los pedidos y los
          cobros se hacen en Sazora Web.
        </p>
      </div>
      {helpTopics.map((topic) => (
        <details key={topic.title} className="rounded-xl border bg-card p-5">
          <summary className="cursor-pointer font-semibold">
            {topic.title}
          </summary>
          <p className="mt-3 leading-relaxed text-muted-foreground">
            {topic.text}
          </p>
        </details>
      ))}
    </section>
  );
}
