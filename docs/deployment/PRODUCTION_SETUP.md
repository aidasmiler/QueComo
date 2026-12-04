# Preparar producción para el piloto B1

Guía paso a paso para crear el entorno de **producción**, separado del de pruebas, antes de invitar a familiares y amigos (§112). Las credenciales solo se escriben en los paneles de cada servicio, nunca en el repositorio ni en el chat.

Estado: **sin empezar**. Solo existe el proyecto Supabase de pruebas (`hbdcxaynxkaidqdsqdqv`).

## Quién hace qué

| Paso                                                                      | Quién                  | Dónde                                     |
| ------------------------------------------------------------------------- | ---------------------- | ----------------------------------------- |
| Guía, migraciones, `netlify.toml`, código del hook de invitación, pruebas | Claude                 | Repositorio, en PR                        |
| Crear el proyecto de producción y aplicar las migraciones                 | Aída                   | Panel de Supabase (SQL Editor) o CLI      |
| Cuenta SMTP, remitente verificado y credenciales SMTP                     | Aída                   | Proveedor SMTP y Supabase → Auth → SMTP   |
| URLs de Auth, plantillas de correo y hook de invitación                   | Aída                   | Supabase → Authentication                 |
| Variables de producción en Netlify y publicación manual                   | Aída                   | Netlify → Project configuration / Deploys |
| Guion de validación desde móvil                                           | Aída (con dos móviles) | `PILOT_VALIDATION.md`                     |

## 0. Antes de empezar

- La URL de producción será `https://quecomo-app.netlify.app`, salvo que más adelante se use un dominio propio. Si cambia, hay que repetir los pasos 3 y 5.
- El plan gratuito de Supabase permite **dos proyectos activos**: pruebas y producción. No queda hueco para un tercero.
- Producción **no se publica sola**. Ver el paso 5.

## 1. Crear el proyecto Supabase de producción (Aída)

1. supabase.com → _New project_ → organización de Aída → nombre **QueComo-prod** → región **West EU (Ireland)**, la misma que pruebas → contraseña de la base de datos larga. Guárdala en tu gestor de contraseñas, porque solo la pide la CLI y las copias de seguridad.
2. Plan **Free**. No actives add-ons de pago.
3. Anota el _Project ref_ y, en _Project Settings → API Keys_, la **publishable key** (`sb_publishable_…`). Ninguna de las dos es secreta. La clave `service_role`/_secret_ **no** se copia en ningún sitio.

## 2. Aplicar las migraciones (Aída, o Claude con la CLI si hay token)

Aplícalas **en orden**, solo las que ya estén en `main` en ese momento. Usa el SQL Editor del proyecto de producción y pega el contenido de cada archivo de `supabase/migrations/` con _Run_. Si alguna falla, para y avisa: no se edita ni se repite a medias.

