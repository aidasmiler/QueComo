# 0010 · Texto completo y dictado por voz sobre un borrador de receta común

- Estado: propuesta (pendiente de validación de Aída con su PR)
- Fecha: 2026-12-01
- Requisitos: `docs/PRODUCT_SPEC.md` §107 (sobre el formulario de §106, ADR 0009)

## Contexto

Aída quiere crear recetas pegando el texto completo (web, nota, descripción de una publicación) o dictándolas, sin formularios aparte, sin coste (0 €, sin IA ni APIs de pago) y con una arquitectura que más adelante acepte URL/JSON-LD, OCR, redes sociales o IA sin rediseñar el formulario.

## Decisión

1. **Flujo único**: adaptador de entrada → normalización → extracción → `RecipeImportDraft` → formulario simplificado → clasificador (§105) → validación Zod → `save_recipe`. Nada se guarda sin pulsar «Guardar receta».
2. **Borrador común** (`src/domain/recipes/import/draft.ts`): campos estructurados (título, descripción, raciones, dificultad, tiempos, ingredientes, pasos con temporizador, notas y conservación), origen (método, URL, autoría), texto original (solo durante la revisión, no se guarda) y una lista `review` de lo dudoso (`guessed`, `approximate`, `range`, `merged`, `missing`). Un futuro adaptador JSON-LD rellena los campos directamente, sin pasar por texto.
3. **Analizador por reglas** (`text-parser.ts`, interfaz `RecipeTextParser`): encabezados es/en (también en mitad de un dictado sin puntuación), metadatos con etiqueta («Raciones», «Tiempo total», «Dificultad», «Fuente»), bloque de ingredientes sin encabezados, separación por comas, «y» final, cantidades habladas y órdenes de voz («nueva línea», «siguiente paso»); pasos por numeración, frases o conectores («luego», «después»). Lo que no sabe colocar queda en la descripción.
4. **Cantidades y tiempos hablados** en dominio puro (`src/domain/recipes/spoken.ts`): números escritos («doscientos cincuenta»), «media», «un cuarto de kilo», «dos cucharadas y media», «un par de» (aproximado), «unos» (aproximado), intervalos (no se convierten en un valor), «hora y media», «durante diez minutos». `parseIngredientLine` los usa para leer la cantidad pero guarda el texto original; se añaden unidades escritas («gramos», «kilo», «litros», «tablespoons»…).
5. **Aplicar sin pisar** (`apply-draft.ts`): solo se rellena un campo que sigue con su valor inicial; ingredientes y pasos solo si el formulario no tiene ninguno. Se informa de lo rellenado y lo conservado, con «Deshacer». La clasificación se recalcula sola y respeta las decisiones manuales.
6. **Dictado** con `SpeechTranscriptionProvider` (`speech.ts`), implementado con la Web Speech API del navegador: resultados provisionales y definitivos, idioma de la app, errores tipificados (permiso, sin micrófono, red, no disponible, idioma), reinicio automático tras cada frase hasta que la persona pulsa «Parar» (en Android sin modo continuo, que repite palabras). Sin reconocimiento integrado se ofrece el dictado del teclado en el mismo cuadro. No se graba ni guarda audio; se avisa de que el navegador puede usar servicios externos y necesitar conexión.

## Alternativas descartadas

- **Whisper local / modelos en el navegador**: decenas o cientos de MB y CPU en móviles; excluido por §107.5.
- **APIs de transcripción o IA**: coste y datos fuera; la interfaz permite añadirlas después sin tocar el formulario.
- **Formulario o asistente propio para importar**: duplicaría validación y guardado.

## Consecuencias

- La calidad del dictado depende del navegador: Chrome (escritorio y Android) y Safari (macOS, iOS ≥ 14.5) tienen Web Speech API; Firefox no; en algunas PWA instaladas de iOS puede no estar disponible (se muestra el aviso y el dictado del teclado). Sin dispositivos físicos en la nube: pendiente de prueba real de Aída.
- Las reglas son conservadoras: un dictado sin pausas puede juntar ingredientes, y se marca «Revisa: ¿varios ingredientes?».
- Líneas como «una cebolla» o «400 gramos» ahora se leen con cantidad (antes quedaban sin cantidad); los datos guardados no cambian.
