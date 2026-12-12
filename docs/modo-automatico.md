# Modo automático

En **Documentos de Sazora**, pulsa **Activar automático** y confirma. El proceso principal recibe, verifica, autoriza y ejecuta los trabajos de las impresoras del equipo sin confirmaciones individuales. También procesa los pendientes al activar. Nunca crea documentos comerciales ni trabajos centrales.

**Detener automático** evita tomar o lanzar documentos nuevos; un envío ya iniciado debe terminar y reportarse. El permiso se comprueba de nuevo justo antes de ejecutar. Durante este modo se bloquean las acciones manuales de recibir/imprimir para evitar flujos simultáneos.

Sondeo secuencial cada 1–1,25 segundos cuando no hay documentos. Al terminar un envío con resultado comunicado, o conciliar una reserva finalizada, el siguiente ciclo se programa sin espera adicional. Los reportes pendientes conservan una pausa de 3–4 segundos y los errores transitorios una espera creciente hasta aproximadamente 31 segundos. Un único ciclo está activo a la vez. No se reintenta un lanzamiento: la recuperación utiliza el mismo diario, reserva, secreto cifrado y resultado persistido. Los bloqueos por cola siguen compartidos con el piloto.

Un resultado incierto, fallo de preparación, credencial revocada o bloqueo que requiere revisión detienen el modo y muestran el problema. Un resultado completado pendiente de comunicar se reporta de nuevo sin ejecutar el auxiliar. Resolver una incertidumbre requiere revisión administrativa; no se eliminan bloqueos automáticamente.

Puedes minimizar el agente. Cerrar la ventana mientras el modo está activo o terminando un ciclo la minimiza; para salir, detén el modo y espera al ciclo actual. Esta entrega no instala un servicio de Windows ni inicia el programa con Windows. Al reiniciar el proceso, queda detenido hasta activarlo explícitamente.

La bandeja sigue procesando un trabajo a la vez. La ejecución paralela en varias impresoras queda pendiente; Caja y Barra sí pueden compartir una cola y sus documentos se envían secuencialmente.

## Prueba con Sazora

1. Guardar los destinos e instalar el controlador y perfil probados.
2. Activar automático con papel disponible.
3. Desde Sazora crear una única solicitud de impresión de un documento existente.
4. Observar recepción y envío sin pulsar Recibir ni Imprimir en el agente.
5. Verificar el papel. El resultado del auxiliar no equivale a confirmación física.
6. Detener automático antes de pruebas manuales o cambios de conexión.

No se activó este modo contra producción durante el desarrollo. Las pruebas usan transporte y auxiliares simulados.

## Comprobaciones

`node --test tests/automatic-printing.test.cjs`

Cubre programación, ausencia de solapamiento, ciclos sucesivos, parada durante una recepción, espera al ciclo activo, espera creciente, revisión de incertidumbre, revocación, reporte pendiente y reinicio desactivado. El motor de ejecución se prueba además en remote-execution.test.cjs.
