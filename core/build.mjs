// Pack-driven single-file builder for Clinical Downtime (Local-Only).
// Usage: node core/build.mjs --pack packs/generic [--paper letter|a4] [--out dist/generic]
import fs from 'node:fs'; import path from 'node:path'; import { createHash } from 'node:crypto'; import { noteDocx } from './notes-docx.mjs';

const coreDir = import.meta.dirname;
const read = p => fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
const arg = (flag, def = '') => { const i = process.argv.indexOf(flag); return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def; };
const escHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
const hasTransparency = buf => buf.length >= 26 && (buf[25] === 6 || buf[25] === 4 || buf.includes(Buffer.from('tRNS')));

const packArg = arg('--pack', path.resolve(coreDir, '../packs/generic'));
const packDir = path.resolve(packArg);
const pack = JSON.parse(read(path.join(packDir, 'pack.json')));
const paper = (arg('--paper', pack.paper || 'letter')).toLowerCase();
const outDir = path.resolve(arg('--out', path.resolve(coreDir, '../dist', pack.id + (paper === 'a4' ? '-a4' : ''))));

const libPath = path.resolve(packDir, pack.library || './library.js');
const searchPath = path.resolve(packDir, pack.search || './search.js');
const formsDir = path.resolve(packDir, pack.formsDir || './forms');
const lib = read(libPath), search = read(searchPath);

const m = { exports: {} };
new Function('module', lib)(m);
const { LIB, SETS, PRETICK, NOTES, NOTE_GROUPS, CONFLICTS } = m.exports;

const err = [], names = new Map(LIB.map(e => [e.n, e]));
if (names.size !== LIB.length) err.push('duplicate order names in library.js');
for (const [s, gs] of SETS) for (const [, items] of gs) for (const x of items) {
  const [n, ov = {}] = [].concat(x), e = names.get(n);
  if (!e) { err.push(`${s}: unknown order "${n}"`); continue; }
  const allowed = e.own ? [...e.own.map(f => f[0]), 'i', 'pri'] : e.kind === 'med' ? ['d','r','f','prn','stop','i','pri'] : e.kind === 'drip' ? ['st','ti','g','mx','conc','i','pri'] : [...e.fields.map(f => f[0]), 'i', 'pri'];
  for (const k in ov) if (!allowed.includes(k)) err.push(`${s}: ${n} has no field "${k}"`);
}
for (const [s, ns] of Object.entries(PRETICK || {})) {
  const set = SETS.find(x => x[0] === s);
  if (!set) { err.push(`PRETICK: unknown set "${s}"`); continue; }
  const inSet = set[1].flatMap(g => g[1].map(x => [].concat(x)[0]));
  for (const n of ns) {
    if (!inSet.includes(n)) err.push(`PRETICK: ${s} has no "${n}"`);
    else if (names.get(n).kind !== 'other' || /blood products/i.test(names.get(n).c)) err.push(`PRETICK: ${n} must not be pre-ticked for the prescriber`);
  }
}
for (const [l, g] of (CONFLICTS || [])) for (const n in g) if (!names.has(n)) err.push(`CONFLICTS: unknown order "${n}"`);
{
  const { SLANG, SET_SLANG, covers } = new Function('LIB', 'SETS', search + '\nreturn { SLANG, SET_SLANG, covers };')(LIB, SETS);
  for (const [k] of SLANG) if (!LIB.some(e => covers(k, e.n))) err.push(`search.js: unknown order "${k}"`);
  for (const k in SET_SLANG) if (!SETS.some(s => s[0] === k)) err.push(`search.js: unknown set "${k}"`);
}
for (const e of LIB) {
  if (e.kind !== 'other' && !e.s) err.push(`missing source citation on: ${e.n}`);
  for (const v of [...(e.d || []), ...(e.st || [])]) {
    if (v[0] === '@' && !/^@[\d.]+ [^|]*\/kg[^|]*(\|[rm][\d.]+)*$/.test(v)) err.push(`bad weight-based dose syntax on ${e.n}: ${v}`);
  }
}
if (NOTE_GROUPS.reduce((n, g) => n + g[1], 0) !== NOTES.length) err.push('NOTE_GROUPS count mismatch');

if (!pack.forms || !Array.isArray(pack.forms[paper]) || !pack.forms[paper].length) {
  err.push(`pack.json has no forms configured for --paper "${paper}" (available: ${Object.keys(pack.forms || {}).join(', ') || 'none'})`);
}
const chosenJson = (pack.forms && Array.isArray(pack.forms[paper])) ? pack.forms[paper] : [];

