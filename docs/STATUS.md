# Estado del proyecto

_Última actualización: 2026-12-02 (Claude Code en la nube)._

## Resumen

Integradas en `main` con aprobación de Aída: PR #1 (base, cuentas, hogares y perfil), #2 (recetario), #3 (catálogos, equipamiento e historial), #4 (clasificación inteligente), #5 (restricciones alimentarias), #6 (formulario simplificado, §106), #7 (selección múltiple), #8 (texto completo y dictado, §107) y #9 (guardar para revisar después), integradas el 02/12. Abiertas: **#10 → #11** (importar desde una web; enlaces de TikTok y YouTube). Aún no hay productos, menú ni compra, ni entorno de producción.

**Plan revisado el 02/12/2026** (ver `ROADMAP.md` y §110–§112 de `PRODUCT_SPEC.md`): cerrar el recetario en curso → productos mínimos → menú semanal → compra (P0), preparando el piloto en paralelo; después despensa y «Qué cocino hoy», nutrición y lector de códigos, y modo cocina / foto del ticket según el uso de la beta.

## Leyenda

**Implementado** = código en una rama · **Probado** = pruebas ejecutadas con resultado real · **Desplegado** = accesible en una URL de Netlify · **Validado** = aprobado por Aída.

La primera columna usa el **ID de roadmap** (`ROADMAP.md`) y el número de la ficha de Notion entre paréntesis cuando existe; el número de PR va aparte y solo cuando la PR existe.

| ID roadmap (Notion)                                  | PR     | Implementado                                       | Probado                                                                                                              | Desplegado                            | Validado |
| ---------------------------------------------------- | ------ | -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------- | -------- |
| 1 · Base técnica y primera preview (1)               | #1     | Sí (`main`)                                        | Unit + E2E públicos y con backend (CI)                                                                               | Preview PR #1; producción sin backend | No       |
| 2 · Autenticación y perfil (2)                       | #1     | Sí (`main`)                                        | E2E con backend en CI (registro, idioma persistente)                                                                 | Preview PR #1                         | No       |
| 3 · Hogares compartidos (3)                          | #1     | Sí (`main`)                                        | Integración RLS 8/8 y E2E con backend en CI                                                                          | Preview PR #1                         | No       |
| — · Internacionalización y ajustes (9)               | #1     | Sí (es-ES, en-GB, perfil)                          | Unit + E2E                                                                                                           | Preview PR #1                         | No       |
| 9 · Inicio y preferencias (10)                       | #1     | Parcial (inicio básico, preferencias alimentarias) | Manual pendiente                                                                                                     | Preview PR #1                         | No       |
| 4 · Recetario y raciones (4, 5)                      | #2     | Sí (`main`)                                        | Unit, `db:verify` (RLS en PGlite) y E2E con backend en CI ✔ (migración aplicada el 27/11)                            | Preview PR #2                         | No       |
| 4b · Catálogos, equipamiento e historial             | #3     | Sí (`main`)                                        | Unit, `db:verify` catálogos en PGlite, integración RLS 8/8 y E2E con backend en CI ✔ (migración aplicada el 27/11)   | Preview PR #3                         | No       |
| 4c · Clasificación inteligente (§105)                | #4     | Sí (`main`)                                        | Unit, `db:verify` clasificación en PGlite, integración 19/19 y E2E con backend en CI ✔ (migración aplicada el 27/11) | Preview PR #4                         | No       |
| 4j · Restricciones alimentarias (§30)                | #5     | Sí (`main`)                                        | Unit ✔; E2E con backend en CI                                                                                        | Preview PR #5                         | No       |
| 4d · Formulario simplificado (§106)                  | #6     | Sí (`main`)                                        | Unit, app con backend simulado y E2E con backend en CI ✔ (26/26)                                                     | Preview PR #6                         | No       |
| 4f · Selección múltiple en el listado                | #7     | Sí (`main`)                                        | E2E con backend en CI ✔                                                                                              | Preview PR #7                         | No       |
| 4e · Texto completo y dictado (§107)                 | #8     | Sí (`main`)                                        | Unit y E2E con backend en CI ✔ (ver «Pruebas ejecutadas»)                                                            | Preview PR #8                         | No       |
| 4g · Guardar para revisar después                    | #9     | Sí (`main`)                                        | Integración y E2E con backend en CI ✔                                                                                | Sin preview propia (apilada)          | No       |
| 4h · Importar desde una web                          | #10    | Sí (rama apilada sobre #9)                         | Ver la rama de la PR; función sin verificar en Supabase                                                              | Función pendiente de desplegar        | No       |
| 4i · Enlaces de TikTok y YouTube                     | #11    | Sí (rama apilada sobre #10)                        | Ver la rama de la PR                                                                                                 | Función pendiente de desplegar        | No       |
| 6a, 6, 7 · Productos, menú y compra (6, 7)           | Sin PR | No                                                 | —                                                                                                                    | —                                     | —        |
| P1–P7 · Preparar el piloto (11)                      | Sin PR | Parcial (ver «Preparación del piloto»)             | —                                                                                                                    | —                                     | —        |
| 14a–14d · Despensa y «Qué cocino hoy» (15, 16)       | Sin PR | No                                                 | —                                                                                                                    | —                                     | —        |
| 7a–7d · Nutrición y lector de códigos (21, 22)       | Sin PR | No                                                 | —                                                                                                                    | —                                     | —        |
| 8, 15, 16 · Offline, modo cocina, ticket (8, 13, 21) | Sin PR | No                                                 | —                                                                                                                    | —                                     | —        |

