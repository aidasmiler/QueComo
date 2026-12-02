# Hoja de ruta

Sin sprints: orden por dependencias. La priorización funcional viva está en Notion (Funcionalidades); aquí el orden técnico, los criterios de aceptación y el estado real de cada bloque.

_Plan revisado con Aída el 02/12/2026: despensa, «Qué cocino hoy», lector de códigos con datos nutricionales y beta privada por etapas (§110–§112 de `PRODUCT_SPEC.md`)._

## Convenciones

- **ID de roadmap** (`4e`, `6a`, `P1`…): identifica un bloque de trabajo y no cambia. Es el que usan `STATUS.md`, las ADR y Notion (en el título de la ficha de funcionalidad o de entrega).
- **Número de PR** (`#8`): solo se escribe cuando la PR existe en GitHub. Un bloque puede tener varias PR; mientras no existan se indica «Sin PR».
- **Estado**: Pendiente · En curso (rama) · En revisión (PR abierta) · Integrado (en `main`) · Desplegado (en producción) · Validado (solo Aída). Integrado no es validado.
- Cada bloque es una o varias PR pequeñas, cada una con pruebas, capturas, pasos de prueba manual y la ficha de Notion, el changelog, la ayuda y las guías que correspondan.

## Resumen del orden

| Orden              | Bloque                                                          | IDs                  | Prioridad                 |
| ------------------ | --------------------------------------------------------------- | -------------------- | ------------------------- |
| Ahora              | Cerrar el recetario en curso                                    | 4e, 4g, 4h, 4i       | P0 (4e, 4g) · P1/P2       |
| Siguiente          | Productos mínimos → menú semanal → lista de la compra           | 6a → 6 → 7           | P0                        |
| En paralelo        | Preparar el piloto                                              | P1–P7                | P0                        |
| Primera ampliación | Despensa y «Qué cocino hoy»                                     | 14a → 14b → 14c, 14d | Alta (durante la beta)    |
| A continuación     | Nutrición de productos y lector de códigos                      | 7a → 7b → 7c         | Alta (durante la beta)    |
| Después            | Modo cocina y foto del ticket                                   | 15, 16               | Según el uso de la beta   |
| Más adelante       | Offline completo, menús por objetivos, gustos, nutrición casera | 8, 12, 13            | P0 MVP (8) · Media/Futura |

## Entregado

| ID  | Entregable                                                                                                               | PR  | Estado            |
| --- | ------------------------------------------------------------------------------------------------------------------------ | --- | ----------------- |
| 1   | Base técnica, PWA, i18n, diseño, CI, Netlify                                                                             | #1  | Integrado (27/11) |
| 2   | Autenticación y perfil (idioma, preferencias)                                                                            | #1  | Integrado (27/11) |
| 3   | Hogares e invitaciones                                                                                                   | #1  | Integrado (27/11) |
| 4   | Recetario (CRUD, fotos privadas, categorías, etiquetas, favoritos, búsqueda, pasos estructurados) y escalado de raciones | #2  | Integrado (01/12) |
| 4b  | Catálogos, equipamiento del hogar, métodos alternativos, etiquetas automáticas e historial (ADR 0007)                    | #3  | Integrado (01/12) |
| 4c  | Clasificación inteligente por reglas (§105, ADR 0008)                                                                    | #4  | Integrado (01/12) |
| 4j  | Restricciones alimentarias aplicadas en el recetario (§30)                                                               | #5  | Integrado (01/12) |
| 4d  | Formulario de recetas simplificado: «Añadir más detalles», foto antes de guardar, borradores locales (§106, ADR 0009)    | #6  | Integrado (01/12) |
| 4f  | Selección múltiple en el listado de recetas (archivar, restaurar, eliminar)                                              | #7  | Integrado (01/12) |

Ninguno está validado formalmente en producción: todavía no hay producción con backend (ver P1).

## Ahora · cerrar el recetario en curso

