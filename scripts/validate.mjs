#!/usr/bin/env node
/* Repository checks. This is what CI runs on every push.
 *
 * There are no automated behaviour tests and there won't be easily: what
 * matters depends on the DOM and the API of a site that needs a session. What
 * CAN be checked cold is that the extension is well formed, that nothing the
 * manifest or the popup points at is missing, that the JavaScript parses, that
 * no personal profile id got committed, and that the version is written down in
 * the changelog. That is what this does. */

import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'src');
const problems = [];
const warnings = [];
const fail = m => problems.push(m);
const warn = m => warnings.push(m);

/* ---------- the manifest ---------- */

const manifestPath = join(src, 'manifest.json');
if (!existsSync(manifestPath)) {
  console.error('x src/manifest.json is missing.\n');
  console.error('  The extension files (manifest.json, popup.html, popup.js,');
  console.error('  config.js, content.js) live in src/. See the README.\n');
  process.exit(1);
}

let manifest;
try {
  manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
} catch (e) {
  console.error('x src/manifest.json is not valid JSON: ' + e.message);
  process.exit(1);
}

if (manifest.manifest_version !== 3) fail('the manifest must be version 3 (it is ' + manifest.manifest_version + ')');
if (!manifest.name) fail('the manifest has no "name"');
if (!manifest.description) warn('the manifest has no "description"');

const version = manifest.version || '';
if (!/^\d+\.\d+(\.\d+)?(\.\d+)?$/.test(version)) {
  fail('version "' + version + '" is not usable by Chrome: it must be numeric, like 1.6.0');
}

/* the hosts the extension actually talks to */
const hosts = manifest.host_permissions || [];
for (const expected of ['worldchess.com', 'api.worldchess.com']) {
  if (!hosts.some(h => h.includes(expected))) fail('the host permission for ' + expected + ' is missing');
}
const foreign = hosts.filter(h => !/worldchess\.com/.test(h));
if (foreign.length) fail('host permissions outside worldchess: ' + foreign.join(', '));

/* the least it needs for popup -> injection -> download */
const permissions = manifest.permissions || [];
for (const p of ['activeTab', 'scripting', 'downloads']) {
  if (!permissions.includes(p)) warn('the manifest does not request the "' + p + '" permission');
}

/* ---------- referenced files ---------- */

const referenced = new Set();
const popup = manifest.action && (manifest.action.default_popup || manifest.action.popup);
if (!popup) fail('the manifest declares no action.default_popup');
else referenced.add(popup);

for (const cs of manifest.content_scripts || []) {
  for (const f of cs.js || []) referenced.add(f);
  for (const f of cs.css || []) referenced.add(f);
}
if (manifest.background && manifest.background.service_worker) referenced.add(manifest.background.service_worker);
for (const size of Object.values(manifest.icons || {})) referenced.add(size);

for (const ref of referenced) {
  if (!existsSync(join(src, ref))) fail('the manifest points at "' + ref + '" and that file is not in src/');
}

/* the popup's own <script src> and <link href> */
if (popup && existsSync(join(src, popup))) {
  const html = readFileSync(join(src, popup), 'utf8');
  const local = [...html.matchAll(/<script[^>]+src=["']([^"']+)["']/gi), ...html.matchAll(/<link[^>]+href=["']([^"']+)["']/gi)]
    .map(m => m[1])
    .filter(u => !/^(https?:)?\/\//.test(u));
  for (const s of local) {
    if (!existsSync(join(src, s))) fail(popup + ' loads "' + s + '" and that file is not in src/');
  }
  const remote = [...html.matchAll(/<script[^>]+src=["'](https?:\/\/[^"']+)["']/gi)].map(m => m[1]);
  if (remote.length) fail('the popup loads remote code, which Manifest V3 forbids: ' + remote.join(', '));

  /* content.js is injected from the popup, so it never shows up in the
     manifest: check that whatever is injected exists */
  const js = existsSync(join(src, 'popup.js')) ? readFileSync(join(src, 'popup.js'), 'utf8') : '';
  const injected = [...js.matchAll(/files\s*:\s*\[\s*["']([^"']+)["']/g)].map(m => m[1]);
  for (const f of injected) {
    if (!existsSync(join(src, f))) fail('popup.js injects "' + f + '" and that file is not in src/');
  }
  if (!injected.length && !(manifest.content_scripts || []).length) {
    warn('no content script in the manifest and no chrome.scripting injection in popup.js');
  }
}

/* ---------- the profile id must not be committed ---------- */

/* config.js carries the profile id of whoever installs the extension, written
   by setup.sh. A value committed here would publish somebody's profile id and
   would also override the id on every machine that pulls the repository. */
const configPath = join(src, 'config.js');
if (!existsSync(configPath)) {
  fail('src/config.js is missing (setup.sh writes the profile id into it)');
} else {
  const config = readFileSync(configPath, 'utf8');
  const m = /WC_PROFILE_ID\s*=\s*["']([^"']*)["']/.exec(config);
  if (!m) fail('src/config.js does not assign WC_PROFILE_ID');
  else if (m[1].trim()) {
    fail('src/config.js ships profile id "' + m[1] + '": it must stay empty, setup.sh sets it per machine');
  }
}

if (!existsSync(join(root, 'setup.sh'))) fail('setup.sh is missing from the repository root');

/* ---------- syntax ---------- */

const jsInSrc = existsSync(src) ? readdirSync(src).filter(f => f.endsWith('.js')) : [];
if (!jsInSrc.length) fail('there is no .js file in src/');
for (const f of jsInSrc) {
  const code = readFileSync(join(src, f), 'utf8');
  try {
    // the extension's files are classic scripts, not modules
    new Function(code);
  } catch (e) {
    fail(f + ' does not parse: ' + e.message);
  }
}

/* ---------- the changelog ---------- */

const changelogPath = join(root, 'CHANGELOG.md');
if (!existsSync(changelogPath)) {
  warn('there is no CHANGELOG.md');
} else {
  const changelog = readFileSync(changelogPath, 'utf8');
  if (version && !changelog.includes(version)) {
    fail('manifest version ' + version + ' is not written down in CHANGELOG.md');
  }
}

/* ---------- outcome ---------- */

for (const w of warnings) console.log('. warning: ' + w);
if (problems.length) {
  console.error('\nx ' + problems.length + (problems.length === 1 ? ' problem' : ' problems') + ':');
  for (const p of problems) console.error('   . ' + p);
  console.error('');
  process.exit(1);
}
console.log('ok ' + (manifest.name || 'extension') + ' v' + version + ' . ' + jsInSrc.length +
  ' js files, ' + referenced.size + ' references checked' +
  (warnings.length ? ' . ' + warnings.length + ' warning(s)' : ''));
