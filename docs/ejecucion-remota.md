# Impresión remota con confirmación

La pantalla **Documentos de Sazora** permite recibir y verificar un documento existente y después pulsar **Imprimir una copia**. Una ventana nativa confirma destino, cola y páginas. Cancelar no solicita autorización ni crea una intención de envío.

## Comprobar el piloto

1. Tener el agente emparejado, una impresora registrada y los destinos asignados.
2. Solicitar desde Sazora un trabajo correspondiente a un documento existente y al ancho aceptado por el perfil. No crear operaciones comerciales para probar fallos.
3. Recibir el documento desde el agente. Comprobar tipo, destino e impresora.
4. Con la impresora preparada, pulsar **Imprimir una copia** y confirmar.
5. Comprobar el papel. **Envío finalizado** significa que terminó el auxiliar y se reportó el resultado, no que Windows o la impresora hayan confirmado el papel.

Si la bandeja está vacía, aún falta solicitar un trabajo desde Sazora. El agente no crea precuentas, comprobantes, comandas, ventas ni pagos.

## Diario y autorización

Antes del start se vuelven a validar reserva, ámbito, destino, impresora y archivo. Se adquiere el bloqueo de cola compartido con el piloto local y se renueva la reserva. Un marcador exclusivo por trabajo/intento y el diario durable preceden a la solicitud de autorización.

Solo `DISPATCH_AUTHORIZED`, `replayed:false`, attemptId correcto y fecha válida permiten lanzar el auxiliar. Se guarda también la intención de lanzamiento antes de invocarlo. Una respuesta repetida, perdida o ambigua no permite lanzar. La llamada al auxiliar utiliza el adaptador existente, con argumentos estructurados, una copia y escala original.

Mientras el auxiliar está activo se intenta renovar cada 30 segundos. Un fallo de renovación lleva a clasificación conservadora de resultado incierto. No se promete exactamente una impresión física: existe una separación inevitable entre autorización y dispositivo.

El resultado completo y su fecha se persisten antes de reportarlo. Un fallo de comunicación solo repite ese mismo body. Nunca se regenera reportedAt para el reintento ni se relanza el auxiliar. Al reiniciar con intención pero sin resultado, se registra resultado incierto y se consulta/reportan los estados sin imprimir.

El resultado siempre declara spooler no observado y papel no verificado. La credencial del agente no realiza confirmaciones físicas personales en el backend.

## Bloqueos y límites de esta etapa

Un resultado incierto conserva el bloqueo físico local y requiere revisión de papel, auxiliar y cola junto con resolución administrativa en Sazora. No se eliminan bloqueos automáticamente, incluso tras una decisión remota. Un resultado completado, persistido y conocido permite liberar el bloqueo de esta ejecución; un bloqueo sobrante tras una interrupción requiere revisión.

La bandeja procesa un trabajo a la vez. El procesamiento simultáneo de varias impresoras, el sondeo automático y el instalador para el equipo corporativo siguen pendientes. Las impresiones del piloto y del flujo remoto comparten exclusión por cola.

USB y Ethernet usan el mismo adaptador de Windows. Ethernet sigue pendiente de prueba física. Los perfiles no cambian ni se aplican compensaciones de escala.

## Pruebas

`node --test tests/remote-execution.test.cjs tests/remote-inbox.test.cjs`

Adaptador y transporte simulados, archivos temporales, sin impresiones físicas ni operaciones en producción. Cubre cancelación, orden de escrituras antes de start/lanzamiento, éxito, respuesta perdida, replay, auxiliar incierto/interrumpido, archivo alterado, impresora bloqueada, reporte repetido idéntico, recuperación de intención/marcador y revocación.

La ejecución real con el backend desplegado y la impresora queda por comprobar por el usuario desde la interfaz.
