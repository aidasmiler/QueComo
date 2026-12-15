# 0006 · Recetario: ámbito de hogar, guardado atómico y verificación sin Docker

- Estado: propuesta (pendiente de validación de Aída con el PR del recetario). Ampliada el 2026-12-15 con varios hogares y recetas compartidas (propuesta, al final)
- Fecha: 2026-11-27

## Contexto

§7.3 pide recetas privadas por defecto y, a largo plazo, personales, de hogar, por enlace o públicas. El MVP (§27) necesita crear, editar, duplicar, archivar, eliminar, buscar, filtrar, favoritas, valoraciones, raciones y fotos. En la nube de Claude Code no hay Docker ni acceso de red a Supabase.

## Decisión

1. **Las recetas pertenecen a un hogar** (`household_id`) y las ven y editan todos sus miembros. Favoritas y valoraciones son **por persona** (`recipe_user_state`). La visibilidad personal/enlace/pública queda para más adelante (columna nueva, sin romper el modelo).
2. **Guardado atómico con `save_recipe(jsonb)` en modo SECURITY INVOKER**: la receta y sus ingredientes, pasos y categorías se escriben en una transacción, bajo la RLS de quien llama. Las listas hijas se reemplazan completas al editar (simple y barato con los tamaños de una receta).
3. **Ingredientes con texto libre**: se guarda siempre el texto original; cantidad y unidad solo si el análisis es inequívoco (§27, sin catálogo cerrado). Lo que no tiene cantidad no se escala.
4. **Fotos en un bucket privado** con URLs firmadas, reducidas en el navegador (máx. 1600 px, WebP/JPEG) para cuidar la cuota gratuita y eliminar metadatos EXIF.
5. **`npm run db:verify`** con PGlite (Postgres en WASM) para comprobar las migraciones y la RLS donde no hay Docker. No sustituye a las pruebas contra el proyecto de pruebas (job `backend` de CI).

## Consecuencias

- Si una persona sale del hogar, deja de ver sus recetas (son del hogar). Copiar recetas entre hogares llegará con «duplicar en otro hogar».
- Las ediciones simultáneas de la misma receta: gana la última (aceptable en el MVP; §77 sincronización se abordará con offline).

---

## Ampliación · 2026-12-15 · Varios hogares por persona y recetas compartidas entre hogares

- Estado: **propuesta** (análisis; nada implementado ni migrado). Pendiente de validación de Aída.
- Análisis completo: `docs/RECIPE_SHARING.md`. Requisitos: `PRODUCT_SPEC.md` §113.

### Contexto

Una misma cuenta pertenece a varios hogares (pareja y familia) y es un caso central, no una excepción. Aída quiere compartir una receta entre sus hogares sin duplicarla, que cada hogar pueda adaptarla sin tocar la original y, mucho más adelante, una biblioteca pública. La decisión 1 de este ADR («las recetas pertenecen a un hogar») y su consecuencia («copiar recetas entre hogares llegará con duplicar en otro hogar») se revisan.

Comprobado en el código: la pertenencia ya es N:M y el hogar activo se elige por persona y dispositivo, pero el detalle y la edición de una receta usan el catálogo y la cocina del hogar activo aunque la receta sea de otro hogar de la persona, y el menú (PR #13) y el historial de cocinado exigen que la receta sea del mismo hogar (FK compuestas).

### Decisión propuesta

1. **Tres conceptos separados**: usuario (identidad única; favoritas, valoraciones y restricciones son por persona), hogar (datos y miembros independientes) y **acceso de un hogar a una receta**.
2. **La receta original sigue siendo del hogar de origen** (`recipes.household_id`): solo sus miembros la editan, archivan o borran. Las tablas hijas y sus FK compuestas no cambian.
3. **Compartir = una fila de acceso** (`recipe_household_shares (recipe_id, household_id)`) que da **solo lectura y uso** (ver, planificar, cocinar, comprar, favorita) sin copiar ingredientes, pasos ni fotos. Se crea y revoca por RPC `SECURITY DEFINER` (`share_recipe`, `unshare_recipe`); compartir exige ser miembro del hogar de origen **y** del destino. El destino no re-comparte la original.
4. **RLS**: nuevas políticas solo `SELECT` basadas en `can_read_recipe(recipe_id)` en `recipes`, sus tablas hijas y la lectura de `recipe-photos`; las políticas de escritura no cambian. `meal_plan_entries` y `recipe_cook_logs` pasan de FK compuesta a FK simple + comprobación «el hogar puede usar la receta» (migración nueva, sin tocar la PR #13).
5. **Variantes por copia al personalizar**: una variante es una receta normal del hogar destino con `variant_of_recipe_id`; los cambios posteriores de la original no se aplican solos, se avisa con `revision`. Es el único caso de duplicación.
6. **Se descartan** como comportamiento por defecto la copia al compartir (desincronización, sin procedencia, cuota de Storage, no revocable) y la biblioteca/colección compartida como primer paso (segundo sistema de pertenencia; puede construirse encima más adelante).
7. **Biblioteca pública**: fuera del alcance; el modelo la admite con `visibility` y `added_via = 'public'`. Las recetas importadas o con foto externa no se podrán publicar.
8. **Hogar equivocado**: el detalle y la edición usan siempre el hogar **de la receta** y avisan si no es el activo; las notificaciones futuras llevan `household_id` y cambian de hogar al abrirse.

### Decisiones pendientes de Aída

- ~~D1. Adelantar 18a al endurecimiento del piloto B1.~~ **Decidido por Aída el 15/12: sí**, como PR pequeña sin migración después de la PR #13.
- D2. Recetas compartidas integradas en el recetario habitual (recomendado) o en una sección aparte.
- D3. Favorita por persona y receta, válida en todos sus hogares (recomendado), o por persona y hogar.
- D4. Quién ve «Compartida con…» en el origen: todos sus miembros (recomendado) o solo quien la compartió.
- D5. Original archivada: el destino la sigue viendo (recomendado) o se oculta también.
- D6. Al eliminar un hogar con recetas compartidas: avisar y ofrecer al destino crear variantes antes (recomendado) o borrar sin más.
- D7. Foto de la variante: muestra la de la original mientras haya acceso (recomendado) o empieza sin foto.
- D8. Posición de 18b–18d respecto a la despensa (14a–14d) durante la beta, según el uso del piloto.

### Consecuencias

- Sin cambios para quien no comparte; todo es aditivo y reversible.
- Los arreglos de la autora llegan al instante a todos los hogares con acceso; quien quiera congelar una receta crea su variante.
- El hogar destino no ve la clasificación propia del origen (categorías, etiquetas y utensilios personalizados); solo la global. Su propia clasificación sobre recetas compartidas queda para 18f si el uso lo pide.
- Si el hogar de origen se elimina, la receta desaparece del destino (las variantes sobreviven y el menú conserva el título como texto).
