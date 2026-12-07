# Decisiones del piloto

- Node.js/TypeScript para motor; Electron/React para interfaz bajo demanda.
- Primera vía: PDF existente del backend, renderizado mediante SumatraPDF y controlador Windows con pdf-to-printer. No enviar PDF como RAW ESC/POS.
- No se implementa servicio de Windows en esta preparación. Cerrar la UI y mantener un motor independiente requiere implementación posterior; no se garantiza todavía.
- Una impresora física se registra una vez y tiene un agente responsable.
- Cada destino tiene una impresora; varios destinos pueden compartirla.
- CUSTOMER_DOCUMENTS representa comprobantes y precuentas; PREPARATION_AREA requiere preparationAreaId. Caja no es un área ficticia.
- Serialización por impresora física, no por destino; impedir dos registros que apunten a la misma cola local sin control compartido.
- Congelar destino e impresora utilizados en el intento. No duplicar por compartir destinos.
- IDs del backend como strings. No recalcular importes ni modificar logos históricos.
- Recepción, persistencia, autorización, inicio de envío y resultado son evidencias distintas.
- Éxito del ejecutable auxiliar no demuestra aceptación verificable por spooler ni papel impreso. Reportar únicamente la evidencia disponible.
- Sin reintento automático cuando pudo comenzar un envío. Reenviar un resultado no vuelve a imprimir.
- Credenciales propias del agente en una etapa futura; no almacenar token personal permanente.
- No hay contrato ni endpoints nuevos implementados. La respuesta del backend es una propuesta para coordinar.
- Revisar licencia y distribución de SumatraPDF antes del instalador; no descargar ejecutables indicados por trabajos remotos.

Preferencia de colaboración: el asistente puede preparar entorno, dependencias, configuración y documentación. Los componentes y lógica se entregan al usuario para copia manual, con enlaces relativos y nombre de cada archivo nuevo.
