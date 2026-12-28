// Generates clean, barcode-free, logo-free generic hospital downtime form PNGs + JSON coordinates
// for US Letter (8.5 x 11 in) and A4 (8.27 x 11.69 in) using only Node.js built-in zlib.
import fs from 'node:fs'; import path from 'node:path'; import { deflateSync, crc32 } from 'node:zlib';

const DPI = 150;
// Minimal 5x7 uppercase/digit bitmap font for crisp headings on vector-clean PNG forms
const GLYPHS = {
  ' ': ['00000','00000','00000','00000','00000','00000','00000'],
  '-': ['00000','00000','00000','11111','00000','00000','00000'],
  '/': ['00001','00010','00010','00100','01000','01000','10000'],
  ':': ['00000','00100','00100','00000','00100','00100','00000'],
  '(': ['00010','00100','01000','01000','01000','00100','00010'],
  ')': ['01000','00100','00010','00010','00010','00100','01000'],
  '_': ['00000','00000','00000','00000','00000','00000','11111'],
  'A': ['01110','10001','10001','11111','10001','10001','10001'],
  'B': ['11110','10001','10001','11110','10001','10001','11110'],
  'C': ['01111','10000','10000','10000','10000','10000','01111'],
  'D': ['11110','10001','10001','10001','10001','10001','11110'],
  'E': ['11111','10000','10000','11110','10000','10000','11111'],
  'F': ['11111','10000','10000','11110','10000','10000','10000'],
  'G': ['01111','10000','10000','10111','10001','10001','01111'],
  'H': ['10001','10001','10001','11111','10001','10001','10001'],
  'I': ['11111','00100','00100','00100','00100','00100','11111'],
  'K': ['10001','10010','10100','11000','10100','10010','10001'],
  'L': ['10000','10000','10000','10000','10000','10000','11111'],
  'M': ['10001','11011','10101','10101','10001','10001','10001'],
  'N': ['10001','11001','10101','10011','10001','10001','10001'],
  'O': ['01110','10001','10001','10001','10001','10001','01110'],
  'P': ['11110','10001','10001','11110','10000','10000','10000'],
  'R': ['11110','10001','10001','11110','10100','10010','10001'],
  'S': ['01111','10000','10000','01110','00001','00001','11110'],
  'T': ['11111','00100','00100','00100','00100','00100','00100'],
  'U': ['10001','10001','10001','10001','10001','10001','01110'],
  'V': ['10001','10001','10001','10001','10001','01010','00100'],
  'W': ['10001','10001','10001','10101','10101','11011','10001'],
  'X': ['10001','10001','01010','00100','01010','10001','10001'],
  'Y': ['10001','10001','01010','00100','00100','00100','00100'],
  '0': ['01110','10011','10101','10101','11001','10001','01110'],
  '1': ['00100','01100','00100','00100','00100','00100','01110'],
  '2': ['01110','10001','00001','00110','01000','10000','11111'],
  '4': ['00010','00110','01010','10010','11111','00010','00010'],
  'A4': null
};

function chunk(type, data) {
  const t = Buffer.from(type, 'ascii'), len = Buffer.alloc(4), crc = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

function encodeIndexedPng(w, h, pixels, transparentBg = false) {
  // 3-color palette: 0=white (transparent when transparentBg=true), 1=ink (#1e293b), 2=light rule (#94a3b8)
  const sig = Buffer.from([137,80,78,71,13,10,26,10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 3; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const plte = Buffer.from([255,255,255, 30,41,59, 148,163,184]);
  const raw = Buffer.alloc(h * (w + 1));
  for (let y = 0; y < h; y++) {
    raw[y * (w + 1)] = 0;
    pixels.copy(raw, y * (w + 1) + 1, y * w, (y + 1) * w);
  }
  const chunks = [chunk('IHDR', ihdr), chunk('PLTE', plte)];
  if (transparentBg) chunks.push(chunk('tRNS', Buffer.from([0, 255, 255])));
  chunks.push(chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)));
  return Buffer.concat([sig, ...chunks]);
}

function makeCanvas(wIn, hIn) {
  const w = Math.round(wIn * DPI), h = Math.round(hIn * DPI);
  const px = Buffer.alloc(w * h, 0);
  const pxX = x => Math.round(x * DPI), pxY = y => Math.round(y * DPI);
  const fillRect = (x, y, rw, rh, c = 1) => {
    const x0 = Math.max(0, pxX(x)), y0 = Math.max(0, pxY(y));
    const x1 = Math.min(w, pxX(x + rw)), y1 = Math.min(h, pxY(y + rh));
    for (let yy = y0; yy < y1; yy++) px.fill(c, yy * w + x0, yy * w + x1);
  };
  const strokeRect = (x, y, rw, rh, t = 0.015, c = 1) => {
    fillRect(x, y, rw, t, c); fillRect(x, y + rh - t, rw, t, c);
    fillRect(x, y, t, rh, c); fillRect(x + rw - t, y, t, rh, c);
  };
  const hLine = (x0, x1, y, t = 0.012, c = 2) => fillRect(x0, y, x1 - x0, t, c);
  const vLine = (x, y0, y1, t = 0.012, c = 2) => fillRect(x, y0, t, y1 - y0, c);
  const text = (str, x, y, scale = 3, c = 1) => {
    let cx = pxX(x); const cy = pxY(y);
    for (const ch of str.toUpperCase()) {
      const g = GLYPHS[ch] || GLYPHS[' '];
      for (let r = 0; r < 7; r++) for (let col = 0; col < 5; col++) {
        if (g[r][col] === '1') {
          for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) {
            const yy = cy + r * scale + dy, xx = cx + col * scale + dx;
            if (xx >= 0 && xx < w && yy >= 0 && yy < h) px[yy * w + xx] = c;
          }
        }
      }
      cx += 6 * scale;
    }
  };
  return { w, h, px, fillRect, strokeRect, hLine, vLine, text };
}

