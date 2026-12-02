---
description: Sube la versión y anota el cambio en el CHANGELOG
argument-hint: patch | minor | major — y qué cambió
---

Sube la versión de la extensión: $ARGUMENTS

1. Lee la versión actual de `src/manifest.json`.
2. Súbela según lo pedido (`patch` para arreglos, `minor` para comportamiento nuevo, `major` si cambia cómo se usa). Si no se especifica, usa `patch`.
3. Añade la entrada nueva arriba en `CHANGELOG.md`, con el formato de las que ya están: qué **fallo** arregla o qué comportamiento añade, no solo qué fichero se tocó.
4. Corre `node scripts/validar.mjs` — comprueba que la versión esté anotada en el CHANGELOG, así que fallará si falta.
5. Commit con un mensaje en imperativo y en español.

No crees la etiqueta ni la release: eso se lanza desde la pestaña Actions de GitHub.
