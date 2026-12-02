# WorldChess PGN Exporter

Extensión de Chrome que exporta a un único fichero `.pgn` todas las partidas de un perfil de [worldchess.com](https://worldchess.com).

Se abre el perfil, se pulsa un botón y al final del proceso el navegador descarga un `.pgn` con todo, listo para abrir en ChessBase, Lichess, SCID o lo que uses para analizar.

## Instalación

No está en la Chrome Web Store: se instala descomprimida.

1. Descarga el zip de la [última release](../../releases/latest) y descomprímelo (o clona el repo).
2. Abre `chrome://extensions`.
3. Activa **Modo de desarrollador**, arriba a la derecha.
4. Pulsa **Cargar descomprimida** y elige la carpeta **`src`**.

Para actualizar: descarga la versión nueva y pulsa el botón de recargar en la tarjeta de la extensión.

## Uso

1. Entra a tu perfil de partidas, por ejemplo `https://worldchess.com/profile/492644/games`, con la sesión iniciada.
2. Abre el popup de la extensión y pulsa **Exportar partidas a PGN**.
3. Déjalo correr. Son dos fases y el popup va informando de las dos:
   - **Recolección**: hace scroll por el listado hasta juntar todas las partidas. Con un perfil de ~2000 partidas son varios minutos.
   - **Descarga**: pide cada partida y arma el PGN, con seis descargas en paralelo y una estimación de tiempo restante.
4. Al terminar se descarga el `.pgn`.

Se puede cancelar a media marcha; el popup dice cuántas partidas llevaba.

**No cierres la pestaña del perfil** mientras corre. El popup sí se puede cerrar, pero entonces dejas de ver el progreso.

### Si no salen todas las partidas

El listado de WorldChess está virtualizado y es sensible a la velocidad de la red. Si el total que exporta se queda corto:

1. Abre el log del popup y fíjate **en qué número se estanca** y cuántas vueltas de scroll alcanzó.
2. Mira si el `scrollTop` seguía avanzando o se quedó clavado.
3. Abre un issue con el log pegado.

Si aparecen errores `429` en el log, el sitio está limitando las peticiones: hay que bajar la concurrencia.

## Qué exporta

Un PGN por partida, concatenados en el orden en que se encontraron (del más reciente hacia atrás, como los muestra el perfil). Las jugadas salen de la API de WorldChess en SAN; el resultado se deduce del motivo de fin de partida y del tiempo restante de cada jugador.

## Desarrollo

JavaScript plano, Manifest V3, sin dependencias ni paso de compilación.

```bash
node scripts/validar.mjs      # manifest, ficheros referenciados y sintaxis
bash scripts/empaquetar.sh    # genera dist/worldchess-exporter-vX.Y.Z.zip
```

Para publicar una versión: sube el número en `src/manifest.json`, anótala en `CHANGELOG.md`, y empuja la etiqueta.

```bash
git tag v1.6.1 && git push origin v1.6.1
```

La acción de release genera el zip y lo cuelga de la release automáticamente.

Si trabajas el repo con Claude Code, [`CLAUDE.md`](CLAUDE.md) tiene la arquitectura, las decisiones de diseño con su porqué y las reglas del repo.

## Aviso

Herramienta personal para exportar **tus propias** partidas usando tu propia sesión del navegador. No tiene relación con WorldChess ni está respaldada por ellos. Hace las peticiones a un ritmo moderado y en paralelo limitado, pero úsala con cabeza: no está pensada para raspar perfiles de terceros en volumen.

## Licencia

MIT. Ver [LICENSE](LICENSE).
