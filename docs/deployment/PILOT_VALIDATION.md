# Guion de validación del piloto B1 desde el móvil

Sirve para comprobar los criterios de §112.2 antes de invitar a familiares y amigos. Se hace en **producción**, con correos reales, cuando `PRODUCTION_SETUP.md` esté completo. Las partes de acceso (A–D) también se pueden ensayar antes en una Deploy Preview contra el proyecto de pruebas, sabiendo que allí la confirmación de correo está desactivada y el correo sale del SMTP de Supabase.

Apunta el resultado de cada paso (✔ / ✘ y una nota) y pásalo a `docs/STATUS.md` → «Preparación del piloto» y a Notion → Feedback si algo falla.

## Qué necesitas

- **Móvil 1**: iPhone con Safari. **Móvil 2**: Android con Chrome. Los dos con datos móviles o una wifi de casa en España, no la wifi del trabajo.
- **Cuenta A**: la tuya, ya creada en producción y propietaria del hogar «Piloto».
- **Correo B**: una dirección **externa al equipo de Supabase**, por ejemplo un Gmail de un familiar o uno creado para la prueba, que nunca se haya registrado en QuéComo.
- **Correo C**: otra dirección externa para el hogar de control.
- Un ordenador o un tercer navegador para la cuenta C (por ejemplo, una ventana privada).

## A. Sin invitación no se entra

1. En el móvil 2, sin sesión, abre la URL de producción. **Esperado**: se ve la pantalla de inicio de sesión de QuéComo, sin la etiqueta «preview».
2. Ve a «Crear cuenta» e intenta registrarte con el correo C sin enlace de invitación. **Esperado**: la app explica que la beta es privada y que necesitas un enlace de invitación, y no se crea ninguna cuenta. Compruébalo en Supabase → Authentication → Users. Requiere el hook del ADR 0015 activado (`PRODUCTION_SETUP.md`): si no lo está, este paso **falla** y bloquea el piloto.

## B. Invitación y confirmación de correo

1. En el móvil 1, con la cuenta A: Hogares → «Piloto» → «Invitar» → copia el enlace y envíalo al correo B (o por WhatsApp a quien lo use).
2. En el móvil 2, abre el enlace de invitación. **Esperado**: sin sesión, ofrece «Crear cuenta» o «Iniciar sesión» y avisa de que hay una invitación pendiente. El nombre del hogar y quién invita se ven después de entrar.
3. Crea la cuenta con el correo B. **Esperado**: mensaje «Revisa tu correo».
4. Abre el correo de confirmación **en el mismo móvil**. **Esperado**: llega en menos de 2 minutos, no está en spam, va en español y el enlace abre `https://quecomo-app.netlify.app/auth/callback…` con la sesión iniciada.
5. **Esperado**: la invitación se acepta sola y entras en el hogar «Piloto».
6. Repite los pasos 2–5 con otro correo, pero abre el correo de confirmación **en otro navegador** (por ejemplo, el navegador interno de Gmail en iPhone) o desde la PWA instalada. **Esperado**: el enlace funciona igual, inicia la sesión y la app ofrece unirse al hogar de la invitación. Requiere las plantillas con `token_hash` de `PRODUCTION_SETUP.md`, paso 4.5.
7. Abre otra vez el primer enlace de invitación con otra cuenta. **Esperado**: «Invitación ya usada».

## C. Inicio de sesión

1. En el móvil 2, cierra sesión y vuelve a entrar con el correo B. **Esperado**: entras directamente al hogar «Piloto».
2. Prueba una contraseña incorrecta. **Esperado**: un error claro, sin revelar si el correo existe.
3. Instala la PWA en los dos móviles (Safari → Compartir → «Añadir a pantalla de inicio»; Chrome → «Instalar app»). Ábrela desde el icono. **Esperado**: la sesión sigue iniciada.

## D. Recuperación de contraseña

1. En el móvil 2, sin sesión: «¿Has olvidado tu contraseña?» → correo B.
2. **Esperado**: llega el correo en menos de 2 minutos, en español y no en spam.
3. Abre el enlace. **Esperado**: llega a `/reset-password`, permite fijar una contraseña nueva y entra con ella.
4. La contraseña antigua ya no funciona.

## E. Recorrido compartido receta → menú → compra (cuando 6a, 6 y 7 estén integrados)

1. Móvil 1: crea una receta con 3 ingredientes. Móvil 2: **esperado**: la ve sin crearla de nuevo (recarga si hace falta).
2. Móvil 2: añade esa receta y un producto al menú de mañana. Móvil 1: **esperado**: los ve.
3. Móvil 1: genera la lista de la compra. **Esperado**: ingredientes escalados, el producto en envases y la lista agrupada por secciones.
4. Móvil 2: marca un artículo como «Comprado» y otro como «En casa». Móvil 1: **esperado**: ve los dos estados sin perder nada.

## F. Aislamiento entre hogares

Con la cuenta C, registrada con una **segunda invitación** de un hogar distinto (por ejemplo, el hogar «Control» de una cuenta que crees para la prueba) o incluida en la lista de acceso:

1. La cuenta C **no ve** el hogar «Piloto», ni sus recetas, ni su menú, ni su compra. Tampoco los ve si escribe a mano la dirección de una receta del piloto (copia la URL del móvil 1). **Esperado**: «No encontrada» o sin permiso.
2. Las cuentas A y B **no ven** nada del hogar «Control».
3. Repite el punto 1 con el menú y la compra cuando estén integrados.

## G. Conexión y guardado

1. En el móvil 2, dentro de la app, activa el modo avión. **Esperado**: aviso claro de que no hay conexión.
2. Edita algo, por ejemplo el título de una receta, e intenta guardar. **Esperado**: la app dice claramente que **no se ha guardado** y no pierde lo escrito. Requiere P5: hoy solo existe el aviso de conexión, así que este paso **falla**.
3. Quita el modo avión y guarda. **Esperado**: confirma que se ha guardado y el móvil 1 lo ve.

## H. Cuenta y datos (cuando P3 esté integrado)

1. Perfil → Privacidad → exportar mis datos. **Esperado**: descarga un archivo con mis datos.
2. Con una cuenta de prueba: eliminar la cuenta. **Esperado**: confirmación clara; no se borra el hogar compartido si hay más miembros.

## Resultado

El piloto se abre cuando A–H están en ✔, salvo lo que §112 deja para durante la beta, y el ensayo de copia y restauración está hecho. Publica la versión manualmente en Netlify (`PRODUCTION_SETUP.md`, paso 5).
