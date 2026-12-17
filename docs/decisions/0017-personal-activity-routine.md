# 0017 · Rutina de actividad física personal, excepciones por fecha y guía de comidas

- Estado: propuesta (pendiente de validación de Aída con su PR)
- Fecha: 2026-12-17
- Requisitos: §114 (petición de Aída del 17/12/2026); se apoya en el menú semanal (§28, ADR 0016)

## Contexto

Aída quiere que el menú semanal tenga en cuenta sus entrenamientos habituales y los cambios puntuales (cancelar, mover, cambiar tipo o intensidad, añadir sesiones), sin que la rutina se comparta con el hogar, sin cálculos de calorías ni macros y sin que la app toque el menú por su cuenta. El menú solo existe en la PR #13 (aún sin integrar).

## Decisión

1. **Datos personales, sin `household_id`.** `activity_routines`, `activity_overrides` y `user_meal_times` tienen `user_id` y RLS `user_id = auth.uid()` en las cuatro operaciones. Pertenecer al mismo hogar no da acceso. Realtime se filtra por `user_id` y aplica la misma RLS, así que solo los otros dispositivos de la persona se enteran.
2. **Reglas, no eventos.** Una rutina se guarda una vez (días ISO 1–7, hora local `time` o `null` = hora variable, duración, intensidad) y las sesiones se calculan en `src/domain/activity` para las fechas visibles. No se generan filas por sesión.
3. **Excepciones por sesión.** `activity_overrides` guarda como mucho una fila por sesión (`unique (routine_id, occurrence_date)`): `cancelled` (se muestra tachada y no cuenta), `changed` (otra hora, día ±7, tipo, duración, intensidad o notas; los campos `null` heredan de la rutina) y `extra` (actividad puntual sin rutina). Una sesión movida solo existe en su fecha nueva, así que nunca cuenta dos veces. Un trigger exige que la excepción apunte a una sesión real de esa versión de la rutina.
4. **Versiones para conservar el historial.** Cada rutina tiene `valid_from`/`valid_to`. `save_activity_routine` (`SECURITY INVOKER`, `search_path=''`, fecha local `p_today` con ±1 día de margen): si la versión empezó antes de hoy, la cierra ayer y crea otra desde hoy; las excepciones de hoy en adelante pasan a la nueva versión si ese día sigue teniendo sesión; si no, una cancelación se descarta y un cambio se convierte en actividad puntual con sus valores (nada planificado desaparece). Pausar solo marca `paused_from`; reanudar crea versión, así los días en pausa siguen en pausa en el historial. `end_activity_routine` borra lo de hoy en adelante y conserva el pasado. Una rutina creada hoy se edita o borra en el sitio.
5. **Guía de comidas explicable, en el cliente.** `dayGuidance()` usa los horarios de comida de la persona (o los españoles por defecto) y coloca avisos: antes (menos de 1 h: algo ligero; 1–3 h: comida con energía; sin comida en 3 h y sesión exigente: tentempié), después (primera comida en 3 h: recuperación; si termina tras la cena: cena rápida). Distingue fuerza, resistencia, deporte de equipo y movilidad; las sesiones suaves (intensidad baja, yoga) y los días de descanso no reciben ajustes. Cada aviso explica el porqué con horas reales y ofrece hasta tres recetas del recetario por etiquetas existentes (`high_protein`, merienda/snack/desayuno, ≤ 30 min). Nunca calcula calorías ni macros y nunca modifica el menú: añadir una idea es un toque de la persona.
6. **Integración visual.** El menú muestra una franja de actividad por día (móvil) o una fila «Actividad» (semana en escritorio), con habituales y puntuales diferenciadas; los cambios de un día se hacen desde ahí sin ir al perfil.

## Consecuencias

- Requiere la migración `20261217120000_activity_routines.sql` (solo tablas y funciones nuevas; no toca las de la PR #13).
- Sin conexión, la actividad se ve con lo último cargado y los cambios fallan con aviso, igual que el menú (cola offline en el bloque 8).
- Las horas son hora local de pared; un cambio de zona horaria no las convierte.
- Las ideas de recetas dependen de que las recetas tengan etiquetas; sin ellas se muestra «No hay recetas con esas características».
- Futuro (§13.1, «Calendario y recomendaciones»): importar del calendario o de apps de salud reutilizaría `activity_overrides`.
