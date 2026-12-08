# 0013 · Enlaces de redes sociales: TikTok y YouTube por oEmbed, Instagram a mano

- Estado: propuesta (pendiente de validación de Aída con su PR)
- Fecha: 2026-12-02
- Requisitos: P2 de «guardar recetas para revisar después» (Aída, 02/12), sobre ADR 0011 y 0012

## Contexto

Muchas recetas llegan como publicaciones de TikTok, YouTube Shorts o Instagram. Desde la PR #9 ya se puede guardar el enlace con el pie de foto pegado a mano. Se busca una mejora automática sin coste, sin scraping frágil y sin IA, OCR ni transcripción.

## Decisión

1. **TikTok y YouTube**: la Edge Function `import-recipe-url` (`kind: "oembed"`) consulta solo sus endpoints oficiales y públicos de oEmbed (`www.tiktok.com/oembed`, `www.youtube.com/oembed`), sin clave ni cuota de pago. Devuelve texto (pie de foto en TikTok, título en YouTube), autoría y miniatura.
2. El texto pasa por el **mismo analizador** de §107. Solo cuenta como receta si el analizador encuentra ingredientes o pasos; si no (la receta solo se explica en el vídeo, o YouTube no da la descripción), el borrador conserva el enlace y el texto como «texto original», queda «necesita tu ayuda» y **no** se usa ese texto como título.
3. La **miniatura** se ofrece como foto opcional (origen «de la publicación»), con «Usar miniatura de la publicación», cambiar o quitar, y se muestra desde su dirección sin subir una copia (ADR 0014). Las miniaturas de TikTok caducan: si deja de cargar se avisa, el borrador se conserva y se puede elegir otra foto o guardar sin foto.
4. **Instagram**: su oEmbed exige una app de Meta con token; no hay vía oficial pública estable para el pie de foto. Se guarda el enlace, no se ofrece «Importar» y se explica cómo pegar el pie de foto. Lo mismo sirve para posts privados, eliminados o bloqueados en cualquier red.
5. **YouTube**: la descripción completa solo está en la YouTube Data API, que exige una clave de Google Cloud. Queda fuera de esta entrega; se puede añadir como secreto de la función si Aída crea una clave gratuita.

## Consecuencias

- Sin costes ni claves nuevas. Los posts privados o eliminados devuelven error y el borrador conserva el enlace.
- Los enlaces cortos (`vm.tiktok.com`) dependen de que TikTok los acepte en oEmbed; si no, se pega el pie de foto.
