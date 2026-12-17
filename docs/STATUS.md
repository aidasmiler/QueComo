# Estado del proyecto

_Última actualización: 2026-12-17 (Claude Code en la nube)._

**17/12 · Actividad física y menú** (6b, §114, ADR 0017; rama `claude/project-thread-z0xrvo`, apilada sobre la PR #13 porque el menú solo existe allí; se integra después de la #13). Implementado: rutina personal en Perfil → Actividad física, cambios de un día desde el menú, guía de comidas antes/después de entrenar y horarios de comida. Migración `20261217120000_activity_routines.sql` (solo tablas y funciones nuevas, RLS por persona). Probado: `npm run check` ✔ (21 unitarias nuevas del dominio), `db-verify-activity.mjs` en PGlite ✔. Migración aplicada en pruebas por Aída (17/12). Contra el backend de pruebas: integración 27/27 ✔ y E2E de actividad 2/2 ✔. Pendiente: validación de Aída en la preview e integrar después de la #13.

**15/12 · Crear recetas más simple** (rama `claude/project-thread-auhqan`, sin migración): primera entrega de la revisión UI/UX (documento https://claude.ai/artifact/3th7Y4gRMknd3z7DdntmaY, maquetas https://claude.ai/artifact/74MBAUbzbVj8kaQRGzPZFB). Implementado y probado: `npm run check` ✔ (194 unitarias) y E2E completos con el Supabase de pruebas desde la nube ✔ (42/42, Pixel 7 y escritorio). Pendiente: validación de Aída en la Deploy Preview y en iPhone real. Siguiente propuesto: entrada única con revisión sobre la receta (PR A) y formulario a mano como una nota (PR B).

## Resumen

PR #1 (base + cuentas + hogares + perfil), PR #2 (**recetario**), PR #3 (**catálogos, equipamiento e historial**), PR #4 (**clasificación inteligente**) y PR #5 (**restricciones alimentarias en el recetario**) **integradas en `main`** (27/11 y 01/12) con aprobación de Aída. **Formulario de recetas simplificado** (§106, PR #6, integrada en `main` el 01/12, rama `claude/project-thread-gcgzsl`, ADR 0009): sin migración; CI completo en verde. En revisión: **texto completo y dictado por voz** (§107, PR #8, rama `claude/project-thread-83o0uf`, ADR 0010): sin migración. En revisión, apilada sobre la #8: **guardar recetas para revisar después** (P0, rama `claude/project-thread-wy2f4c`, ADR 0011): **requiere la migración `20261202120000_recipe_import_drafts.sql`**. Siguen P1 (importar desde una web con Schema.org/Recipe y foto, con una Edge Function) y P2 (enlaces de TikTok/YouTube por oEmbed).

**15/12 · Menú semanal y lista de la compra compartida** (núcleo de la beta B1, rama `claude/project-thread-rx31jb`, ADR 0016): el menú admite recetas y notas de texto libre (decisión de Aída del 10/12; los productos del hogar, 6a, llegan durante la beta). La lista se genera desde el menú con cantidades escaladas y sumadas, admite productos sueltos, se comparte en tiempo real y conserva lo marcado al regenerarla. **Migración `20261210120000_meal_plan_and_shopping.sql` aplicada en pruebas el 15/12** (Aída, SQL Editor) y comprobada (3 tablas, 12 políticas, Realtime y `sync_shopping_list`).

## Leyenda

**Implementado** = código en una rama · **Probado** = pruebas ejecutadas con resultado real · **Desplegado** = accesible en una URL de Netlify · **Validado** = aprobado por Aída.

| Funcionalidad (Notion ID)                             | Implementado                                                     | Probado                                                                                                                                                                                                                                                          | Desplegado                            | Validado |
| ----------------------------------------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- | -------- |
| 1 · Base técnica y primera preview                    | Sí (`main`)                                                      | Unit + E2E públicos y con backend (CI)                                                                                                                                                                                                                           | Preview PR #1; producción sin backend | No       |
| 2 · Autenticación y perfil                            | Sí (`main`)                                                      | E2E con backend en CI (registro, idioma persistente)                                                                                                                                                                                                             | Preview PR #1                         | No       |
| 3 · Hogares compartidos                               | Sí (`main`)                                                      | Integración RLS 8/8 y E2E con backend en CI                                                                                                                                                                                                                      | Preview PR #1                         | No       |
| 9 · Internacionalización y ajustes                    | Sí (es-ES, en-GB, perfil)                                        | Unit + E2E                                                                                                                                                                                                                                                       | No                                    | No       |
| 10 · Inicio y preferencias                            | Parcial (inicio básico, preferencias alimentarias)               | Manual pendiente                                                                                                                                                                                                                                                 | No                                    | No       |
| 4 · Recetario                                         | Sí (`feature/recipes`)                                           | Unit, `db:verify` (RLS en PGlite) y E2E con backend en CI ✔ (migración aplicada el 27/11)                                                                                                                                                                        | Preview PR #2                         | No       |
| 5 · Escalado de raciones                              | Sí                                                               | Unit (ejemplos §7.1)                                                                                                                                                                                                                                             | Con el recetario                      | No       |
| 4b · Catálogos, equipamiento e historial              | Sí (`main`, PR #3)                                               | Unit, `db:verify` catálogos en PGlite, integración RLS 8/8 y E2E con backend en CI ✔ (migración aplicada el 27/11)                                                                                                                                               | Preview PR #3                         | No       |
| 4c · Clasificación inteligente (§105)                 | Sí (`main`, PR #4)                                               | Unit, `db:verify` clasificación en PGlite, integración 19/19 y E2E con backend en CI ✔ (migración aplicada el 27/11)                                                                                                                                             | Preview PR #4                         | No       |
| 4d · Restricciones alimentarias en el recetario (§30) | Sí (`main`, PR #5)                                               | Unit ✔; E2E con backend en CI                                                                                                                                                                                                                                    | Preview de su PR                      | No       |
| 4e · Formulario simplificado (§106)                   | Sí (`claude/project-thread-gcgzsl`, PR #6)                       | Unit (secciones, esquema, borradores), app con backend simulado y E2E con backend en CI ✔ (26/26)                                                                                                                                                                | Preview PR #6                         | No       |
| 4f · Texto completo y dictado (§107)                  | Sí (`claude/project-thread-83o0uf`, PR #8 → `main`)              | Unit (39 nuevas: cantidades y tiempos hablados, analizador es/en, aplicar sin pisar, proveedor de voz simulado), app con backend y voz simulados; E2E con backend en CI ✔ (incluye `recipe-import.spec.ts`)                                                      | Sin preview propia (apilada)          | No       |
| 4g · Guardar para revisar después (P0)                | Sí (`claude/project-thread-wy2f4c`, apilada sobre PR #8)         | Unit (11 nuevas: reintento sin pisar ni duplicar, estados, formulario guardado), `db:verify` de borradores en PGlite (22 comprobaciones), recorrido en Chromium móvil con backend simulado ✔; integración y E2E con backend escritos, pendientes de la migración | Sin preview propia (apilada)          | No       |
| 4h · Importar desde una web y fotos por enlace (P1)   | Sí (`claude/project-thread-wy2f4c-web`, PR #10, ADR 0012 y 0014) | Unit (16 + 4 de fotos por enlace), `db:verify` de portadas externas (10), función probada contra el proyecto de pruebas, recorrido en móvil con Supabase simulado (18 comprobaciones de fotos) ✔                                                                 | Preview PR #10; función desplegada    | No       |
| 6 · Menú semanal (recetas y notas)                    | Sí (`claude/project-thread-rx31jb`)                              | Unit, `db:verify` (15 casos denegados), E2E con backend de pruebas ✔ (móvil y escritorio)                                                                                                                                                                        | Preview de su PR                      | No       |
| 7 · Lista de la compra compartida                     | Sí (`claude/project-thread-rx31jb`)                              | Unit (18 de compra), `db:verify`, E2E con backend de pruebas ✔ (dos personas, regenerar conservando lo comprado)                                                                                                                                                 | Preview de su PR                      | No       |
| 8, 11                                                 | No                                                               | —                                                                                                                                                                                                                                                                | —                                     | —        |

## Pruebas ejecutadas

### 2026-12-15 · recetas web cuyo JSON-LD no trae ingredientes ni pasos (rama `claude/project-thread-6peimk`)

- Fallo real (Aída): Factor Gastronòmic, pizza de burrata y tomate seco: se importaban título, foto y tiempos, pero no ingredientes ni pasos (solo están en el artículo). Ver adenda del ADR 0012.
- `npm run check` ✔ (unit 199; 5 nuevas en `web-import.test.ts` con una página sintética de la misma forma, incluida la errata «Ingredienes»).
- Función `import-recipe-url` v3 desplegada en el proyecto de pruebas (incluye también el oEmbed de la PR #11, que ya estaba desplegado) y llamada de verdad con una sesión de prueba: devuelve el esquema del artículo con 6 ingredientes y 8 pasos de esa receta.
- Segundo caso (Aída, 15:27): Lékué, atún al hinojo. Se importaba, pero con 4 «pasos» que eran enlaces a otras recetas, CSS en la descripción, sin tiempo y con todos los ingredientes «sin cantidad». Corregido en `schema-org.ts` y `quantity.ts` (cantidad detrás del nombre); `npm run check` ✔ (201 unitarias). Recorrido real de la app compilada contra el proyecto de pruebas (Chromium móvil, función desplegada): 7 pasos, 10 min, 2 raciones y los 6 ingredientes con cantidad salvo «Sal al gusto». La foto no se pudo ver desde la nube (lekue.com bloqueado por la red del entorno).
- Regresión: las 5 webs reales ya importadas antes en pruebas (BBC Good Food, Directo al Paladar ×2, Sabores y Momentos, La Ragazza col Mattarello) dan exactamente el mismo borrador con el código de `main` y con el de esta rama (comparación automática con la función desplegada).
- Pendiente: validación de Aída en la preview.

### 2026-12-15 · menú semanal y lista de la compra (nube Linux, Chromium de Playwright, Supabase de pruebas)

- `npm run check` ✔ · `npm run db:verify` ✔ (incluye `db-verify-meal-plan.mjs`) · `npm run build` ✔.
- E2E `tests/e2e/planner-shopping.spec.ts` contra el proyecto de pruebas, en Pixel 7 y escritorio ✔: añadir desde la receta con raciones, nota de texto, generar la lista (cantidades sumadas, «Sal» sin cantidad unida), producto suelto «2 l de leche», segunda persona invitada que marca, cambiar el menú y regenerar («faltan 200 g», sin duplicar).
- Recorrido con capturas en `docs/screenshots/planner-shopping/` y comprobación de que lo que marca otra persona aparece sin recargar.
- Encontrado y corregido: «2 muslos de pollo» se guardaba como «muslos pollo» (el lector de ingredientes perdía el «de» cuando no había unidad); «Sal al gusto» no se unía a «Sal».
- No probado: Safari/iOS real, dos móviles físicos.

### 2026-12-02 · importar desde una web (P1)

- `npm run check` ✔ (189 unitarias) · `npm run db:verify` ✔ · E2E públicos ✔.
- Recorrido en Chromium (Pixel 7) con Supabase y la función simulados: web con Schema.org y foto (título, raciones, 60 min, 5 ingredientes, autoría; foto de `Recipe.image` y no el logo de `og:image`); aceptar la foto, editar el título, recargar y «Reintentar» (título y foto conservados, sin duplicar ingredientes); confirmar sube la foto con su procedencia y crea una receta; web sin datos estructurados (borrador con enlace, «necesita tu ayuda», sin título copiado; pegar el texto lo arregla); foto que falla (aviso y receta guardada sin foto); enlace de TikTok con el pie pegado (lista para revisar, enlace conservado). Capturas en `docs/screenshots/web-import/`.
- No probado: la función real en Supabase (sin desplegar; la nube no alcanza Supabase) ni webs reales desde la nube.

### 2026-12-02 · guardar para revisar después (nube Linux, Chromium de Playwright)

- `npm run check` ✔ (170 unitarias; integración omitida sin backend) · `npm run db:verify` ✔ (incluye `db-verify-import-drafts.mjs`: aislamiento por hogar, columnas inmutables, límites, confirmación única y repetida) · `npm run build` ✔ · E2E públicos 14/14 ✔.
- Recorrido real de la app en Chromium (Pixel 7 y escritorio) con Supabase simulado: guardar enlace (pendiente), texto incompleto (necesita ayuda) y texto revisado y editado (lista); cerrar la pestaña y volver; pegar el pie en el borrador del enlace; autoguardado; recarga con el cambio conservado; reintento que conserva el título editado y no duplica ingredientes; confirmar crea una sola receta con el enlace y borra el borrador; un borrador incompleto no se guarda; descartar. Sin desbordamiento horizontal. Capturas en `docs/screenshots/import-drafts/`.
- Pendiente: `tests/integration/import-drafts.test.ts` y `tests/e2e/import-drafts.spec.ts` contra el proyecto de pruebas (CI, tras aplicar la migración); Safari/iOS real.

### 2026-12-02 · recetas narradas (corrección tras la prueba de Aída en iPhone)

- Fallo real: Safari iOS devolvió un único párrafo sin puntuación; el importador cortó el título y dejó ingredientes y pasos vacíos. Reproducido con el texto exacto en `tests/unit/recipe-import.test.ts` (falla antes, pasa después).
- `npm run check` ✔ (unit 159/159). App compilada con backend y voz simulados en iPhone 13: el mismo texto desde «Pegar receta completa» y desde «Dictar receta» da título «Garbanzos salteados con espinacas», 2 raciones, 7 ingredientes, 5 pasos con temporizadores de 5 y 3 min y «Revisa: cantidad» en la sal.
- E2E nuevo con backend «a narrated recipe without punctuation, pasted and dictated»: CI de la PR #8 (169627a) en verde: calidad, E2E público y backend.
- Segunda prueba en iPhone (misma tarde): el dictado llegó con cada frase en mayúscula pero sin puntos («… dos personas Primero pico … Luego echo …») y con «Los salte todo». Antes salía «un puñado de espinacas Los salte» como ingrediente y el salteado unido al paso anterior. Ahora una mayúscula tras minúscula separa frases, «los/las + palabra que no acaba en -s» abre paso («los salteo», pero no «los tomates») y los ingredientes salen en el orden en que se dicen. Pruebas nuevas con ese texto exacto (pegar y dictado), en minúsculas y con plurales: `npm run check` ✔ (unit 163/163).
- Cómo comprobarlo en la preview: Recetas → Nueva receta → «Pegar receta completa», pegar el texto de la prueba y «Rellenar el formulario»; o dictarlo seguido desde el iPhone.

### 2026-12-01 · texto completo y dictado (nube Linux, Chromium de Playwright)

- `npm run check` ✔ (lint, formato, tipos, i18n, guía, unit 150/150).
- `npm run test:e2e` sin backend: 4 pasan, 20 omitidas (requieren backend).
- App compilada con Supabase simulado (rutas interceptadas) y reconocimiento de voz simulado: pegar receta, revisar, deshacer, dictar y navegador sin dictado, en Pixel 7 y escritorio; capturas en `docs/screenshots/recipe-import/`.
- E2E nuevos `tests/e2e/recipe-import.spec.ts` (pegar y guardar, dictado, permiso denegado, sin reconocimiento): requieren backend; CI de la PR #8 (79c829b) en verde: calidad, E2E público y backend.
- No probado: dictado real con micrófono (Chrome Android, Safari iOS, PWA instalada) — necesita dispositivo físico; queda para la validación de Aída.

### 2026-12-01 · formulario simplificado (nube Linux, Chromium de Playwright)

- `npm run check` ✔ (lint, formato, tipos, i18n, guía de usuario, 100 pruebas unitarias; 19 de integración omitidas sin backend) · `npm run build` ✔.
- Recorrido real de la app en Chromium (Pixel 7 y escritorio) con las respuestas de Supabase simuladas: lo básico, foto previa, resumen de clasificación, error en un apartado cerrado (se abre y enfoca el campo), apartados con resumen, borrador recuperado tras recargar, sin desbordamiento horizontal. Capturas en `docs/screenshots/recipe-form/`.
- GitHub Actions PR #6 (89d1614, tras integrar `main` con PR #7): calidad ✔, E2E público ✔, backend ✔ (integración 19/19 y E2E con backend, incluido `recipe-form.spec.ts` con guardado, foto, borradores y errores en apartados cerrados). La prueba del borrador fallaba tras el merge porque se recargaba antes del autoguardado (600 ms): ahora el borrador se guarda también al ocultar o recargar la página, y la prueba espera al borrador en vez de a un tiempo fijo.
- No probado: Safari/iOS y teclado/lectores de pantalla de dispositivos físicos.

### 2026-11-26/27 (nube Linux, Chromium 1243 de Playwright)

- `npm run lint` ✔ · `npm run typecheck` ✔ · `npm run i18n:check` ✔ · `npm run format:check` ✔
- `npm run test` → 12 pasan, 8 omitidas (integración sin backend habilitado).
- `npm run test:e2e` → 14 pasan (públicos, Pixel 7 + Desktop Chrome), 4 omitidas (requieren `E2E_BACKEND=1`).
- GitHub Actions PR #1 (8e24b74): calidad ✔, E2E ✔, backend ✔ (RLS 8/8, E2E 18/18).
- GitHub Actions PR #2 (a00de0d): calidad ✔, E2E ✔, backend ✔ (incluye el E2E completo del recetario). El E2E encontró un fallo real (favoritas no se guardaban por el upsert de PostgREST) ya corregido.
- No probado: WebKit/Safari, dispositivos físicos, correo real (SMTP).

## Bloqueos / acciones de Aída

- ~~Aplicar `20261202220000_recipe_photo_url.sql` en pruebas~~ (aplicada el 02/12). La Edge Function `import-recipe-url` y `20261202180000_recipe_photo_source.sql` ya están (02/12).

- **Aplicar la migración `supabase/migrations/20261202120000_recipe_import_drafts.sql` en el proyecto de pruebas** (SQL Editor). Hasta entonces el job `backend` de la PR de borradores falla.

0. ~~Aplicar la migración de catálogos en pruebas~~ (hecho por Aída el 27/11).
   0b. ~~Aplicar la migración de clasificación en pruebas~~ (hecho por Aída el 27/11).

1. ~~Enlazar el repositorio a Netlify **quecomo-app**~~ (hecho por Aída el 27/11, rama de producción `main`; Deploy Previews quedan activas por defecto). Preview comprobada por Aída.
2. ~~Supabase pruebas: Site URL, Redirect URLs y desactivar _Confirm email_~~ (hecho por Aída el 27/11).
   2b. ~~Aplicar la migración del recetario en pruebas~~ (hecho por Aída el 27/11).
3. (Más adelante) SMTP gratuito para correos reales en producción; crear el proyecto Supabase de producción.

## Decisiones pendientes

- Proveedor SMTP gratuito para la beta familiar (p. ej. Brevo o Resend en plan gratuito): necesario para confirmar correos y recuperar contraseñas de personas fuera de la organización de Supabase.
- Protección de `main` en GitHub (puede no estar disponible en repos privados Free).
- Producción: cuándo crear el segundo proyecto Supabase y cuándo quitar el _Netlify team login_ del contexto de producción.
- Eliminación de cuenta y exportación de datos (P0 §32): requieren una Edge Function con privilegios; se hará antes de la beta.

## Problemas conocidos

- PGlite aborta en los `RAISE` de plpgsql: en `db:verify` los casos denegados por excepción (nombre duplicado, equipamiento sin métodos) se confirman por el aborto, no por el código `QC_*`; el código exacto lo comprueban las pruebas de integración.
- Las estimaciones de tiempo se calculan en el cliente con todos los registros del hogar.

- Borradores de recetas: solo en el dispositivo; en Safari iOS la barra «Guardar» puede quedar tapada por el teclado (no hay `interactive-widget`).
- Bundle JS en un solo chunk: dividir por rutas cuando llegue el menú.
- Al reducir raciones el nombre del ingrediente no cambia de número («1 cebollas»).
- Netlify solo crea Deploy Previews para PR cuya base es `main`: una PR apilada sobre otra rama no tiene preview.
- La nube de Claude Code alcanza el Supabase de pruebas (`hbdcxaynxkaidqdsqdqv.supabase.co`) desde el 15/12: los E2E con backend se pueden ejecutar también en la nube (`E2E_BACKEND=1`). Las previews de Netlify siguen sin ser accesibles.
- Los usuarios de prueba creados por E2E/integración no se borran automáticamente.
- Límites actuales de los planes gratuitos (Netlify, Supabase, GitHub Actions) pendientes de verificar en sus páginas oficiales y documentar con cifras.

## Notion

Actualizado el 01/12/2026 (noche): ficha de entrega «PR #8 · Crear recetas pegando el texto completo o dictándolas» (En revisión, CI correcto, relacionada con Recetario) y estado/próximo paso del dashboard.

Actualizado el 01/12/2026: ficha de entrega «PR #6 · Formulario de recetas simplificado» (En revisión, CI correcto, relacionada con Recetario) y estado/próximo paso del dashboard. Notion no permite consultas SQL en el plan actual: las fichas se localizan con la búsqueda.

## Siguiente acción concreta

**15/12:** Aída prueba la PR del menú semanal y la lista de la compra en su preview (pasos en la PR), idealmente con dos móviles. Pendiente para la beta B1: activar el hook de solo invitados (PR #12), estado de conexión y guardado (P5), exportar y borrar la cuenta (P3), proyecto de producción y SMTP.

Aída revisa y valida la PR #6 (formulario simplificado, §106) y después la PR de texto completo y dictado (§107), apilada sobre la #6: su preview existirá cuando la #6 se integre en `main` (o probando la rama en local). Probar el dictado en el móvil real (Chrome Android y Safari iOS, también con la app instalada). Después el bloque de productos/menú/compra (6a → 6 → 7 → 7a–7c del roadmap).

Prioridad acordada con Aída (27/11): justo después del menú semanal, **importar una receta pegando el texto completo** (§8.3, reglas locales, sin IA, con revisión) y recibirla desde el menú «Compartir» del móvil (Web Share Target, Android). Importación desde URL con JSON-LD (§8.1) después del núcleo P0.
