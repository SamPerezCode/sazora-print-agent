# Estructura inicial

Un proyecto npm, sin monorepo ni paquetes internos prematuros. Las carpetas vacías contienen .gitkeep; no son componentes implementados.

| Carpeta                    | Responsabilidad                                       |
| -------------------------- | ----------------------------------------------------- |
| src/core/jobs              | Ciclo de trabajos e intentos, independiente de UI     |
| src/core/printers          | Identidad y capacidades de impresoras                 |
| src/core/routing           | Asignaciones de destinos a impresoras                 |
| src/adapters/windows       | Enumeración e impresión PDF en Windows                |
| src/adapters/backend       | Futuro cliente autenticado del agente                 |
| src/infrastructure/config  | Configuración local                                   |
| src/infrastructure/storage | Persistencia y recuperación                           |
| src/infrastructure/logging | Diagnóstico sin secretos                              |
| src/desktop/main           | Proceso principal Electron                            |
| src/desktop/preload        | Puente IPC limitado y tipado                          |
| src/desktop/renderer       | React: components, features y styles                  |
| src/shared/contracts       | Tipos compartidos y contratos versionados             |
| src/shared/errors          | Errores tipados                                       |
| scripts                    | Herramientas explícitas para pruebas locales          |
| resources                  | Recursos distribuibles de la aplicación               |
| samples/local              | Muestras locales ignoradas por Git                    |
| tests                      | Pruebas de comportamiento cuando se implemente lógica |

El motor no importa React ni Electron. La interfaz no accede directamente a Node, al sistema de archivos o al adaptador de impresión. Los puntos de entrada y sus configuraciones de build se incorporarán junto con el código manual.
