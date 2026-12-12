# Acciones de Sazora que alimentan el agente automático

El agente ya puede consumir automáticamente `/api/print-agent/*`; no necesita una nueva API para el sondeo o para ejecutar. El backend existente permite crear trabajos con `POST /api/print-jobs`. En el código local revisado no se encontraron llamadas a esa ruta en Sazora Web ni llamadas al servicio createPrintJob desde otros módulos de negocio. Esto no verifica cambios remotos aún no presentes en esos repositorios.

## Mensaje para backend

Revisa qué acciones ya crean trabajos y define un único responsable por cada disparador:

- Envío/confirmación del pedido a preparación: crear trabajos de comanda por cada área y registro documental realmente emitido. Usar KITCHEN_TICKET_PRINT con kitchenTicketId y kitchenTicketPrintId correspondientes, y PREPARATION_AREA con el ID del área. Respetar el modo de operación de la sede: no activar impresiones cuando solo utiliza pantalla.
- Precuenta: la solicitud explícita Imprimir utiliza el documento ya emitido mediante PREBILL con orderId y prebillId; no crear otra venta o pago.
- Cobro confirmado: crear el trabajo SALE_RECEIPT con saleId y receiptId del comprobante realmente emitido. No dispararlo por cerrar una ventana, una venta impagada o un pago rechazado. Definir si se imprime automáticamente según la configuración de la sede.

Si se decide crear automáticamente los trabajos de comanda y comprobante dentro del backend, integrarlos con una entrega durable posterior a la operación comercial (por ejemplo, outbox transaccional). Una impresora desconectada o un error al encolar no debe provocar repetir el cobro o la venta. La recuperación debe usar la misma identidad documental e idempotencia, no generar otra impresión inicial.

Confirmar rutas y respuestas que devuelven los identificadores documentales y el trabajo creado o su error recuperable. Conservar snapshot, PDF original, destinos y permisos. Una reimpresión debe usar la operación explícita de reimpresión con motivo y otra identidad de copia, sin recrear la operación comercial. No modificar el protocolo del dispositivo ni guardar tokens personales en el agente.

Entregar qué disparadores están implementados, configuración por sede que respetan, contratos exactos y pruebas de duplicados, fallo de red y cobro rechazado. No crear trabajos reales de prueba sin coordinación.

## Mensaje para frontend

Conectar las acciones normales de Sazora con los trabajos de impresión, acordando primero con backend cuál de ellos los crea. Nunca crear un segundo trabajo desde frontend si el backend ya lo creó como parte de la acción comercial.

Para acciones cuya creación corresponda al frontend, usar POST /api/print-jobs con sesión personal, source y destination del documento emitido y ancho admitido por su impresora. Conservar la misma idempotencyKey y body para reintentos de la misma acción, incluso tras timeout; no cambiar la clave para eludir conflictos. Consultar/conciliar antes de repetir. No generar solicitudes de impresión al renderizar componentes, refrescar, volver atrás o hacer doble clic.

En Imprimir precuenta, usar el documento emitido y su ID. En pedido enviado y cobro confirmado, seguir el contrato acordado con backend para evitar duplicar sus disparadores automáticos. No llamar al agente local desde el navegador: Sazora encola en backend y el agente consume.

Mostrar Enviado a impresión o Pendiente de impresión después de encolar, y distinguirlo de Papel confirmado. Mostrar errores de destino sin asignar, agente revocado, impresora no compatible y trabajos inciertos sin sugerir recrear ventas/pagos. Si imprimir falla después de cobrar, la venta sigue cobrada. Reintentar impresión no debe volver a cobrar.

Validar escritorio/tablet y modos de operación pertinentes con una sola solicitud por acción. No solicitar confirmación adicional en el agente para cada documento cuando el modo automático está activo.
