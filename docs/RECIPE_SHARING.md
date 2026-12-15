# Varios hogares por persona y recetas compartidas entre hogares

_Análisis de arquitectura del 15/12/2026. **Solo análisis: no hay código ni migraciones.** Las decisiones están en ADR 0006 (ampliación del 15/12), los requisitos en `PRODUCT_SPEC.md` §113 y el orden en `ROADMAP.md` (bloque 18). Todo lo marcado «pendiente» espera la validación de Aída._

Revisado contra `main` (221250a) y la PR #13 (menú y compra, migración `20261210120000_meal_plan_and_shopping.sql`, ya aplicada en pruebas).

## 0. Resumen

- **Varios hogares por persona ya funciona** en la base de datos y en la app: `household_members` es N:M (hasta 20 hogares por persona), hay selector de hogar y el hogar activo se recuerda por persona y dispositivo. La RLS impide ver hogares ajenos.
- **Pero hay un fallo latente de «hogar equivocado»**: el detalle de una receta se abre por su id sin comprobar que sea del hogar activo, y usa el catálogo, la cocina y el menú del hogar activo. No filtra datos a quien no debe (la RLS lo impide), pero mezcla contexto entre dos hogares tuyos y puede acabar en errores al guardar. Afecta al piloto, porque Aída ya estará en dos hogares. Se propone arreglarlo en una PR pequeña (18a).
- **Compartir sin duplicar** encaja con el modelo actual si se añade una sola relación de acceso: `recipe_household_shares (recipe_id, household_id)`. La receta y sus ingredientes, pasos y foto siguen siendo del hogar de origen; el hogar destino obtiene **solo lectura y uso**. No hay que sustituir ninguna tabla.
- **Las variantes son copias deliberadas** (copia al personalizar) con referencia a la original. Es el único punto donde se duplica, y solo cuando alguien quiere cambiar algo.
- **Biblioteca pública**: la misma relación de acceso sirve para «guardar una receta pública en mi hogar». Se deja preparada en el modelo, sin construirla.
- **Coste**: unas 4–5 PR pequeñas para la parte privada (18a–18e). **Cuándo**: 18a pronto (endurece el piloto); 18b–18d durante la beta, después de abrir B1 y sin desplazar menú, compra ni piloto; 18e después; la biblioteca pública mucho después.

## 1. Diagnóstico del modelo actual

### 1.1 Usuario, hogar y pertenencia

| Concepto        | Dónde vive hoy                                                                                                                                                                 | ¿Sirve para varios hogares?                                         |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------- |
| Usuario         | `auth.users` + `profiles` (1:1). Preferencias alimentarias personales (`user_dietary_preferences`), favoritas y valoraciones (`recipe_user_state`)                             | Sí. Una sola identidad, sin `household_id`.                         |
| Hogar           | `households`                                                                                                                                                                   | Sí. Espacio independiente.                                          |
| Pertenencia     | `household_members` PK `(household_id, user_id)`, rol `owner`/`member`; `create_household` limita a 20 hogares por persona                                                     | Sí, es N:M desde el primer día.                                     |
| Hogar activo    | `src/features/households/active-household.tsx`: `localStorage` `qc.activeHousehold.<userId>`, validado en cada render contra las pertenencias actuales; si no vale, el primero | Sí, por persona y dispositivo. No se sincroniza entre dispositivos. |
| Cambio de hogar | `HouseholdSwitcher` en la cabecera, sin cerrar sesión                                                                                                                          | Sí.                                                                 |

Conclusión: **el escenario «mi cuenta está en el hogar de pareja y en el familiar» ya está soportado**; no hace falta cambiar la pertenencia.

### 1.2 Aislamiento entre hogares