let noteForm = null, hasOrdersForm = false;
const forms = chosenJson.map(f => {
  const fullJson = path.join(formsDir, f);
  if (!fs.existsSync(fullJson)) { err.push(`missing declared form JSON: ${f}`); return null; }
  const j = JSON.parse(read(fullJson));
  if (j.use === 'orders') {
    hasOrdersForm = true;
    const ks = new Set((j.zones || []).map(z => z.k));
    if (!ks.has('orders')) err.push(`form ${f}: missing required "orders" zone`);
    if (!ks.has('allergies')) err.push(`form ${f}: missing required "allergies" zone`);
    if (!ks.has('weight')) err.push(`form ${f}: missing required "weight" zone`);
  } else if (['lab','imaging'].includes(j.use)) {
    for (const x of j.always || []) if (!j.checks[x]) err.push(`form ${f}: unknown box "${x}"`);
    for (const [n, mObj] of Object.entries(j.orders || {})) {
      const e = names.get(n); if (!e) { err.push(`form ${f}: unknown order "${n}"`); continue; }
      const sets = [mObj.t || []];
      for (const [k, by] of Object.entries(mObj.by || {})) {
        const fd = e.fields.find(x => x[0] === k); if (!fd) { err.push(`form ${f}: ${n} has no field "${k}"`); continue; }
        for (const [v, t] of Object.entries(by)) { if (!fd[1].includes(v)) err.push(`form ${f}: ${n} has no choice "${v}"`); sets.push(t); }
      }
      for (const x of sets.flat()) if (!/^[+@]./.test(x) && !j.checks[x]) err.push(`form ${f}: ${n} uses unknown box "${x}"`);
    }
  } else if (j.use === 'blood') {
    for (const [n, k] of Object.entries(j.orders || {})) if (!names.has(n) || !j.checks[k]) err.push(`form ${f}: "${n}" or box "${k}" missing`);
    for (const e of LIB) if (e.c === 'Blood products') {
      const k = (j.orders || {})[e.n];
      if (!k) err.push(`blood order without a box on transfusion form: ${e.n}`);
      else if (e.fields[0][0] === 'Amount' && !(j.units || {})[k]) err.push(`form ${f}: no units blank for ${e.n}`);
      for (const x of e.fields.find(z => z[0] === 'Special request')?.[1] || []) if (x && !j.checks[x]) err.push(`form ${f}: unknown special request "${x}"`);
    }
  } else if (j.use === 'attach') {
    for (const n of j.for || []) if (!names.has(n)) err.push(`form ${f}: unknown order "${n}"`);
  } else if (j.use === 'scale') {
    for (const [n, mObj] of Object.entries(j.orders || {})) {
      const e = names.get(n); if (!e) { err.push(`form ${f}: unknown order "${n}"`); continue; }
      const need = e.kind === 'med' ? ['f'] : e.fields.map(x => x[0]);
      for (const k of need) if (!(mObj.by || {})[k]) err.push(`form ${f}: ${n} does not place "${k}"`);
      for (const [k, by] of Object.entries(mObj.by || {})) for (const [v, t] of Object.entries(by)) {
        if (!((e.kind === 'med' ? e[k] : (e.fields.find(x => x[0] === k) || [])[1]) || []).includes(v)) err.push(`form ${f}: ${n} has no ${k} choice "${v}"`);
        for (const x of t) if (!j.checks[x]) err.push(`form ${f}: unknown box "${x}"`);
      }
      if (mObj.scales) {
        if (mObj.scales.length !== e.d.length) err.push(`form ${f}: ${n} needs one box per scale`);
        mObj.scales.forEach((x, i) => { if (!j.checks[x] || !j.write[x] || !(e.d[i] || '').toLowerCase().startsWith(x)) err.push(`form ${f}: box "${x}" does not match scale`); });
      }
    }
  } else if (j.use === 'drip') {
    const box = x => x[0] === '?' || (x[0] === '=' ? j.write[x.slice(1, x.indexOf(':'))] : j.checks[x]);
    for (const x of Object.values(j.tal || {})) if (!j.checks[x]) err.push(`form ${f}: unknown box "${x}"`);
    for (const [n, mObj] of Object.entries(j.orders || {})) {
      const e = names.get(n); if (!e) { err.push(`form ${f}: unknown order "${n}"`); continue; }
      if (mObj.with && !j.orders[mObj.with]) err.push(`form ${f}: ${n} needs "${mObj.with}"`);
      if (mObj.rass && !j.checks[mObj.rass]) err.push(`form ${f}: unknown box "${mObj.rass}"`);
      for (const x of [mObj.still, mObj.load]) if (x && !j.write[x[0]]) err.push(`form ${f}: unknown blank "${x[0]}"`);
      const has = { st:e.st, ti:e.ti, g:e.g, mx:e.mx, conc:e.cn, d:e.d, r:e.r, f:e.f, prn:e.p }, need = e.kind === 'med' ? ['d','r','f','prn'] : ['st','ti','g','mx','conc'];
      for (const k of need) if (!(mObj.by || {})[k]) err.push(`form ${f}: ${n} does not place "${k}"`);
      for (const x of mObj.t || []) if (!box(x)) err.push(`form ${f}: unknown box "${x}"`);
      for (const [k, by] of Object.entries(mObj.by || {})) for (const [v, t] of Object.entries(by)) {
        if (v === '*') { if (!j.checks[t[0]] || !j.write[t[0]]) err.push(`form ${f}: unknown blank "${t[0]}"`); continue; }
        if (!(has[k] || []).includes(v)) err.push(`form ${f}: ${n} has no ${k} choice "${v}"`);
        for (const x of t) if (!box(x)) err.push(`form ${f}: ${n} uses unknown box "${x}"`);
      }
    }
  } else if (j.use === 'note') {
    const typedPath = path.join(formsDir, j.typedImg || j.img.replace(/\.png$/, '-typed.png'));
    const plainPath = path.join(formsDir, j.plain);
    const plainTypedPath = path.join(formsDir, j.plainTypedImg || j.plain.replace(/\.png$/, '-typed.png'));
    const nf = { ...j, demo: !!pack.demo, licenseLabel: pack.licenseLabel || 'License #', typedPng: fs.readFileSync(typedPath), plainPng: fs.readFileSync(plainPath), plainTyped: fs.readFileSync(plainTypedPath) };
    if (![nf.typedPng, nf.plainTyped].every(hasTransparency)) err.push(`form ${f}: typed note PNGs must have transparency (tRNS or RGBA)`);
    noteForm = nf;
    j.plain = 'data:image/png;base64,' + nf.plainPng.toString('base64');
  } else if (!NOTES.some(n => n[0] === j.use)) {
    err.push(`form ${f}: unknown use "${j.use}"`);
  }
  const ext = path.extname(j.img).slice(1).replace('jpg', 'jpeg');
  j.img = `data:image/${ext};base64,` + fs.readFileSync(path.join(formsDir, j.img)).toString('base64');
  return j;
}).filter(Boolean);

