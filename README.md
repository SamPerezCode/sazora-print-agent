# Sazora Print Agent

Agente Windows que recibe documentos de Sazora API y los imprime en la cola asignada. Incluye emparejamiento, registro de impresoras, asignación de destinos, modo automático y recuperación durable sin relanzar envíos inciertos.

## Para el usuario

Consulta el [manual de usuario](docs/manual-usuario.md), disponible también en la pantalla Ayuda. La operación diaria se hace desde Inicio; pedidos y cobros se gestionan en Sazora Web.

El instalador Windows x64 se genera en `release/Sazora-Print-Agent-0.1.0-Setup.exe`. El equipo destino no necesita Node.js. Debe instalarse previamente el controlador de la impresora. Cada equipo requiere emparejamiento propio.

## Desarrollo y distribución

- `npm ci`: instala las dependencias fijadas.
- `npm run typecheck`: comprueba TypeScript.
- `npm run build:desktop`: compila el motor y la interfaz.
- `npm run start:desktop`: abre el agente en desarrollo con la interfaz compilada.
- `npm run dist:win`: compila y genera el instalador NSIS x64.
- `npm run pack:win`: genera la carpeta de aplicación sin instalador.
- `node --import tsx --test tests/*.test.cjs tests/*.test.ts`: pruebas con API y auxiliar simulados; no imprime.

El empaquetado usa Electron local e incluye las dependencias de producción y el auxiliar de pdf-to-printer. No incluye credenciales, PDF locales, registros ni configuración de un negocio. La versión instalada escribe en el perfil del usuario de Windows. El manual se incluye junto al ejecutable. No publica artefactos ni instala servicios durante la compilación.

## Pendientes para distribución general

- Validar instalación, desinstalación y emparejamiento en un segundo equipo Windows.
- Validar físicamente Ethernet y dos impresoras con destinos separados.
- Firmar el instalador con un certificado del editor antes de una distribución amplia.
- Resolver la distribución y actualización de versiones; actualmente es manual.
- La aplicación no inicia ni activa impresión automáticamente al arrancar Windows. Se abre desde el acceso directo y se activa explícitamente.

Consulta también [modo automático](docs/modo-automatico.md), [ejecución remota](docs/ejecucion-remota.md) y [Ethernet](docs/impresion-ethernet.md). Un auxiliar finalizado no confirma por sí solo salida física de papel.