function buildOrdersForm(outDir, paper, wIn, hIn) {
  const c = makeCanvas(wIn, hIn);
  const m = 0.5, right = wIn - m, bodyW = right - m;
  // Clean geometric frame — completely independent of any institutional form
  c.strokeRect(m, 0.45, bodyW, hIn - 1.15, 0.02, 1);
  c.text('GENERIC HOSPITAL DOWNTIME ORDER SHEET', m + 0.14, 0.62, 3, 1);
  c.text(`PAPER FORMAT: ${paper.toUpperCase()} - TEMPLATE ONLY`, m + 0.14, 0.86, 2, 2);
  // Patient sticker / bed box (top right)
  const lblX = right - 2.35, lblW = 2.25;
  c.strokeRect(lblX, 0.52, lblW, 0.92, 0.015, 1);
  c.text('PATIENT LABEL / BED', lblX + 0.1, 0.6, 2, 2);
  // Metadata band (allergies, weight, renal)
  const bandY = 1.56;
  c.hLine(m, right, bandY, 0.018, 1);
  c.vLine(m + bodyW * 0.56, bandY, bandY + 0.78, 0.014, 1);
  c.hLine(m, right, bandY + 0.78, 0.018, 1);
  c.text('ALLERGIES:', m + 0.12, bandY + 0.08, 2, 1);
  c.text('WEIGHT / RENAL:', m + bodyW * 0.56 + 0.12, bandY + 0.08, 2, 1);
  // Orders area
  const ordY = 2.42, sigY = hIn - 1.48;
  c.text('CLINICAL ORDERS (PRINT AND SIGN BY HAND)', m + 0.12, ordY + 0.06, 2, 1);
  c.hLine(m, right, ordY + 0.24, 0.012, 1);
  for (let y = ordY + 0.58; y < sigY - 0.15; y += 0.34) c.hLine(m + 0.08, right - 0.08, y, 0.008, 2);
  // Signature block
  c.hLine(m, right, sigY, 0.018, 1);
  c.text('PRESCRIBER SIGNATURE: ________________________  DATE/TIME: ____________', m + 0.12, sigY + 0.22, 2, 1);
  c.text('RN VERIFICATION: _____________________________  DATE/TIME: ____________', m + 0.12, sigY + 0.52, 2, 1);

  const imgName = `generic-orders-${paper}.png`;
  fs.writeFileSync(path.join(outDir, imgName), encodeIndexedPng(c.w, c.h, c.px, false));
  const json = {
    label: { x: Number((lblX + 0.12).toFixed(2)), y: 0.92, w: Number((lblW - 0.24).toFixed(2)), h: 0.24, fs: 12, lh: 0.24 },
    use: 'orders',
    title: `Generic Downtime Order Sheet (${paper.toUpperCase()})`,
    w: wIn,
    h: hIn,
    img: imgName,
    zones: [
      { k: 'stat', x: Number((m + 2.8).toFixed(2)), y: 0.96, w: 1.9, h: 0.45, fs: 28, lh: 0.45 },
      { k: 'allergies', x: Number((m + 0.12).toFixed(2)), y: 1.78, w: Number((bodyW * 0.56 - 0.24).toFixed(2)), h: 0.52, fs: 10, lh: 0.17 },
      { k: 'weight', pre: 'Weight: ', x: Number((m + bodyW * 0.56 + 0.12).toFixed(2)), y: 1.78, w: Number((bodyW * 0.44 - 0.24).toFixed(2)), h: 0.22, fs: 10.5, lh: 0.2 },
      { k: 'renal', pre: 'Renal: ', x: Number((m + bodyW * 0.56 + 0.12).toFixed(2)), y: 2.02, w: Number((bodyW * 0.44 - 0.24).toFixed(2)), h: 0.24, fs: 9.5, lh: 0.2 },
      { k: 'orders', x: Number((m + 0.14).toFixed(2)), y: 2.74, w: Number((bodyW - 0.28).toFixed(2)), h: Number((sigY - 2.86).toFixed(2)), fs: 10.5, lh: 0.22 }
    ]
  };
  fs.writeFileSync(path.join(outDir, `generic-orders-${paper}.json`), JSON.stringify(json, null, 2) + '\n');
}