La #8 se integró el 02/12. Siguen apiladas **#9 → #10 → #11**. Se validan y se integran en ese orden; al integrar una, la siguiente se reorienta a `main`.

| ID  | Entregable                                                                   | Prioridad | Depende de | PR  | Estado                                                                                 |
| --- | ---------------------------------------------------------------------------- | --------- | ---------- | --- | -------------------------------------------------------------------------------------- |
| 4e  | Pegado de texto completo y dictado por voz sobre un borrador común (§107)    | P0/P1     | 4d         | #8  | Integrado (02/12)                                                                      |
| 4g  | Guardar recetas para revisar después (borradores de importación)             | P0        | 4e         | #9  | En revisión; migración aplicada en pruebas el 02/12                                    |
| 4h  | Importar desde una web (Schema.org/Recipe) y sugerir su foto (Edge Function) | P1        | 4g         | #10 | En revisión; función `import-recipe-url` pendiente de desplegar con el nombre correcto |
| 4i  | Enlaces de TikTok y YouTube por oEmbed; Instagram a mano                     | P2        | 4h         | #11 | En revisión; depende de la misma función                                               |

Criterios de cierre del bloque:

- ~~#8 integrada (02/12).~~ Aída valida #9 en su preview y aprueba su integración.
- #10 y #11 se integran cuando la función `import-recipe-url` esté desplegada con ese nombre en el proyecto de pruebas y se haya probado con webs y enlaces reales (ver `docs/deployment/EDGE_FUNCTIONS.md` en la rama de la #10).
- **Si el despliegue o la verificación de la función se retrasa**, se registra como bloqueo en `STATUS.md` y se empieza 6a en paralelo desde `main`. 6a no depende de 4g–4i.

## Siguiente · P0: productos mínimos → menú semanal → lista de la compra

| ID  | Entregable                                                                                                                                           | Prioridad | Depende de | PR     | Estado    |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ---------- | ------ | --------- |
| 6a  | Productos del hogar mínimos y búsqueda común recetas/productos (§108.2–108.3, §108.5)                                                                | P0        | 4d         | Sin PR | Pendiente |
| 6   | Menú semanal con recetas, productos y texto libre; varios elementos por momento; crear producto sin salir del plan (§108.1, §28)                     | P0        | 6a         | Sin PR | Pendiente |
| 7   | Lista de la compra generada desde el menú: cantidades escaladas, agrupación por secciones y estados compartidos «Comprado» y «En casa» (§108.4, §29) | P0        | 6          | Sin PR | Pendiente |

**6a · criterios de aceptación**

- Alta rápida con solo el nombre; el resto (marca, supermercado, envase, raciones por envase, utensilios con tres estados, notas) en «Añadir más detalles», como en §106.
- Cualquier miembro del hogar crea, edita y usa productos; RLS con aislamiento entre hogares (prueba de integración con dos hogares).
- Búsqueda común de recetas y productos que muestra el tipo de cada resultado.
- El modelo deja hueco (sin implementarlo) para código de barras, nutrición y lotes de despensa, para no migrar dos veces.

**6 · criterios de aceptación**

- Planificar en cada momento de consumo recetas, productos y texto libre, con raciones o número de envases; varios elementos por momento.
- Crear un producto desde el plan sin salir de él.
- Cambios de un miembro visibles para el otro (Realtime o recarga) sin perder datos.
- Planificar no descuenta nada de la despensa (§11).

**7 · criterios de aceptación**

- Generar la compra desde el menú: recetas → ingredientes escalados por raciones; productos → envases (2 raciones/envase y 4 planificadas = 2 envases); texto libre → nada.
- Productos idénticos agrupados y lista agrupada por secciones del supermercado; procedencia visible.
- Estados «Comprado» y «En casa» compartidos entre miembros en tiempo real; regenerar no borra productos añadidos a mano ni correcciones (§10).
- Prueba E2E con dos sesiones del mismo hogar.

## En paralelo · P0: preparar el piloto (§112)

