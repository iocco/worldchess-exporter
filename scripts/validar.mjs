#!/usr/bin/env node
/* Validación del repo. Lo mismo que corre CI en cada push.
 *
 * No hay pruebas automáticas de comportamiento: lo que importa depende del DOM
 * y de la API de un sitio con sesión. Lo que sí se puede comprobar en frío es
 * que la extensión esté bien formada, que no falte ningún fichero al que el
 * manifest o el popup apunten, que el JavaScript parsee y que la versión esté
 * anotada en el CHANGELOG. Eso es lo que hace esto. */

import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(raiz, 'src');
const problemas = [];
const avisos = [];
const fallo = m => problemas.push(m);
const aviso = m => avisos.push(m);

/* ---------- el manifest ---------- */

const rutaManifest = join(src, 'manifest.json');
if (!existsSync(rutaManifest)) {
  console.error('✗ No existe src/manifest.json.\n');
  console.error('  Los cuatro ficheros de la extensión (manifest.json, popup.html,');
  console.error('  popup.js y content.js) van dentro de src/. Ver el README.\n');
  process.exit(1);
}

let manifest;
try {
  manifest = JSON.parse(readFileSync(rutaManifest, 'utf8'));
} catch (e) {
  console.error('✗ src/manifest.json no es JSON válido: ' + e.message);
  process.exit(1);
}

if (manifest.manifest_version !== 3) fallo('el manifest tiene que ser version 3 (es ' + manifest.manifest_version + ')');
if (!manifest.name) fallo('al manifest le falta "name"');
if (!manifest.description) aviso('el manifest no trae "description"');

const version = manifest.version || '';
if (!/^\d+\.\d+(\.\d+)?(\.\d+)?$/.test(version)) fallo('la versión "' + version + '" no sirve para Chrome: tiene que ser numérica, tipo 1.6.0');

/* los hosts a los que de verdad habla la extensión */
const hosts = manifest.host_permissions || [];
for (const esperado of ['worldchess.com', 'api.worldchess.com']) {
  if (!hosts.some(h => h.includes(esperado))) fallo('falta el permiso de host para ' + esperado);
}
const fuera = hosts.filter(h => !/worldchess\.com/.test(h));
if (fuera.length) fallo('hay permisos de host ajenos a worldchess: ' + fuera.join(', '));

/* permisos mínimos para el flujo popup → inyección → descarga */
const permisos = manifest.permissions || [];
for (const p of ['activeTab', 'scripting', 'downloads']) {
  if (!permisos.includes(p)) aviso('el manifest no pide el permiso "' + p + '"');
}

/* MV3 no admite código remoto, y esta extensión no necesita ninguno */
const textoManifest = JSON.stringify(manifest);
if (/https?:\/\/(?!(\w+\.)*worldchess\.com)/.test(textoManifest.replace(/"(host_permissions|matches)":\s*\[[^\]]*\]/g, ''))) {
  aviso('el manifest menciona una URL externa: revisa que no se esté cargando código remoto');
}

/* ---------- ficheros referenciados ---------- */

const referencias = new Set();
const popup = manifest.action && (manifest.action.default_popup || manifest.action.popup);
if (!popup) fallo('el manifest no declara action.default_popup');
else referencias.add(popup);

for (const cs of manifest.content_scripts || []) {
  for (const f of cs.js || []) referencias.add(f);
  for (const f of cs.css || []) referencias.add(f);
}
if (manifest.background && manifest.background.service_worker) referencias.add(manifest.background.service_worker);
for (const tam of Object.values(manifest.icons || {})) referencias.add(tam);

for (const ref of referencias) {
  if (!existsSync(join(src, ref))) fallo('el manifest apunta a "' + ref + '" y ese fichero no está en src/');
}

/* los <script src> y <link href> del popup */
if (popup && existsSync(join(src, popup))) {
  const html = readFileSync(join(src, popup), 'utf8');
  const sueltos = [...html.matchAll(/<script[^>]+src=["']([^"']+)["']/gi), ...html.matchAll(/<link[^>]+href=["']([^"']+)["']/gi)]
    .map(m => m[1])
    .filter(u => !/^(https?:)?\/\//.test(u));
  for (const s of sueltos) {
    if (!existsSync(join(src, s))) fallo(popup + ' carga "' + s + '" y ese fichero no está en src/');
  }
  const remotos = [...html.matchAll(/<script[^>]+src=["'](https?:\/\/[^"']+)["']/gi)].map(m => m[1]);
  if (remotos.length) fallo('el popup carga código remoto, que Manifest V3 no permite: ' + remotos.join(', '));

  /* content.js se inyecta desde el popup, así que no aparece en el manifest:
     se comprueba que esté y que el popup lo nombre */
  const js = existsSync(join(src, 'popup.js')) ? readFileSync(join(src, 'popup.js'), 'utf8') : '';
  const inyectados = [...js.matchAll(/files\s*:\s*\[\s*["']([^"']+)["']/g)].map(m => m[1]);
  for (const f of inyectados) {
    if (!existsSync(join(src, f))) fallo('popup.js inyecta "' + f + '" y ese fichero no está en src/');
  }
  if (!inyectados.length && !(manifest.content_scripts || []).length) {
    aviso('no se ve ni un content script en el manifest ni una inyección con chrome.scripting en popup.js');
  }
}

/* ---------- sintaxis ---------- */

const jsEnSrc = existsSync(src) ? readdirSync(src).filter(f => f.endsWith('.js')) : [];
if (!jsEnSrc.length) fallo('no hay ningún .js en src/');
for (const f of jsEnSrc) {
  const codigo = readFileSync(join(src, f), 'utf8');
  try {
    // los ficheros de la extensión son scripts clásicos, no módulos
    new Function(codigo);
  } catch (e) {
    fallo(f + ' no parsea: ' + e.message);
  }
}

/* ---------- el CHANGELOG ---------- */

const rutaCambios = join(raiz, 'CHANGELOG.md');
if (!existsSync(rutaCambios)) {
  aviso('no hay CHANGELOG.md');
} else {
  const cambios = readFileSync(rutaCambios, 'utf8');
  if (version && !cambios.includes(version)) {
    fallo('la versión ' + version + ' del manifest no está anotada en CHANGELOG.md');
  }
}

/* ---------- resultado ---------- */

for (const a of avisos) console.log('· aviso: ' + a);
if (problemas.length) {
  console.error('\n✗ ' + problemas.length + (problemas.length === 1 ? ' problema' : ' problemas') + ':');
  for (const p of problemas) console.error('   · ' + p);
  console.error('');
  process.exit(1);
}
console.log('✓ ' + (manifest.name || 'extensión') + ' v' + version + ' · ' + jsEnSrc.length +
  ' ficheros js, ' + referencias.size + ' referencias comprobadas' +
  (avisos.length ? ' · ' + avisos.length + ' aviso(s)' : ''));
