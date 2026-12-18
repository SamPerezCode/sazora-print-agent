# Sazora Print Agent · Manual de usuario

El agente conecta las impresoras de un computador Windows con Sazora Web. Los pedidos, pagos y solicitudes de impresión se realizan en Web; el agente recibe sus documentos y los envía a la impresora asignada.

## Instalación en otro equipo

1. Usa Windows de 64 bits e instala el controlador del fabricante de tu impresora. Comprueba primero que Windows pueda imprimir.
2. Ejecuta `Sazora-Print-Agent-0.1.2-Setup.exe`, elige la carpeta y termina la instalación. Se crean accesos en el escritorio y el menú Inicio. No necesitas Node.js ni ejecutar comandos.
3. Abre Sazora Print Agent desde el acceso directo. La impresión comienza pausada.
4. Conecta el equipo con un código propio, registra sus impresoras y configura los destinos como se explica abajo.

Esta versión no inicia automáticamente con Windows ni descarga actualizaciones. El instalador aún requiere validación en un segundo equipo. Una versión sin firma puede mostrar la advertencia de editor desconocido de Windows; distribuye únicamente el archivo que recibas del responsable de Sazora.

## Inicio

Es la pantalla para el trabajo diario. Si el equipo todavía no está conectado, muestra los tres pasos de configuración.

- **Activar impresión:** solicita confirmación y comienza a procesar los documentos de esta sede, incluidos los que ya estén pendientes. No necesitas aceptar cada documento.
- **Pausar impresión:** impide que comiencen nuevos envíos; deja terminar el que ya esté en curso. No cancela los documentos que esperan en Sazora.
- **Último documento procesado:** muestra el tipo, destino, impresora y resultado del último documento de la sesión. No es un historial completo.
- **Recepción manual y diagnóstico:** herramientas opcionales para soporte. Pausa la impresión antes de usarlas.
- **Dónde sale cada documento:** abre la configuración de impresoras y destinos.
- **No salió el papel:** abre esta guía.

Mantén el computador encendido, conectado a Internet, y la impresora con papel. Puedes minimizar la ventana y trabajar en Sazora Web. Mientras la impresión está activa, cerrar con la X minimiza la ventana. Para salir, pausa, espera a que termine el envío y cierra. Al iniciar el programa otra vez debes activar la impresión.

### Recepción manual y diagnóstico

- **Ver recepción guardada:** lee el registro local sin imprimir.
- **Consultar un trabajo específico:** pega el identificador entregado por soporte y pulsa Consultar estado. Esta acción no reserva, descarga ni imprime.
- **Recibir siguiente documento:** reserva, descarga y verifica un documento. Todavía no imprime.
- **Comprobar estado:** concilia el registro local con Sazora; si hay un reporte pendiente, lo comunica sin repetir la impresión.
- **Imprimir una copia:** para un documento preparado, solicita confirmación antes de enviarlo. No significa crear una reimpresión de un documento ya enviado.
- **Detalles técnicos:** información para soporte, como el identificador y estado remoto.

Estas acciones quedan deshabilitadas mientras la impresión automática está en curso.

## Impresoras y destinos

Pausa primero la impresión desde Inicio.

### Cambiar el nombre de una impresora existente

En **Impresoras registradas**, pulsa **Actualizar impresoras**. Busca la impresora, pulsa **Editar nombre**, escribe el nuevo nombre y pulsa **Guardar nombre**. **Cancelar** cierra la edición sin enviar cambios. Después pulsa **Actualizar destinos** para que los desplegables muestren el nombre nuevo.

Esta acción conserva el identificador, la conexión de Windows, el perfil, el estado y las asignaciones. No cambia el nombre de la impresora en Windows ni crea otra impresora. Si hay un trabajo activo o incierto, el backend puede impedir el cambio; resuelve ese trabajo antes. Si se pierde la respuesta, actualiza la lista antes de volver a editar.

### Registrar una impresora nueva

