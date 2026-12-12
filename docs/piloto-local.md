# Primera prueba local

Muestra proporcionada: precuenta-orden-23-80mm.pdf, conservada originalmente en Descargas. Copia de trabajo: samples/local/precuenta-orden-23-80mm.pdf; no versionar su contenido.

Inspección inicial: una página de 80 x 145 mm. El backend informa márgenes de 4 mm, contenido de 72 mm, fuentes estándar PDF y logo incorporado. Las dimensiones se comprobaron en el archivo; no se asume validación visual completa ni impresión desde el agente.

Impresora: DigitalPOS DIG-E200I por USB. La página Windows fue confirmada físicamente por el usuario. El nombre y puerto efectivos se consultarán con la herramienta local; no se hardcodearán.

## Orden de implementación manual

1. Script de diagnóstico que enumere impresoras sin imprimir.
2. Validación del PDF local y selección explícita de impresora.
3. Adaptador PDF con escala original y una copia; no márgenes añadidos. Validar compatibilidad del papel configurado en el controlador.
4. Orden explícita de impresión, sin ejecutar al arrancar ni al guardar configuración.
5. Registrar resultado del auxiliar separado de observación física manual.
6. Tras validar esta vía, incorporar interfaz Lovable corregida y persistencia.

No hay backend requerido para esta prueba, servicio instalado, arranque automático ni impresión ejecutada. No usar 58 mm en este modelo sin comprobar soporte físico.

Comprobar: contenido completo, ancho real, márgenes, acentos/ñ, proporción del logo, alimentación y corte. Una prueba multipágina vendrá después de la primera muestra.

## Muestras de Caja y Barra desde la interfaz

La pantalla permite consultar dos muestras independientes: precuenta ficticia de Caja y comanda ficticia de Barra (área ID `1`, negocio `1`, sede `1`). No se dirige una precuenta a Barra como sustituto de una comanda.

La precuenta conserva su archivo y huella ya validados. Para Barra, usar **Seleccionar PDF ficticio de Barra**: el selector abre Descargas, verifica que sea PDF de hasta 20 MB con páginas de 72 u 80 mm sin rotación (un único ancho por documento), y pide confirmar que su contenido corresponde a una muestra ficticia del backend. Esa verificación de procedencia/contenido es manual; el agente no puede inferirla por el tamaño de página.

La interfaz y las confirmaciones distinguen papel físico de 80 mm, ancho del PDF elegido y perfil configurado. El PDF de 80 mm se acepta con advertencia de posible reducción o recorte con el controlador actual. No se convierte a 72 mm ni se agranda para compensar. La opción de transporte sigue siendo `noscale`, que no garantiza escala física exacta. La muestra experimental de 72 mm continúa admitida. El ancho y número de páginas se añaden a los intentos nuevos; los registros anteriores permanecen intactos.

Seleccionar y registrar no imprime. El agente conserva una copia por SHA-256 en `samples/local/barra-<huella>.pdf` y una referencia en `data/barra-pilot-sample.json`. Ambos quedan excluidos de Git. El original no se modifica ni se renderiza de nuevo.

Después de registrar, elegir el documento y pulsar **Preparar impresión de muestra**. La confirmación nativa identifica destino, impresora y archivo. Cancelar no crea un intento. Antes del envío se revisan integridad, área activa, ámbito y asignación; después de confirmar se vuelven a comprobar las revisiones de configuración y catálogo.

Cada solicitud genera una copia y un intento. Aunque Caja y Barra compartan impresora, usan el mismo bloqueo local de cola; una solicitud concurrente se rechaza sin imprimir. Esto no es todavía una cola automática. Una muestra sin destino asignado no se envía a respaldo.

Los intentos nuevos conservan ámbito, tipo de muestra y etiqueta del destino. Los registros históricos existentes no se modifican. La pantalla de actividad permite distinguir Caja de Barra; el resultado del auxiliar no es una confirmación física.

Ejecutar `npm run test:pilot-samples` para probar registro, validación, cancelación, enrutamiento, conflicto y bloqueo compartido en una carpeta temporal con transporte simulado. No imprime ni usa documentos comerciales.

## Verificación manual del papel

Consultar historial y pulsar **Registrar verificación** en el intento observado. Elegir “Salió correctamente”, “Salió con problemas” o “No pude confirmarlo”, añadir una nota opcional de hasta 500 caracteres y confirmar en la ventana nativa. Cancelar no guarda.

La observación se conserva en `data/attempts/<attemptId>/manual-verification.json`, con fuente `MANUAL_USER` y fecha de registro. No se presume identidad autenticada del operador. Se permite una única observación por intento: reenviar exactamente la misma devuelve el registro existente, pero una distinta se rechaza en lugar de sobrescribirla. Esta etapa no implementa correcciones de observaciones.

El archivo se publica completo de forma exclusiva. Los resultados técnicos, PDF y asignaciones permanecen intactos. No se envía papel ni se eliminan bloqueos. Si el transporte quedó incierto o sin resultado, la observación manual no cambia ese estado ni autoriza otro envío. Los registros sin marca válida de envío no permiten registrar observaciones de papel.

Ejecutar `npm run test:manual-verification` para verificar persistencia, idempotencia, concurrencia, rechazo de registros inválidos y separación de evidencias en una carpeta temporal, sin impresión.