Nota: hasta el 01/12 esta tabla usaba otras etiquetas (4d = restricciones, 4e = formulario, 4f = texto y dictado). Desde el 02/12 manda el ID de `ROADMAP.md`.

## Preparación del piloto (§112)

Criterios para abrir el piloto B1 (§112.2) y su estado real. **Verificado** = comprobado con el guion `deployment/PILOT_VALIDATION.md` en producción. Hasta ahora no se ha verificado ninguno.

| Criterio B1                                            | Estado real                                                                                                                                                                                                                                                                                                                                                                                                  | Verificado | Guion |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- | ----- |
| Solo entran personas invitadas; la URL es pública (P7) | Implementado en la PR #12 (ADR 0015, aprobado): hook _Before User Created_, lista de acceso y enlaces `token_hash`. `db:verify` y E2E públicos en verde; migración aplicada en pruebas el 04/12 con `@example.com` en la lista de acceso (CI) y la función comprobada con SQL; **pendiente** activar el hook en pruebas y, después, migración y hook en producción. Hasta entonces el registro sigue abierto | No         | A     |
| Entrar por invitación (P2)                             | Implementado (#1); probado en CI contra pruebas sin confirmación de correo; sin probar con correo real                                                                                                                                                                                                                                                                                                       | No         | B     |
| Confirmación de correo e inicio de sesión (P2)         | Implementado; confirmación desactivada en pruebas; en producción requiere SMTP propio                                                                                                                                                                                                                                                                                                                        | No         | B, C  |
| Recuperar el acceso por correo (P2)                    | Implementado en el cliente (`/forgot-password` → `/reset-password`); nunca probado con correo real                                                                                                                                                                                                                                                                                                           | No         | D     |
| Receta → menú → compra compartida desde dos móviles    | Solo existe el recetario; faltan 6a, 6 y 7                                                                                                                                                                                                                                                                                                                                                                   | No         | E     |
| Aislamiento entre hogares                              | RLS probado en integración (CI) para hogares y recetas; falta con productos, menú y compra, y en producción                                                                                                                                                                                                                                                                                                  | No         | F     |
| Pérdida de conexión y estado de guardado (P5)          | Parcial: aviso basado en `navigator.onLine`; no dice si un cambio llegó a guardarse                                                                                                                                                                                                                                                                                                                          | No         | G     |
| Exportación y eliminación de cuenta, §32 (P3)          | No implementado                                                                                                                                                                                                                                                                                                                                                                                              | No         | H     |
| Entorno de producción separado de pruebas (P1)         | No existe. Guía lista: `deployment/PRODUCTION_SETUP.md`                                                                                                                                                                                                                                                                                                                                                      | No         | —     |
| Copia y restauración (P4)                              | Procedimiento en `deployment/BACKUP_RESTORE.md`; sin ensayar                                                                                                                                                                                                                                                                                                                                                 | No         | —     |
| iPhone/Safari y Android/Chrome desde España (P6)       | Solo pruebas puntuales de Aída en iPhone con previews; sin campaña                                                                                                                                                                                                                                                                                                                                           | No         | A–H   |

Flujo de publicación (Aída, 02/12/2026): cada PR se valida en su Deploy Preview y no se fusiona sin su validación; fusionar en `main` no publica producción; la primera publicación para familiares y amigos será manual cuando funcione receta → menú → compra compartida desde dos móviles y se cumplan los criterios de B1.

## Pruebas ejecutadas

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

- **Aplicar la migración `supabase/migrations/20261202120000_recipe_import_drafts.sql` en el proyecto de pruebas** (SQL Editor). Hasta entonces el job `backend` de la PR de borradores falla.

0. ~~Aplicar la migración de catálogos en pruebas~~ (hecho por Aída el 27/11).
   0b. ~~Aplicar la migración de clasificación en pruebas~~ (hecho por Aída el 27/11).

1. ~~Enlazar el repositorio a Netlify **quecomo-app**~~ (hecho por Aída el 27/11, rama de producción `main`; Deploy Previews quedan activas por defecto). Preview comprobada por Aída.
2. ~~Supabase pruebas: Site URL, Redirect URLs y desactivar _Confirm email_~~ (hecho por Aída el 27/11).
   2b. ~~Aplicar la migración del recetario en pruebas~~ (hecho por Aída el 27/11).
3. Activar el hook en pruebas (la migración ya está aplicada) y validar la PR #12 en su Deploy Preview (`PRODUCTION_SETUP.md`, «Activar el registro solo con invitación»); después seguir `deployment/PRODUCTION_SETUP.md` (proyecto de producción, SMTP, Netlify con publicación manual).
4. Desplegar de nuevo la Edge Function `import-recipe-url` con ese nombre exacto en el proyecto de pruebas (se desplegó como `smooth-responder`) para verificar #10 y #11. Mientras tanto no bloquea empezar 6a.

## Decisiones pendientes

- Proveedor SMTP gratuito para el piloto (recomendado Brevo, que no exige dominio propio; Resend lo exige): necesario para invitaciones y recuperación de contraseña de personas fuera de la organización de Supabase (P2).
- Cuándo crear el proyecto Supabase de producción (el plan gratuito permite dos) y cuándo quitar el _Netlify team login_ del contexto de producción (P1).
- Exportación de datos y eliminación de cuenta (P0 §32): Edge Function con privilegios; qué pasa con los datos compartidos cuando se va el propietario de un hogar (P3).
- Canal de feedback de la beta ampliada (B2): formulario o grupo.
- Correo genérico del proyecto para el `User-Agent` de Open Food Facts (7b): no usar el personal.
- Protección de `main` en GitHub (puede no estar disponible en repos privados Free).

## Problemas conocidos

- PGlite aborta en los `RAISE` de plpgsql: en `db:verify` los casos denegados por excepción (nombre duplicado, equipamiento sin métodos) se confirman por el aborto, no por el código `QC_*`; el código exacto lo comprueban las pruebas de integración.
- Las estimaciones de tiempo se calculan en el cliente con todos los registros del hogar.

- Borradores de recetas: solo en el dispositivo; en Safari iOS la barra «Guardar» puede quedar tapada por el teclado (no hay `interactive-widget`).
- Bundle JS en un solo chunk: dividir por rutas cuando llegue el menú.
- Al reducir raciones el nombre del ingrediente no cambia de número («1 cebollas»).
- Netlify solo crea Deploy Previews para PR cuya base es `main`: una PR apilada sobre otra rama no tiene preview.
- La nube de Claude Code no alcanza `*.supabase.co` ni las previews de Netlify: las pruebas con backend se ejecutan en CI.
- Los usuarios de prueba creados por E2E/integración no se borran automáticamente.
- Límites actuales de los planes gratuitos (Netlify, Supabase, GitHub Actions) pendientes de verificar en sus páginas oficiales y documentar con cifras.

## Notion

Actualizado el 02/12/2026 con el plan revisado: fichas de funcionalidad de productos, menú, compra, piloto, despensa, lector y nutrición, modo cocina y ticket con prioridad, dependencias, criterios de aceptación y estado real; decisión «Plan revisado: despensa, lector y beta por etapas»; ficha de entrega de la PR de documentación; dashboard con el orden y el próximo paso. Las fichas de #9–#11 las mantiene su propio hilo de trabajo.

## Siguiente acción concreta

1. ~~#8 y #9 integradas (02/12).~~
2. Aída despliega `import-recipe-url` con su nombre; se verifican #10 y #11 con webs y enlaces reales y se integran.
3. **Siguiente PR: 6a · Productos del hogar mínimos**, desde `origin/main`. Puede empezar ya, en paralelo al cierre del recetario, porque no depende de #9–#11. Después 6 (menú) y 7 (compra).
4. En paralelo, preparar el piloto: P7 (registro solo por invitación, ADR 0015) implementado en la #12, falta activarlo; P1 y P2 siguiendo `deployment/PRODUCTION_SETUP.md`; validación con `deployment/PILOT_VALIDATION.md`.