| Orden | Migración                                    | En `main` | Notas                                     |
| ----- | -------------------------------------------- | --------- | ----------------------------------------- |
| 1     | `20261126220000_households_and_profiles.sql` | Sí        | Perfiles, hogares, invitaciones, RLS, RPC |
| 2     | `20261127000000_recipes.sql`                 | Sí        | Recetario y bucket privado de fotos       |
| 3     | `20261127120000_recipe_catalogs.sql`         | Sí        | Catálogos, equipamiento, historial        |
| 4     | `20261127180000_recipe_classification.sql`   | Sí        | Clasificación                             |
| 5     | `20261202120000_recipe_import_drafts.sql`    | Sí        | Borradores de importación                 |
| 6     | `20261202180000_recipe_photo_source.sql`     | No (#10)  | Cuando se integre la #10                  |
| 7     | `20261203090000_invite_only_signup.sql`      | No (#12)  | Registro solo con invitación (ADR 0015)   |
| —     | Productos, menú y compra (6a, 6, 7)          | No        | Cuando existan                            |

Esta tabla se actualiza en cada PR que añada una migración.

Alternativa con la CLI, sin Docker: `npx supabase link --project-ref <ref-prod>` y `npx supabase db push`. Pide la contraseña de la base de datos.

Después: _Advisors → Security_. Los únicos avisos esperados son los de `SUPABASE.md`.

Edge Functions: si `import-recipe-url` está en `main`, despliégala también en producción con ese nombre exacto (`EDGE_FUNCTIONS.md`).

## 3. Autenticación y URLs de retorno (Aída)

En el proyecto de **producción**:

1. _Authentication → URL Configuration_
   - **Site URL**: `https://quecomo-app.netlify.app`
   - **Redirect URLs**: solo `https://quecomo-app.netlify.app/**`, sin comodines de previews ni `localhost`.
   - La app pide estas vueltas, todas bajo esa URL: `/auth/callback` (confirmación de correo) y `/reset-password` (recuperación de contraseña). Los enlaces de invitación al hogar (`/invite/<token>`) son de la app y no pasan por Supabase.
2. _Authentication → Sign In / Providers → Email_
   - **Confirm email: activado**. En pruebas sigue desactivado.
   - **Minimum password length**: 8.
   - **Secure password change** y **Secure email change**: activados.
   - Proveedores sociales: ninguno.
3. _Authentication → Rate Limits_: deja los valores por defecto. Cuando el SMTP propio esté activo, sube «emails per hour» a un valor razonable (por ejemplo, 30).
4. Activa el registro solo con invitación siguiendo la sección «Activar el registro solo con invitación». Hasta entonces, **no invites a nadie**: el registro sigue abierto.
5. Tu propia cuenta: añade tu correo a `signup_allowlist` (ver esa sección) o créala antes de activar el hook.

## 4. SMTP gratuito (Aída)

El SMTP de Supabase solo envía a miembros del equipo de Supabase, con muy pocos correos por hora. Para invitaciones y recuperación de contraseña de familiares hace falta un proveedor propio.

Recomendado: **Brevo, plan gratuito** (unos 300 correos al día según su web el 02/12/2026; compruébalo al darte de alta). Permite enviar desde un remitente verificado sin dominio propio. Alternativa: **Resend**, que exige verificar un dominio propio.

1. Crea la cuenta gratuita. No metas tarjeta ni actives planes de pago.
2. Verifica el remitente: un correo tuyo o, mejor, uno creado para QuéComo. Con dominio propio, configura también SPF y DKIM para que los correos no acaben en spam.
3. En Brevo → _SMTP & API → SMTP_: anota servidor, puerto y usuario, y genera una **clave SMTP**.
4. En Supabase (producción) → _Authentication → Emails → SMTP Settings_ → _Enable custom SMTP_: remitente, nombre «QuéComo», host, puerto 587, usuario y clave SMTP. Guardar.
5. _Authentication → Emails → Templates_: traduce al español los asuntos y textos de **Confirm signup** y **Reset password**, y **cambia el enlace**. La app usa el flujo PKCE (`flowType: 'pkce'`): con el `{{ .ConfirmationURL }}` por defecto, el enlace solo funciona en el mismo navegador donde se pidió. Falla si el correo se abre en la PWA instalada del iPhone o en el navegador interno de Gmail. Usa estos enlaces, que funcionan en cualquier navegador:
   - **Confirm signup**: `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=email`
   - **Reset password**: `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=recovery`

   Requiere que `/auth/callback` verifique `token_hash` con `verifyOtp`, lo que llega con la PR #12 (ADR 0015). **No cambies las plantillas antes de que esa versión esté publicada en el entorno**: con una versión anterior, esos enlaces no funcionarían. Haz el mismo cambio en el proyecto de pruebas para ensayarlo en las previews.

6. Envíate un «Reset password» de prueba desde la app y comprueba que llega y que no está en spam.

## 5. Netlify: variables de producción y publicación manual (Aída)

1. _Project configuration → Environment variables_, solo para el contexto **Production**:
   - `VITE_SUPABASE_URL` = `https://<ref-prod>.supabase.co`
   - `VITE_SUPABASE_PUBLISHABLE_KEY` = la publishable key de producción
   - `VITE_APP_ENV` = `production` (ya viene de `netlify.toml`)

   Las previews y los branch deploys siguen en el proyecto de pruebas: lo fija `netlify.toml` y **no se cambia**. Alternativa: cuando el proyecto exista, Claude puede añadir esas dos variables al bloque `[context.production.environment]` de `netlify.toml` en una PR, porque ambas son públicas.

2. **Publicación manual.** _Deploys → Stop auto publishing_. Con esto, cada fusión en `main` construye un deploy de producción pero **no lo publica**. Para publicar una versión de la beta: _Deploys_ → elige el deploy → _Publish deploy_. Para volver atrás, publica uno anterior (no revierte la base de datos).
3. **Acceso.** _Project configuration → Access & security → Visitor access_: deja _Netlify team login_ solo para **non-production deploys**, de modo que cualquiera pueda abrir la URL de producción. El control de quién entra lo hace el registro solo con invitación (ADR 0015), no Netlify.
4. Comprueba que `https://quecomo-app.netlify.app` muestra el entorno de producción, sin la etiqueta «preview», y que el registro sin invitación está bloqueado cuando el hook esté activo.

## Activar el registro solo con invitación (ADR 0015)

Primero en **pruebas** (en cuanto la PR #12 esté validada; se puede hacer antes de fusionarla porque la migración no cambia nada hasta activar el hook) y después en **producción**.

1. SQL Editor → pega y ejecuta `supabase/migrations/20261203090000_invite_only_signup.sql`.
2. Lista de acceso, en el SQL Editor:
   - **Pruebas** (CI crea usuarios ficticios con ese dominio): `insert into public.signup_allowlist (pattern, note) values ('@example.com', 'CI');`
   - **Producción** (tu cuenta, si aún no existe): `insert into public.signup_allowlist (pattern, note) values ('tu-correo@dominio', 'Aída');` Nunca `@gmail.com` ni dominios públicos.
3. _Authentication → Hooks_ → **Before User Created** → _Add hook_ → tipo **Postgres** → esquema `public` → función `hook_before_user_created` → _Create/Enable_.
4. Comprueba en la preview (pruebas) o en producción:
   - Sin sesión, «Crear cuenta» sin enlace de invitación con un correo que no esté en la lista → **Esperado**: «QuéComo está en beta privada y solo pueden crear cuenta las personas invitadas…», y la cuenta **no** aparece en _Authentication → Users_.
   - Con un enlace de invitación nuevo → «Crear cuenta» → **Esperado**: la cuenta se crea y, al entrar, se une al hogar.
5. Si algo falla, desactiva el hook en ese mismo panel: el registro vuelve a estar abierto y no se pierde nada.

## 6. Copias de seguridad (Aída)

Antes de invitar a nadie, ensaya `BACKUP_RESTORE.md` una vez: exporta producción y restáurala en el proyecto de pruebas o en uno temporal. Apunta en `STATUS.md` la fecha del ensayo.

## 7. Cuando todo esté hecho

Sigue `PILOT_VALIDATION.md` con dos móviles. Cuando se cumplan los criterios de B1 (§112.2), publica manualmente la versión e invita al hogar piloto.
