# 0011 · Borradores de importación guardados en Supabase («Guardar para revisar después»)

- Estado: propuesta (pendiente de validación de Aída con su PR)
- Fecha: 2026-12-02
- Requisitos: petición de Aída del 02/12 (P0 de «guardar recetas para revisar después»), sobre §106 y §107 (ADR 0009 y 0010)

## Contexto

Aída quiere guardar una receta en el momento en que la encuentra (un enlace, un texto pegado o dictado) y revisarla otro día, aunque falten datos obligatorios. La única persistencia existente era el borrador local de §106: uno solo por cuenta y hogar, en `localStorage`, que caduca a los 14 días y se borra al cerrar sesión. Safari en iOS además puede borrar el almacenamiento de una web tras 7 días sin abrirla. No sirve para varios borradores, ni para verlos desde Recetas, ni para retomarlos en otro dispositivo. El proyecto no tiene ningún mecanismo en segundo plano (colas, cron, Edge Functions).

## Decisión

1. **Tabla `recipe_import_drafts`** (migración `20261202120000_recipe_import_drafts.sql`), del hogar y visible para sus miembros, como las recetas. Guarda método (`text`, `dictation`, `url`), estado, enlace, texto original, título (para la lista), el formulario completo en `form` (JSONB validado de nuevo en el cliente con Zod), el último error de extracción y los intentos. Máximo 100 borradores por hogar (`QC_IMPORT_DRAFT_LIMIT`). `household_id`, `method` y `created_by` no se pueden cambiar (permisos por columna).
2. **Un borrador no es una receta**: no aparece en el recetario, el planificador ni la compra. Solo `save_imported_recipe(p_draft_id, p_recipe)` lo convierte: borra el borrador y llama a `save_recipe` en la misma transacción (`SECURITY INVOKER`, mismas validaciones y RLS). Si el borrador ya no existe (doble pulsación, otro dispositivo, descartado) no se crea nada (`QC_IMPORT_DRAFT_GONE`); si la receta no es válida, se deshace todo y el borrador sigue.
3. **Estados**: `pending` (enlace sin contenido), `ready` (título, ingredientes y pasos) y `attention` (falta algo o la extracción falló). Se calculan en el cliente (`draftStatus`) en cada guardado.
4. **Autoguardado** mientras se revisa (`useDraftAutosave`): con pausa de 800 ms, una petición a la vez, y al ocultar la página. Si falla, se avisa con «Volver a intentarlo» y lo escrito sigue en pantalla.
5. **Reintentar sin pisar ni duplicar**: el formulario guarda la última importación aplicada (`lastImport`: borrador, antes y después). Al volver a importar, un campo que sigue igual que lo que dejó la importación anterior se actualiza; lo que la persona cambió se conserva. Ingredientes y pasos se sustituyen como bloque (nunca se añaden), y solo si la persona no los ha tocado. Una importación que encuentra menos no vacía nada.
6. **Enlaces**: «Pegar enlace» guarda el enlace al momento como `pending`, sin descargar nada, con un cuadro opcional para pegar el pie de foto o la descripción (redes sociales) que pasa por el mismo analizador de texto. La extracción automática desde la web llega en la siguiente PR (P1) y se hará al abrir el borrador («Importar» / «Reintentar»), no en segundo plano.
7. El borrador local de §106 se mantiene para recetas que se escriben a mano; los borradores guardados no usan almacenamiento local.

## Consecuencias

- Requiere aplicar la migración en el proyecto de pruebas (y en producción cuando exista).
- Hace falta conexión para guardar o abrir un borrador; sin conexión se avisa y lo escrito sigue en pantalla. Una cola offline (outbox de §97) queda para el módulo de compra.
- Dos personas editando el mismo borrador a la vez: gana el último guardado.
- Los borradores no caducan; la persona los descarta o los convierte en receta.
