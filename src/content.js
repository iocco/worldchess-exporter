// content.js — corre en la página de worldchess.com
//
// Estrategia (confirmada con datos reales del sitio):
//   1) Recolectar los IDs de partida desde los links /game/{id} del perfil.
//   2) Por cada ID, pegarle a la API real:
//        GET https://api.worldchess.com/api/online/gaming/{board_id}/
//      Esto devuelve un JSON con white_player, black_player, moves[], etc.
//   3) Si el ID de la URL no es directamente el board_id (404 / error),
//      se hace fallback: cargar el HTML de la página de la partida y buscar
//      un "board_id" embebido en el JSON inline, y reintentar la API con ese ID.
//   4) Con los datos, se arma un PGN estándar a mano (headers + movetext).

(function () {
  const API_BASE = 'https://api.worldchess.com/api/online/gaming/';
  let cancelRequested = false;

  if (window.__wcExporterInjected) {
    // ya inyectado, no duplicar listeners
  } else {
    window.__wcExporterInjected = true;
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg.type === 'WC_START_EXPORT') {
        cancelRequested = false;
        runExport().catch((e) => {
          chrome.runtime.sendMessage({ type: 'WC_ERROR', text: e.message || String(e) });
        });
      } else if (msg.type === 'WC_CANCEL_EXPORT') {
        cancelRequested = true;
        log('Cancelación solicitada por el usuario...');
      }
    });
  }

  function log(text) {
    console.log('[WC PGN Exporter]', text);
    chrome.runtime.sendMessage({ type: 'WC_LOG', text });
  }

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  // ---------- 1) Recolectar IDs de partida (acotado al contenedor real) ----------

  function getCommonAncestor(a, b) {
    const parentsA = [];
    let node = a;
    while (node) {
      parentsA.push(node);
      node = node.parentElement;
    }
    node = b;
    while (node) {
      if (parentsA.includes(node)) return node;
      node = node.parentElement;
    }
    return document.body;
  }

  // Encuentra el contenedor más específico que envuelve las tarjetas de
  // partidas, para no scrollear/leer accidentalmente otros widgets de la
  // página (ej: carruseles de "partidas recomendadas" de otros usuarios,
  // que también tienen links /game/{id} y generan un feed infinito).
  function findGamesListContainer() {
    const anchors = Array.from(document.querySelectorAll('a[href*="/game/"]'));
    if (anchors.length < 2) return document.body;

    const sample = anchors.slice(0, Math.min(anchors.length, 12));
    let common = sample[0];
    for (let i = 1; i < sample.length; i++) {
      common = getCommonAncestor(common, sample[i]);
    }
    return common || document.body;
  }

  function getCandidateGameIds(scope) {
    const root = scope || document;
    const anchors = Array.from(root.querySelectorAll('a[href*="/game/"]'));
    const ids = anchors
      .map((a) => {
        const m = a.href.match(/\/game\/([a-f0-9-]{8,})/i);
        return m ? m[1] : null;
      })
      .filter(Boolean);
    return [...new Set(ids)];
  }

  // Muchos sitios con "scroll infinito" no scrollean la ventana (window),
  // sino un <div> interno con overflow-y: auto/scroll. Si solo hacemos
  // window.scrollTo, ese contenedor nunca se mueve y deja de cargar
  // partidas nuevas después del primer batch. Por eso buscamos el
  // contenedor real que scrollea el listado.
  // Busca el/los contenedor(es) scrolleables relevantes: primero se fija si
  // el propio contenedor de la lista (o alguno de sus ancestros directos)
  // tiene overflow-y scroll/auto; si no, cae de vuelta a la ventana. Nunca
  // scrollea widgets hermanos/no relacionados de la página.
  function getScrollableContainers(listContainer) {
    const result = [];
    let node = listContainer;
    while (node && node !== document.body) {
      const style = getComputedStyle(node);
      const canScroll = style.overflowY === 'auto' || style.overflowY === 'scroll';
      if (canScroll && node.scrollHeight > node.clientHeight + 50) {
        result.push(node);
      }
      node = node.parentElement;
    }
    // Siempre incluimos la ventana como candidato adicional (muchos sitios
    // scrollean la página normal aunque la lista esté en un <div> interno).
    result.push(document.scrollingElement || document.documentElement);
    return result;
  }

  function clickLoadMoreIfPresent(scope) {
    const root = scope || document;
    const btn = Array.from(root.querySelectorAll('button, a, [role="button"]')).find((el) => {
      const t = (el.textContent || '').trim().toLowerCase();
      return (
        t.includes('load more') ||
        t.includes('ver más') ||
        t.includes('ver mas') ||
        t.includes('cargar más') ||
        t.includes('cargar mas') ||
        t.includes('show more')
      );
    });
    if (btn) {
      btn.click();
      return true;
    }
    return false;
  }

  function detectStatedTotal(listContainer) {
    // Intenta encontrar un número tipo "94 partidas" / "94 games" cerca del
    // listado, como referencia informativa (no se usa para cortar el scroll
    // automáticamente porque no es 100% confiable, pero se loguea para que
    // el usuario pueda comparar contra lo que va detectando).
    let node = listContainer ? listContainer.parentElement : null;
    for (let i = 0; i < 6 && node; i++) {
      const text = (node.textContent || '').slice(0, 4000);
      const m = text.match(/(\d{1,4})\s*(games|partidas)/i);
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > 0 && n < 100000) return n;
      }
      node = node.parentElement;
    }
    return null;
  }

  function describeGameCard(listContainer, id) {
    const anchor = listContainer.querySelector(`a[href*="${id}"]`);
    if (!anchor) return '(sin tarjeta visible en DOM)';
    let card = anchor;
    for (let k = 0; k < 3 && card.parentElement; k++) card = card.parentElement;
    const text = (card.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 90);
    return text || '(tarjeta sin texto)';
  }

  async function autoScrollAndCollect() {
    // La lista de partidas parece estar virtualizada: el sitio solo mantiene
    // en el DOM las tarjetas visibles y va desmontando las que quedan fuera
    // de pantalla. Por eso NO podemos confiar en "cuántos IDs hay ahora mismo
    // en el DOM" — hay que ACUMULAR (unión) todo lo visto a lo largo del scroll,
    // y solo parar cuando dejan de aparecer IDs nuevos.
    //
    // Todo esto se hace acotado al contenedor real del listado de partidas
    // (no toda la página), para no disparar carruseles/widgets de "partidas
    // recomendadas" ajenos al perfil.
    const listContainer = findGamesListContainer();
    log(`Contenedor de la lista detectado: <${listContainer.tagName.toLowerCase()} class="${(listContainer.className || '').toString().slice(0, 60)}">`);

    const statedTotal = detectStatedTotal(listContainer);
    if (statedTotal) {
      log(`Total declarado en la página (referencial): ${statedTotal} partidas.`);
    } else {
      log('No se encontró un total declarado en el texto cercano a la lista.');
    }

    const idsSet = new Set(getCandidateGameIds(listContainer));
    let stableRounds = 0;
    const maxIterations = 700; // con perfiles de ~2000 partidas, a ~8 nuevas por intento, hacen falta ~250+ intentos
    const requiredStableRounds = 8;
    const SAFETY_CAP = 3000; // límite de seguridad amplio; el perfil puede tener cientos/miles de partidas reales
    const startTime = Date.now();

    for (let i = 0; i < maxIterations && stableRounds < requiredStableRounds; i++) {
      if (cancelRequested) {
        log(`Scroll cancelado por el usuario en el intento ${i + 1}. Total detectado hasta el momento: ${idsSet.size}.`);
        break;
      }

      const containers = getScrollableContainers(listContainer);
      const primary = containers[0];

      for (const c of containers) {
        try {
          if (c === document.documentElement || c === document.scrollingElement) {
            window.scrollTo(0, document.body.scrollHeight);
          } else {
            c.scrollTop = c.scrollHeight;
          }
        } catch (e) {
          // ignorar contenedor problemático
        }
      }

      window.dispatchEvent(new Event('scroll'));
      clickLoadMoreIfPresent(listContainer.parentElement || document);

      await sleep(900);

      const currentIds = getCandidateGameIds(listContainer);
      const newlyAdded = [];
      for (const id of currentIds) {
        if (!idsSet.has(id)) {
          idsSet.add(id);
          newlyAdded.push(id);
        }
      }

      const scrollInfo =
        primary === document.documentElement || primary === document.scrollingElement
          ? `window: scrollY=${window.scrollY}, docHeight=${document.body.scrollHeight}`
          : `contenedor: scrollTop=${primary.scrollTop}, scrollHeight=${primary.scrollHeight}, clientHeight=${primary.clientHeight}`;

      const elapsedSec = ((Date.now() - startTime) / 1000).toFixed(1);
      const shouldLogSummary = i < 30 || i % 3 === 0;
      if (shouldLogSummary) {
        log(
          `[${elapsedSec}s] Intento ${i + 1}: +${newlyAdded.length} nuevas (total acumulado: ${idsSet.size}, ` +
            `en DOM ahora mismo: ${currentIds.length}). ${scrollInfo}`
        );
      }

      // Solo mostramos el detalle de tarjetas en las primeras vueltas (para
      // verificar que son datos reales) — con miles de partidas, loguear el
      // detalle de todas haría el log gigante y lento de renderizar.
      if (i < 15) {
        for (const id of newlyAdded.slice(0, 2)) {
          log(`   · ${id.slice(0, 8)}...  →  "${describeGameCard(listContainer, id)}"`);
        }
      }

      if (idsSet.size >= SAFETY_CAP) {
        log(`Se alcanzó el límite de seguridad (${SAFETY_CAP} partidas). Deteniendo el scroll por precaución.`);
        break;
      }

      if (newlyAdded.length === 0) {
        stableRounds++;
        log(`   (sin partidas nuevas — ${stableRounds}/${requiredStableRounds} rondas estables)`);
      } else {
        stableRounds = 0;
      }
    }

    const ids = Array.from(idsSet);
    log(`Scroll terminado. Total de partidas detectadas: ${ids.length}.`);
    return { ids, wasCancelled: cancelRequested };
  }

  // ---------- 2) Llamar a la API ----------

  async function fetchGameData(boardId) {
    const res = await fetch(`${API_BASE}${boardId}/`, {
      credentials: 'include',
      headers: { accept: 'application/json' }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  // Fallback: si el ID de la URL no sirve directo, buscar el board_id real
  // dentro del HTML de la página de la partida.
  async function resolveBoardIdFromPage(urlId) {
    const pageUrl = `https://worldchess.com/game/${urlId}`;
    const res = await fetch(pageUrl, { credentials: 'same-origin' });
    if (!res.ok) throw new Error(`No se pudo cargar la página de la partida (HTTP ${res.status})`);
    const html = await res.text();

    const m = html.match(/"board_id"\s*:\s*"([a-f0-9-]{8,})"/i);
    if (m) return m[1];

    // fallback más agresivo: cualquier UUID que aparezca cerca de "board"
    const m2 = html.match(/board[_-]?id["']?\s*[:=]\s*["']([a-f0-9-]{8,})["']/i);
    if (m2) return m2[1];

    return null;
  }

  async function getGameData(urlId) {
    try {
      return await fetchGameData(urlId);
    } catch (e) {
      log(`ID directo falló para ${urlId} (${e.message}), buscando board_id real...`);
      const realId = await resolveBoardIdFromPage(urlId);
      if (!realId) throw new Error('No se encontró board_id ni por API directa ni por la página.');
      if (realId === urlId) throw new Error('board_id igual al de la URL, pero la API igual falló.');
      return await fetchGameData(realId);
    }
  }

  // ---------- 3) Armar el PGN ----------

  function formatDate(isoStr) {
    if (!isoStr) return '????.??.??';
    const d = new Date(isoStr);
    if (isNaN(d)) return '????.??.??';
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getUTCFullYear()}.${pad(d.getUTCMonth() + 1)}.${pad(d.getUTCDate())}`;
  }

  function hhmmssToSeconds(str) {
    if (!str) return 0;
    const [h, m, s] = str.split(':').map(Number);
    return (h || 0) * 3600 + (m || 0) * 60 + (s || 0);
  }

  function determineResult(data) {
    const reason = (data.game_end_reason || '').toUpperCase();
    const whiteFlagged = data.white_ms_left <= 0;
    const blackFlagged = data.black_ms_left <= 0;

    if (reason.includes('TIME')) {
      if (whiteFlagged) return '0-1';
      if (blackFlagged) return '1-0';
    }
    if (reason.includes('CHECKMATE') && Array.isArray(data.moves) && data.moves.length) {
      const last = data.moves[data.moves.length - 1];
      return last.is_white_move ? '1-0' : '0-1';
    }
    if (
      reason.includes('DRAW') ||
      reason.includes('STALEMATE') ||
      reason.includes('REPETITION') ||
      reason.includes('FIFTY') ||
      reason.includes('AGREEMENT')
    ) {
      return '1/2-1/2';
    }

    // Mapeo best-effort del código numérico "result" (confirmado parcialmente:
    // 3 = 0-1 en una partida ganada por tiempo). Ajustar si se detectan otros casos.
    const map = { 1: '1-0', 2: '1/2-1/2', 3: '0-1' };
    if (map[data.result]) return map[data.result];

    return '*';
  }

  function buildPgn(data) {
    const white = (data.white_player && data.white_player.full_name) || '?';
    const black = (data.black_player && data.black_player.full_name) || '?';
    const whiteElo = data.white_player && data.white_player.rating != null ? data.white_player.rating : '?';
    const blackElo = data.black_player && data.black_player.rating != null ? data.black_player.rating : '?';
    const result = determineResult(data);
    const eventName = (data.time_control && data.time_control.name) || 'WorldChess Online';

    const baseSeconds = hhmmssToSeconds(data.time_control && data.time_control.start_time);
    const incSeconds = hhmmssToSeconds(data.time_control && data.time_control.increment);
    const timeControlTag = baseSeconds ? `${baseSeconds}+${incSeconds}` : '-';

    const headers = [
      ['Event', eventName],
      ['Site', 'worldchess.com'],
      ['Date', formatDate(data.created)],
      ['Round', '-'],
      ['White', white],
      ['Black', black],
      ['Result', result],
      ['WhiteElo', whiteElo],
      ['BlackElo', blackElo],
      ['TimeControl', timeControlTag],
      ['Termination', data.game_end_reason || '?']
    ];

    const tagLines = headers.map(([k, v]) => `[${k} "${v}"]`).join('\n');

    let moveText = '';
    let fullMoveNum = 1;
    const moves = Array.isArray(data.moves) ? data.moves : [];

    for (const mv of moves) {
      if (mv.is_white_move) {
        moveText += `${fullMoveNum}. ${mv.san} `;
      } else {
        moveText += `${mv.san} `;
        fullMoveNum++;
      }
    }
    moveText += result;

    return `${tagLines}\n\n${moveText.trim()}\n`;
  }

  // ---------- 4) Orquestación ----------

  const DOWNLOAD_CONCURRENCY = 6; // partidas descargándose en paralelo

  async function downloadAllGames(ids) {
    const pgns = new Array(ids.length).fill(null);
    let nextIndex = 0;
    let completed = 0;
    let cancelledMidway = false;

    async function worker() {
      while (true) {
        if (cancelRequested) {
          cancelledMidway = true;
          return;
        }
        const idx = nextIndex++;
        if (idx >= ids.length) return;

        const id = ids[idx];
        try {
          const data = await getGameData(id);
          pgns[idx] = buildPgn(data).trim();
        } catch (e) {
          log(`Error en partida ${id}: ${e.message || e}`);
        }
        completed++;
        chrome.runtime.sendMessage({ type: 'WC_PROGRESS', current: completed, total: ids.length });
      }
    }

    const workers = Array.from({ length: DOWNLOAD_CONCURRENCY }, () => worker());
    await Promise.all(workers);

    const successPgns = pgns.filter(Boolean);
    return { successPgns, completed, cancelledMidway };
  }

  async function runExport() {
    log('Buscando partidas en la página (con scroll automático)...');
    const { ids, wasCancelled } = await autoScrollAndCollect();

    if (wasCancelled) {
      chrome.runtime.sendMessage({ type: 'WC_CANCELLED', foundSoFar: ids.length, phase: 'scroll' });
      return;
    }

    if (!ids.length) {
      chrome.runtime.sendMessage({ type: 'WC_NO_GAMES' });
      return;
    }

    log(`Se encontraron ${ids.length} partidas. Descargando con ${DOWNLOAD_CONCURRENCY} en paralelo...`);
    chrome.runtime.sendMessage({ type: 'WC_FOUND_GAMES', total: ids.length });

    const { successPgns, completed, cancelledMidway } = await downloadAllGames(ids);

    if (cancelledMidway) {
      log(`Descarga cancelada por el usuario (${completed} de ${ids.length} procesadas).`);
      chrome.runtime.sendMessage({
        type: 'WC_CANCELLED',
        foundSoFar: ids.length,
        exportedSoFar: successPgns.length,
        phase: 'export'
      });
      return;
    }

    if (!successPgns.length) {
      chrome.runtime.sendMessage({
        type: 'WC_ERROR',
        text: 'No se pudo exportar ninguna partida. Revisa la consola (F12) para el detalle de los errores.'
      });
      return;
    }

    const finalPgn = successPgns.join('\n\n');
    chrome.runtime.sendMessage({
      type: 'WC_DONE',
      pgn: finalPgn,
      total: ids.length,
      successCount: successPgns.length
    });
  }
})();
