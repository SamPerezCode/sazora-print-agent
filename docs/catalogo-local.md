# Catálogo local de destinos

El piloto usa exclusivamente negocio `1`, sede `1` (POS-CASTELLANA). El catálogo es una copia manual, no autorización de dispositivo ni sincronización remota.

## Archivos

- `resources/pilot-catalog.json`: semilla revisada a partir del backend. También sirve como ejemplo del formato de importación. Solo se usa cuando el archivo de datos todavía no existe.
- `data/area-catalog.json`: catálogo persistido de este equipo, excluido de Git.
- `data/local-config.json`: asignaciones y perfiles. Importar catálogo no cambia este archivo.

Si el archivo persistido está corrupto, la aplicación informa el error; nunca lo reemplaza silenciosamente con la semilla.

## Operación

1. Abrir Electron y pulsar **Consultar catálogo**.
2. Elegir **Importar JSON del backend** y seleccionar un archivo JSON reducido (máximo 1 MB).
3. Revisar altas, nombres anteriores/nuevos, áreas inactivas y retiradas, y sus impresoras actuales.
4. Descartar o pulsar **Confirmar importación**. Existe una segunda confirmación nativa antes de guardar.
5. Consultar de nuevo el catálogo y la configuración para refrescar las etiquetas.

El JSON debe contener `businessId`, `locationId`, `locationCode`, `locationName` y `preparationAreas`, con `id`, `name`, `isActive` en cada área. Los IDs deben ser strings, sin convertirlos a Number. Se valida el ámbito exacto; una asociación del área con otra sede no amplía el piloto.

Importar significa reemplazar la lista completa de áreas de esta sede. Una lista filtrada omite áreas: se señalarán como retiradas. Confirmar una lista vacía retira todas las áreas del catálogo, conservando sus referencias de configuración para revisión.

## Conservación de asignaciones

- Renombrar conserva la asignación por ID, no por nombre.
- Una nueva ID no hereda impresora aunque reutilice un nombre anterior.
- Las áreas nuevas aparecen sin asignar.
- Un área inactiva o ausente conserva su referencia en las impresoras; se muestra para revisión. No puede recibir nuevas asignaciones ni traslados mediante el servicio de guardado.
- Caja es documental y no depende de un área llamada Caja.
- Importar no crea intentos, no cambia documentos históricos, no imprime ni busca una impresora de respaldo.

## Asignar destinos desde la aplicación

1. Pulsar **Cargar asignaciones** y elegir una impresora ya registrada.
2. Marcar varios destinos de Caja y/o preparación. Los nombres y estados proceden del catálogo persistido.
3. Revisar el resumen de altas y bajas. Un destino asignado a otra impresora se muestra como traslado.
4. Pulsar **Guardar destinos**. La confirmación nativa enumera la impresora anterior y la nueva por cada destino cambiado. Cancelar no guarda.
5. Consultar nuevamente la configuración y el catálogo para comprobar el resultado.

Desmarcar un destino lo deja sin asignar; no se utiliza una impresora de respaldo. Es posible dejar una impresora sin destinos. Las áreas retiradas/inactivas ya asignadas pueden conservarse o quitarse, pero no trasladarse a otra impresora hasta estar activas en el catálogo. El ID de impresora, su cola y su perfil se conservan.

El guardado usa las revisiones del catálogo y la configuración, vuelve a comprobarlas tras la confirmación y adquiere los bloqueos de las impresoras. Un bloqueo existente impide guardar. Esta versión rechaza el conflicto para que el usuario vuelva a cargar; no espera ni mezcla automáticamente ediciones.

Estas operaciones no imprimen, no generan trabajos y no implementan una cola central. Tampoco registran nuevas impresoras físicas; el formulario edita los destinos de las ya registradas.

## Concurrencia

La vista previa está vinculada a la revisión del catálogo y la configuración. Si cualquiera cambia, hay que repetirla. El token de vista previa vive en el proceso principal, vence a los cinco minutos y se consume al confirmar/cancelar el diálogo. React no elige rutas de escritura ni envía un catálogo distinto durante la confirmación.

La escritura usa archivo temporal, sincronización y reemplazo, protegida por un bloqueo. Una interrupción puede dejar un bloqueo que requiere revisión; no se borra automáticamente. La aplicación mantiene el criterio conservador ya utilizado en el piloto.

## Verificación

`npm run test:catalog` ejecuta una prueba aislada en una carpeta temporal. No accede a impresoras. Comprueba renombrados, nuevas áreas, retiradas, conservación de asignaciones, ámbito incorrecto, duplicados, conflictos de revisiones y rechazo de nuevas asignaciones inactivas.

`npm run test:destinations` comprueba compartir, trasladar, desasignar, conservar perfiles/colas, rechazar ámbitos ajenos, conflictos y bloqueos de impresora, sin imprimir.

Compilar antes de abrir: `npm run typecheck`, `npm run build:core`, `npm run build:ui`. Reiniciar Electron para cargar los handlers y el preload nuevos.
