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
