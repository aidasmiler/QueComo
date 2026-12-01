# 0009 · Formulario de recetas simplificado y borradores locales

- Estado: propuesta (pendiente de validación de Aída con su PR)
- Fecha: 2026-12-01
- Requisitos: `docs/PRODUCT_SPEC.md` §106

## Contexto

El formulario mostraba a la vez todos los campos (más de 20 controles y cinco tarjetas antes de «Guardar»). Aída pidió crear recetas rápido por defecto, sobre todo en móvil, sin perder los datos avanzados, con la foto elegible al crear y borradores recuperables, y sin asistentes de varios pasos.

## Decisión

1. **Un único formulario con divulgación progresiva** (no dos formularios). Básico visible: título, raciones, tiempo total, foto, ingredientes y pasos (pegado + «Separar», guardado directo sin separar) y un resumen compacto de la clasificación. «Añadir más detalles» agrupa 7 subsecciones plegables (descripción y dificultad, tiempos detallados, categorías y etiquetas, utensilios y métodos, conservación, notas y fuente, temporizadores por paso).
2. **Los apartados cerrados siguen montados** (`hidden`, componente `Disclosure`), así React Hook Form conserva valores, registros y validación. El mismo esquema Zod (`recipe-form-schema.ts`) valida todo.
3. **Mapa campo → apartado en dominio puro** (`src/domain/recipes/form-sections.ts`): sirve para abrir el apartado de un error y llevar el foco (`shouldFocusError: false` + `reveal`) y para los resúmenes e indicadores («Con datos: …», punto de color, «Revisa este apartado»).
4. **Foto antes de guardar**: se reduce en el navegador al elegirla y se mantiene solo en memoria (URL de objeto revocada al cambiarla o salir); se sube con el flujo privado actual cuando la receta ya existe. Si la subida falla, la receta queda guardada sin foto y se avisa. `uploadPhoto` borra el archivo si no puede enlazarlo a la receta (sin huérfanos).
5. **Borradores en `localStorage`**, clave `quecomo:recipe-draft:v1:<usuario>:<hogar>`, solo para recetas nuevas: texto del formulario y sugerencias descartadas, nunca fotos. Se validan con Zod al leer (un valor manipulado o antiguo se descarta), caducan a los 14 días y se borran al guardar, al «Salir sin guardar», al descartarlos y al cerrar sesión. Mientras se ofrece un borrador anterior no se sobrescribe.

## Alternativas descartadas

- **Asistente por pasos**: más pulsaciones y lo excluye §106.
- **Borradores en Supabase**: compartirían recetas a medio escribir con el hogar y añadirían tablas y RLS; el requisito es recuperar en el mismo dispositivo. Se puede revisar con el modo offline (§97, IndexedDB + outbox).
- **IndexedDB para borradores**: más complejo sin beneficio para unos pocos KB de texto.

## Consecuencias

- Cambian etiquetas visibles del formulario («Raciones», «Tiempo total (min)», temporizadores en su propio apartado); E2E actualizados con `openDetails`.
- En un dispositivo compartido sin cerrar sesión, otra persona con acceso al navegador podría leer el borrador local (igual que la caché de la app). Se documenta en la nota del aviso de borrador.
- El teclado móvil: `interactive-widget=resizes-content` hace que Chrome Android redimensione la vista y la barra de «Guardar» quede encima del teclado; Safari iOS lo ignora (sin dispositivo para probarlo).
