#!/usr/bin/env node
// Public structural, CSP, A4, and Demo-safety verification script.
import fs from 'node:fs'; import path from 'node:path'; import { createHash } from 'node:crypto'; import { inflateRawSync } from 'node:zlib';

const root = path.resolve(import.meta.dirname, '..');
const fails = [], passes = [];
const ok = (name, cond, detail = '') => (cond ? passes.push(name) : fails.push(`${name}${detail ? ': ' + detail : ''}`));

function readZip(buf) {
  const out = []; let i = 0;
  while (i + 30 <= buf.length && buf.readUInt32LE(i) === 0x04034b50) {
    const flags = buf.readUInt16LE(i + 6), comp = buf.readUInt16LE(i + 8), sz = buf.readUInt32LE(i + 18);
    if (flags & 0x08) throw new Error('unexpected ZIP data descriptor');
    const nl = buf.readUInt16LE(i + 26), el = buf.readUInt16LE(i + 28);
    const name = buf.subarray(i + 30, i + 30 + nl).toString('utf8');
    const raw = buf.subarray(i + 30 + nl + el, i + 30 + nl + el + sz);
    const data = comp === 0 ? raw : comp === 8 ? inflateRawSync(raw) : (() => { throw new Error('unsupported ZIP method ' + comp); })();
    out.push({ name, data });
    i += 30 + nl + el + sz;
  }
  return out;
}

for (const [label, dir, demo, isA4] of [['Generic Letter', 'dist/generic', false, false], ['Generic A4', 'dist/generic-a4', false, true], ['Educational Demo', 'dist/demo', true, false]]) {
  const htmlPath = path.join(root, dir, 'index.html'), hashPath = path.join(root, dir, 'hash.json');
  ok(`${label} exists`, fs.existsSync(htmlPath) && fs.existsSync(hashPath));
  if (!fs.existsSync(htmlPath) || !fs.existsSync(hashPath)) continue;
  const html = fs.readFileSync(htmlPath, 'utf8'), meta = JSON.parse(fs.readFileSync(hashPath, 'utf8'));
  const scriptMatch = html.match(/<script>([\s\S]*)<\/script>/);
  const actualScriptHash = scriptMatch ? createHash('sha256').update(scriptMatch[1]).digest('base64') : '';
  const actualHtmlHash = createHash('sha256').update(html).digest('hex');
  ok(`${label} CSP hash matches actual inline script and hash.json`,
    actualScriptHash === meta.scriptSha256 && html.includes(`script-src 'sha256-${actualScriptHash}'`) && html.includes("connect-src 'none'") && actualHtmlHash === meta.htmlSha256);
  ok(`${label} omits cloud-sync /api/ endpoints and external URLs`,
    !html.includes('/api/items') && !html.includes('/api/login') && !/<(script|img|link)[^>]+https?:\/\//i.test(html));
  const nfMatch = html.match(/\bNOTE_FILES=(\[[\s\S]*?\]);/);
  const notes = nfMatch ? JSON.parse(nfMatch[1]) : [];
  ok(`${label} bundles valid fillable .docx templates`, notes.length >= 3);
  if (isA4) {
    ok(`${label} includes A4 @page and 11.69in print CSS overrides`, html.includes('size: A4') && html.includes('height: 11.69in'));
  }
  if (demo) {
    const allDemoWatermarked = notes.every(b64 => {
      const ents = readZip(Buffer.from(b64, 'base64'));
      const xml = ents.filter(e => e.name.endsWith('.xml')).map(e => e.data.toString('utf8')).join(' ');
      return xml.includes('EDUCATIONAL DEMO') && xml.includes('NOT FOR CLINICAL USE');
    });
    ok(`${label} stamps EDUCATIONAL DEMO watermark into every bundled .docx template`, allDemoWatermarked);
    ok(`${label} isolates storagePrefix="cddemo", wire magic="ICUDEMO1", and synchronous CSS watermarks`,
      html.includes('"storagePrefix":"cddemo"') && html.includes("'ICUDEMO1'") && html.includes('body.demo-mode #print .pg::before'));
  } else {
    ok(`${label} leaves reviewed="" so DRAFT warning remains active`, html.includes('"reviewed":""'));
  }
}

for (const req of ['.gitignore', '.gitattributes', 'LICENSE', 'NOTICE', 'THIRD-PARTY-NOTICES.md', 'README.md', 'docs/REVIEWER-GUIDE.md', 'docs/HOW-TO-CUSTOMIZE.md', 'docs/SECURITY-LIMITATIONS.md', 'docs/RECOVERY-PLAYBOOK.md', 'tools/form-mapper.html', 'tools/normalize-scan.mjs', 'demo-worker/wrangler.toml', 'demo-worker/src/worker.js']) {
  ok(`required file present: ${req}`, fs.existsSync(path.join(root, req)));
}
const licTxt = fs.readFileSync(path.join(root, 'LICENSE'), 'utf8');
const pkgJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const noticeTxt = fs.readFileSync(path.join(root, 'NOTICE'), 'utf8');
ok('LICENSE is verbatim GNU AGPLv3 and package.json declares AGPL-3.0-only',
  licTxt.includes('GNU AFFERO GENERAL PUBLIC LICENSE') && licTxt.includes('Version 3, 19 November 2007') && pkgJson.license === 'AGPL-3.0-only');
ok('NOTICE includes AClinical Studio copyright and trademark policy',
  noticeTxt.includes('AClinical Studio') && noticeTxt.includes('A Clinical Workspace') && /trademark/i.test(noticeTxt));
for (const [label, dir] of [['Generic Letter', 'dist/generic'], ['Generic A4', 'dist/generic-a4'], ['Educational Demo', 'dist/demo']]) {
  const html = fs.readFileSync(path.join(root, dir, 'index.html'), 'utf8');
  ok(`${label} includes Made by AClinical Studio badge, About modal, and GNU AGPLv3 attribution`,
    html.includes('id="aboutbtn"') && html.includes('id="studiobadge"') && html.includes('openAboutModal') && html.includes('GNU AGPLv3') && html.includes('aclinicaltool.com') && html.includes('aclinicalstudio.com') && html.includes('patreon.com/aclinicalstudio'));
}
console.log(`Public Structural Verify: ${passes.length} passed, ${fails.length} failed.`);
if (fails.length) { console.error('FAILURES:\n - ' + fails.join('\n - ')); process.exit(1); }