- Todas las tablas operativas llevan `household_id` y la RLS es `is_household_member(household_id)` (función `SECURITY DEFINER`, `search_path=''`, solo revela la pertenencia propia).
- Las tablas hijas de la receta (`recipe_ingredients`, `recipe_steps`, `recipe_category_links`, `recipe_tag_links`, `recipe_methods`, `recipe_method_utensils`, `recipe_optional_utensils`, `recipe_cook_logs`) usan **clave foránea compuesta** `(recipe_id, household_id) → recipes (id, household_id)`. Una fila hija no puede apuntar a una receta de otro hogar.
- Las categorías, etiquetas y utensilios propios (`recipe_categories`, `household_tags`, `household_utensils`) también son del hogar y se enlazan con FK compuestas. Las definiciones globales (`category_definitions`, `tag_definitions`, `utensil_definitions`) son comunes.
- PR #13: `meal_plan_entries.recipe_id` también usa `(recipe_id, household_id) → recipes (id, household_id)`. Solo se puede planificar una receta del propio hogar.
- Storage: bucket privado `recipe-photos`, ruta `<household_id>/<recipe_id>/<archivo>`, política `can_access_recipe_photo` = miembro del hogar de la primera carpeta. URLs firmadas de 1 hora.
- Escritura de recetas: `save_recipe(jsonb)` en `SECURITY INVOKER` (actualiza `where id = … and household_id = …`); archivar, foto y borrar por `UPDATE/DELETE` directos limitados a miembros.

### 1.3 Cómo se evita hoy tocar el hogar equivocado (y dónde falla)

Lo que está bien:

- Los listados (`fetchRecipes`, borradores, catálogo, cocina, menú, compra) filtran por el hogar activo y sus claves de caché incluyen el `householdId`.
- Al editar, `save_recipe` recibe `recipe.household_id` (el de la receta), no el activo.
- Los borradores locales se guardan por persona y hogar.
- El servidor nunca confía en el cliente: aunque la app enviara otro `household_id`, solo funciona si eres miembro de ese hogar.

Lo que falla con varios hogares (comprobado en el código, no en la app):

1. `useRecipe(recipeId)` y la ruta `/recipes/:id` no comprueban el hogar. Si cambias de hogar con una receta abierta, vuelves atrás o abres un enlace de una receta del otro hogar, la RLS te la deja ver (eres miembro de los dos) pero:
   - `useCatalog()` y `useKitchen()` usan el **hogar activo**: las categorías, etiquetas y utensilios propios del hogar de la receta salen como «desconocidos» y la disponibilidad de utensilios se calcula con la cocina equivocada (`recipe-detail-sections.tsx`).
   - En «Editar», los selectores de clasificación ofrecen el catálogo del hogar activo (`recipe-form-details.tsx`, `recipe-classification.tsx`); si eliges uno, `save_recipe` intenta enlazar un elemento de otro hogar y la FK compuesta lo rechaza con un error.
   - PR #13: «Añadir al menú» usa el hogar activo (`add-to-menu-button.tsx`); con una receta del otro hogar, la FK compuesta rechaza la entrada.
