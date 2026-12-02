# WorldChess PGN Exporter

Extensión de Chrome que exporta a un único `.pgn` todas las partidas de un perfil de `worldchess.com`. Versión actual: **1.6.0**.

Herramienta de uso personal: exporta las partidas del propio usuario desde su sesión del navegador. No tiene relación con WorldChess.

## Cómo funciona, de arriba abajo

1. El usuario abre `https://worldchess.com/profile/<id>/games` con su sesión y pulsa el botón del popup.
2. `popup.js` inyecta `content.js` en la pestaña activa (`chrome.scripting`) y le manda `WC_START_EXPORT`.
3. `content.js` hace dos fases:
   - **Recolección**: scroll automático del listado acumulando ids de partida.
   - **Descarga**: por cada id, pega a la API de WorldChess y arma el PGN.
4. `content.js` va mandando mensajes al popup (`chrome.runtime.sendMessage`) y al terminar manda el PGN completo.
5. `popup.js` dispara la descarga de un solo fichero `.pgn`.

### Mensajes entre content y popup

Del popup al content: `WC_START_EXPORT`, `WC_CANCEL_EXPORT`. Del content al popup: `WC_LOG`, `WC_FOUND_GAMES`, `WC_PROGRESS`, `WC_DONE`, `WC_NO_GAMES`, `WC_ERROR`, `WC_CANCELLED`.

El popup es la única interfaz: no hay service worker con estado. Si el popup se cierra a media exportación se pierden los mensajes, pero el `content.js` sigue corriendo en la página.

**`content.js` se protege de la doble inyección** con `window.__wcExporterInjected`: cada vez que se pulsa el botón, `popup.js` vuelve a inyectar el fichero, y sin esa guarda se registraría otro `onMessage` por cada pulsación — un `WC_START_EXPORT` dispararía varias exportaciones en paralelo sobre la misma página. Por eso los listeners se registran una sola vez y el estado (`cancelRequested`) se reinicia al recibir el mensaje de arranque, no al inyectar.

## Decisiones de diseño y por qué

Casi todas vienen de un fallo concreto. Conviene no deshacerlas sin entender el caso que las motivó.

**El listado está virtualizado: los ids se acumulan en un `Set`.** El sitio solo mantiene en el DOM las tarjetas visibles y desmonta las que salen de pantalla. La primera versión reemplazaba el arreglo de ids en cada vuelta de scroll, así que el contador subía y bajaba (15 → 16 → 15) y se exportaban 15 partidas de cientos. Hay que acumular la unión de todo lo visto y parar cuando dejan de aparecer ids **nuevos**, no cuando el DOM deja de crecer.

**El scroll va acotado al contenedor del listado, no a la ventana.** El listado tiene su propio contenedor con scroll (`ProfileGamesListItems-…`), así que `window.scrollTo` no disparaba la carga del siguiente lote. `findGamesListContainer()` lo localiza y `getScrollableContainers()` saca los contenedores con scroll propio de dentro. Acotarlo al listado también evita arrastrar carruseles de "partidas recomendadas" ajenas al perfil. Se dispara además un evento `scroll` manual, por si el sitio escucha eventos en vez de leer `scrollTop`.

**Los datos salen de la API, no del HTML.** `https://api.worldchess.com/api/online/gaming/{board_id}/`. El PGN se arma a mano desde `moves[].san`, numerando cada vez que `is_white_move` es verdadero. Raspar el HTML de cada partida era frágil y el sitio tiene detección de bots.

**El `board_id` tiene plan B.** Primero se prueba el id que viene en el enlace `/game/{id}` directo contra la API; si falla, se carga el HTML de esa página y se busca el `board_id` real embebido.

**El resultado se infiere.** De `game_end_reason` más los `ms_left` de cada jugador (para las ganadas por tiempo), con un mapeo numérico de respaldo. Es la parte más frágil: las partidas por abandono pueden quedar mal. Si aparece un caso que no calza, hay que verlo con el JSON de esa partida concreta.

**La descarga va en paralelo, con el orden preservado.** `DOWNLOAD_CONCURRENCY = 6`. Los resultados se escriben en `pgns[idx]`, no con `push`, para que el orden del fichero final sea el de recolección y no el de llegada. Un perfil de ~1954 partidas pasó de 15-20 minutos a 3-5.

