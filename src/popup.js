const startBtn = document.getElementById('startBtn');
const cancelBtn = document.getElementById('cancelBtn');
const statusEl = document.getElementById('status');
const barWrap = document.getElementById('barWrap');
const bar = document.getElementById('bar');
const logEl = document.getElementById('log');

function setStatus(text) {
  statusEl.textContent = text;
}

function addLog(text) {
  logEl.classList.add('show');
  logEl.textContent += text + '\n';
  logEl.scrollTop = logEl.scrollHeight;
}

function setProgress(current, total) {
  barWrap.classList.add('show');
  const pct = total > 0 ? Math.round((current / total) * 100) : 0;
  bar.style.width = pct + '%';
}

// El id del perfil propio lo escribe setup.sh en config.js. Sin eso la
// extensión no exporta nada: evita que, por descuido, se raspe el perfil de
// otra persona que esté abierto en la pestaña.
const PROFILE_ID = String((typeof window !== 'undefined' && window.WC_PROFILE_ID) || '').trim();

function profileIdFromUrl(url) {
  const m = (url || '').match(/worldchess\.com\/profile\/(\d+)/);
  return m ? m[1] : null;
}

function pgnFilenameBase() {
  return PROFILE_ID ? `worldchess_${PROFILE_ID}` : 'worldchess_partidas';
}

if (!PROFILE_ID) {
  setStatus(
    'Falta configurar tu id de perfil.\n' +
      'Descomprime el zip, corre ./setup.sh TU_ID y recarga la extensión en chrome://extensions.'
  );
  startBtn.disabled = true;
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

function downloadPgn(pgnText, filenameBase) {
  const dataUrl = 'data:text/plain;charset=utf-8,' + encodeURIComponent(pgnText);
  chrome.downloads.download({
    url: dataUrl,
    filename: `${filenameBase}.pgn`,
    saveAs: true
  });
}

startBtn.addEventListener('click', async () => {
  logEl.textContent = '';
  logEl.classList.remove('show');
  barWrap.classList.remove('show');
  bar.style.width = '0%';
  exportStartTime = null;

  if (!PROFILE_ID) return;

  const tab = await getActiveTab();
  const openId = profileIdFromUrl(tab && tab.url);

  if (!openId) {
    setStatus(
      `Abre primero tu perfil de worldchess.com (worldchess.com/profile/${PROFILE_ID}/games) y vuelve a intentar.`
    );
    return;
  }

  if (openId !== PROFILE_ID) {
    setStatus(
      `Esta extensión está configurada para el perfil ${PROFILE_ID}, pero la pestaña abierta es el perfil ${openId}.\n` +
        'Solo exporta tu propio perfil. Si cambiaste de cuenta, corre ./setup.sh con el id nuevo.'
    );
    return;
  }

  startBtn.disabled = true;
  startBtn.style.display = 'none';
  cancelBtn.style.display = 'block';
  setStatus('Inyectando script y buscando partidas...');

  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['content.js']
    });
  } catch (e) {
    setStatus('No se pudo inyectar el script en la pestaña: ' + e.message);
    startBtn.disabled = false;
    startBtn.style.display = 'block';
    cancelBtn.style.display = 'none';
    return;
  }

  chrome.tabs.sendMessage(tab.id, { type: 'WC_START_EXPORT' });
});

cancelBtn.addEventListener('click', async () => {
  const tab = await getActiveTab();
  if (!tab) return;
  cancelBtn.disabled = true;
  setStatus('Cancelando... (puede tardar unos segundos en detenerse)');
  chrome.tabs.sendMessage(tab.id, { type: 'WC_CANCEL_EXPORT' });
});

function resetButtons() {
  startBtn.disabled = false;
  startBtn.style.display = 'block';
  cancelBtn.disabled = false;
  cancelBtn.style.display = 'none';
}

let exportStartTime = null;

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === 'WC_PROGRESS') {
    if (!exportStartTime) exportStartTime = Date.now();
    const elapsedSec = (Date.now() - exportStartTime) / 1000;
    const avgPerItem = elapsedSec / msg.current;
    const remainingSec = Math.max(0, Math.round(avgPerItem * (msg.total - msg.current)));
    const mins = Math.floor(remainingSec / 60);
    const secs = remainingSec % 60;
    const eta = msg.current > 3 ? ` (~${mins}m ${secs}s restantes)` : '';
    setStatus(`Procesando partida ${msg.current} de ${msg.total}...${eta}`);
    setProgress(msg.current, msg.total);
  } else if (msg.type === 'WC_LOG') {
    addLog(msg.text);
  } else if (msg.type === 'WC_FOUND_GAMES') {
    setStatus(`Se encontraron ${msg.total} partidas. Descargando cada una...`);
  } else if (msg.type === 'WC_DONE') {
    setStatus(`¡Listo! ${msg.successCount} de ${msg.total} partidas exportadas. Descargando archivo...`);
    setProgress(msg.total, msg.total);
    downloadPgn(msg.pgn, pgnFilenameBase());
    resetButtons();
  } else if (msg.type === 'WC_ERROR') {
    setStatus('Error: ' + msg.text);
    resetButtons();
  } else if (msg.type === 'WC_NO_GAMES') {
    setStatus('No se encontraron partidas en esta página. Puede que el sitio use una estructura distinta a la esperada; revisa la consola (F12) para más detalles.');
    resetButtons();
  } else if (msg.type === 'WC_CANCELLED') {
    if (msg.phase === 'scroll') {
      setStatus(`Cancelado durante la búsqueda. Se habían detectado ${msg.foundSoFar} partidas hasta el momento (revisa el log abajo). Nada se descargó.`);
    } else {
      setStatus(`Cancelado durante la descarga. Se habían exportado ${msg.exportedSoFar} de ${msg.foundSoFar} partidas encontradas. Nada se descargó.`);
    }
    resetButtons();
  }
});
