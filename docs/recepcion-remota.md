# Recepción de documentos — etapa sin ejecución

La pantalla **Documentos de Sazora** recibe un trabajo a petición explícita. Recibir y consultar no imprimen ni llaman start. Una acción separada **Imprimir una copia**, con confirmación, permite ejecutar lo descrito en [ejecucion-remota.md](ejecucion-remota.md).

## Uso

1. Emparejar y registrar la impresora si aún no se hizo.
2. En **Impresoras locales → ¿Qué imprime cada impresora?**, guardar los destinos. Caja y Barra pueden compartir una impresora.
3. Solicitar un trabajo desde Sazora o desde el backend usando un documento ya emitido. No crear ventas o pagos adicionales para probar. El perfil remoto debe admitir el ancho del documento.
4. Abrir **Documentos de Sazora** y pulsar **Recibir siguiente documento**.
5. Debe aparecer **Documento verificado · sin imprimir**, con tipo, destino, impresora, ancho y páginas. Si no hay trabajo, se muestra un estado vacío.

No confundir descarga verificada con impresión. La ejecución requiere autorización inequívoca, diario durable de envío y coordinación por impresora.

## Persistencia y recuperación

Antes de claim, se guardan `claimRequestId` y un `leaseToken` de 43 caracteres cifrado con Windows. Si la respuesta se pierde, la siguiente consulta explícita usa exactamente la misma pareja. No se genera otra solicitud para saltar una reserva incierta.

El manifiesto se comprueba contra el agente, sede, destinos e impresoras autorizados y la cola instalada. Se verifica perfil, copias, ancho aceptado, ruta exacta del documento y tamaño máximo de 10 MB. Se renueva la reserva antes de descargar. La reserva no se mantiene indefinidamente mientras se observa esta pantalla: puede vencer; el servidor puede volver a poner el trabajo en espera si nunca se autorizó.

La descarga usa el origen HTTPS configurado y rechaza redirecciones. Se comprueban MIME, cabecera de hash, bytes, SHA-256, legibilidad, medidas y rotación de todas las páginas. El PDF se guarda sin transformarlo mediante archivo temporal, sincronización y renombrado, y se vuelve a leer antes de receipt. El body de receipt conserva `persistedAt` para repetirlo sin alterar la solicitud; el secreto se reconstruye desde su versión cifrada.

Los archivos están en `userData/remote/inbox`. La vista solo recibe un resumen, nunca credenciales, leaseToken o rutas arbitrarias. No hay escrituras en documentos comerciales. No se modifican las muestras ni el historial del piloto.

Con una recepción previa, **Comprobar recepción actual** usa heartbeat y GET del trabajo para conciliar. Un estado que ya pudiera implicar envío se marca para revisión y nunca se ejecuta desde aquí. Una reserva vencida se conserva antes de recibir otro documento en una acción posterior. **Ver recepción guardada** solo lee el diario local y no implica una consulta al servidor.

## Pruebas

`node --test tests/remote-inbox.test.cjs`

Usa PDFs en memoria y transporte simulado. Cubre integridad y archivo intacto, respuesta perdida de claim, receipt repetido idéntico después de reinicio, token cifrado, tamaño/hash/medidas/rotación, sede ajena, URL arbitraria, cola inexistente, estado vacío y estado remoto con posible envío. Asegura que no se llama start ni result.

No se ha reclamado un trabajo real ni realizado una impresión física para esta entrega. La recepción con el servidor desplegado queda por comprobar desde la interfaz.
