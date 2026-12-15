# 0012 · Importar recetas desde una web (Schema.org/Recipe) y sugerir su foto

- Estado: propuesta (pendiente de validación de Aída con su PR)
- Fecha: 2026-12-02
- Requisitos: P1 de «guardar recetas para revisar después» (Aída, 02/12), sobre ADR 0010 y 0011

## Contexto

Con «Pegar enlace» el enlace ya se guarda como borrador pendiente (ADR 0011). Falta leer la página. El navegador no puede descargar webs de terceros (CORS) ni mostrar sus imágenes (la CSP solo permite imágenes propias, `data:`, `blob:` y Supabase). Netlify sirve solo estáticos (§95) y el presupuesto es 0 €.

## Decisión

1. **Edge Function de Supabase `import-recipe-url`** (plan gratuito, sin servicios nuevos ni costes recurrentes), un único archivo sin dependencias para poder desplegarlo desde el editor del panel. Solo para usuarios con sesión: `verify_jwt` comprueba la firma y la función rechaza además la clave pública `anon` (exige el rol `authenticated`), para que nadie la use como proxy con la clave de la app. Devuelve únicamente los bloques JSON-LD, unas pocas etiquetas `<meta>` y la URL final; con `kind: "image"`, los bytes de una imagen. No guarda nada.
2. **Límites de seguridad (SSRF)**: solo `http`/`https` en los puertos 80/443, sin credenciales en la URL; se rechazan `localhost`, nombres internos (`.local`, `.internal`…) y direcciones privadas, de enlace local, CGNAT, multidifusión y de metadatos (IPv4 e IPv6, también `::ffff:`); el nombre se resuelve por DNS (si el entorno lo permite) y se rechaza si alguna dirección es privada; redirecciones manuales (máximo 5) validando cada salto; 8 s por petición; 2 MB de HTML y 8 MB por imagen, cortando la descarga al superarlos; solo tipos de imagen JPEG, PNG, WebP, GIF y AVIF.
3. **Interpretación en la app** (`src/domain/recipes/import/schema-org.ts`, puro y probado): busca `Recipe` también dentro de `@graph` y con varios `@type`; título (`name`), descripción, raciones (`recipeYield`, la menor de un intervalo, marcada), tiempo total (`totalTime` o `prepTime + cookTime`), ingredientes, pasos (`HowToStep`, `HowToSection` o texto) y autoría. Limpia HTML y entidades. Produce el mismo `RecipeImportDraft` y pasa por el mismo formulario y la misma revisión (reintentos incluidos, ADR 0011).
4. **Sin receta reconocible** (sin JSON-LD, o JSON roto): el borrador conserva el enlace, queda «necesita tu ayuda» y se ofrece «Pegar receta completa». No se copia el `<title>` de la página al título (sería un texto incierto). Si faltan ingredientes o pasos, se rellena lo que hay y se avisa de que es parcial.
5. **Foto sugerida**: primero `Recipe.image`; `og:image` solo si hay receta, la imagen está bajo una ruta de contenido y no parece un logo, banner, icono, SVG o imagen genérica del sitio. **Sustituido por el [ADR 0014](0014-external-recipe-photos.md)**: la foto ya no se descarga ni se sube; si la persona pulsa «Usar foto de la web», la receta la muestra desde su dirección (`recipes.photo_url`). La decisión y la URL se guardan en el borrador; si la imagen deja de cargar se avisa y la receta se puede guardar sin foto. `recipes.photo_source_url` (migración `20261202180000`) queda obsoleta y de solo lectura desde `20261202220000`.
6. **Sin segundo plano**: la lectura se hace al pulsar «Guardar e importar», «Importar» o «Reintentar» con el borrador abierto. Guardar el enlace nunca espera a la lectura.

## Consecuencias

- Hay que desplegar la función en el proyecto de pruebas (y en producción cuando exista) y aplicar la migración.
- Webs que bloquean robots, exigen JavaScript o están detrás de un muro de pago no se pueden leer: el borrador queda con el enlace para pegar el texto.
- La heurística de `og:image` puede descartar alguna foto válida; se prefiere eso a sugerir un logo.

## Adenda 2026-12-15: recetas que solo están en el artículo

Caso real: una receta de Factor Gastronòmic se importaba sin ingredientes ni pasos porque su `Recipe` (JSON-LD) solo trae nombre, foto, raciones y tiempos; los ingredientes están en un `<p>` con `<br>` bajo «Ingredienes para…» (sic) y los pasos en un `<ol>` bajo «Preparación de…». Es un patrón habitual en blogs.

- La función devuelve también `outline`: el contenido principal (el `<article>` más largo, si no `<main>`, si no `<body>`), sin menús, cabeceras, pies, formularios, scripts ni figuras, como líneas de texto («# » delante de los títulos y «- » delante de los elementos de lista; máximo 60 000 caracteres) y el `<h1>` en `meta.h1`. Sigue sin guardar nada.
- La app (`src/domain/recipes/import/page-outline.ts`, puro) busca el apartado de ingredientes (por la raíz «ingredie…», «lo que necesitas»…) y el de preparación («Preparación», «Elaboración», «Modo de preparación», «Cómo se hace», «Pasos», «Instructions»…), tanto en títulos como en líneas cortas tipo «Ingredientes:». Si la preparación es una lista, cada elemento es un paso; si no, cada párrafo. Los pasos con un único tiempo llevan temporizador y los intervalos se marcan para revisar.
- **Los datos estructurados mandan**: el artículo solo rellena ingredientes o pasos que falten en el JSON-LD; sus notas se añaden solo si se usó el artículo.
- **Sin JSON-LD**: se considera receta solo si el artículo tiene al menos 2 ingredientes y 1 paso; el título sale del `<h1>` (o `og:title` sin el nombre del sitio) y la foto de `og:image` con la misma heurística. Si no, se mantiene el punto 4 (solo el enlace, sin título).
- Compatibilidad: si la función desplegada es anterior y no envía `outline`, la app funciona como antes.