function buildNoteForm(outDir, paper, wIn, hIn) {
  const make = (plain, transparent) => {
    const c = makeCanvas(wIn, hIn);
    const m = 0.55, right = wIn - m, bodyW = right - m;
    c.strokeRect(m, 0.48, bodyW, hIn - 1.12, 0.02, 1);
    c.text('GENERIC CLINICAL PROGRESS NOTE', m + 0.14, 0.64, 3, 1);
    c.text('PAGE       OF', m + 2.4, 1.38, 2, 1);
    const lblX = right - 2.25, lblW = 2.15;
    c.strokeRect(lblX, 0.54, lblW, 0.88, 0.015, 1);
    c.text('PATIENT LABEL / BED', lblX + 0.1, 0.62, 2, 2);
    const topRule = 1.72, botY = hIn - 0.82;
    c.hLine(m, right, topRule, 0.018, 1);
    if (!plain) {
      c.text('DATE', m + 0.12, topRule + 0.1, 2, 1);
      c.text('TIME', m + 0.85, topRule + 0.1, 2, 1);
      c.text('CLINICAL NOTE', m + 1.55, topRule + 0.1, 2, 1);
      c.hLine(m, right, topRule + 0.34, 0.014, 1);
      c.vLine(m + 0.76, topRule, botY, 0.012, 2);
      c.vLine(m + 1.44, topRule, botY, 0.012, 2);
      const pitch = 0.32;
      for (let i = 1; i <= 23; i++) {
        const y = topRule + 0.34 + i * pitch;
        if (y < botY) c.hLine(m, right, y, 0.008, 2);
      }
    }
    return encodeIndexedPng(c.w, c.h, c.px, transparent);
  };
  fs.writeFileSync(path.join(outDir, `generic-note-${paper}.png`), make(false, false));
  fs.writeFileSync(path.join(outDir, `generic-note-${paper}-plain.png`), make(true, false));
  fs.writeFileSync(path.join(outDir, `generic-note-${paper}-typed.png`), make(false, true));
  fs.writeFileSync(path.join(outDir, `generic-note-${paper}-plain-typed.png`), make(true, true));
  const m = 0.55, right = wIn - m, lblX = right - 2.25, lblW = 2.15;
  const json = {
    label: { x: Number((lblX + 0.12).toFixed(2)), y: 0.92, w: Number((lblW - 0.24).toFixed(2)), h: 0.24, fs: 12, lh: 0.24 },
    use: 'note',
    title: `Generic Clinical Progress Note (${paper.toUpperCase()})`,
    w: wIn,
    h: hIn,
    img: `generic-note-${paper}.png`,
    plain: `generic-note-${paper}-plain.png`,
    typedImg: `generic-note-${paper}-typed.png`,
    plainTypedImg: `generic-note-${paper}-plain-typed.png`,
    x: Number((m + 1.52).toFixed(2)),
    right: Number((right - 0.12).toFixed(2)),
    rule: 2.06,
    pitch: 0.32,
    rows: 23,
    frame: [Number((m + 0.12).toFixed(2)), 1.82, Number((right - 0.12).toFixed(2)), Number((hIn - 0.88).toFixed(2))],
    page: [[Number((m + 2.88).toFixed(2)), Number((m + 3.24).toFixed(2))], [Number((m + 3.58).toFixed(2)), Number((m + 3.94).toFixed(2))]],
    pageY: 1.54,
    zones: []
  };
  fs.writeFileSync(path.join(outDir, `generic-note-${paper}.json`), JSON.stringify(json, null, 2) + '\n');
}

const targetDir = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(import.meta.dirname, '../packs/generic/forms');
fs.mkdirSync(targetDir, { recursive: true });
buildOrdersForm(targetDir, 'letter', 8.5, 11);
buildNoteForm(targetDir, 'letter', 8.5, 11);
buildOrdersForm(targetDir, 'a4', 8.27, 11.69);
buildNoteForm(targetDir, 'a4', 8.27, 11.69);
console.log('Generated clean generic Letter & A4 forms in', targetDir);
