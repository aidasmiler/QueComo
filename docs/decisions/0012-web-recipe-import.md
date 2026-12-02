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
5. **Foto sugerida**: primero `Recipe.image`; `og:image` solo si hay receta, la imagen está bajo una ruta de contenido y no parece un logo, banner, icono, SVG o imagen genérica del sitio. Se descarga por la función, se reduce en el navegador como cualquier foto (sin EXIF) y se muestra con «Usar esta foto», «Cambiar foto» y «Quitar foto». Solo se sube si la persona la acepta. La decisión y la URL se guardan en el borrador; si la imagen deja de estar disponible se avisa y la receta se puede guardar sin foto. La procedencia queda en `recipes.photo_source_url` (migración `20261202180000_recipe_photo_source.sql`) y se muestra bajo la foto.
6. **Sin segundo plano**: la lectura se hace al pulsar «Guardar e importar», «Importar» o «Reintentar» con el borrador abierto. Guardar el enlace nunca espera a la lectura.

## Consecuencias

- Hay que desplegar la función en el proyecto de pruebas (y en producción cuando exista) y aplicar la migración.
- Webs que bloquean robots, exigen JavaScript o están detrás de un muro de pago no se pueden leer: el borrador queda con el enlace para pegar el texto.
- La heurística de `og:image` puede descartar alguna foto válida; se prefiere eso a sugerir un logo.
