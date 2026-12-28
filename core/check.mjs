// Static safety checks on core JS sources (no Safari-incompatible regex lookbehinds).
import fs from 'node:fs'; import path from 'node:path';
const srcDir = path.join(import.meta.dirname, 'src');
const errs = [];
for (const f of fs.readdirSync(srcDir).filter(x => x.endsWith('.js'))) {
  const t = fs.readFileSync(path.join(srcDir, f), 'utf8');
  if (/\(\?<[=!]/.test(t)) errs.push(`${f}: contains regex lookbehind unsupported in older mobile Safari`);
}
if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
console.log('core check ok');
