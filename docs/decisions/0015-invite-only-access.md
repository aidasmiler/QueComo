# ADR 0015 · Acceso a la beta solo por invitación

- Estado: **Aprobada** por Aída el 02/12/2026 (hook de Supabase con invitación). Implementada en la PR #12; falta activar el hook en cada proyecto.
- Relacionado: §112 (beta por etapas), ADR 0003 (autorización con RLS y RPC), `docs/deployment/PRODUCTION_SETUP.md`

## Contexto

Aída quiere que cualquiera pueda abrir la URL de QuéComo, pero que solo entren en la app las personas invitadas.

Revisión del código actual en `main` (02/12/2026):

- **Registro abierto.** `/signup` llama a `supabase.auth.signUp` sin ninguna comprobación. Cualquiera que conozca la URL crea una cuenta, el disparador `handle_new_user` le crea el perfil y `/welcome` le deja crear su propio hogar. Es decir, **hoy una persona sin invitación puede crear una cuenta y usar la app**. RLS impide que vea datos de otros hogares, pero no impide que entre.
- **Confirmación de correo.** Está desactivada en el proyecto de pruebas, a propósito, para crear usuarios ficticios. En producción se activará con SMTP propio. Tras confirmar, el correo vuelve a `/auth/callback` (`emailRedirectTo` usa el origen de la página).
- **Recuperación de contraseña.** `/forgot-password` llama a `resetPasswordForEmail` con vuelta a `/reset-password`, que cambia la contraseña con `updateUser`. Está implementada, pero nunca se ha probado con un correo real.
- **Invitaciones al hogar.** Cualquier miembro genera un enlace `/invite/<token>` de un solo uso, que caduca a los 7 días. Solo se guarda el hash SHA-256 del token. Si la persona no tiene cuenta, el token se guarda en `sessionStorage` y en `localStorage` mientras se registra, y al entrar acepta la invitación. Las invitaciones son por enlace y no van ligadas a un correo.

## Decisión propuesta

Activar el hook de Supabase Auth **Before User Created** (disponible en el plan gratuito) con una función de Postgres que **solo permite crear la cuenta** si se cumple una de estas condiciones:

1. La petición trae en `user_metadata.invitation_token` un token de invitación pendiente, que no esté revocado, aceptado ni caducado.
2. El correo coincide con una entrada (correo exacto o `@dominio`) de la tabla `public.signup_allowlist`. Sirve para la cuenta de Aída en producción y, **solo en el proyecto de pruebas**, para los correos de CI (`@example.com`).

En cualquier otro caso responde `{"error": {"http_code": 403, "message": "QC_SIGNUP_INVITATION_REQUIRED"}}` y Supabase no crea el usuario.

Cambios concretos:

- **Migración nueva** (no se edita ninguna aplicada):
  - Tabla `public.signup_allowlist(pattern text primary key, note text, created_at timestamptz)`, donde `pattern` es un correo o un `@dominio`, con RLS activado y sin políticas, de modo que no se puede leer ni escribir desde la app. Se gestiona desde el SQL Editor.
  - Función `public.hook_before_user_created(event jsonb) returns jsonb`, con `security definer` y `search_path=''`. `execute` solo para `supabase_auth_admin`, y revocado a `anon`, `authenticated` y `public`. También se concede a `supabase_auth_admin` el `select` sobre `household_invitations` y `signup_allowlist` que la función necesita.
- **Cliente:**
  - `SignUpPage` envía `invitation_token: peekPendingInvitation()` en `options.data`.
  - Sin una invitación pendiente, `/signup` explica que la beta es privada y que hace falta un enlace de invitación, y enlaza a «Iniciar sesión».
  - El error `QC_SIGNUP_INVITATION_REQUIRED` se mapea en `src/lib/supabase/errors.ts` y en `errors.json`, en es-ES y en-GB.
- **Enlaces de correo que funcionan en cualquier navegador.** La app usa PKCE, así que el `{{ .ConfirmationURL }}` por defecto falla si el correo se abre en otro navegador (la PWA del iPhone o el navegador interno de Gmail). Las plantillas de confirmación y recuperación pasan a `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=email|recovery`, y `/auth/callback` los verifica con `verifyOtp` (`recovery` lleva a `/reset-password`).
- **Panel (Aída):** Authentication → Hooks → _Before User Created_ → Postgres → `public.hook_before_user_created`, primero en pruebas y después en producción.
- **Pruebas:**
  - `db:verify` (PGlite) de la función: token válido, caducado, revocado y usado; correo en la lista; correo fuera de la lista.
  - Unitarias del mapeo de errores.
  - E2E con backend: registro sin invitación rechazado y registro con invitación aceptado. Solo se ejecuta cuando el hook está activo en pruebas.

## Implementación

Se reutilizó la implementación de la rama `claude/project-thread-b98mx8` (commit `e5712bc`) en la PR #12: migración `20261203090000_invite_only_signup.sql` con la tabla `signup_allowlist` (correo exacto o `@dominio`) y `hook_before_user_created`, `db:verify` correcto (18 comprobaciones), token de invitación en el registro, `token_hash` en `/auth/callback` y la bienvenida con la invitación. E2E públicos 20/20 en Chromium (móvil y escritorio) con la respuesta del hook simulada; la prueba contra el hook real se hace en el proyecto de pruebas al activarlo (`PRODUCTION_SETUP.md`, «Activar el registro solo con invitación»).

## Alternativas

- **Desactivar el registro** («Allow new users to sign up» = off) y que Aída invite cada correo desde Authentication → Users → _Invite user_. No necesita código, pero cada persona necesita dos pasos (la invitación de Supabase y después el enlace del hogar). El enlace de invitación del hogar deja de servir para crear la cuenta y CI ya no puede crear usuarios. Es válido como medida de emergencia.
- **Comprobar la invitación solo en la interfaz.** Se descarta: la API de Auth es pública con la clave publicable, así que cualquiera podría saltársela.
- **Protección por contraseña de Netlify.** No está en el plan gratuito y además impediría abrir la URL.

## Consecuencias

- Un enlace de invitación sigue sirviendo para crear la cuenta mientras esté pendiente. Si se reenvía, otra persona podría registrarse con él, pero solo una puede aceptarlo y unirse al hogar. Es aceptable para una beta familiar.
- Si se abre el correo de confirmación en otro navegador (por ejemplo, el navegador interno de Gmail en iPhone), el token guardado en el navegador original no está. Como el token también viaja en `user_metadata`, la pantalla de bienvenida puede ofrecer unirse a ese hogar. El guion de validación lo prueba.
- Las cuentas ya creadas en el proyecto de pruebas no se ven afectadas.