2. Realtime (PR #13): el canal es por hogar, pero las escuchas de `DELETE` no pueden filtrarse por hogar; con varios hogares provocan recargas de más. Solo es ruido (los `DELETE` llevan la clave primaria), no fuga de datos.

Ninguno expone datos a quien no es miembro; son errores de contexto. Se corrigen en 18a: el detalle y la edición usan siempre el hogar **de la receta** para catálogo y cocina, y si no es el activo se muestra «Esta receta es de «Familia». Cambiar a Familia».

### 1.4 Notificaciones

Hoy **no hay notificaciones** (ni push ni avisos en la app); solo Realtime para refrescar menú y compra. Regla para cuando lleguen: toda notificación lleva el `household_id`, se agrupa por hogar, el selector marca con un punto los hogares con novedades y abrirla **cambia al hogar** antes de mostrar nada. Las preferencias de aviso serán por persona y hogar.

### 1.5 Limitaciones del modelo actual para compartir una receta

| Pieza                                             | Por qué impide compartir                                                                            | Cambio necesario                                                                           |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `recipes.household_id`                            | Es a la vez el dueño y la única vía de acceso                                                       | Mantenerlo como **hogar de origen** y añadir una relación de acceso aparte                 |
| RLS de lectura de receta e hijas                  | Solo `is_household_member(household_id)`                                                            | Añadir una política de **solo lectura** para hogares con acceso                            |
| Clasificación con catálogos propios               | Las categorías/etiquetas/utensilios propios del origen no existen (ni se pueden leer) en el destino | En el destino, mostrar solo lo global; clasificación propia del destino más adelante (18f) |
| `meal_plan_entries` (PR #13) y `recipe_cook_logs` | FK compuesta con el hogar de la receta                                                              | Cambiar a FK simple a `recipes(id)` + comprobación «este hogar puede usar esta receta»     |
| `recipe_user_state`                               | Insertar exige ser miembro del hogar de la receta                                                   | Ampliar a «puede leer la receta»                                                           |
| Storage                                           | Solo miembros de la carpeta de origen                                                               | Lectura ampliada a hogares con acceso a esa receta concreta                                |
| `profiles`                                        | Solo se ven perfiles de gente con la que compartes hogar                                            | Mostrar «compartida por» con el nombre del hogar y de la persona guardados al compartir    |

## 2. Alternativas

| Criterio                             | A. Receta única + acceso por hogar | B. Biblioteca/colección compartida                        | C. Copia al compartir                         |
| ------------------------------------ | ---------------------------------- | --------------------------------------------------------- | --------------------------------------------- |
| Duplica contenido                    | No                                 | No                                                        | Sí (receta, hijas; foto si se copia)          |
| Arreglos de la autora llegan a todos | Sí, al momento                     | Sí                                                        | No: cada copia diverge                        |
| Entidades nuevas                     | 1 tabla + funciones                | Colección + miembros de colección + recetas de colección  | Ninguna (solo una función de copia)           |
| Modelo de permisos                   | El de hogares + una relación       | Un segundo sistema de pertenencia paralelo al de hogares  | El actual                                     |
| Revocar                              | Borrar una fila                    | Sacar de la colección                                     | Imposible (la copia ya es suya)               |
| Saber con quién se comparte          | Consulta directa                   | Indirecto (colección → hogares)                           | No                                            |
| Evoluciona a biblioteca pública      | Sí (misma relación, otro origen)   | Sí                                                        | Mal (copias huérfanas sin atribución)         |
| Complejidad para la persona          | Baja: «Compartir con… Familia»     | Media: crear colección, invitar hogares, elegir colección | Baja, pero luego hay dos recetas que mantener |

**A** es la más sencilla y escalable. **B** solo aporta algo si varios hogares quieren un recetario común al que todos aportan (p. ej. «Recetas de la abuela» entre cinco hogares); es un caso real pero posterior, y puede construirse encima de A sin rehacerla (una colección no es más que un conjunto de recetas compartidas en bloque). **C** no se recomienda como comportamiento por defecto: el texto de una receta ocupa poco, pero las copias se desincronizan (la autora corrige una cantidad y no llega), se pierde la procedencia, cada foto copiada consume la cuota gratuita de Storage (1 GB) y no se puede revocar. C solo tiene sentido en dos casos explícitos: **crear una variante** (sección 4) y, si se pide, «Guardar una copia» antes de perder el acceso.

## 3. Recomendación

**A + variantes por copia al personalizar (copy-on-write):**

1. **Receta original**: la fila actual de `recipes` en su hogar de origen. Conserva `household_id` (origen y edición), `created_by` (autoría), `source_url`/`source_author` (procedencia si es importada). Solo los miembros del hogar de origen la editan, archivan o borran. No cambia nada para quien no comparte.
2. **Acceso**: `recipe_household_shares` da a otro hogar **lectura y uso** (verla, cocinarla, planificarla, generar la compra, marcarla favorita) sin copiar nada.
3. **Variante**: una receta normal del hogar destino con `variant_of_recipe_id` apuntando a la original. Se crea copiando el contenido en ese momento; desde ahí es independiente.

## 4. Propuesta conceptual (sin SQL definitivo)

### 4.1 Entidades nuevas o ampliadas

**`recipe_household_shares`** (nueva)

| Campo                                                                                                             | Notas                                                                                                      |
| ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `recipe_id` → `recipes(id)` on delete cascade                                                                     | Siempre una receta **original del hogar de origen** (no se re-comparte lo compartido)                      |
| `household_id` → `households(id)` on delete cascade                                                               | Hogar con acceso                                                                                           |
| `shared_by` → `auth.users` on delete set null                                                                     | Quién la compartió                                                                                         |
| `shared_by_name`, `origin_household_name`                                                                         | Copia del nombre al compartir, para mostrar «Compartida por Aída · Casa» sin abrir `profiles` a otro hogar |
| `added_via`                                                                                                       | `household` (ahora). Preparado: `link` (enlace privado §7.3), `public` (biblioteca)                        |
| `created_at`                                                                                                      | Para «Nueva» y avisos                                                                                      |
| PK `(recipe_id, household_id)`; índices por `household_id` y `recipe_id`; check: `household_id` ≠ hogar de origen |                                                                                                            |

**`recipes`** (columnas nuevas, opcionales)

- `variant_of_recipe_id uuid null` → `recipes(id)` on delete set null: «Adaptación de…».
- `variant_base_revision integer null`: revisión de la original al crear la variante.
- `revision integer not null default 1`: `save_recipe` la incrementa en cada guardado; permite avisar «la original ha cambiado».
- Más adelante (biblioteca pública): `visibility` (`household` por defecto, `public`), `published_at`, `origin` (`own`, `imported`, `adapted`).

**Funciones**

- `can_read_recipe(recipe_id)`: `SECURITY DEFINER`, `search_path=''`: miembro del hogar de origen **o** miembro de algún hogar con fila en `recipe_household_shares` para esa receta.
- `can_household_use_recipe(household_id, recipe_id)`: el hogar es el de origen o tiene acceso.
- `share_recipe(recipe_id, target_household_id)`: `SECURITY DEFINER`; exige `auth.uid()`, ser miembro **del hogar de origen y del destino**, destino ≠ origen, receta no archivada, límites (p. ej. 1.000 accesos por hogar). Errores `QC_*` nuevos (`QC_NOT_ORIGIN`, `QC_ALREADY_SHARED`, `QC_TOO_MANY_SHARES`).
- `unshare_recipe(recipe_id, household_id)`: lo puede hacer un miembro del origen («Dejar de compartir») o del destino («Quitar de nuestro recetario»). Pasa a texto (con el título guardado) las entradas futuras del menú del destino que la usaban.
- `create_recipe_variant(recipe_id, target_household_id)`: copia receta + ingredientes + pasos + métodos con clasificación global al hogar destino en una transacción, rellena `variant_of_recipe_id` y `variant_base_revision`. La foto de Storage **no se copia**: la variante sigue mostrando la de la original mientras tenga acceso, o sube la suya (pendiente de decisión).

### 4.2 Permisos (RLS)

| Acción                                                         | Origen                               | Destino con acceso                             | Otros |
| -------------------------------------------------------------- | ------------------------------------ | ---------------------------------------------- | ----- |
| Ver receta, ingredientes, pasos, métodos, clasificación global | Sí                                   | Sí (política nueva solo `SELECT`)              | No    |
| Ver clasificación propia del origen                            | Sí                                   | No (no existe en su catálogo; se oculta)       | No    |
| Editar, archivar, cambiar foto, borrar                         | Sí                                   | **No** (las políticas de escritura no cambian) | No    |
| Compartir con otro hogar                                       | Sí, si además es miembro del destino | No (puede compartir su variante)               | No    |
| Dejar de compartir / quitar                                    | Sí                                   | Sí, solo para su hogar                         | No    |
| Planificar, cocinar, generar compra                            | Sí                                   | Sí                                             | No    |
| Favorita y valoración                                          | Por persona                          | Por persona                                    | —     |
| Crear variante                                                 | Sí (en el propio hogar = duplicar)   | Sí                                             | No    |
| Ver foto privada                                               | Sí                                   | Sí (lectura ampliada)                          | No    |

Claves de seguridad:

- En Postgres las políticas permisivas se suman **por operación**: añadir una política `SELECT` no da `UPDATE` ni `DELETE`. Las políticas actuales `for all` de las tablas hijas no se tocan.
- El acceso se calcula en cada consulta (pertenencia actual + fila de acceso). No hay permisos copiados: si alguien sale del hogar destino, deja de ver la receta al momento; si entra, la ve. Entrar en un hogar nunca da acceso al resto de recetas del hogar de origen, solo a las compartidas.
- Compartir exige pertenecer a ambos hogares: no se puede «descubrir» ni escribir en un hogar ajeno. Compartir con hogares de los que no eres miembro llegará, si se pide, con enlaces privados revocables (§7.3), no buscando hogares.
- Storage: la nueva lectura comprueba **la ruta completa**: carpeta 1 = hogar de origen de esa receta, carpeta 2 = receta con acceso. Subir, sustituir y borrar siguen siendo solo del origen. Las URLs firmadas ya emitidas valen hasta 1 hora tras revocar (aceptable; documentarlo).
- Pruebas obligatorias: integración con tres hogares y una persona en dos (sin `service_role`), `db:verify` en PGlite, y casos negativos (destino intenta editar, borrar, re-compartir, subir foto; tercero sin acceso; acceso revocado; persona expulsada del destino).

### 4.3 Cambios posteriores en la original

| Dato                                                 | En el hogar con acceso                                                                                             | En una variante                                                                                                                                                 |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Título, ingredientes, pasos, tiempos, raciones, foto | Se ven siempre actualizados (es la misma receta)                                                                   | **No cambian solos.** Aviso «La receta original ha cambiado» (comparando `revision`) con «Ver la original»; «Ver cambios» o «Traer cambios» quedan para después |
| Autoría y procedencia                                | Siempre la de la original                                                                                          | «Adaptación de [título original] · de [hogar]», en vivo mientras haya acceso; si se pierde, se conserva el texto guardado                                       |
| Menú y compra ya generados                           | El menú muestra la receta actual; la compra ya generada no cambia (las procedencias son una instantánea, ADR 0016) | Usa su propio contenido                                                                                                                                         |
| Borrado de la original                               | Desaparece del destino; las entradas del menú quedan como texto con el título (ya pasa con `on delete set null`)   | La variante sobrevive (referencia a null, «La original ya no está disponible»)                                                                                  |

Se descarta una variante como «parche» sobre la original (solo diferencias): mezclar listas de ingredientes y pasos que cambian por los dos lados es complejo y propenso a errores, y una receta pesa muy poco.

## 5. Migraciones y compatibilidad

Todas aditivas y no destructivas (una migración nueva por PR, nunca editar las aplicadas):

1. 18b: tabla `recipe_household_shares`, funciones, políticas `SELECT` nuevas en `recipes` y las 7 tablas hijas, ampliación de `recipe_user_state` y de Storage.
2. 18c: `meal_plan_entries` y `recipe_cook_logs`: quitar la FK compuesta con la receta y poner FK simple `recipe_id → recipes(id)` (misma acción `on delete`) + trigger con `can_household_use_recipe`. No pierde datos: todas las filas existentes ya cumplen la nueva regla. **No hace falta tocar la PR #13**: se cambia después con una migración nueva.
3. 18e: columnas `revision`, `variant_of_recipe_id`, `variant_base_revision` (con valores por defecto) y nueva versión de `save_recipe` que incrementa `revision`.

Datos existentes: no hay producción todavía y en pruebas ninguna receta tiene accesos, así que todo sigue igual que hoy. Las rutas de fotos no cambian. Marcha atrás: borrar la tabla y las políticas nuevas devuelve exactamente el comportamiento actual (salvo 18c, que es equivalente).

## 6. Impacto en el resto de la app

| Área                           | Impacto                                                                                                                                                                                                                                                                                                 |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Recetario                      | Listado del hogar = propias + con acceso. Etiqueta pequeña «De Casa» en la tarjeta; filtro «Compartidas conmigo». Búsqueda y filtros por clasificación global funcionan igual. Selección múltiple: «Archivar»/«Eliminar» no se ofrecen sobre las compartidas; en su lugar «Quitar de nuestro recetario» |
| Detalle                        | Sin «Editar» para el destino; botones «Crear mi variante» y «Quitar de nuestro recetario». Disponibilidad de utensilios con la cocina del hogar activo (es donde se cocina) y utensilios propios del origen como «sin confirmar»                                                                        |
| Menú semanal                   | Puede planificar recetas con acceso (tras 18c). Las raciones son las del menú, como ahora                                                                                                                                                                                                               |
| Lista de la compra             | Sin cambios: se calcula en el cliente con los ingredientes que la persona ya puede leer; las procedencias son instantáneas                                                                                                                                                                              |
| Importación                    | Sin cambios: importar crea siempre una receta propia del hogar activo con `source_url`/`source_author`. Compartir una importada entre hogares propios es privado y conserva la atribución                                                                                                               |
| Imágenes                       | Sin copias. Las fotos por enlace (`photo_url`, ADR 0014) se ven igual en cualquier hogar                                                                                                                                                                                                                |
| Favoritas y valoraciones       | Siguen siendo por persona y receta; una favorita lo es en todos tus hogares (pendiente de validar). Las variantes tienen su propia favorita                                                                                                                                                             |
| Restricciones alimentarias     | Por persona; funcionan igual sobre recetas compartidas                                                                                                                                                                                                                                                  |
| Historial «he cocinado»        | Cada hogar registra el suyo (tras 18c); las estimaciones de tiempo usan el historial del hogar activo                                                                                                                                                                                                   |
| Borradores, offline (bloque 8) | La caché por usuario y hogar debe incluir las compartidas y borrarlas al revocar                                                                                                                                                                                                                        |
| Eliminación de cuenta (P3)     | Sin efecto: la receta es del hogar, no de la persona                                                                                                                                                                                                                                                    |

## 7. Experiencia de usuario

Principio: compartir con tu pareja o tu familia en dos toques, sin conceptos nuevos.

1. **Compartir** (menú «⋯» de la receta) → hoja «Compartir con…» con **solo los otros hogares de los que eres miembro**, con casillas. Si no tienes otro hogar, la hoja explica «Para compartir recetas con otro hogar, primero tienes que formar parte de él» con «Crear o unirme a un hogar».
2. Toast «Compartida con Familia» con «Deshacer».
3. En el hogar destino la receta aparece **integrada en el recetario habitual** (no en una sección aparte), con la marca «De Casa» y el filtro «Compartidas conmigo». Recomendación: integrada, porque el objetivo es usarla en el menú como cualquier otra; una sección aparte obliga a buscar en dos sitios.
4. En la receta, el destino ve «Compartida por Aída · Casa» y, en lugar de «Editar», **«Crear mi variante»** (explicado en una línea: «Haz tu versión. La original no cambia»). La variante se abre en el formulario de edición y se guarda en el hogar activo con «Adaptación de…».
5. **«Quitar de nuestro recetario»** (destino) y **«Dejar de compartir»** (origen) con confirmación que explica que la receta original no se borra.
6. En el origen, la receta muestra «Compartida con Familia» y desde ahí se gestiona.
7. Primera vez que llega una compartida: punto en «Recetas» del hogar destino (y en el selector de hogares si no es el activo). Sin push en esta fase.

No hay perfiles públicos, seguidores, comentarios ni feed.

## 8. Biblioteca pública (evolución posterior)

El modelo se prepara así, sin construirlo:

- **Publicar** = `visibility = 'public'` en la original (o la variante), con confirmación explícita y despublicación. Nunca automático: compartir con un hogar no publica nada.
- **Guardar en mi hogar** = fila en `recipe_household_shares` con `added_via = 'public'` (no exige ser miembro del origen). **Variante familiar** = la misma `create_recipe_variant`.
- Publicar una variante es publicar una receta con `variant_of_recipe_id`; la atribución a la original se muestra siempre.
- **Derechos de autor**: no se podrán publicar recetas con `origin = 'imported'` (las que tienen `source_url` de una web o red social) ni las que usan una foto externa (`photo_url`); como mucho, enlazar a la fuente. Publicar exige declarar que la receta y la foto son propias. Hace falta además moderación y denuncia, términos de uso y búsqueda global (índices, paginación). Es un bloque grande que no encaja en el MVP de 0 €.

## 9. Riesgos y casos límite

- **Fuga por funciones `SECURITY DEFINER` mal escritas** o una política que use `for all` donde debería ser `SELECT`. Mitigación: revisión con el agente de seguridad, pruebas negativas y `db:verify`.
- **Rendimiento del listado**: `can_read_recipe` en cada fila. Mitigación: `EXISTS` con índices `(household_id)` y `(recipe_id)`, `(select auth.uid())`, consulta del listado por hogar (propias ∪ con acceso) en vez de filtrar después.
- **Cambios de la original que sorprenden** al destino a mitad de semana. Aceptado: es la ventaja de no duplicar; quien quiera congelarla crea su variante. La compra ya generada no cambia.
- **Hogar de origen eliminado**: las recetas desaparecen del destino. Mitigación: al eliminar un hogar con recetas compartidas, avisar («3 recetas están compartidas con Familia») y ofrecer al destino crear variantes antes (pendiente de decisión).
- **Original archivada**: archivar es organización del origen; propuesta: el destino la sigue viendo (pendiente de decisión).
- **Re-compartir**: el destino no puede compartir la original con un tercer hogar (evita cadenas difíciles de revocar); puede compartir su variante.
- **Persona que sale del hogar de origen**: las recetas que compartió siguen compartidas (el acceso es entre hogares, no entre personas); ya no puede editarlas.
- **Nombre de quien comparte**: no se abre `profiles` a otros hogares; se guarda el nombre al compartir.
- **URLs firmadas** vigentes hasta 1 hora tras revocar.
- **Realtime**: `recipes` no está en la publicación; no cambia nada. Si se añadiera, las escuchas de `DELETE` sin filtro solo provocan recargas.
- **Hogar equivocado** (sección 1.3): ya existe sin compartir; con recetas compartidas sería más frecuente.
- **Conflictos de edición** en la original: gana la última, como hoy.

## 10. Tareas y complejidad

| ID  | Tarea                                                                                                                                                                                                                                                                                                                       | Tamaño                  | Depende de                          |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- | ----------------------------------- |
| 18a | **Robustez con varios hogares** (sin compartir): detalle y edición con el catálogo y la cocina del hogar de la receta; aviso «Esta receta es de X · Cambiar a X»; «Añadir al menú» con el hogar correcto; al cambiar de hogar, salir de pantallas de otro hogar; prueba de integración y E2E con una persona en dos hogares | S (1 PR, sin migración) | — (tras #13 para la parte del menú) |
| 18b | Modelo de acceso: tabla, funciones, RLS de lectura, Storage, `share_recipe`/`unshare_recipe`, errores `QC_*`, `db:verify` + integración                                                                                                                                                                                     | M (1 PR, migración)     | 18a                                 |
| 18c | Uso en el hogar destino: listado combinado, marca y filtro, detalle sin edición, menú y «he cocinado» (migración de FK), selección múltiple                                                                                                                                                                                 | M (1 PR, migración)     | 18b, 6/7 integrados                 |
| 18d | Experiencia de compartir: hoja «Compartir con…», «Compartida con», «Quitar de nuestro recetario», «Dejar de compartir», aviso de novedad, ayuda y guía de usuario                                                                                                                                                           | S–M (1 PR)              | 18b (puede ir con 18c)              |
| 18e | Variantes: `revision`, `create_recipe_variant`, «Crear mi variante», «Adaptación de…», aviso de cambios en la original                                                                                                                                                                                                      | M (1 PR, migración)     | 18c                                 |
| 18f | Clasificación propia del destino sobre recetas compartidas (sus categorías y etiquetas)                                                                                                                                                                                                                                     | M                       | Solo si el uso lo pide              |
| 19  | Biblioteca pública (publicar, buscar, guardar, moderación, derechos)                                                                                                                                                                                                                                                        | L+ (varias PR)          | Futuro, tras B2 y con uso real      |

Total de la parte privada (18a–18e): unas 5 PR pequeñas; 18b–18d dan ya la funcionalidad completa de compartir.

## 11. Lugar en el roadmap

- **No desplaza** 6 (menú), 7 (compra) ni la preparación del piloto (P1–P7). No bloquea la validación de B1.
- **18a**: propuesta de adelantarla como endurecimiento del piloto, porque Aída (y probablemente otras personas del piloto) estará en dos hogares y hoy puede ver una receta de un hogar con el catálogo del otro. Es pequeña y sin migración. **Decidido por Aída el 15/12: sí, después de la PR #13.**
- **18b–18d** (compartir): prioridad **media**, durante la beta, cuando B1 esté abierto y menú y compra integrados. Encaja antes de ampliar a B2 (más familias = más hogares). Su orden respecto a la despensa (14a–14d) se decide con el uso del piloto.
- **18e** (variantes): después de 18d, cuando se haya usado compartir.
- **19** (biblioteca pública): «Más adelante», sin fecha.
- Sustituye a la propuesta «4r · compartir receta fuera del hogar» del análisis del 08/12 (aplazado).
