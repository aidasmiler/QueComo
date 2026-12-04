# Changelog

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/). Las versiones se publican al integrar en `main`.

## [Sin publicar]

### Añadido

- Beta privada solo por invitación (ADR 0015): cualquiera puede abrir la URL, pero solo se crea cuenta con un enlace de invitación pendiente o un correo de la lista de acceso (hook _Before User Created_ de Supabase, migración `20261203090000_invite_only_signup.sql`; hay que activarlo en el panel de cada proyecto). «Crear cuenta» explica la beta privada; si se confirma el correo en otro navegador, la bienvenida ofrece unirse al hogar de la invitación. Los enlaces de confirmación y recuperación con `token_hash` funcionan en cualquier navegador.

- «Guardar para revisar después» (ADR 0011): al pegar o dictar una receta, o con «Pegar enlace», se puede guardar como borrador aunque falten datos, sin esperar a ninguna extracción. Los borradores aparecen en Recetas › «Por revisar» con su estado (pendiente de importar, lista para revisar, necesita tu ayuda), se guardan solos mientras se revisan, conservan el enlace, el texto original y los cambios, y se pueden retomar otro día o en otro dispositivo, o descartar. Volver a pegar el texto no pisa lo corregido ni duplica ingredientes o pasos. Solo al pulsar «Guardar receta» se convierte en receta (una sola, en la misma operación que borra el borrador). Requiere la migración `20261202120000_recipe_import_drafts.sql`.
- Recetas narradas de un tirón (dictado sin pausas ni puntuación, como lo devuelve el iPhone): se reconocen el título presentado («a esta receta la llamo…»), las raciones, los pasos en orden con su tiempo y los ingredientes con cantidad; «un bote… que son unos 400 g» cuenta como un solo ingrediente; las cantidades poco claras se marcan y, si el título no es seguro, queda pendiente en vez de copiar el párrafo. También cuando el teléfono pone cada frase en mayúscula sin puntos y con «los salteo», y los ingredientes salen en el orden dictado.
- Crear recetas pegando el texto completo o dictándolas (§107): «Pegar receta completa» y «Dictar receta» rellenan el formulario simplificado con título, descripción, raciones, ingredientes, pasos (con temporizador cuando el paso dice un tiempo), tiempos explícitos, dificultad, conservación, fuente y autoría. Entiende lenguaje hablado («media cebolla», «dos cucharadas y media», «un par de dientes de ajo», «para cuatro personas», «durante diez minutos») en español e inglés, sin IA ni servicios de pago. No pisa lo ya escrito, marca lo dudoso, muestra el texto original y permite deshacer; nada se guarda sin «Guardar receta». El dictado usa el reconocimiento del navegador (no se graba audio) con alternativa del micrófono del teclado.
- Los ingredientes escritos con palabras («una cebolla», «400 gramos de arroz», «half an onion») ahora se leen con cantidad y unidad y se escalan.
- Formulario de recetas simplificado (§106): al crear solo se ve lo básico (título, raciones, tiempo total, foto, ingredientes y pasos con pegado y «Separar») y un resumen compacto de la clasificación. «Añadir más detalles» agrupa en 7 apartados plegables la descripción y dificultad, tiempos detallados, categorías y etiquetas, utensilios y métodos, conservación, notas y fuente, y temporizadores por paso; cada apartado muestra un resumen aunque esté cerrado y, si tiene un error, se abre y lleva el foco al campo.
- Foto al crear la receta: se elige y se ve antes de guardar y se sube al terminar el guardado; si la subida falla, la receta queda guardada sin foto y se avisa.
- Borradores locales de recetas nuevas, separados por cuenta y hogar (sin fotos, caducan a los 14 días): al volver se pueden recuperar o descartar; se borran al guardar, al «Salir sin guardar» y al cerrar sesión.
- Selección múltiple en el listado de recetas: «Seleccionar», casillas accesibles en cada tarjeta y barra fija con «Archivar» (con «Deshacer») o «Restaurar» y «Eliminar» (con confirmación). Lo que ocultan la búsqueda o los filtros queda fuera de la operación; los fallos parciales se informan y siguen seleccionados para reintentar.
- Las restricciones alimentarias personales («No como / no puedo comer») se aplican en el recetario: se ocultan por defecto las recetas con ingredientes que las incumplen (p. ej. huevo, leche o miel para «Vegano»), con «Ver todas» y aviso «No apta para ti» o «Sin confirmar» en la tarjeta y el motivo en la receta. Solo afectan a la vista de cada persona; Sin gluten/Sin lactosa nunca se dan por seguras sin etiqueta confirmada.
- Clasificación inteligente de recetas (reglas y diccionarios es/en, sin IA): sugiere categorías, etiquetas y utensilios con confianza alta/media/baja y motivo; preselecciona solo lo muy claro; respeta lo elegido a mano y no vuelve a proponer lo descartado (se guarda con la receta). Vegetariana/Vegana solo con todos los ingredientes reconocidos; Sin gluten/Sin lactosa solo si la receta lo dice y con confirmación.
- Palabras clave por hogar en categorías, etiquetas y utensilios propios (solo propietarios, aplicado en RLS) que el clasificador reconoce.
- Utensilios opcionales en las recetas: se muestran pero nunca ocultan la receta.
- Catálogos del recetario: 17 categorías comunes con icono y color, etiquetas comunes (dieta, práctico, momento del día) y 36 utensilios; categorías, etiquetas y utensilios propios del hogar; ocultar elementos comunes. Solo quien administra el hogar los gestiona (aplicado en RLS).
- «Mi cocina»: equipamiento por hogar con búsqueda, grupos y configuración rápida (nada marcado por defecto).
- «Utensilios necesarios» en cada receta (sin especificar, nada especial o lista) con métodos alternativos; el recetario oculta por defecto lo que no podéis preparar, con «Mostrar todas», filtro automático desactivable y utensilios que faltan.
- Filtros combinables: varias categorías, etiquetas, etiquetas automáticas, utensilio concreto, tiempo total y activo.
- Etiquetas automáticas calculadas: Muy rápida, Rápida, Poco tiempo activo, Fácil, Air fryer y Sin horno.
- Historial «He cocinado esta receta» y tiempos estimados (mediana personal o del hogar con 3 o más registros).
- Recetario: crear, editar, duplicar, archivar, restaurar y eliminar recetas del hogar; ingredientes en texto libre con cantidad detectada, pasos con temporizador, tiempos activo/pasivo/total, dificultad, categorías editables, etiquetas, notas de conservación y fuente; foto privada; búsqueda y filtros (favoritas, archivadas, categoría); favoritas y valoración personales.
- Al crear una receta se empieza pegando de golpe los ingredientes y los pasos («Separar» los convierte en filas revisables); los pasos se separan por numeración («1.», «Paso 2»), párrafos o líneas. «Pegar más» en recetas existentes.
- Escalado de raciones con fracciones y decimales sin modificar la receta original; lo cualitativo («al gusto») no se escala.
- `npm run db:verify`: verificación de migraciones y RLS en PGlite, sin Docker.
- Base técnica: React + TypeScript + Vite, Tailwind con tokens de diseño, PWA instalable, i18n es-ES/en-GB, CI en GitHub Actions y configuración de Netlify.
- Identidad visual: logotipo, icono, favicon e iconos PWA.
- Cuentas: registro, inicio y cierre de sesión, recuperación de contraseña, sesión persistente y rutas protegidas.
- Hogares: crear, renombrar, invitar mediante enlace de un solo uso (7 días), aceptar, revocar, quitar miembros, transferir propiedad, abandonar y eliminar; hogar activo por dispositivo.
- Perfil: nombre visible, idioma persistente por usuario, preferencias alimentarias personales, guía de instalación, privacidad y ayuda integrada.
- Base de datos: perfiles, hogares, miembros, invitaciones (token con hash) y preferencias con RLS y RPC transaccionales.