**Hay tres topes de seguridad** en la fase de scroll: `maxIterations = 700` (a ~8 partidas nuevas por vuelta, llegar a ~2000 pide unas 250 vueltas), `requiredStableRounds = 8` vueltas seguidas sin ids nuevos para dar por terminado, y `SAFETY_CAP = 3000` partidas. Entre vueltas se espera 900 ms. El `SAFETY_CAP` estuvo en 400 y cortaba perfiles reales antes de terminar: si se vuelve a tocar, que sea hacia arriba.

**El log está graduado.** El detalle de tarjetas (rival, apertura, fecha) solo en las primeras 15 vueltas, para poder comprobar a ojo que son partidas reales y distintas; el resumen en las primeras 30 vueltas y después cada 3. Con miles de partidas, loguear todo hacía el popup lento.

**Se puede cancelar** en cualquiera de las dos fases (`cancelRequested`), y lo que se lleve recolectado se informa.

## Invariantes

- El orden del PGN final es el de recolección. No cambiar `pgns[idx]` por `push`.
- Los ids se acumulan, nunca se reemplazan.
- Nada de peticiones fuera de `worldchess.com` y `api.worldchess.com`.
- Sin telemetría, sin servidores propios, sin dependencias externas ni código remoto: Manifest V3 lo prohíbe y además no hace falta.
- Si se sube `DOWNLOAD_CONCURRENCY`, vigilar los 429 en el log. Ante 429, bajar a 3-4 antes que meter reintentos.

## Estructura

```
src/                 la extensión tal cual se carga en Chrome
  manifest.json      MV3. Permisos: activeTab, scripting, downloads
                     Hosts: worldchess.com, api.worldchess.com
  popup.html         interfaz: botón, barra de progreso, área de log
  popup.js           orquesta, muestra progreso y ETA, dispara la descarga
  content.js         scroll, recolección de ids, API y armado del PGN
scripts/
  validar.mjs        validación del manifest y sintaxis; lo mismo que corre CI
  empaquetar.sh      genera dist/worldchess-exporter-vX.Y.Z.zip
.github/workflows/
  validacion.yml     en cada push y PR
  release.yml        al empujar una etiqueta vX.Y.Z: crea la release con el zip
```

No hay paso de compilación ni `node_modules`. JavaScript plano que el navegador carga tal cual.

## Comprobar un cambio

```bash
node scripts/validar.mjs      # manifest, ficheros referenciados, sintaxis, CHANGELOG
bash scripts/empaquetar.sh    # el zip que se instala
```

No hay pruebas automáticas de verdad, y no las habrá fácilmente: lo que importa depende del DOM y de la API de un sitio con sesión y detección de bots. Así que **todo cambio se prueba a mano** en un perfil real y se pide al usuario el log del popup. Al pedirlo, pedir siempre: en qué número se estanca, cuántas vueltas alcanzó, y si el `scrollTop` avanzaba.

## Al cambiar algo

1. **Subir la versión en `src/manifest.json`** en cada entrega. Es un pedido explícito del usuario: cada versión nueva lleva número nuevo, para no perderse entre recargas de la extensión.
2. Anotarlo en `CHANGELOG.md` bajo ese número, diciendo **qué fallo arregla**, no solo qué cambió.
3. `node scripts/validar.mjs` antes de dar nada por bueno.
4. Si el cambio toca el scroll, la API o el armado del PGN, actualizar la sección de decisiones de este fichero.

Las versiones son `MAJOR.MINOR.PATCH`: `PATCH` para arreglos, `MINOR` para comportamiento nuevo, `MAJOR` si cambia cómo se usa.

## Convenciones

- Identificadores, comentarios, interfaz y mensajes de commit **en español**.
- Los comentarios del código explican **por qué**, no qué. Si algo está así por un fallo, el fallo va en el comentario.
- Commits en imperativo y concretos: `arregla el conteo de ids con la lista virtualizada`, no `fix bug`.
- Rama `main` protegida en lo posible: los cambios entran por PR. El `CHANGELOG` se actualiza en el mismo PR que el cambio.
- El `README.md` es para quien llega al repo; este fichero es para quien lo modifica. No duplicar uno en el otro.

## Contexto del usuario

Perfil de WorldChess: `492644` (~1954 partidas, mayoría bullet de 1 minuto). El PGN exportado se usa para preparación de aperturas y análisis de rivales, así que importa que no falten partidas y que los resultados sean correctos: una partida perdida en la exportación es un hueco en el análisis.

Hay un segundo plugin, para Chessable, en `iocco/chessable-chrome-exporter`, y la herramienta de preparación en `iocco/chess-prep-tool` (que consume los PGN que exporta esto). Ninguno de los dos tiene relación con el código de este repo.