if (!hasOrdersForm) err.push(`pack.forms.${paper} must include a form with use:"orders"`);
if (NOTES.length && !noteForm) err.push(`pack.forms.${paper} must include a form with use:"note" when NOTES are defined`);
if (err.length) { console.error(err.join('\n')); process.exit(1); }

const noteFiles = noteForm ? NOTES.map(n => noteDocx(n, noteForm).toString('base64')) : [];
const libHash = createHash('sha256').update(lib).digest('hex').slice(0, 12);
const packConfig = {
  id: pack.id,
  title: pack.title || 'Clinical Downtime Orders',
  storagePrefix: pack.storagePrefix || ('cd_' + pack.id.replace(/[^a-z0-9]/gi, '')),
  paper,
  reviewed: pack.reviewed ?? '',
  topSets: Array.isArray(pack.topSets) ? pack.topSets : [],
  licenseLabel: pack.licenseLabel || 'License #',
  timeZone: pack.timeZone || '',
  demo: !!pack.demo
};

const cssParts = [read(path.join(coreDir, 'src/style.css'))];
if (paper === 'a4') {
  cssParts.push('.pg.land { width: 10.6in; height: 7.15in; } @media print { @page { size: A4; margin: 0; } .pg:not(.form) { width: 8.27in; height: 11.55in; } .pg.land:not(.form) { width: 11.69in; height: 8.15in; } .form { height: 11.54in !important; overflow: hidden; } .form > img { height: 11.69in !important; } }');
}
if (pack.themeCss) cssParts.push(read(path.resolve(packDir, pack.themeCss)));
if (pack.extraCss) cssParts.push(read(path.resolve(packDir, pack.extraCss)));
const extraJs = pack.extraJs ? read(path.resolve(packDir, pack.extraJs)) : '';

