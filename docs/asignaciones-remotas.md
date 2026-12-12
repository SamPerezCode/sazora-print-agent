# Asignaciones desde el agente

La operación requiere el backend desplegado con `PUT /api/print-agent/destination-bindings`. No ejecuta migraciones. Usa la credencial segura del equipo y nunca una sesión personal.

## Configurar Caja y Barra

1. Reiniciar el agente compilado con `npm run start:desktop`.
2. Entrar a **Impresoras locales → ¿Qué imprime cada impresora? → Actualizar destinos**.
3. Elegir la impresora registrada en la fila de Caja y pulsar **Guardar**.
4. Elegir la misma impresora en Barra y pulsar **Guardar**.
5. Dejar Cocina sin asignar si no tiene impresora. Cada fila guarda por separado; no hay transacción entre filas.

Para comprobar desasignación, seleccionar **Sin asignar** en una fila propia, guardar y actualizar. Volver a asignar desde el mismo selector. No requiere impresión y no modifica documentos comerciales. Con una segunda impresora registrada, puede trasladarse solo Barra conservando Caja en la primera.

## Conflictos y recuperación

El proceso principal valida destino e impresora contra el contexto autorizado. Envía únicamente `destination`, `printerId` y `expectedPrinterId`. No sustituye silenciosamente el valor anterior ante un conflicto. La ausencia de una asignación en contexto no prueba que esté libre de otro agente: el backend resuelve la propiedad.

Los cambios pendientes en otras filas se conservan al actualizar. Si cambia la asignación mientras se edita, la fila requiere descartar y revisar la selección. Errores de propietario, impresora no disponible o trabajos pendientes/activos/inciertos se muestran con mensajes locales, sin reenviar para eludirlos.

Antes de enviar el PUT se guarda el body en `userData/remote/pending-binding.json`. Si se pierde la respuesta se consulta el contexto. Una asignación positiva al destino solicitado permite conciliar; la ausencia no basta para confirmar una desasignación. La repetición explícita conserva el body original incluso tras reiniciar. No se permite otro body mientras exista un guardado incierto del mismo agente. No hay reintentos automáticos.

Un éxito seguido de fallo al refrescar sigue mostrándose como **Asignación guardada**, solicitando actualizar la lista. Un 401 invalida la credencial y exige volver a emparejar.

No se modifica el piloto local, los perfiles o PDF. No se crea ni ejecuta ningún trabajo de impresión.

## Verificación automatizada

`node --test tests/remote-bindings.test.cjs tests/remote-connection.test.cjs tests/remote-printers.test.cjs`

Transporte simulado, datos y archivos temporales. Cubre compartir impresora, cambio, retiro, repetición, conflictos, impresoras inactivas/desaparecidas, bloqueos de trabajos, pérdida de respuesta, persistencia al reiniciar, conciliación, fallo de refresco posterior y revocación. No contacta producción ni imprime. La prueba con el servidor desplegado la realiza el usuario desde la interfaz.
