# Edge Functions de Supabase

QuéComo usa Supabase Edge Functions solo donde el navegador no puede hacerlo por sí mismo. Todas son un único archivo sin dependencias, para poder desplegarlas desde el panel sin instalar nada.

## `import-recipe-url` (ADR 0012)

Lee una web pública para «Pegar enlace» y devuelve los datos Schema.org/Recipe y la foto sugerida.

### Desplegar desde el panel (sin instalar nada)

1. Supabase › proyecto **QueComo** (pruebas, `hbdcxaynxkaidqdsqdqv`) › **Edge Functions** › **Deploy a new function** › **Via Editor**.
2. Nombre: `import-recipe-url` (exactamente así), **antes** de pulsar «Deploy function». El editor propone un nombre al azar (p. ej. `smooth-responder`) y ese es el que queda en la dirección de la función: cambiar el nombre después no cambia la dirección. Si ya se desplegó con otro nombre, crea una función nueva con el nombre correcto y borra la anterior. Para comprobarlo, la dirección que muestra el panel de la función debe terminar en `/functions/v1/import-recipe-url`.
3. Borra el código de ejemplo y pega el contenido completo de `supabase/functions/import-recipe-url/index.ts`.
4. Deja activada la verificación de JWT (_Verify JWT with legacy secret_ / _Enforce JWT_), que es la opción por defecto: junto con la comprobación de rol del propio código, solo usuarios con sesión pueden usarla (la clave pública `anon` se rechaza con 401).
5. **Deploy function**. Para actualizarla, abre la función › **Code**, pega la versión nueva y vuelve a desplegar.

### Desplegar con la CLI (alternativa)

```bash
npx supabase login
npx supabase functions deploy import-recipe-url --project-ref hbdcxaynxkaidqdsqdqv
```

### Comprobar

En la app (preview): Nueva receta › «Pegar enlace» › una web con receta › «Guardar e importar». Si la función no está desplegada, el borrador muestra «La lectura de webs aún no está activada en este entorno» y conserva el enlace.

No necesita secretos ni variables de entorno. Coste: cuota gratuita de Edge Functions del plan Free de Supabase.
