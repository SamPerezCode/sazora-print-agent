# Sazora Print Agent

Entorno inicial del piloto Windows. Todavía no existe una aplicación ejecutable: el usuario copiará manualmente los componentes y la lógica entregados en el chat.

## Entorno

Node.js 22.17 o superior compatible con las dependencias fijadas en package-lock.json, npm y Windows x64. No se ha actualizado Node globalmente.

Dependencias: React para interfaz, Electron para escritorio, Vite para desarrollo de interfaz, TypeScript y tsx para motor/herramientas. El adaptador PDF usará pdf-to-printer y su ejecutable SumatraPDF. No requiere instalar SumatraPDF globalmente. Su empaquetado, licencia y comportamiento físico deben revisarse antes de distribuir el producto.

Instalación reproducible: `npm ci`.

Comprobación de formato: `npm run format:check`.

El comando `npm run typecheck` se utilizará cuando se copie el primer archivo TypeScript; un proyecto sin fuentes no constituye una compilación validada.

No hay comandos dev/start/build hasta incorporar los puntos de entrada. Ningún script imprime ni instala un servicio.

## Documentación

- [Estructura](docs/estructura.md)
- [Decisiones y reglas](docs/decisiones.md)
- [Prueba local](docs/piloto-local.md)

No modificar repositorios vecinos ni producción.