const vendor = [
  '/* ============================================================================',
  ' * Clinical Downtime — Free & Open Source Hospital Downtime Workflow Assistant',
  ' * Copyright (C) 2026 AClinical Studio / A Clinical Workspace (https://aclinicaltool.com)',
  ' *',
  ' * Licensed under the GNU Affero General Public License v3.0 (AGPL-3.0-only).',
  ' * Modified versions distributed or hosted over a network must remain under AGPLv3',
  ' * with corresponding source code made available (see LICENSE and NOTICE).',
  ' * Trademarks ("A Clinical Workspace", "AClinical Studio", logos) are NOT licensed.',
  ' *',
  ' * THIRD-PARTY NOTICES (bundled offline inside this standalone distribution)',
  ' *',
  ' * 1. jsQR v1.4.0 (https://github.com/cozmo/jsQR) — Copyright (c) Cosmo Wolfe',
  ' *    Licensed under the Apache License, Version 2.0 (the "License");',
  ' *    you may not use this file except in compliance with the License.',
  ' *    You may obtain a copy of the License at http://www.apache.org/licenses/LICENSE-2.0',
  ' *    Unless required by applicable law or agreed to in writing, software',
  ' *    distributed under the License is distributed on an "AS IS" BASIS,',
  ' *    WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.',
  ' *    See THIRD-PARTY-NOTICES.md in the source distribution for the full Apache-2.0 text.',
  ' *',
  ' * 2. qrcode-generator v2.0.4 (https://github.com/kazuhikoarase/qrcode-generator)',
  ' *    MIT License — Copyright (c) 2009 Kazuhiko Arase',
  ' *    Permission is hereby granted, free of charge, to any person obtaining a copy',
  ' *    of this software and associated documentation files (the "Software"), to deal',
  ' *    in the Software without restriction, including without limitation the rights',
  ' *    to use, copy, modify, merge, publish, distribute, sublicense, and/or sell',
  ' *    copies of the Software, and to permit persons to whom the Software is',
  ' *    furnished to do so, subject to the following conditions:',
  ' *    The above copyright notice and this permission notice shall be included in all',
  ' *    copies or substantial portions of the Software.',
  ' *    THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR',
  ' *    IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,',
  ' *    FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE',
  ' *    AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER',
  ' *    LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,',
  ' *    OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE',
  ' *    SOFTWARE.',
  ' * ============================================================================ */',
  read(path.join(coreDir, 'vendor/jsQR.js')),
  read(path.join(coreDir, 'vendor/qrcode.js'))
].join('\n');

const js = `(()=>{'use strict';
const PACK_CONFIG=${JSON.stringify(packConfig)};
${lib}
${search}
const LIB_HASH=${JSON.stringify(libHash)}, FORMS=${JSON.stringify(forms)}, NOTE_FILES=${JSON.stringify(noteFiles)};
${read(path.join(coreDir, 'src/core-util.js'))}
${read(path.join(coreDir, 'src/local-mode.js'))}
${read(path.join(coreDir, 'src/transfer.js'))}
${read(path.join(coreDir, 'src/v2.js'))}
${read(path.join(coreDir, 'src/labs.js'))}
${extraJs}
${read(path.join(coreDir, 'src/app.js'))}
})();`;

if (/<\/(script|body)/i.test(js + vendor)) throw new Error('closing tag inside script');
const full = vendor + '\n' + js;
const hash = createHash('sha256').update(full).digest('base64');
const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; img-src data: blob:; media-src ${packConfig.demo ? "'none'" : 'blob: mediastream:'}; connect-src 'none'; form-action 'none'; base-uri 'none'">`;

const htmlBanner = '<!-- Clinical Downtime | Copyright (C) 2026 AClinical Studio / A Clinical Workspace (https://aclinicaltool.com) | GNU AGPLv3 (see LICENSE & NOTICE) -->\n';
const html = htmlBanner + read(path.join(coreDir, 'src/index.html'))
  .replace('<meta charset="utf-8">', '<meta charset="utf-8">\n' + csp)
  .replace('/*TITLE*/', escHtml(packConfig.title))
  .replace('/*HEADER_TITLE*/', escHtml(packConfig.demo ? 'Clinical Downtime (Educational Demo)' : packConfig.title))
  .replace('/*STYLE*/', () => cssParts.join('\n'))
  .replace('/*SCRIPT*/', () => full);

const htmlSha256 = createHash('sha256').update(html).digest('hex');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'index.html'), html);
fs.writeFileSync(path.join(outDir, 'hash.json'), JSON.stringify({ pack: pack.id, paper, scriptSha256: hash, htmlSha256, libHash }, null, 2) + '\n');
console.log(`ok (${pack.id}/${paper}): ${LIB.length} example orders, ${SETS.length} sets, ${NOTES.length} notes, ${forms.length} forms -> ${path.join(outDir, 'index.html')}`);
