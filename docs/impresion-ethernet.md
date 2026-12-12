# Ethernet mediante Windows

El agente imprime mediante una cola de Windows y su controlador. Ese camino acepta colas USB o de red; no hay un filtro por USB. La comunicación Ethernet la realiza Windows. No se envían PDF directamente a sockets de la impresora ni se configura la IP desde el agente.

## Preparación del equipo

1. Conectar la impresora Ethernet al router o switch. El computador debe poder acceder a esa red.
2. Establecer una dirección IP estable de acuerdo con la configuración de la red. El responsable de la red puede reservarla mediante DHCP.
3. Instalar el controlador del modelo y agregar la impresora de red en Windows usando los parámetros del fabricante. Imprimir la página de prueba de Windows.
4. En **Impresoras locales → Buscar impresoras**, seleccionar la cola instalada y comprobar físicamente el formato PDF correspondiente al perfil antes de confirmar compatibilidad. Los perfiles disponibles actualmente son los del piloto DIG-E200I.
5. Registrar la impresora. En **¿Qué imprime cada impresora?**, actualizar destinos y asignar Barra a esa impresora. Caja puede permanecer en una impresora USB.

El agente no descubre impresoras de la LAN que todavía no estén instaladas en Windows. Que aparezcan en la lista no confirma que estén conectadas o tengan papel. El botón **Agregar otra impresora** permite registrar un segundo equipo sin reiniciar el agente.

## Una sola identidad por impresora física

No registrar el mismo hardware dos veces mediante USB y Ethernet. Para cambiar la conexión de una impresora ya registrada, conservar su cola e identidad operativa, modificando su puerto en Windows solo después de detener y conciliar trabajos pendientes o activos. Si es necesario cambiar el nombre de cola o perfil remoto, el formulario actual no lo hace: requiere un flujo de cambio controlado. No eludirlo creando otro UUID.

## Estado de validación

Preparado el camino de software por cola de Windows y probado con transporte simulado el registro de una segunda cola de red, su UUID distinto y su reutilización al reiniciar. No se conectó hardware ni se cambió la red. La impresión física por Ethernet, la desconexión y recuperación de red quedan pendientes para cuando estén disponibles el cableado y la impresora.

La recepción de trabajos remotos sigue siendo una etapa independiente, aún no activada. Preparar Ethernet no habilita ese consumidor.
