#!/usr/bin/env node
// Validates scanned hospital form PNG dimensions, DPI, aspect ratio, transparency, and JSON zone bounds.
// Usage: node tools/normalize-scan.mjs <path-to-form.json>
import fs from 'node:fs'; import path from 'node:path';

const jsonPath = process.argv[2];
if (!jsonPath) { console.error('Usage: node tools/normalize-scan.mjs <form.json>'); process.exit(1); }
const abs = path.resolve(jsonPath), dir = path.dirname(abs);
const form = JSON.parse(fs.readFileSync(abs, 'utf8'));
const errs = [], warns = [];

function checkPng(relFile, label, needAlpha = false) {
  if (!relFile) { errs.push(`missing ${label} filename`); return; }
  const full = path.join(dir, relFile);
  if (!fs.existsSync(full)) { errs.push(`${label} file not found: ${relFile}`); return; }
  const buf = fs.readFileSync(full);
  if (buf.length < 26 || buf.toString('ascii', 1, 4) !== 'PNG') {
    errs.push(`${relFile}: expected PNG file (convert JPEG scans to PNG before bundling)`);
    return;
  }
  const pxW = buf.readUInt32BE(16), pxH = buf.readUInt32BE(20), colorType = buf[25];
  const dpiX = pxW / form.w, dpiY = pxH / form.h;
  const aspectDiff = Math.abs((pxW / pxH) - (form.w / form.h));
  if (dpiX < 120 || dpiY < 120) warns.push(`${relFile}: low resolution (${Math.round(dpiX)}x${Math.round(dpiY)} DPI) — 150-300 DPI recommended.`);
  if (aspectDiff > 0.03) errs.push(`${relFile}: aspect ratio mismatch ${pxW}x${pxH} vs declared ${form.w}x${form.h} in.`);
  if (needAlpha && colorType !== 6 && colorType !== 4 && !buf.includes(Buffer.from('tRNS'))) {
    errs.push(`${relFile}: Word .docx overlay PNG must have transparency (tRNS chunk or RGBA/GrayA).`);
  }
  if (label === 'img') console.log(`Image: ${relFile} (${pxW}x${pxH} px, ~${Math.round(dpiX)} DPI, declared ${form.w}x${form.h} in)`);
}

checkPng(form.img, 'img', false);
if (form.use === 'note') {
  checkPng(form.plain, 'plain', false);
  checkPng(form.typedImg || form.img.replace(/\.png$/i, '-typed.png'), 'typedImg', true);
  checkPng(form.plainTypedImg || (form.plain || '').replace(/\.png$/i, '-typed.png'), 'plainTypedImg', true);
  if (Array.isArray(form.frame) && form.frame.length === 4) {
    const [fx0, fy0, fx1, fy1] = form.frame;
    if (fx0 < 0 || fy0 < 0 || fx1 > form.w + 0.01 || fy1 > form.h + 0.01 || fx1 <= fx0 || fy1 <= fy0) errs.push('Note frame bounds exceed page dimensions.');
    if (form.rule && form.pitch && form.rows && (form.rule + form.rows * form.pitch) > fy1 + 0.05) {
      errs.push(`Note ruled lines overflow frame bottom (${(form.rule + form.rows * form.pitch).toFixed(2)} > ${fy1} in).`);
    }
  }
}
if (form.use === 'orders') {
  const ks = new Set((form.zones || []).map(z => z.k));
  if (!ks.has('orders')) errs.push('Order form must define an "orders" zone.');
  if (!ks.has('allergies')) warns.push('Order form has no "allergies" zone.');
  if (!ks.has('weight')) warns.push('Order form has no "weight" zone.');
}

const checkBox = (name, b) => {
  if (!b) return;
  if (b.x < 0 || b.y < 0 || b.w <= 0 || b.h <= 0) errs.push(`Zone "${name}" has non-positive dimensions.`);
  if (b.x + b.w > form.w + 0.01) errs.push(`Zone "${name}" exceeds page width (${(b.x + b.w).toFixed(2)} > ${form.w} in).`);
  if (b.y + b.h > form.h + 0.01) errs.push(`Zone "${name}" exceeds page height (${(b.y + b.h).toFixed(2)} > ${form.h} in).`);
};
checkBox('label', form.label);
(form.zones || []).forEach(z => checkBox(z.k, z));

warns.forEach(w => console.warn('WARN:', w));
if (errs.length) { errs.forEach(e => console.error('FAIL:', e)); process.exit(1); }
console.log(`OK: ${path.basename(abs)} passed geometry & scan checks.`);