### Documentación

- Plan revisado (02/12/2026): orden de entregas con despensa y «Qué cocino hoy», lector de códigos con datos nutricionales (Open Food Facts) y beta privada por etapas, con criterios de aceptación y estado real por bloque (`docs/ROADMAP.md`, §110–§112 de `docs/PRODUCT_SPEC.md`, `docs/STATUS.md`). Los IDs de roadmap quedan separados de los números de PR.
- Preparación del piloto B1: guía de producción (`docs/deployment/PRODUCTION_SETUP.md`: Supabase de producción, SMTP gratuito, URLs de retorno, Netlify con publicación manual), guion de validación desde el móvil (`docs/deployment/PILOT_VALIDATION.md`), propuesta de registro solo por invitación (ADR 0015) y flujo de validación de cada PR en su Deploy Preview.

### Corregido

- Enlace de la fuente: se valida de verdad (dominio con extensión, solo http/https, sin espacios) y se aceptan formas habituales como «www.ejemplo.com/receta», que se guardan como https://…
- Borrador de receta: se guarda también al recargar, cerrar la pestaña o pasar la app a segundo plano, así no se pierden las últimas teclas escritas.
- Subida de fotos: si no se puede enlazar la foto a la receta, se borra el archivo subido para no dejar archivos huérfanos en Storage.
