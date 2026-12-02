// Check basemapper's webR build in a real browser: see README.md.
//
//   node check.mjs [--tgz FILE] [--browser msedge|chrome|chromium] [--headed]
//                  [--webr URL | --self-hosted DIR] [--timeout MINUTES] [--out DIR]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const tgz = opt('tgz');
const browserName = opt('browser', 'msedge');
const headed = args.includes('--headed');
// --self-hosted DIR: serve webR from the page's own origin, as many sites
// do, rather than from webR's CDN. DIR holds a webR release's browser
// distribution (webr-<version>.tar.gz from github.com/r-wasm/webr/releases).
const webrDir = args.includes('--self-hosted') ? path.resolve(opt('self-hosted')) : null;
let webrBase = opt('webr', 'https://webr.r-wasm.org/latest/').replace(/\/?$/, '/');
const timeoutMin = Number(opt('timeout', '15'));
const outDir = path.resolve(opt('out', path.join(here, 'out')));
const universe = 'https://ar-puuk.r-universe.dev';
fs.mkdirSync(outDir, { recursive: true });

// ── A .tgz as a package repository ──────────────────────────────────────────

/** The files of a .tar.gz, as a Map of path to bytes. */
function untar(gz) {
  const tar = zlib.gunzipSync(gz);
  const files = new Map();
  let longName = null;
  for (let i = 0; i + 512 <= tar.length;) {
    const h = tar.subarray(i, i + 512);
    if (h.every((b) => b === 0)) break;
    const str = (a, b) => h.subarray(a, b).toString('utf8').replace(/\0.*$/s, '');
    const size = parseInt(str(124, 136).trim() || '0', 8);
    const type = String.fromCharCode(h[156]);
    const prefix = str(345, 500);
    let name = longName ?? (prefix ? `${prefix}/${str(0, 100)}` : str(0, 100));
    longName = null;
    const body = tar.subarray(i + 512, i + 512 + size);
    if (type === 'L') longName = body.toString('utf8').replace(/\0.*$/s, '');
    else if (type === '0' || type === '\0') files.set(name.replace(/^\.\//, ''), body);
    i += 512 + Math.ceil(size / 512) * 512;
  }
  return files;
}

/** A PACKAGES entry for a binary package's DESCRIPTION. */
function packagesEntry(description) {
  const keep = ['Package', 'Version', 'Depends', 'Imports', 'LinkingTo', 'Suggests', 'License', 'NeedsCompilation', 'Built'];
  const fields = new Map();
  let last = null;
  for (const line of description.split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z0-9@/._-]+):\s*(.*)$/);
    if (m) { last = m[1]; fields.set(last, m[2]); } else if (last && /^\s/.test(line)) fields.set(last, `${fields.get(last)} ${line.trim()}`);
  }
  return keep.filter((k) => fields.has(k)).map((k) => `${k}: ${fields.get(k)}`).join('\n') + '\n';
}

// ── WebAssembly import types ────────────────────────────────────────────────

/** Function imports and exports of a wasm module, with their types. */
function wasmSignatures(b) {
  if (b[0] === 0x1f && b[1] === 0x8b) b = zlib.gunzipSync(b);
  if (b.readUInt32LE(0) !== 0x6d736100) throw new Error('not a WebAssembly module');
  let i = 8;
  const leb = () => { let r = 0, s = 0, x; do { x = b[i++]; r += (x & 0x7f) * 2 ** s; s += 7; } while (x & 0x80); return r; };
  const name = () => { const n = leb(); const s = b.toString('utf8', i, i + n); i += n; return s; };
  const vt = { 0x7f: 'i32', 0x7e: 'i64', 0x7d: 'f32', 0x7c: 'f64', 0x7b: 'v128', 0x70: 'funcref', 0x6f: 'externref' };
  const types = [], imports = [], funcs = [], exports = new Map();
  while (i < b.length) {
    const id = b[i++]; const size = leb(); const end = i + size;
    if (id === 1) {
      for (let n = leb(); n--;) {
        i++; // 0x60
        const p = []; for (let k = leb(); k--;) p.push(vt[b[i++]]);
        const r = []; for (let k = leb(); k--;) r.push(vt[b[i++]]);
        types.push(`(${p.join(', ')}) -> (${r.join(', ')})`);
      }
    } else if (id === 2) {
      for (let n = leb(); n--;) {
        const mod = name(), field = name(), kind = b[i++];
        if (kind === 0) imports.push({ mod, field, type: leb() });
        else if (kind === 1) { i++; const f = leb(); leb(); if (f & 1) leb(); }
        else if (kind === 2) { const f = leb(); leb(); if (f & 1) leb(); }
        else if (kind === 3) i += 2;
        else if (kind === 4) { i++; leb(); }
      }
    } else if (id === 3) {
      for (let n = leb(); n--;) funcs.push(leb());
    } else if (id === 7) {
      for (let n = leb(); n--;) { const field = name(), kind = b[i++], idx = leb(); if (kind === 0) exports.set(field, idx); }
    }
    i = end;
  }
  const fnType = (idx) => types[idx < imports.length ? imports[idx].type : funcs[idx - imports.length]];
  return {
    imports: imports.map((x) => ({ ...x, type: types[x.type] })),
    exports: new Map([...exports].map(([k, v]) => [k, fnType(v)])),
  };
}

