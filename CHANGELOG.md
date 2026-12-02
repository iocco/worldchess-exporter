# Historial de cambios

Las versiones de la 1.0.0 a la 1.6.0 se desarrollaron antes de pasar el proyecto a este repo; lo anotado aquí viene de ese historial, y el número exacto de alguna de las primeras puede no cuadrar. Desde la 1.6.0 en adelante se anota aquí en el mismo cambio.

## 1.6.0

Ajustes para el volumen real de un perfil grande (~1954 partidas).

- El tope de vueltas de scroll sube de 250 a 700. A unas 8 partidas nuevas por vuelta, llegar a 2000 pide más de 250 vueltas, y el tope anterior cortaba justo antes de terminar.
- La descarga pasa a **6 partidas en paralelo** en vez de una por una con pausa: de unos 15-20 minutos a 3-5.
- El orden del PGN final se mantiene por el de recolección, escribiendo en `pgns[idx]` en vez de con `push`, porque las descargas ya no llegan en orden.
- Log más liviano: el detalle de tarjetas solo en las primeras 15 vueltas, y el resumen cada 3 vueltas pasadas las 30 primeras. Con miles de líneas el popup se volvía lento.

## 1.5.0

- El tope de seguridad sube de 400 a 3000 partidas. El de 400 era un número inventado y estaba cortando perfiles reales antes de acabar.
- Estimación de tiempo restante durante la descarga, para que no parezca colgado.

## 1.4.0

- Log por cada vuelta de scroll, con cuántas partidas nuevas trajo, el total acumulado, cuántas hay en el DOM en ese instante y el `scrollTop`/`scrollHeight` del contenedor. Sin esto no había manera de distinguir "se quedó pegado" de "sigue avanzando lento".
- Muestra el texto de hasta dos tarjetas nuevas por vuelta (rival, apertura, fecha), para comprobar a ojo que son partidas reales y distintas.
- El área de log del popup se agranda para aguantar el volumen.

## 1.0.0 – 1.3.0

- Primera versión: popup con un botón, scroll de la ventana y búsqueda de PGN en el HTML de cada partida.
- Se cambia el HTML por la **API** (`api.worldchess.com/api/online/gaming/{board_id}/`): el PGN se arma desde `moves[].san` y el resultado se infiere de `game_end_reason` y de los `ms_left`. Se añade plan B para el `board_id`: si el id del enlace no sirve, se busca el real en el HTML de la partida.
- El scroll pasa de la ventana al **contenedor propio del listado**, que es el que dispara la carga del siguiente lote, y se acota al listado del perfil para no arrastrar carruseles ajenos.
- **Los ids se acumulan en un `Set`.** La lista está virtualizada y el DOM desmonta las tarjetas que salen de pantalla: contando el DOM en cada vuelta el total subía y bajaba (15 → 16 → 15) y se exportaban 15 partidas de cientos.
- Botón de cancelar, que informa de lo recolectado hasta ese momento.
