# 0014 · Portadas de receta desde una URL externa, sin copia en Storage

- Estado: Propuesta
- Fecha: 2026-12-02
- Relacionado: ADR 0011 (borradores), ADR 0012 (importar desde una web), ADR 0013 (enlaces sociales)

## Contexto

Aída quiere aprovechar la foto de una receta importada, o pegar ella misma el enlace directo a una imagen, sin subir una copia a Supabase Storage y sin coste adicional. Hasta ahora la foto sugerida se descargaba a través de la Edge Function, se reducía y se subía al guardar, y `recipes.photo_source_url` guardaba de dónde venía. Esa columna mezclaba dos ideas (procedencia y portada) y solo existía en el proyecto de pruebas.

## Decisión

1. **Dos tipos de portada, nunca a la vez** (migración `20261202220000_recipe_photo_url.sql`): `photo_path`, un archivo del bucket privado (como antes), o `photo_url`, la dirección HTTPS de una imagen de otra web (máx. 2000 caracteres, sin espacios). Un `check` impide tener las dos. `photo_url` se cambia con la misma actualización directa que `photo_path` (permiso de columna + RLS del hogar).
2. **La procedencia no mueve la portada**: el enlace a la receta original sigue en `source_url` y la imagen en `photo_url`; cambiar uno no toca el otro. `photo_source_url` deja de usarse: se conserva (migración no destructiva) pero ya no se puede escribir.
3. **Se muestra directamente desde su dirección**: la CSP pasa a `img-src 'self' data: blob: https:` (solo imágenes; `connect-src` no cambia). Las imágenes externas se piden con `referrerpolicy="no-referrer"`, porque muchos servidores bloquean las peticiones que dicen venir de otra web. No se descargan ni se suben: no ocupan Storage y no gastan invocaciones de la función.
4. **«Usar foto de la web»** en el borrador: la sugerencia (ADR 0012) se ve desde su dirección; si la persona la acepta, la decisión se guarda en el borrador (`form.photo`) y, al confirmar, la receta guarda esa dirección como portada. Si no la acepta, no se guarda.
5. **«Usar enlace de imagen»** junto a «Subir foto» en Nueva receta, Editar receta y borradores: acepta una URL `https://`, la carga en el navegador como la verá la receta y, si no carga, pregunta a la función `import-recipe-url` (`kind: image`) para explicar el motivo: es una página web, el servidor no deja mostrarla en otras webs, o no responde. En borradores se guarda la dirección; en recetas existentes se aplica al momento y borra la foto subida anterior, igual que «Subir foto» borra al reemplazar.
6. **Si deja de cargar**: la receta muestra el marcador habitual de «sin foto» y, al editarla, un aviso para sustituirla. Guardar y consultar la receta siguen funcionando.
7. **«Subir foto»**: `accept="image/*"` sin `capture`, para que iPhone y Android ofrezcan cámara y galería en su propio selector. Se sigue reduciendo en el navegador (sin EXIF) y subiendo al bucket privado.

## Consecuencias

- 0 € adicionales: ni Storage ni invocaciones para mostrar las fotos externas.
- La web de origen puede ver la IP de quien abre la receta (como cualquier imagen enlazada), y la foto puede cambiar o desaparecer: se acepta a cambio de no copiarla. Las miniaturas de redes sociales suelen caducar (ADR 0013): el borrador se conserva y se puede elegir otra foto.
- Abrir `img-src` a `https:` permite mostrar imágenes de cualquier web, pero no ejecutar código ni enviar datos (`connect-src` y `script-src` siguen cerrados).
- Las recetas con foto en Storage no cambian.
