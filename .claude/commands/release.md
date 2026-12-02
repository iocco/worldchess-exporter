---
description: Deja todo listo para publicar una versión
---

Prepara la publicación de la versión que está en `src/manifest.json`:

1. `node scripts/validar.mjs`.
2. Comprueba que la versión del manifest tenga su sección en `CHANGELOG.md` y que no exista ya una release con esa etiqueta.
3. Comprueba que no quede nada sin commitear.

Después dime exactamente qué tengo que tocar en GitHub para publicarla: pestaña **Actions** → **Release** → **Run workflow**. Recuérdame que el flujo toma la versión del manifest y falla a propósito si esa release ya existe.
