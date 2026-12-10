# 0016 · Menú semanal y lista de la compra compartida

- Estado: propuesta (pendiente de validación de Aída con su PR)
- Fecha: 2026-12-10
- Requisitos: §9, §10, §28, §29, §108.1 y §108.4; decisión de Aída del 10/12 (beta familiar con recetas y texto libre; productos del hogar después)

## Contexto

Para abrir la beta familiar (B1, §112) falta el núcleo «receta → menú → compra compartida». El plan del 02/12 ponía antes los productos del hogar (6a). Aída decidió el 10/12 sacar primero el menú con recetas y texto libre, y la compra con artículos a mano, dejando los productos para la beta. También pidió tratar la usabilidad como requisito de una app para muchas personas.

## Decisión

1. **`meal_plan_entries`**: una fila por plato en un día (`date`, nunca `timestamptz`) y una comida (`breakfast`, `lunch`, `snack`, `dinner`). Varios platos por comida. `kind` = `recipe` (con raciones propias) o `text`. Los tipos futuros de §108.1 (producto, sobras, fuera de casa) se añaden al `check` sin rehacer la tabla. Una entrada de receta guarda el título de la receta (lo fija un trigger) y, si la receta se elimina, se queda como recuerdo (`on delete set null (recipe_id)`). La clave foránea compuesta impide apuntar a una receta de otro hogar.
2. **`shopping_lists`** (varias por hogar; la activa es la más reciente sin archivar) y **`shopping_list_items`** con `origin` = `manual` o `generated`. Los generados se identifican por `merge_key` = nombre normalizado + familia de unidad; guardan aparte `generated_quantity` (lo que pide el menú) y `quantity` (lo que muestra la lista y lo que se compró), más `edited` y la procedencia en `sources` (JSONB con receta, día, comida, raciones, cantidad y texto original). La procedencia es una instantánea para mostrar, no una relación: las recetas se reescriben al guardarlas (`save_recipe` sustituye los ingredientes), así que una FK a `recipe_ingredients` se perdería.
3. **Cálculo en el cliente, fusión en el servidor**: `src/domain/shopping` (puro, con pruebas) escala ingredientes a las raciones planificadas, suma solo dentro de la misma familia (masa en g, volumen en ml, unidades sueltas, y cualquier otra unidad solo consigo misma), no convierte masa en volumen, no junta nombres parecidos (`tomate` ≠ `tomate triturado`), omite opcionales y notas, y adivina la sección del súper. `sync_shopping_list()` (`SECURITY DEFINER`, comprueba pertenencia y `auth.uid()`, `search_path=''`) fusiona en una transacción: claves nuevas → artículos nuevos; claves existentes → refresca lo que pide el menú y solo cambia cantidad, unidad y nombre si el artículo sigue pendiente y nadie lo editó; la sección corregida nunca se pisa; claves que desaparecen → se borran si estaban pendientes y sin editar, si no se conservan sin procedencia («Ya no está en el menú»); los manuales no se tocan. Repetirla con la misma entrada no cambia nada (idempotente).
4. **Avisos**: la interfaz compara `generated_quantity` y `quantity` en la unidad del menú. Si algo comprado ahora hace falta en mayor cantidad, vuelve a la lista con «faltan X»; si alguien corrigió la cantidad, se muestra lo que pide el menú.
5. **Tiempo real**: las tres tablas están en la publicación `supabase_realtime` (que aplica la misma RLS). La app invalida las consultas al recibir un cambio. Marcar comprado es optimista y se deshace si el servidor lo rechaza.
6. **Usabilidad**: añadir un plato son dos toques (comida → receta, o escribir y «Añadir como nota»), con «Deshacer». El móvil muestra un día cada vez con una tira de días; desde 1280 px, la semana entera. Nada depende de arrastrar. La compra se usa con una mano: casillas de 56 px, agrupada por secciones, lo comprado baja al final.

## Consecuencias

- Requiere la migración `20261210120000_meal_plan_and_shopping.sql` en pruebas y en producción.
- Los productos del hogar (6a, §108.2) y su conversión a envases (§108.4) quedan para la beta: se añadirán como `kind = 'product'` y `origin` de producto.
- Sin plantillas ni «copiar semana» todavía (P1). Copiar un plato a otro día sí está.
- Sin conexión, el menú y la lista se ven con lo último cargado, pero los cambios necesitan conexión y fallan con aviso (cola offline en el bloque 8).
- La sección del súper es una suposición por palabras clave; las correcciones se guardan en el artículo, no se aprenden para la siguiente lista.