Sustituye al antiguo bloque 10 («Producción»). Se trabaja en paralelo a 6a–7; cada punto es una PR pequeña o una tarea de configuración documentada. Pasos de panel: `deployment/PRODUCTION_SETUP.md`. Validación desde el móvil: `deployment/PILOT_VALIDATION.md`. Producción se publica a mano: fusionar en `main` no publica.

| ID  | Entregable                                                                                                                                                   | Depende de | PR     | Estado                                                                                  |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- | ------ | --------------------------------------------------------------------------------------- |
| P7  | Registro solo por invitación: la URL es pública pero solo se crea cuenta con un enlace de invitación válido o desde la lista de acceso (ADR 0014)            | —          | Sin PR | Propuesta: hoy el registro está abierto                                                 |
| P1  | Despliegue estable: proyecto Supabase de producción separado de pruebas, Netlify de producción con sus variables, migraciones aplicadas, sin datos de prueba | —          | Sin PR | Pendiente: solo existe el proyecto de pruebas; guía lista                               |
| P2  | Correo real: SMTP gratuito, invitaciones, confirmación y recuperación de contraseña con correo de verdad                                                     | P1         | Sin PR | Pendiente: la recuperación está implementada pero nunca se ha probado con correo real   |
| P3  | Exportación de datos y eliminación de cuenta según §32 (Edge Function con privilegios, respetando los datos compartidos del hogar)                           | P1         | Sin PR | Pendiente: no implementado                                                              |
| P4  | Procedimiento de copia y restauración probado de verdad en producción                                                                                        | P1         | Sin PR | Documentado en `BACKUP_RESTORE.md`, sin ensayo                                          |
| P5  | Estado de conexión y de guardado: avisar con claridad de la pérdida de conexión y decir si cada cambio llegó a guardarse                                     | —          | Sin PR | Parcial: hay un aviso basado solo en `navigator.onLine`, que §97 considera insuficiente |
| P6  | Pruebas en dispositivos reales: iPhone/Safari y Android/Chrome, PWA instalada, desde conexiones reales en España (§102, bloqueos de LaLiga)                  | P1, 7      | —      | Pendiente                                                                               |

**Criterio para abrir el piloto (etapa B1)**: ver §112.2. En resumen: dos personas entran por invitación, guardan una receta, la añaden al menú, generan la compra y ven los cambios compartidos desde dos móviles; un hogar distinto queda aislado; se recupera el acceso por correo; la pérdida de conexión se comunica y la app dice si el cambio se guardó. La sincronización offline completa (8) puede seguir en desarrollo.

**Ampliación (etapa B2)**: tras una semana de uso del piloto sin bloqueos de acceso, pérdida de datos ni fallos del flujo principal, ampliar a unas 5–8 personas con un canal sencillo de feedback (§112.3).

## Primera ampliación · despensa y «Qué cocino hoy» (§110)

Puede llegar durante la beta.

| ID  | Entregable                                                                                                           | Prioridad | Depende de | PR     | Estado    |
| --- | -------------------------------------------------------------------------------------------------------------------- | --------- | ---------- | ------ | --------- |
| 14a | Despensa: alta manual rápida, cantidad aproximada y fecha opcional por lote                                          | Alta      | 6a         | Sin PR | Pendiente |
| 14b | «Qué cocino hoy»: recetas que aprovechan lo que caduca antes, qué falta y filtros alimentarios existentes            | Alta      | 14a, 4j    | Sin PR | Pendiente |
| 14c | «He cocinado»: mostrar qué se descontaría, corregirlo y confirmar; descontar primero los lotes con fecha más próxima | Alta      | 14a        | Sin PR | Pendiente |
| 14d | Añadir a la despensa desde la lista de la compra con una acción explícita                                            | Alta      | 14a, 7     | Sin PR | Pendiente |

Criterios de aceptación en §110.

## A continuación · nutrición de productos y lector de códigos (§109, §111)

Prioridad alta, durante la beta. Se reutilizan §109 y los IDs 7a–7c, con un orden más pequeño por PR.

