# Conexión con Sazora — etapa 1

Implementado: alta por código temporal, identidad de instalación estable, credencial de dispositivo cifrada mediante Electron safeStorage (Windows), consulta de contexto y detección de revocación HTTP 401. No se almacena el token personal. El código temporal no se guarda. No hay altas ni consultas en bucle.

## Uso

1. Compilar core e interfaz y reiniciar Electron.
2. Abrir **Conexión con Sazora**. Introducir el origen HTTPS real del backend, sin `/api` ni rutas, y el nombre del equipo.
3. El administrador genera un código desde Sazora o Postman con su sesión personal: `POST /api/print-agent-pairings`, body `{"locationId":"1","name":"Equipo Caja"}`. Los IDs son ejemplos, no valores fijados por el agente.
4. Introducir únicamente `enrollmentCode` y pulsar **Emparejar equipo**. Caduca a los diez minutos.
5. Pulsar **Consultar sede y asignaciones**. El agente usa su credencial para `GET /api/print-agent/context`; muestra destinos e impresoras del contexto autorizado.

La conexión se guarda en `app.getPath('userData')/remote/connection.json`, fuera del repositorio. `installationId` se persiste antes del primer POST y se conserva en futuros emparejamientos. La credencial se cifra con Windows; no se devuelve al renderer. No copiar este archivo entre equipos/usuarios. Si Windows no ofrece almacenamiento seguro, el alta se bloquea.

Si se pierde la respuesta de alta, la pantalla muestra alta pendiente de revisión. El administrador debe consultar los agentes, revocar el alta correspondiente y generar otro código antes de repetir. No existe reintento automático. Una respuesta 401 invalida el uso local de la credencial y exige nuevo emparejamiento.

Las solicitudes tienen límite de 15 segundos y rechazan redirecciones. El origen requiere HTTPS sin credenciales, rutas o parámetros. Los errores remotos no se vuelcan como texto libre en logs o interfaz.

## Registro remoto de impresoras — etapa 2

En **Impresoras locales**, pulsa **Consultar colas de Windows**, selecciona la cola física DIG-E200I, escribe un nombre (por ejemplo, Caja y Barra) y selecciona únicamente el ancho PDF probado físicamente. Marca la comprobación y pulsa **Registrar en Sazora**. No imprime ni asigna destinos.

El UUID y el body se guardan en `userData/remote/printers.json` antes del PUT autenticado. Si se pierde la respuesta, la repetición manual conserva UUID/body. Una cola ya registrada no genera otro UUID. Este formulario no permite modificar su perfil o cola; tampoco cambia la configuración local del piloto. No registrar el mismo hardware mediante otra cola o equipo.

El panel **¿Qué imprime cada impresora?** permite asignar y desasignar directamente con la credencial del dispositivo. No requiere Postman. Consulta [asignaciones-remotas.md](asignaciones-remotas.md) para configuración y recuperación ante conflictos.

Prueba aislada: `node --test tests/remote-printers.test.cjs`.

## Alcance pendiente

Todavía no reclama trabajos ni imprime documentos del backend. Las configuraciones del piloto local se conservan independientes, sin sobreescribirse con el contexto remoto. La siguiente etapa debe implementar reserva durable, descarga/verificación y finalmente autorización/ejecución/reporte conforme al contrato.

Para el ejemplo real de precuenta y comanda faltan el registro remoto de impresoras, sus asignaciones administrativas y el consumidor de trabajos. No crear trabajos todavía esperando que este agente los imprima.

No se declara escala física exacta. El perfil experimental de 72 mm y el documento original de 80 mm son distintos. Haber impreso una muestra de Barra de 80 mm no valida automáticamente todos los documentos o todas las impresoras.

## Comprobaciones

`node --test tests/remote-connection.test.cjs` usa exclusivamente un transporte y cifrado simulados con directorio temporal. Cubre persistencia previa al alta, pérdida de respuesta sin reintentos, identidad estable al reiniciar, ausencia de credenciales en la vista, ámbito de sede, revocación y almacenamiento seguro no disponible. No contacta Sazora ni imprime.