async function download(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

/** Problems with the package's imports from webR's R (#23), or []. */
async function checkImports(pkgTgz) {
  const files = untar(pkgTgz);
  const so = [...files.keys()].find((f) => f.endsWith('/libs/basemapper.so'));
  if (!so) return ['no libs/basemapper.so in the package'];
  const side = wasmSignatures(files.get(so));
  const main = wasmSignatures(webrDir ? fs.readFileSync(path.join(webrDir, 'R.wasm')) : await download(webrBase + 'R.wasm'));
  const problems = [];
  let checked = 0;
  for (const { mod, field, type } of side.imports) {
    if (mod !== 'env' || !main.exports.has(field)) continue;
    checked++;
    if (main.exports.get(field) !== type) problems.push(`${field}: the package imports ${type}, webR's R has ${main.exports.get(field)}`);
  }
  return { checked, problems };
}

// ── The browser ─────────────────────────────────────────────────────────────

const page = fs.readFileSync(path.join(here, 'page.html'));
let repo = null; // path -> bytes
if (tgz) {
  const bytes = fs.readFileSync(tgz);
  const desc = [...untar(bytes)].find(([f]) => /^[^/]+\/DESCRIPTION$/.test(f));
  if (!desc) throw new Error(`${tgz}: no DESCRIPTION`);
  repo = { name: path.basename(tgz), bytes, packages: packagesEntry(desc[1].toString('utf8')) };
}

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const m = u.pathname.match(/^\/repo\/bin\/emscripten\/contrib\/[0-9.]+\/(.+)$/);
  const cors = { 'Access-Control-Allow-Origin': '*' };
  if (repo && m && m[1] === 'PACKAGES') return res.writeHead(200, cors).end(repo.packages);
  if (repo && m && m[1] === repo.name) return res.writeHead(200, cors).end(repo.bytes);
  if (u.pathname === '/') return res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(page);
  if (webrDir && u.pathname.startsWith('/webr/')) {
    const file = path.resolve(webrDir, '.' + decodeURIComponent(u.pathname.slice(5)));
    if (file.startsWith(webrDir + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) {
      const types = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json' };
      return res.writeHead(200, { 'Content-Type': types[path.extname(file)] ?? 'application/octet-stream' }).end(fs.readFileSync(file));
    }
  }
  if (process.env.WEBR_CHECK_VERBOSE) console.log('  | server 404:', req.url);
  res.writeHead(404, cors).end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
if (webrDir) webrBase = `${base}/webr/`;
const query = new URLSearchParams({ webr: webrBase, ...(repo ? { repo: `${base}/repo` } : {}) });

const browser = await chromium.launch({
  ...(browserName === 'chromium' ? {} : { channel: browserName }),
  headless: !headed,
});
const tab = await browser.newPage({ viewport: { width: 1000, height: 1200 } });
const pageErrors = [];
tab.on('pageerror', (e) => pageErrors.push(e.message));
// WEBR_CHECK_VERBOSE=1: the page's console and failed requests, as they happen.
const verbose = Boolean(process.env.WEBR_CHECK_VERBOSE);
tab.on('console', (m) => { if (verbose) console.log('  |', m.text()); });
tab.on('worker', (w) => { if (verbose) { console.log('  | worker:', w.url()); w.on('console', (m) => console.log('  | [worker]', m.text())); } });
browser.contexts()[0].on('requestfailed', (r) => { if (verbose) console.log('  | request failed:', r.url(), r.failure()?.errorText); });
browser.contexts()[0].on('response', (r) => { if (verbose && r.status() >= 400) console.log('  | HTTP', r.status(), r.url()); });
// The headers the browser sends to OpenStreetMap (requests from webR's
// worker included), for the OSM report.
let osmRequest = null, osmMainRequest = null;
browser.contexts()[0].on('request', async (r) => {
  if (!r.url().startsWith('https://tile.openstreetmap.org/')) return;
  const headers = await r.allHeaders().catch(() => r.headers());
  if (r.url().endsWith('?main-thread')) osmMainRequest ??= headers;
  else osmRequest ??= headers;
});

let results = null;
try {
  await tab.goto(`${base}/?${query}`);
  await tab.waitForFunction(() => window.__done === true, null, { timeout: timeoutMin * 60 * 1000, polling: 1000 });
} catch (e) {
  pageErrors.push(`the page did not finish: ${e.message}`);
}
results = await tab.evaluate(() => window.__results ?? null).catch(() => null);
const userAgent = await tab.evaluate(() => navigator.userAgent).catch(() => '');
await tab.screenshot({ path: path.join(outDir, 'page.png'), fullPage: true }).catch(() => {});
const version = browser.version();
await browser.close();
server.close();

for (const [name, b64] of Object.entries(results?.png ?? {})) fs.writeFileSync(path.join(outDir, `${name}.png`), Buffer.from(b64, 'base64'));

// The imports of the package that was tested.
let imports;
try {
  let pkg = repo?.bytes;
  if (!pkg) {
    const rv = results?.r ?? '4.6';
    const index = (await download(`${universe}/bin/emscripten/contrib/${rv}/PACKAGES`)).toString('utf8');
    const v = index.split(/\n\n+/).map((e) => e.match(/^Package: basemapper$/m) && e.match(/^Version: (.+)$/m)?.[1]).find(Boolean);
    pkg = await download(`${universe}/bin/emscripten/contrib/${rv}/basemapper_${v}.tgz`);
  }
  imports = await checkImports(pkg);
} catch (e) {
  imports = { checked: 0, problems: [`could not check: ${e.message}`] };
}

// ── Report ──────────────────────────────────────────────────────────────────

const lines = [];
const say = (s = '') => { lines.push(s); console.log(s); };
say(`basemapper webR check: ${browserName} ${version}${headed ? ' (headed)' : ' (headless)'}, webR ${webrDir ? `self-hosted from ${webrDir}` : webrBase}`);
say(`  user agent: ${userAgent}`);
say();
for (const s of results?.steps ?? []) {
  say(`${s.ok ? 'PASS' : 'FAIL'}  ${s.label}${s.secs ? ` (${s.secs} s)` : ''}`);
  if (s.text) say(`      ${s.text.trim().replace(/\n/g, '\n      ')}`);
}
const importsOk = imports.problems.length === 0;
say(`${importsOk ? 'PASS' : 'FAIL'}  wasm imports match webR's R (${imports.checked} checked)`);
for (const p of imports.problems) say(`      ${p}`);
for (const e of pageErrors) say(`FAIL  ${e}`);

const osm = results?.osm;
say();
if (!osm) say('OpenStreetMap: not checked');
else if (osm.status === 200 && /max-age=[1-9]/.test(osm.cache_control)) say(`OpenStreetMap: real tiles (HTTP 200, cache-control: ${osm.cache_control})`);
else if (osm.status === 200) say(`OpenStreetMap: blocked (HTTP 200 but cache-control "${osm.cache_control}", ${osm.bytes} bytes: OSM's "Access blocked" image). OSM refuses browser requests with no Referer, and webR loaded from another origin (its CDN) sends none: it starts its worker from a blob: URL. Not a basemapper failure; with webR served from the page's own origin (--self-hosted) OSM answers.`);
else say(`OpenStreetMap: HTTP ${osm.status}`);
const m = results?.osm_main;
if (m) say(`  from the page's main thread: HTTP ${m.status}, ${m.bytes} bytes, cache-control "${m.cache_control}"${osmMainRequest ? `, referer "${osmMainRequest.referer ?? '(none)'}"` : ''}`);
if (osmRequest) say(`  request: referer ${osmRequest.referer ? `"${osmRequest.referer}"` : '(none)'}, user-agent "${osmRequest['user-agent'] ?? ''}"`);

const steps = results?.steps ?? [];
const failed = steps.filter((s) => !s.ok && s.required).length + (importsOk ? 0 : 1) + pageErrors.length + (steps.length ? 0 : 1);
say();
say(failed ? `FAILED: ${failed} check(s)` : `PASSED: all ${steps.length + 1} checks`);
fs.writeFileSync(path.join(outDir, 'report.txt'), lines.join('\n') + '\n');
process.exit(failed ? 1 : 0);