| ID  | Entregable                                                                                                                                             | Prioridad | Depende de | PR     | Estado    |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | --------- | ---------- | ------ | --------- |
| 7a  | Datos nutricionales manuales del producto: kcal, proteínas, hidratos y grasas (y opcionales) por 100 g o 100 ml, con procedencia; desconocido ≠ 0      | Alta      | 6a         | Sin PR | Pendiente |
| 7b  | Consulta en Open Food Facts por código escrito (Edge Function), revisión y corrección antes de guardar, reutilizar el producto si el código ya existe  | Alta      | 7a         | Sin PR | Pendiente |
| 7c  | Cámara: escanear → revisar ficha y nutrición → guardar; entrada manual si falla o se deniega el permiso; desde despensa, unidades y caducidad a la vez | Alta      | 7b, 14a    | Sin PR | Pendiente |
| 7d  | Búsqueda en Open Food Facts por nombre y marca (sin búsqueda por pulsación)                                                                            | Media     | 7b         | Sin PR | Pendiente |

Criterios de aceptación y condiciones de Open Food Facts en §111.

## Después · según el uso de la beta

| ID  | Entregable                                                                                           | Prioridad            | Depende de | PR     | Estado    |
| --- | ---------------------------------------------------------------------------------------------------- | -------------------- | ---------- | ------ | --------- |
| 15  | Modo cocina en una PR pequeña, reutilizando pasos y temporizadores del recetario (§15)               | Según uso de la beta | 4          | Sin PR | Pendiente |
| 16  | Foto del ticket: OCR en el dispositivo, resultado en borrador hasta confirmar productos y cantidades | Según uso de la beta | 7, 14a     | Sin PR | Pendiente |

Antes de 16 se prueba el OCR en el dispositivo con tickets reales; si no es fiable sin servicios de pago, se queda como borrador manual.

## Más adelante

| ID  | Entregable                                                                                                                                | Prioridad | Depende de | Estado    |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------- | --------- | ---------- | --------- |
| 8   | Offline completo: caché IndexedDB por usuario/hogar + outbox (§97–§101). No bloquea el piloto (P5 cubre el mínimo), sí el MVP general     | P0 (MVP)  | 4, 6, 7    | Pendiente |
| 9   | Inicio completo y sugerencias simples                                                                                                     | P0/P1     | 4–7        | Pendiente |
| 11  | Copiar semanas, tema oscuro, Web Share Target, más adaptadores del borrador común (§107.5)                                                | P1        | MVP        | Pendiente |
| 12  | Nutrición media: alimentos genéricos (BEDCA tras revisar condiciones), ingredientes ↔ productos, totales nutricionales de recetas caseras | Media     | 7a         | Pendiente |
| 13  | Futuro: menús por objetivos, aprendizaje de gustos, objetivos personales, consumo real, OCR de etiquetas, precios, apps de salud          | Futura    | 12         | Pendiente |

## Riesgos

- **Correo de autenticación**: el SMTP gratuito de Supabase solo envía a miembros de la organización y con límite muy bajo. Para el piloto hace falta un SMTP propio gratuito (P2).
- **Netlify gratis**: límites de créditos/minutos de build; las previews consumen build. Vigilar consumo.
- **Supabase gratis**: pausa por inactividad, dos proyectos como máximo y sin backups descargables automáticos → procedimiento manual (P4, `BACKUP_RESTORE.md`).
- **Safari/iOS**: almacenamiento, Service Worker y `BarcodeDetector` con limitaciones; sin dispositivo físico en la nube. Las pruebas de cámara y PWA instalada se hacen en los móviles de Aída (P6, 7c).
- **Open Food Facts**: 15 consultas de producto por minuto e IP, base ODbL y fotos CC BY-SA; cobertura desigual de marcas blancas españolas (§111.2).
- **Bloqueos de LaLiga**: validar accesibilidad desde conexiones españolas antes del piloto (§102, P6).

## Decisiones pendientes

Ver `docs/STATUS.md` → «Decisiones pendientes».