1. Abre **Agregar una impresora USB o de red** y pulsa **Buscar impresoras**.
2. Selecciona la impresora instalada en Windows. No elijas una impresora virtual ni registres dos veces el mismo equipo físico.
3. Escribe un nombre claro, como Caja o Barra.
4. Selecciona el formato que hayas comprobado físicamente. El perfil actual está preparado para el modelo DIG-E200I: papel de 80 mm y área imprimible de 72 mm. No confundas ambas medidas. Otros modelos requieren validar su compatibilidad.
5. Confirma la comprobación y registra la impresora.
6. En el panel de destinos, actualiza la información, selecciona una impresora para cada destino y guarda cada cambio. Los botones de actualización y guardado no imprimen.

Una impresora puede atender Caja y Barra, o puedes asignar una distinta a cada destino. Un destino sin asignar no se envía automáticamente a otra impresora. Si aparece un conflicto, actualiza y revisa la asignación; no fuerces el cambio.

### Ethernet

Conecta la impresora a la red, configura una dirección IP estable e instálala como impresora de red en Windows. Cuando Windows pueda imprimir, búscala en el agente. No necesitas escribir la IP en el agente. Si cambias la conexión de una impresora existente, conserva su identidad y coordina el cambio de cola; no la dupliques. Falta validar físicamente el funcionamiento por Ethernet.

## Conexión

Se configura al instalar el equipo:

- **Origen HTTPS del backend:** dirección de la API entregada por el administrador, sin `/api` al final. No es necesariamente la dirección de la página Web del negocio.
- **Nombre de este equipo:** un nombre que lo identifique, por ejemplo Caja Windows - Castellana.
- **Código temporal de emparejamiento:** copia el código completo generado por Sazora. Es temporal y no es tu contraseña ni tu token personal.
- **Emparejar equipo:** conecta este computador con la sede autorizada por el código.
- **Consultar sede y asignaciones:** actualiza los destinos e impresoras autorizados; no imprime.
- **Detalles del equipo:** muestra el identificador para soporte.

Si el código vence, pide uno nuevo. Si el resultado del emparejamiento es incierto, pide al administrador que revise el alta antes de volver a intentarlo. Las credenciales se protegen con Windows y no deben copiarse a otro usuario o computador.

## Herramientas avanzadas

Son para soporte, no para la operación diaria:

- **Impresoras de Windows y configuración del piloto:** consulta las colas instaladas y permite revisar la configuración local de pruebas. Cambiar una cola del piloto no actualiza las asignaciones centrales.
- **Historial de pruebas locales:** registra intentos del piloto y permite anotar lo observado en papel. No es el historial de todos los trabajos remotos de Sazora.
- **Catálogo y muestras del piloto:** importa el catálogo local de pruebas, configura sus destinos y permite preparar muestras. Estas asignaciones son independientes de Sazora. Las pruebas que envían papel solicitan confirmación.

## Solución de problemas

| Situación                            | Qué hacer                                                                                                                         |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| No llega ningún documento            | Comprueba que la impresión esté activa, que haya Internet y que el destino tenga una impresora asignada.                          |
| El envío terminó pero no salió papel | Revisa papel, conexión y cola de Windows. El resultado del programa de impresión no confirma por sí solo que haya salido papel.   |
| Resultado incierto                   | Comprueba el papel y pide revisión en Sazora. No repitas el pedido, cobro o envío para recuperarlo.                               |
| Formato incompatible                 | Revisa el ancho original del documento y el perfil registrado. No cambies el ancho ni conviertas el PDF para eludir el conflicto. |
| Credencial inválida                  | Pide al administrador que revise el equipo y su autorización.                                                                     |
| Impresora no encontrada              | Instala el controlador y comprueba el nombre de la cola en Windows.                                                               |
| Reserva finalizada                   | Consulta su estado; no repitas la operación comercial. El agente concilia el mismo documento antes de continuar.                  |

Al cambiar de computador, pausa el anterior y coordina la reasignación con el administrador. No borres los registros de trabajos inciertos. Desinstalar conserva los datos de usuario para facilitar la revisión; no transfiere la autorización al equipo nuevo.
