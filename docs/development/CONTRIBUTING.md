# Cómo contribuir

1. Parte siempre de `origin/main` actualizado: `git fetch origin && git switch -c feature/<tema> origin/main`.
2. Ramas: `feature/*`, `fix/*`, `refactor/*`, `docs/*` (las sesiones de Claude en la nube pueden usar `claude/*`). Sin rama `develop`.
3. Commits en Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`…).
4. Antes de abrir la PR: `npm run check`, `npm run build`, `npm run test:e2e` y, si hay SQL, `npm run test:integration` tras aplicar la migración al proyecto de pruebas.
5. PR con `.github/pull_request_template.md` completa: **enlace del Deploy Preview de Netlify** (cuando exista), capturas, **pasos concretos para probarla y resultado esperado** de cada paso, y resultados reales de las pruebas.
6. Actualiza documentación técnica, guía de usuario, traducciones, `CHANGELOG.md` y `docs/STATUS.md`.
7. **Validación en el Deploy Preview**: Aída prueba la PR en su preview y la valida. Nadie fusiona en `main` sin esa validación explícita. Nada de force push ni de reescribir historial.
8. **Al cerrar cada PR** (fusionada o descartada): actualizar Notion (ficha de entrega y funcionalidad), `docs/STATUS.md` (incluidos los criterios de B1 verificados o pendientes), `CHANGELOG.md`, la ayuda y las guías que correspondan.
9. **Producción no se publica al fusionar.** Netlify construye cada fusión en `main`, pero la publicación de una versión de la beta la hace Aída a mano (`docs/deployment/PRODUCTION_SETUP.md`, paso 5).

Las PR apiladas sobre otra rama no tienen Deploy Preview hasta que su base se integra en `main`: en ese caso se indica en la PR y se espera a reorientarla.

Protección de `main`: ver `docs/deployment/ENVIRONMENTS.md`.
