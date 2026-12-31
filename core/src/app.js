// REVIEWED: set in your hospital pack.json after Pharmacy & Medical Staff approval. Empty string keeps the unapproved DRAFT warning visible.
const REVIEWED = (typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.reviewed !== undefined) ? PACK_CONFIG.reviewed : '';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
const byName = new Map(LIB.map(e => [e.n, e]));

// Display clock (uses optional --sync server offset when enabled; air-gapped QR merges use per-record IDs + per-device version vectors, never wall clocks).
const clock = () => Date.now() + (loadMeta().off || 0);
const ago = t => { const h = (clock() - t) / 3600e3; return h < 1 ? `${Math.max(1, Math.round(h * 60))} min ago` : h < 48 ? `${Math.round(h)} h ago` : `${Math.round(h / 24)} days ago`; };
/* ---- packets: one patient's orders and notes, kept only in this browser, one storage key each ---- */
const KEY = STORE_PFX + ':', KEEP_DAYS = 7, H = 3600e3;
let storeOK = true;
function packets() {
  try { return Object.keys(localStorage).filter(k => k.startsWith(KEY)).map(k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }).filter(p => p && p.id && Array.isArray(p.orders)); }
  catch { return []; }
}
let seen = { id:'', json:'' }; // the open packet exactly as this tab last read or wrote it
function adopt(p) { S = p; seen = { id:p.id, json: localStorage.getItem(KEY + p.id) || '' }; }
function put(p) { if (typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.demo && (typeof isDemoPacketAllowed !== 'function' || !isDemoPacketAllowed(p))) return false; if (wiped() || (typeof vaultBlocked === 'function' && vaultBlocked())) { storeOK = false; return false; } try { const row = !SYNC && !document.querySelector('meta[name="icu-station"]') ? { ...p, localOnly:true } : p; const j = JSON.stringify(row); localStorage.setItem(KEY + p.id, j); clearTeamDelete('p' + p.id); if (p.id === S.id) seen = { id:p.id, json:j }; storeOK = true; syncSoon(); if (typeof markVaultDirty === 'function') markVaultDirty(); } catch { storeOK = false; } return storeOK; }
function drop(id) { if (wiped() || (typeof vaultBlocked === 'function' && vaultBlocked())) return; try { markTeamDelete('p' + id); localStorage.removeItem(KEY + id); syncSoon(); if (typeof markVaultDirty === 'function') markVaultDirty(); } catch {} }
function newCode() {
  const used = new Set(packets().map(p => p.code)), A = 'ACDEFHJKMNPRTVWXY347'; let c;
  do c = Array.from({ length:3 }, () => A[Math.floor(Math.random() * A.length)]).join(''); while (used.has(c));
  return c;
}
// Beds are remembered so the next round starts filled in. `ep` ties packets to one patient's stay in the bed.
const BED = STORE_PFX + 'bed:', bedKey = b => BED + b.trim().toLowerCase().replace(/^(bed|room)\s*/, '').replace(/\s+/g, ' ');
function beds() { try { return Object.keys(localStorage).filter(k => k.startsWith(BED)).map(k => { try { return JSON.parse(localStorage[k]); } catch { return null; } }).filter(b => b && b.bed && b.ep); } catch { return []; } }
const bedRec = b => b ? beds().find(x => bedKey(x.bed) === bedKey(b)) : null;
function forgetBed(b) { if (wiped() || (typeof vaultBlocked === 'function' && vaultBlocked())) return; try { const k = bedKey(b); markTeamDeleteBed(k); localStorage.removeItem(k); syncSoon(); if (typeof markVaultDirty === 'function') markVaultDirty(); } catch {} }
const FACTS = ['wt','ht','sex','all','renal'], sameFacts = (a, b) => FACTS.every(k => (a[k] || '') === (b[k] || ''));
function rememberBed(p, force, isImport) { // force: this person has just said who is in the bed
  if (typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.demo) return 0;
  if (wiped() || (typeof vaultBlocked === 'function' && vaultBlocked())) return 0;
  if (!force && beds().some(b => b.ep === p.ep && bedKey(b.bed) !== bedKey(p.bed))) return 0; // orders arriving from a phone never move a patient: strayed() stops them from printing until a person says which bed
  const old = bedRec(p.bed); if (!force && old && (old.ep !== p.ep || (isImport ? sameFacts(old, p) : old.upd > p.made))) return 0;
  const upd = Math.max(force || isImport ? clock() : p.made, old ? old.upd + 1 : 0);
  beds().forEach(b => { if (b.ep === p.ep && bedKey(b.bed) !== bedKey(p.bed)) forgetBed(b.bed); });
  try { const k = bedKey(p.bed), factAt = typeof stampFactAt === 'function' ? stampFactAt(p, old, !!isImport) : undefined, rec = { bed:p.bed, ep:p.ep, wt:p.wt, ht:p.ht, sex:p.sex, all:p.all, renal:p.renal, upd, ...(factAt ? { factAt } : {}), ...(!SYNC && !document.querySelector('meta[name="icu-station"]') ? { localOnly:true } : {}) }; localStorage.setItem(k, JSON.stringify(rec)); clearTeamDeleteBed(k); syncSoon(); if (typeof markVaultDirty === 'function') markVaultDirty(); return upd; }
  catch { storeOK = false; return 0; }
}
const earlier = p => packets().filter(x => x.ep === p.ep && x.id !== p.id && x.stage !== 'draft').sort((a, b) => b.made - a.made);
const newId = () => clock().toString(36) + Math.random().toString(36).slice(2, 7).padEnd(5, '0');
// Text that looks like a patient identifier. Such a packet cannot be printed, sent or shared until it is removed.
const MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?', BORN = '(?:19\\d\\d|200\\d)';
const IDS = [[/\b(MRN|DOB|SSN)(?=\b|\d|_)|\bM\.R\.N|\bD\.O\.B|\bMR ?#|\b(date of birth|medical record|social security)\b|\bborn (on |in )?\d/i, 'an MRN, DOB or SSN'], [/\b[a-z]?\d{7,}\b|# ?\d{5,}|\b(?:acct\.?|account) ?#?\d{4,}|(?:^|[^:\w])(?!\d{1,3}0{3,}\b)\d{6}\b(?! ?(units?|mg|mcg|ng|pg|mL|copies|cells|CFU)\b|\/)/i, 'a long number, like an MRN or account number'], [/(?:\(\d{3}\) ?|\b\d{3}[-. ])\d{3}[-. ]\d{4}\b/, 'a phone number'], [/\b\d{3}-\d{2}-\d{4}\b/, 'a Social Security number'], [/[\w.+-]+@[\w-]+\.\w+/, 'an email address'],
  [new RegExp(`(?:^|\\D)\\d{1,2}[/-]\\d{1,2}[/-](?:19\\d\\d|200\\d|201\\d)(?!\\d)|(?:^|[^\\d./-]|[^\\d][./-])\\d{1,2}[/-]\\d{1,2}[/-][3-9]\\d(?!\\d|%|[/-]\\d)|\\b\\d{1,2}\\.\\d{1,2}\\.${BORN}\\b|\\b${BORN}[-/.]\\d{1,2}[-/.]\\d{1,2}\\b|\\b${MONTH} \\d{1,2}(st|nd|rd|th)?,? ${BORN}\\b|\\b\\d{1,2} ${MONTH},? ${BORN}\\b`, 'i'), 'a birth date'], [/\b(Mr|Mrs|Ms|Miss)\b\.?\s+[A-Z][a-z]+|\b[Mm]rs\b\.?\s+[a-z]{2,}|\bmr\.\s+[a-z]{2,}/, 'a patient name'], [/\b\d{1,5} ([A-Za-z]+ ){1,3}(street|avenue|boulevard|blvd|lane|road)\b/i, 'an address']];
function idHits(p) { const t = [p.bed, p.wt, p.ht, p.all, p.renal, ...p.orders.flatMap(o => Object.values(o.v)), ...Object.values(p.notes).flatMap(n => Object.values(n))].filter(x => typeof x === 'string'); return IDS.filter(([r]) => t.some(x => r.test(x))).map(x => x[1]); }
const fresh = () => ({ by: me(), ep: newId(), id: newId(), code: newCode(), bed:'', stage:'draft', made: clock(), printed:[], wt:'', ht:'', sex:'', all:'', renal:'', orders:[], notes:{} });
const usedNotes = p => NOTES.filter(n => n[1].some(([l,, st]) => { const t = ((p.notes[n[0]] || {})[l] || '').trim(); return t && t !== (st || '').trim(); }));
const hasContent = p => p.orders.length > 0 || usedNotes(p).length > 0;
const WARD = /^(bed|room|rm|icu|cvicu|cvi|ccu|micu|sicu|nicu|ticu|nsicu|cticu|csicu|picu|pcu|pacu|imc|sdu|obs|tele|cath|surg|med|cvu|ccl|neuro|trauma|burn|ortho|onc|stepdown|iso|left|right|pod|bay|unit|east|west|north|south|main|tower|hall|annex)$/i; // words a bed may hold. Anything else longer than two small letters may be a name
const bedProblem = b => !b ? 'Enter a bed or room number first' : b.length > 10 ? 'Bed number is too long (max 10 characters). Shorten it, such as CVI 1234B' : !/\d/.test(b) || (b.match(/\p{L}+/gu) || []).some(w => w.length >= 5 && !WARD.test(w)) ? 'Use only a bed or room number, such as 12 or ICU 4B. No names' : '';
const nameish = b => !bedRec(b) && (b.match(/\p{L}+/gu) || []).some(w => w.length > 2 && !WARD.test(w) && (w !== w.toUpperCase() || w.length > 4)) ? 'That looks like a name. Use only the bed or room number, such as 12 or ICU 4B. Write a unit name in capitals' : '';
const normBed = b => { const raw = String(b || '').trim().replace(/^(bed|room)\b\s*/i, '').replace(/\s+/g, ' '); return nameish(raw) ? raw : raw.toUpperCase(); };
const bedParts = b => { const m = /^(.*?)[^a-z0-9]*0*(\d+)[^a-z0-9]*([a-z]?)[^a-z0-9]*$/.exec(b.trim().toLowerCase()); return m && [m[1].replace(/[^a-z0-9]/g, '').replace(/^(bed|room|rm)/, ''), m[2] + m[3]]; };
function twin(b, but) { // a bed already in use that may be this one written another way: 12, 012, ICU 12, Rm 12. ICU-A 12 and ICU-B 12 stay two beds
  if (bedProblem(b) || bedRec(b)) return ''; const x = bedParts(b); if (!x) return ''; // but: this patient's own bed does not count
  return [...beds(), ...packets().filter(p => p.stage !== 'archived' && p.id !== S.id && hasContent(p) && !bedProblem(p.bed))].filter(p => !but || p.ep !== but).map(q => q.bed).find(q => { const y = bedKey(q) !== bedKey(b) && bedParts(q); return y && x[1] === y[1] && (x[0] === y[0] || [x[0], y[0]].some(w => !w || w === 'icu')); }) || '';
}
const label = p => `Bed ${p.bed || '?'} / ${p.code}`;
let S = fresh(), tab = 'beds', cat = '', query = '', setQ = '', setIx = -1, picks = new Set(), prev = null, msg = '', shown = { t:'', at:0 }, textOnly = false;

/* ---- doses ---- */
const exact = s => /^\d+(\.\d+)?$/.test(s) ? parseFloat(s) : NaN;
const wt = () => { const w = exact(S.wt); return w >= 30 && w <= 300 ? w : 0; };
const pbw = () => { const h = exact(S.ht); return S.sex && h >= 140 && h <= 215 ? (S.sex === 'M' ? 50 : 45.5) + 0.91 * (h - 152.4) : 0; };
// Adjusted weight = ideal + 0.4 x (actual - ideal). An order with hw (heparin) uses the weight its prescriber picked, never a default.
const adjw = () => { const i = pbw(), w = wt(); return i && w > i ? Math.round((i + 0.4 * (w - i)) * 10) / 10 : 0; };
const wtOf = o => { const e = byName.get(o.n); if (e && e.ibw) return wt() && pbw() ? Math.min(wt(), Math.round(pbw() * 10) / 10) : 0; if (!e || !e.hw) return wt(); const x = (o.v.w || '').trim(); return x === 'actual body weight' ? wt() : x === 'adjusted body weight' ? adjw() : 0; };
const num = x => (Math.round(x * 100) / 100).toLocaleString('en-US');
function parseKg(v) {
  const m = /^@([\d.]+) ([^|]*?)\/kg([^|]*)(.*)$/.exec(v || ''); if (!m) return null;
  const o = { k:+m[1], u:m[2], tail:m[3], r:1, m:0 };
  m[4].split('|').forEach(p => { if (p[0] === 'r') o.r = +p.slice(1); if (p[0] === 'm') o.m = +p.slice(1); });
  return o;
}
const kgLabel = v => { const o = parseKg(v); return o ? `${o.k} ${o.u}/kg${o.tail}` : v; };
function dose(v, blank, w = wt()) {
  const o = parseKg(v);
  if (o) {
    const cap = o.m ? `, maximum ${num(o.m)} ${o.u}${o.tail}` : '';
    if (blank) return `${kgLabel(v)} = ________ ${o.u}${o.tail}${cap}`;
    if (!w) return '';
    let x = Math.round(o.k * w / o.r) * o.r, hit = o.m && x >= o.m;
    if (hit) x = o.m;
    return `${num(x)} ${o.u}${o.tail} (${kgLabel(v)} x ${num(w)} kg${hit ? ', at maximum' : ''})`;
  }
  return blank ? v : String(v || '').replace(/(\d+) mL\/kg predicted body weight = ____ mL/, (a, n) => pbw() ? `${Math.round(n * pbw())} mL (${n} mL/kg x predicted body weight ${num(Math.round(pbw() * 10) / 10)} kg)` : a);
}

/* ---- order model ---- */
const PRI = ['STAT', 'Routine', 'Now']; // every ICU order is STAT unless changed
const isLab = e => e.c === 'Labs';
// Nightly is offered for every medicine given on a repeating schedule, last and never by itself. Not for one-time doses, fluids, correction scales or fixed protocols.
const freqs = e => !e.f.some(f => /nightly|bedtime/i.test(f)) && e.f.some(f => /^(daily|(twice|three times) daily|every \d+ hours?)$/.test(f)) && !/correction scale|alcohol withdrawal|for hypotension/.test(e.n) ? [...e.f, 'nightly'] : e.f;
const chipText = (k, x) => k === 'f' && x === 'nightly' ? 'nightly (QHS)' : kgLabel(x); // QHS is only on the button: it can be misread as hourly, so paper says nightly
function fields(e) {
  const tail = [['i','Instructions', e.i ? [e.i] : []], ['pri','Priority', isLab(e) ? ['STAT'] : PRI, 1]]; // downtime labs are always STAT
  const nm = e.wi && e.kind === 'med' ? [['name','Medication name',[],1]] : [];
  if (e.kind === 'med') return [...nm, ['d','Dose',e.d,1], ['r','Route',e.r,1], ['f','Frequency',freqs(e),1], ['prn','As needed for (leave empty if scheduled)',e.p || []], ['stop','Stop after',['1 dose','24 hours','48 hours','5 days','7 days']], ...tail];
  if (e.own) return [...e.own, ...tail];
  if (e.kind === 'drip') return [['st','Start at',e.st,1], ['ti','Titration',e.ti,1], ['g','Goal',e.g,1], ['mx','Maximum',e.mx,1], ['conc','Concentration',[...(e.cn || []), 'Hospital standard'],1], ...tail];
  return [...e.fields.map(f => [f[0], f[0], f[1], f[2]]), ...tail];
}
let lastOid = 0; const orderId = () => lastOid = Math.max(lastOid + 1, clock() * 1000 + Math.floor(Math.random() * 1000)); // never twice, even for a whole set added in one tap
function make(e, ov = {}) {
  const v = {};
  fields(e).forEach(([k,,opts,req]) => { v[k] = req || k === 'i' ? (opts[0] || '') : ''; });
  if (e.kind === 'med') v.prn = e.pd ? e.p[0] : '';
  if (e.kind === 'other') { e.fields.forEach(f => { v[f[0]] = f[1][0] || ''; }); if (e.blank0) v[e.fields[0][0]] = ''; }
  return { id: orderId(), n: e.n, v: { ...v, ...ov } };
}
const PLAIN = new Set(['Order','When','Frequency','Timing','Order to stop','Medication','If','Status','Service','Amount','Study','Use']);
const val = (o, k, blank) => dose(o.v[k], blank, wtOf(o)) || (blank ? '____________' : '');
function text(o, blank) {
  const e = byName.get(o.n), v = k => val(o, k, blank), has = k => !!o.v[k]; if (!e) return `${o.n}: ${GONE}`;
  if (e.tpl) { let t = e.tpl; // a fixed-rate drip must not read "titrate"
    if (/^do not titrate/i.test(o.v.ti || '')) t = t.replace('If ordered to titrate, initiate at', 'Start at').replace('Titration instructions: Initiate at', 'Start at').replace(/ to achieve (and maintain )?specified target/, '');
    const W = wtOf(o); return t.replace(/\{(#?@[^}]+|\w+)\}/g, (_, k) => k[0] === '#' ? (W && !blank ? dose(k.slice(1), 0, W).replace(/ \(.*$/, '') : `____ ${parseKg(k.slice(1)).u}${parseKg(k.slice(1)).tail}`) : k === 'kg' ? `${W && !blank ? num(W) : '____'} kg` : k[0] === '@' ? dose(k, blank, W) || `${kgLabel(k)} = ________` : k === 'i' ? o.v.i || '' : v(k)).replace(/ +$/gm, ''); }
  let s;
  if (e.kind === 'med') s = `${e.wi ? v('name') : e.n}${e.b ? ` (${e.b})` : ''} ${v('d')} ${v('r')} ${v('f')}${has('prn') ? ` as needed for ${o.v.prn}` : ''}.${has('stop') ? ` Stop after ${o.v.stop}.` : ''}`;
  else if (e.kind === 'drip') s = `${e.n}${e.b ? ` (${e.b})` : ''} IV infusion. Start at ${v('st')}. ${v('ti').replace(/\.$/, '')}. Goal: ${v('g')}. Maximum: ${v('mx')}. Concentration: ${v('conc')}.`;
  else s = `${e.wi ? '' : e.n}${e.fields.length && !e.wi ? ': ' : ''}` + e.fields.filter(f => has(f[0]) || (blank && f[2])).map(f => e.wi || PLAIN.has(f[0]) ? v(f[0]) : `${f[0]}: ${v(f[0])}`).join('. ') + '.';
  if (has('i')) s += ' ' + o.v.i;
  return s.replace(/\.\.(?!\.)/g, '.');
}
const brief = t => t.includes('\t') ? t.slice(0, t.lastIndexOf('\n', t.indexOf('\t'))).replace(/\n[^\n]*:$/, '') + '\nThe dosing table and nursing instructions print with this order.' : t; // on screen; paper always gets the full text
const rich = t => !t.includes('\t') ? esc(t) : t.split('\n').map(l => l.includes('\t') ? `<span class="tr t${l.split('\t').length}">${l.split('\t').map(c => `<b>${esc(c)}</b>`).join('')}</span>` : `<span class="ln2">${esc(l)}</span>`).join('');
const UNSAFE = [[/\d\s*(U|IU)\b/, 'write "units", not U or IU'], [/\bQ\.?O\.?D\b|\bQ\.?D\b/i, 'write "daily" or "every other day"'], [/\bq\.? ?h\.? ?s\b/i, 'write "nightly", not QHS'], [/\bMS\b|MSO4|MgSO4/, 'write "morphine" or "magnesium"'], [/(^|[^\d.,])\.\d/, 'put a zero before the decimal point'], [/\d\.0+(?!\d)/, 'remove the zero after the decimal point'], [/µg|\bug\b/, 'write "mcg"']];
const unitOf = s => (/(mcg|ng|mg|(?:milli)?units?|mL)(\/kg)?\/(min|hour)/.exec(s || '') || [''])[0].replace('units','unit');
const GONE = 'This order is no longer in the list. Remove it and order it again';
const NEEDWT = 'Enter weight to calculate the dose';
function problems(o) {
  const e = byName.get(o.n), out = []; if (!e) return [GONE];
  fields(e).forEach(([k, l,, req]) => {
    const raw = o.v[k], t = dose(raw, 0, wtOf(o));
    if (!req) { if ((raw || '').includes('____')) out.push(`${l}: fill in the ____`); return; }
    if (!raw || !raw.trim()) out.push(`${l} is missing`);
    else if (!t) { if (!e.hw) out.push(e.ibw ? 'Enter weight, height (140-215 cm) and sex: this dose uses ideal body weight' : NEEDWT); }
    else if (t.includes('____')) out.push(`${l}: fill in the ____`);
  });
  if (e.rate && o.v.d && !o.v.d.includes('____') && !/\d mL\/hour\b/.test(o.v.d)) out.push('Enter the rate in mL/hour');
  if (e.big) { const x = first(o.v.mx); if (x && x[0] > e.big[0] && !(o.v.conc || '').includes(e.big[1])) out.push(`A maximum above ${e.big[0]} ${x[1]} needs the concentrated strength`); }
  if (e.kind === 'drip' && !e.own) { const x = first(dose(o.v.st)); if (x && !(x[0] >= (e.mn || 0) && x[0] > 0)) out.push(e.mn ? `Start is below ${e.mn} ${x[1]}` : 'Start is zero'); }
  if (e.tpl && e.tpl.includes('{@') && !wt()) out.push(NEEDWT);
  else if (e.hw && (o.v.w || '').trim() && !wtOf(o)) out.push(o.v.w.trim() !== 'adjusted body weight' ? 'Weight to use must be actual body weight or adjusted body weight' : !pbw() ? 'Adjusted weight needs height (140-215 cm) and sex on the main screen' : 'This patient is not above ideal weight. Use actual body weight');
  if (e.hw && o.v.b && !/^none$/i.test(o.v.b.trim())) { const x = first(dose(o.v.b, 0, wtOf(o))); if (wtOf(o) && !(x && x[0] >= 1000 && /^[\d,]+ units( \([^()]*\))?$/i.test(dose(o.v.b, 0, wtOf(o)).trim()))) out.push('Initial bolus must be one amount of 1,000 units or more, or None'); else if (x && x[0] > e.hw) out.push(`Initial bolus is above the ${num(e.hw)} unit maximum`); }
  if (e.wmin && wt() && wt() < e.wmin) out.push(`Not for patients under ${e.wmin} kg: the bag volumes differ. Call pharmacy`);
  if (e.top) { const x = first(o.v.st); if (o.v.st && !(x && x[0] > 0 && x[0] <= e.top && x[1] === 'mg/kg/hour')) out.push(`Start must be in mg/kg/hour, above 0 and no more than ${e.top}`); }
  if (/central line only/i.test(o.v.conc || '') && /peripheral/i.test(o.v.mx || '')) out.push('This concentration is for a central line only. Change the concentration or the maximum');
  if (e.any && !e.fields.some(([k]) => (o.v[k] || '').trim())) out.push('Fill in at least one limit');
  if (isBlood(o.n) && e.fields[0][0] === 'Amount' && o.v.Amount && !(e.fields[0][1].includes(o.v.Amount.trim()) || (/^[1-9]\d?(?: ?[a-z-]+)?(?: [a-z-]+){0,2}\.?$/i.test(o.v.Amount.trim()) && !/\b(and|or|to|half|quarter|plus|a|then|another|more|each|per|repeat|x)\b/i.test(o.v.Amount)))) out.push('Amount must be a whole number of units, such as 2 units. Put anything else in Instructions');
  if (isBlood(o.n) && o.v['Special request'] && !Object.hasOwn(bloodForm().checks, o.v['Special request'].trim())) out.push('Choose one of the listed special requests; put anything else in Instructions');
  const NUM = /\d/, UNIT = /\d ?(mg|mcg|ng|g|units?|mEq|mmol|mL|tablets?|patch|patches|capsules?|puffs?|drops?|lozenges?|suppository|sprays?|L|liters?)\b/i;
  if (e.kind === 'med' && o.v.d && !parseKg(o.v.d)) {
    if (NUM.test(o.v.d) && !UNIT.test(o.v.d) && !o.v.d.includes('____')) out.push('Dose needs a unit, such as mg');
    else if (!NUM.test(o.v.d) && !/pharmacy/i.test(o.v.d)) out.push('Dose needs a number');
    if (/(\/|\bper) ?(kg|kilo)/i.test(o.v.d) && !/ x [\d,.]+ kg/.test(o.v.d)) out.push('Write the final calculated dose, not a per-kg dose');
  }
  if (e.kind === 'med' && o.v.d && !parseKg(o.v.d)) { // mg typed for mcg is a thousand-fold error; 0.125 mg for 125 mcg is not
    const got = amounts(o.v.d), use = usual(e), same = got.filter(x => use[x.dim]);
    if (same.some(x => x.n > 30 * use[x.dim][1] || x.n < use[x.dim][0] / 30)) out.push(`${o.v.d.trim()} is far outside the usual dose. Check the number and the unit`);
    if (use.unit && got.length && !got.some(x => x.dim === 'unit')) out.push(`${e.n} is ordered in units. Check the dose unit`);
  }
  if (e.kg && o.v.d) { const w = wt(), mg = mostMg(plain(o.v.d)), h = timesADay(o.v.f);
    if (!w) out.push(NEEDWT); else if (w < e.kg.under) { if (mg > e.kg.one * w + 25) out.push(`${num(mg)} mg is above ${e.kg.one} mg/kg for ${num(w)} kg. Use the weight-based dose`); if (h && mg * h > e.kg.day * w) out.push(`${num(mg * h)} mg per day is above ${e.kg.day} mg/kg per day for ${num(w)} kg`); } }
  if (e.kind === 'drip') ['st','mx'].forEach(k => { const x = o.v[k] || ''; if (!parseKg(x) && NUM.test(x) && !/\d ?(mcg|mg|ng|g|(?:milli)?units?|mL|mEq)(\/kg)?\/(min|hour)/.test(x)) out.push(`${k === 'st' ? 'Start' : 'Maximum'} needs a full unit, such as mcg/kg/min or mg/hour`); });
  if (e.kind !== 'other' && ['d','st','mx','ti','b'].some(k => /(^|[^\d,])\d{1,3},\d{1,2}(?!\d)/.test(o.v[k] || ''))) out.push('Use a point for decimals, such as 2.5, not a comma');
  Object.values(o.v).forEach(x => { // calculated text that was then edited by hand keeps the old weight
    const a = / x ([\d,.]+) kg/.exec(x || ''), b = /predicted body weight ([\d.]+) kg/.exec(x || '');
    if (a && parseFloat(a[1].replace(/,/g, '')) !== +(Math.round(wtOf(o) * 100) / 100)) out.push('This dose was calculated for a different weight. Pick the dose again');
    if (b && +b[1] !== Math.round(pbw() * 10) / 10) out.push('Tidal volume was calculated for a different height or sex. Pick it again');
  });
  if (isLab(e) && o.v.pri && o.v.pri !== 'STAT') out.push('Downtime labs must be STAT. Change the priority');
  else if (o.v.pri && !PRI.includes(o.v.pri)) out.push('Priority must be Routine, STAT or Now. Put other wording in Instructions'); // teammates' devices refuse anything else
  if (e.own && o.v.col && !o.v.col.includes('____') && !/^[A-F]$/.test(o.v.col.trim())) out.push('Starting column must be one letter, A to F');
  if (e.own && o.v.target && !o.v.target.includes('____')) { const r = /^(\d{2,3})-(\d{2,3})$/.exec(o.v.target.trim()); if (!r || +r[1] < 70 || +r[2] <= +r[1] || +r[2] > 360) out.push('Target range must be two numbers in mg/dL, such as 140-180'); }
  ['Timing','Urgency'].forEach(k => { if (o.v.pri === 'STAT' && /^routine$/i.test((o.v[k] || '').trim())) out.push(`${k} says Routine but the priority is STAT. Change one of them`); });
  out.push(...perDay(o));
  if (o.n === 'vancomycin maintenance' && !/pharmacy/i.test(o.v.d || '') && o.v.f === 'per pharmacy') out.push('Choose a frequency for this dose');
  if (e.kind === 'drip') { const a = highest(plain(o.v.st).replace(/\(.*?\)/g, '')) || first(dose(o.v.st)), b = first(o.v.mx); if (!e.own && /\d ?(-|\u2013|to) ?\.?\d/.test(plain(o.v.st).replace(/\(.*?\)/g, ''))) out.push('Start must be one rate, not a range'); if (a && b && a[1] === b[1] && a[0] > b[0]) out.push('Start is above the maximum'); }
  if (e.kind === 'drip' && !parseKg(o.v.st)) {
    const u = new Set(['st','ti','mx'].map(k => unitOf(o.v[k])).filter(Boolean));
    if (u.size > 1) out.push('Start, titration and maximum use different units');
  }
  return out;
}
const first = t => { const m = /^([\d,.]+) ?([a-z]+[^ ]*)/i.exec((t || '').trim()); return m ? [parseFloat(m[1].replace(/,/g, '')), m[2]] : null; };
const COUNT = { one:1, two:2, three:3, four:4, five:5, six:6, eight:8, twelve:12 };
const words = t => String(t || '').toLowerCase().replace(/\s+/g, ' ').trim().replace(/[.,;]+$/, '').replace(/\b(one|two|three|four|five|six|eight|twelve)\b/g, x => COUNT[x]);
function timesADay(f) { // the most doses a day; 0 = not a repeating dose, NaN = cannot tell. Every word must be understood: "with meals and at bedtime" is four doses, not one
  let t = words(f); if (!t || /^(per pharmacy|pharmacy to dose)$/.test(t)) return 0;
  const extra = /,? ?(\(?as needed\)?|\(?prn\)?|(as needed|prn) for (?!.*(every|dose|time))[a-z ,]+|if needed|around the clock|while awake|scheduled|(for|x) ?(up to )?\d+ (days?|hours?|doses?))$/; const t0 = t; while (extra.test(t)) { const s = t.replace(extra, ''); if (!s) return NaN; t = s; }
  if (t !== t0 && /^(once|now|stat|1 (time|dose)|x ?1)( only| now)?$/.test(t)) return NaN; // "once as needed" sets no limit
  let m = /^(?:every|q\.?) ?(\d+(?:\.\d+)?)(?: ?(?:-|\u2013|to|or) ?(\d+(?:\.\d+)?))? ?(h|hrs?\.?|hours?|min|minutes?)$/.exec(t); if (m) { const n = Math.min(+m[1], +(m[2] || m[1])); return n ? (m[3].startsWith('min') ? 1440 : 24) / n : NaN; }
  if (/^(hourly|every hour|qh)$/.test(t)) return 24;
  m = /^(?:x ?)?(\d+) ?(?:x|times?|doses?)? ?(?:a |per |each |\/ ?)?(?:day|daily)$/.exec(t); if (m) return +m[1];
  if (t === 'qid') return 4; if (t === 'tid') return 3; if (/^(bid|twice( daily| a day| per day)?|every morning and evening)$/.test(t)) return 2;
  return /^((once )?(daily|nightly)|once( a day| only| now)?|(every|each) (other )?(day|morning|evening|night)|(daily )?at bedtime|qhs|now|stat|1 (time|dose)( only)?|x ?1|(after|before) (each )?(dialysis|hemodialysis|hd|procedure)|on call to or)( at \d{1,2}:?\d\d)?$/.test(t) ? 1 : NaN;
}
const plain = t => dose(t).replace(/ ?\([^()]*(\/kg|kg)[^()]*\)/g, ''); // without the "(15 mg/kg x 80 kg)" working
function mostMg(t) { // the largest amount in mg this dose allows; NaN = cannot tell
  const N = '(\\d[\\d,]*(?:\\.\\d+)?)', U = ' ?(mcg|mg|g)', K = '(?:x|\u00d7|tab(?:let)?s?(?: of)?|cap(?:sule)?s?(?: of)?)', s = words(t).replace(/ ?\(\d+ (tablets?|capsules?)\)$/, '').replace(/^up to /, ''), v = (n, u) => parseFloat(n.replace(/,/g, '')) * { mcg:.001, mg:1, g:1000 }[u]; let m;
  if ((m = new RegExp(`^${N}${U}$`).exec(s))) return v(m[1], m[2]);
  if ((m = new RegExp(`^${N}(?:${U})? ?(?:-|\u2013|to|or) ?${N}${U}$`).exec(s))) return Math.max(v(m[1], m[2] || m[4]), v(m[3], m[4]));
  if ((m = new RegExp(`^(\\d+) ?${K} ?${N}${U}$`).exec(s))) return m[1] * v(m[2], m[3]);
  if ((m = new RegExp(`^(\\d+) ${N}${U} ?(?:tab(?:let)?s?|cap(?:sule)?s?)$`).exec(s))) return m[1] * v(m[2], m[3]);
  if ((m = new RegExp(`^${N}${U} ?(?:x|\u00d7) ?(\\d+)$`).exec(s))) return m[3] * v(m[1], m[2]);
  return NaN;
}
const highest = t => [...String(t || '').matchAll(/(\d[\d,]*(?:\.\d+)?|\.\d+) ?([a-z]+(?:\/[a-z]+)+)/gi)].map(m => [parseFloat(m[1].replace(/,/g, '')), m[2]]).sort((a, b) => b[0] - a[0])[0] || null;
function perDay(o) { // daily total against the entry's ceiling (mg)
  const e = byName.get(o.n); if (!e.md || !/\d/.test(o.v.d || '') || o.v.d.includes('____')) return [];
  const t = timesADay(o.v.f), mg = mostMg(plain(o.v.d)); if (!plain(o.v.d)) return [];
  if (!(mg > 0)) return ['Write the dose as one amount, such as 650 mg, so the daily total can be checked'];
  if (Number.isNaN(t)) return ['Write the frequency like "every 6 hours", so the daily total can be checked'];
  return mg * Math.max(t, 1) > e.md ? [`${num(mg * Math.max(t, 1))} mg per day is above the ${num(e.md)} mg limit`] : [];
}
const SIZE = { mg:['mass',1], mcg:['mass',.001], ng:['mass',1e-6], g:['mass',1000], unit:['unit',1], units:['unit',1], meq:['meq',1], mmol:['mmol',1], ml:['vol',1], l:['vol',1000], liter:['vol',1000], liters:['vol',1000] };
const amounts = t => [...String(t || '').matchAll(/(\d[\d,]*(?:\.\d+)?) ?(mg|mcg|ng|g|units?|mEq|mmol|mL|liters?|L)\b/gi)].map(m => { const [dim, k] = SIZE[m[2].toLowerCase()]; return { dim, n: parseFloat(m[1].replace(/,/g, '')) * k }; }); // every amount in the text, in mg, mL, units, mEq or mmol
function usual(e) { // smallest and largest usual amount, per kind of unit
  const r = {}, add = (dim, a, b) => { r[dim] = r[dim] ? [Math.min(r[dim][0], a), Math.max(r[dim][1], b)] : [a, b]; };
  [...e.d, ...(e.rg || [])].forEach(d => { const k = parseKg(d), z = k && SIZE[k.u.split(' ')[0].toLowerCase()]; if (z) add(z[0], k.k * 30 * z[1], (k.m || k.k * 300) * z[1]); else if (!k) amounts(d).forEach(x => add(x.dim, x.n, x.n)); }); return r;
}
function huge(o) { // a soft warning: well above every listed dose
  const e = byName.get(o.n); if (!e || e.kind !== 'med') return []; const use = usual(e);
  return amounts(dose(o.v.d).replace(/\(.*/, '')).some(x => use[x.dim] && x.n > 4 * use[x.dim][1]) ? [`${dose(o.v.d)} is far above the usual dose. Check it`] : [];
}
const overMax = o => { const e = byName.get(o.n), m = /([\d,.]+) ?((?:milliunits|units|mcg|mg|ng|mL)(?:\/kg)?\/(?:min|hour))/, get = t => { const x = m.exec(t || ''); return x && [parseFloat(x[1].replace(/,/g, '')), x[2]]; }; if (!e || e.kind !== 'drip' || e.own) return []; // typed above anything the source allows
  const x = get(o.v.mx), all = e.mx.map(get).filter(y => y && x && y[1] === x[1]).map(y => y[0]); return all.length && x[0] > Math.max(...all) ? [`Maximum ${o.v.mx.trim()} is above the usual limit of ${num(Math.max(...all))} ${x[1]}. Check it`] : []; };
const noKg = o => { const e = byName.get(o.n); return e && e.kind === 'drip' && !wt() && /\/kg\//.test(o.v.st || '') ? ['No weight entered: the nurse cannot set a per-kg rate without it'] : []; };
const unsafe = o => [...huge(o), ...overMax(o), ...noKg(o), ...UNSAFE.filter(([r]) => Object.values(o.v).some(x => r.test(x || ''))).map(x => x[1])];
function dupes(o) {
  const e = byName.get(o.n), out = []; if (!e) return out;
  S.orders.forEach(x => { if (x.id === o.id) return; const y = byName.get(x.n);
    if (x.n === o.n && !e.wi) out.push(`${e.n} is already on this list`);
    CONFLICTS.forEach(([l, g]) => { if (g[o.n] && g[x.n] && g[o.n] !== g[x.n]) out.push(`${l}: ${o.n} and ${x.n}`); }); });
  const load = e.hw || /loading dose/i.test(e.tpl || ''); // its loading dose would be given again, however long ago it was written
  if (load) packets().filter(p => p.id !== S.id && p.ep === S.ep && clock() - p.made >= 24 * H).forEach(p => { if (p.orders.some(x => x.n === o.n)) out.push(`${e.n} was already written for this patient ${ago(p.made)}. This order includes a bolus or loading dose: check it is wanted again`); });
  if (!e.wi) packets().filter(p => p.id !== S.id && p.ep === S.ep && clock() - p.made < 24 * H).forEach(p => p.orders.forEach(x => {
    const w = `packet ${p.code}${p.by ? ' by ' + p.by : ''}, ${ago(p.made)}`;
    if (x.n === o.n) out.push(`${e.n} was already written for this patient in ${w}`);
    CONFLICTS.forEach(([l, g]) => { if (g[o.n] && g[x.n] && g[o.n] !== g[x.n]) out.push(`${l}: ${x.n} is in ${w}`); });
  }));
  return [...new Set(out)];
}

/* ---- lab and imaging request forms ---- */
// Every order goes to exactly one place. A lab goes on the lab form only when it is one collection at a clear time and every detail has
// a box or a write-in line there. Anything else (repeating labs, added instructions, changed wording) stays on the order sheet in full.
function labSlot(f, o) {
  const m = f.orders[o.n], e = byName.get(o.n), pri = o.v.pri; if (!m || (o.v.i || '').trim() || !PRI.includes(pri)) return null;
  const t = [...m.t]; let at = '', timed = false, drug = '';
  for (const [k] of e.fields) { const x = (o.v[k] || '').trim(), by = m.by && m.by[k];
    if (by) { if (!Object.hasOwn(by, x)) return null; t.push(...by[x]); } else if (k === 'When' && ['Now','STAT','Tomorrow morning'].includes(x)) at = x; else if (k === 'Drug') drug = x; else return null; }
  const own = t.find(x => x[0] === '@'); if (own) { at = own.slice(1); timed = at !== 'Tomorrow morning'; }
  if (pri === 'STAT') { if (!at || at === 'Now') at = 'STAT'; if (timed) t.push('timed'); return { at, drug, pri:'stat', ticks: t.filter(x => !/^[@+]/.test(x)), lines: t.filter(x => x[0] === '+').map(x => x.slice(1)) }; } // ticked STAT; the requested time still prints
  if (pri !== 'Routine') { if (at && at !== 'Now' && at !== 'STAT') return null; if (!at) at = pri; }
  return { at, drug, pri: at === 'STAT' ? 'stat' : at === 'Now' ? '' : timed ? 'timed' : 'routine', ticks: t.filter(x => !/^[@+]/.test(x)), lines: t.filter(x => x[0] === '+').map(x => x.slice(1)) };
}
// A drip prints on the hospital's own drip form only when every detail has a box or blank there and nothing was added or changed; otherwise the order sheet carries it in full.
const LEVEL = /^RASS (-?\d(?: to -?\d)?)(?: per Target Arousal Level)?$/;
function dripSlot(f, o) {
  const m = f.orders[o.n]; if (!m || (o.v.i || '').trim() || (o.v.stop || '').trim() || o.v.pri !== 'STAT') return null;
  const still = /do not titrate/i.test(o.v.ti || ''), ticks = [...m.t], write = {}; let tal = '', by = '';
  const put = a => a.forEach(x => { if (x[0] === '=') { const i = x.indexOf(':'); write[x.slice(1, i)] = x.slice(i + 1); } else if (x[0] === '?') by = x.slice(1); else ticks.push(x); });
  for (const [k, map] of Object.entries(m.by)) { const x = (o.v[k] || '').trim();
    if (k === 'g') { const r = m.rass && LEVEL.exec(x);
      if (r) { tal = r[1]; if (!still) { ticks.push(m.rass); by = 'rass'; } continue; }
      if (still) { if (!m.still || !x || x.length > 38) return null; write[m.still[0]] = m.still[1].replace('{g}', x); continue; }
      if (Object.hasOwn(map, x)) { put(map[x]); by = map[x][0].split('.')[1]; continue; } return null; }
    if (Object.hasOwn(map, x) && x !== '*') { put(map[x]); continue; }
    const n = map['*'] && /^(\d+(?:\.\d+)?) (\S+)$/.exec(x); if (!n || n[2] !== map['*'][1] || n[1].length > 4) return null; ticks.push(map['*'][0]); write[map['*'][0]] = n[1]; }
  if (m.load) { const d = dose(m.load[1]); if (!d) return null; write[m.load[0]] = d.replace(/ \(.*/, ''); }
  return { ticks, write, tal, still, by, with: m.with };
}
function dripPages(orders) { // [pages, orders that did not fit any form]
  const pages = [], rest = [], later = [];
  const add = (g, o, s) => { s.ticks.forEach(x => g.ticks.add(x)); Object.assign(g.write, s.write); g.orders.push(o); };
  orders.forEach(o => { const f = FORMS.find(f => f.use === 'drip' && f.orders[o.n]), s = f && dripSlot(f, o); if (!s) return rest.push(o); if (s.with) return later.push([o, s, f]);
    let g = pages.find(g => g.f === f && !g.has[o.n] && !(g.tal && s.tal && (g.tal !== s.tal || g.off !== s.still)) && !(f.tal && ((g.tal === '-5' && g.off && !s.tal) || (s.tal === '-5' && s.still && !g.tal)))); // the page header says "-5 and do not titrate" for every drip on it
    if (!g) pages.push(g = { f, ticks: new Set(), write: {}, has: {}, tal:'', orders: [] });
    if (s.tal && !g.tal) { g.tal = s.tal; g.off = s.still; const t = f.tal; if (s.tal === '-5' && s.still) g.ticks.add(t.off); else if (Object.hasOwn(t, s.tal)) g.ticks.add(t[s.tal]); else { g.ticks.add(t['*']); g.write[t['*']] = s.tal; } }
    g.has[o.n] = s.by || 'none'; add(g, o, s); });
  later.forEach(([o, s, f]) => { const g = pages.find(g => g.f === f && g.has[s.with] === s.by && !g.has[o.n]); if (!g) return rest.push(o); g.has[o.n] = s.by; add(g, o, s); }); // a bolus is only clear beside its own drip, for the same target
  return [pages, orders.filter(o => rest.includes(o))];
}
// The sliding scale form. A scale prints there when its size and frequency have a box; what the form leaves out (above 400, when to call, NPO) prints beside the table.
// Glucose checks and the hypoglycemia protocol join a scale on its page only when a box says the same thing; otherwise they stay in full on the order sheet. With two scales ordered, glucose checks never join: it would be a guess which scale they go with.
function scaleSlot(f, o) {
  const m = f.orders[o.n]; if (!m || o.v.pri !== 'STAT' || (o.v.prn || '').trim() || (o.v.stop || '').trim()) return null;
  const ticks = [], write = {}, e = byName.get(o.n), i = (o.v.i || '').trim();
  for (const [k, map] of Object.entries(m.by)) { const x = (o.v[k] || '').trim(); if (!Object.hasOwn(map, x)) return null; ticks.push(...map[x]); }
  if (m.scales) { const n = e.d.indexOf(o.v.d), k = m.scales[n]; if (!k || o.v.r !== 'subcutaneous') return null; ticks.push(k);
    const top = /(351-400: \d+ units and call provider); (above 400: \d+ units and call provider)\. (Maximum \d+ units per dose)/.exec(o.v.d); if (!top || i.length > 90 || i.includes('\n')) return null; // room beside the table for about two more lines
    write[k] = `ALSO PART OF THIS ORDER:\nBelow 70: also call provider.\n${top[1]}.\n${top[2][0].toUpperCase() + top[2].slice(1)}.\n${top[3]}.\nGive subcutaneously.${i ? `\n${i}` : ''}`;
  } else if (i) return null;
  return { ticks, write };
}
function scalePages(orders) { // [pages, orders that stay elsewhere]
  const f = FORMS.find(f => f.use === 'scale'), pages = [], rest = []; if (!f) return [pages, orders];
  const slots = new Map(orders.map(o => [o, scaleSlot(f, o)])), HYPO = 'Adult hypoglycemia protocol', one = orders.filter(o => /^insulin lispro/.test(o.n)).length === 1;
  orders.forEach(o => { if (slots.get(o) && f.orders[o.n].scales) pages.push({ f, ticks:new Set(slots.get(o).ticks), write:{ ...slots.get(o).write }, has:{ [o.n]:1 }, orders:[o] }); });
  orders.forEach(o => { const s = slots.get(o); if (s && f.orders[o.n].scales) return; const g = s && pages[0] && !pages[0].has[o.n] && (one || o.n === HYPO) && pages[0]; if (!g) return rest.push(o); g.has[o.n] = 1; s.ticks.forEach(x => g.ticks.add(x)); g.orders.push(o); });
  if (pages.length && orders.some(o => rest.includes(o) && o.n === HYPO && !Object.hasOwn(f.orders[HYPO].by.Order, (o.v.Order || '').trim()))) pages.forEach(g => { g.write.hypo = 'Hypoglycemia protocol: ordered in full on the Physician Order Sheet.'; });
  return [pages, rest];
}
const bloodForm = () => FORMS.find(f => f.use === 'blood'), isBlood = n => !!bloodForm() && Object.hasOwn(bloodForm().orders, n);
function bloodSlot(o) { // blood products and blood bank tests: only ever on the transfusion form
  const f = bloodForm(), k = f.orders[o.n], v = x => (o.v[x] || '').trim(), n = /^(\d+)\b/.exec(v('Amount')), when = v('When'), ticks = [k], units = {}, notes = [];
  if (f.units[k]) units[k] = n ? n[1] : v('Amount'); if (k === 'cryo') ticks.push(/single/i.test(v('Amount')) ? 'single' : 'pooled');
  if (byName.get(o.n).c === 'Blood products') notes.push(`${o.n}: ${[v('Order'), v('Amount'), v('Reason'), v('Rate'), v('i')].filter(Boolean).join('. ')}`); else if (v('i')) notes.push(`${o.n}: ${v('i')}`);
  return { ticks, units, notes, special: v('Special request'), test: k.length && !f.units[k] && k !== 'mtp', at: when && !/^(stat|now)$/i.test(when) ? when : '', pri: o.v.pri };
}
function bloodPages(orders) { // a special request covers everything on its page, so products with different requests never share one
  const pages = []; orders.forEach(o => { const s = bloodSlot(o), len = s.notes.join('').length;
    let g = pages.find(g => g.pri === s.pri && g.at === s.at && (g.special === s.special || s.test || !g.product) && !s.ticks.some(x => g.ticks.has(x)) && g.notes.join('').length + len <= 330);
    if (!g) pages.push(g = { pri:s.pri, at:s.at, special:'', ticks:new Set(s.pri === 'STAT' ? ['stat'] : s.pri === 'Routine' ? ['routine'] : []), units:{}, notes:[], orders:[], product:false });
    if (!s.test) { g.special = s.special; g.product = true; if (s.special) g.ticks.add(f_special(s.special)); } s.ticks.forEach(x => g.ticks.add(x)); Object.assign(g.units, s.units); g.notes.push(...s.notes); g.orders.push(o); });
  return pages;
}
const f_special = x => Object.hasOwn(bloodForm().checks, x) ? x : '';
function splitOrders(all) {
  const blood = bloodPages(all.filter(o => isBlood(o.n))), [drips, rest] = dripPages(all.filter(o => !isBlood(o.n))), [scales, orders] = scalePages(rest);
  const lf = FORMS.find(f => f.use === 'lab'), im = FORMS.find(f => f.use === 'imaging'), sheet = [], labs = [], imaging = [];
  orders.forEach(o => {
    if (im && Object.hasOwn(im.orders, o.n)) return imaging.push(o);
    const s = lf && labSlot(lf, o); if (!s) return sheet.push(o);
    const clash = g => (lf.apart || []).some(a => { const x = s.ticks.find(y => a.includes(y)), z = [...g.ticks].find(y => a.includes(y)); return x && z && x !== z; });
    let g = labs.find(g => g.at === s.at && g.pri === s.pri && g.lines.length + s.lines.length <= lf.write.length && !clash(g) && !s.ticks.some(x => g.ticks.has(x)) && !s.lines.some(x => g.lines.includes(x))); // the same test twice gets a second form, so marks always match the count
    if (!g) labs.push(g = { at: s.at, pri: s.pri, ticks: new Set(s.pri ? [s.pri] : []), lines: [], orders: [] });
    s.ticks.forEach(x => g.ticks.add(x)); g.lines.push(...s.lines); g.orders.push(o); if (s.drug) g.drug = s.drug;
  });
  return { sheet, labs, imaging, drips, scales, blood };
}
function imagingText(o) { // what goes on the exam lines, the reason lines and the priority box
  const e = byName.get(o.n), t = (o.v['Timing'] || '').trim(), pri = o.v.pri, odd = /tomorrow/i.test(t) && pri !== 'Routine', stat = pri === 'STAT' || (!odd && [t, pri].some(x => /^(stat|now)$/i.test(x))); // imaging ordered as Now ticks STAT
  const exam = `${e.n}. ` + e.fields.filter(f => f[0] !== 'Reason' && o.v[f[0]] && !(f[0] === 'Timing' && pri === 'STAT' && /^(stat|routine)$/i.test(t))).map(f => f[0] === 'Timing' ? `Timing: ${o.v[f[0]]}` : o.v[f[0]]).concat(pri === 'Now' && pri !== t ? [`Priority: ${pri}`] : [], (o.v.i || '').trim() ? [o.v.i] : []).join('. ');
  const box = stat ? ['stat'] : pri === 'Routine' && ['Routine','Tomorrow morning'].includes(t) ? ['routine'] : [];
  const row = box.length ? '' : [t, pri !== 'Routine' && pri !== t && `priority ${pri}`].filter(Boolean).join(', ').toUpperCase();
  return { exam, reason: o.v['Reason'] || '', box, row: row.length > 22 ? 'SEE TIMING BELOW' : row }; // no box says "Today": write it on the Priority row
}

/* ---- screens ---- */
const TABS = [['outbox','Outbox'],['archive','Archive'],['blank','Blank sheets']], ACTS = [['orders','Orders'],['sets','Order sets'],['labs','Labs'],['course','Course'],['notes','Daily Note']]; // unit utilities + universal Receive QR on top right; Read first lives next to Security in the top banner
const IC = { ok:'M3 8.5l3.2 3.2L13 4.8', x:'M4 4l8 8M12 4l-8 8', need:'M8 3.5v5.5M8 12v.4', home:'M2.5 8.2L8 3l5.5 5.2M4.3 7.2V13h7.4V7.2' }, ic = k => `<svg class="ic ${k}" viewBox="0 0 16 16" aria-hidden="true"><path d="${IC[k]}"/></svg>`;
function reconcile() { // before saving: never write over a newer stored copy
  if (seen.id !== S.id || !seen.json) return; const json = localStorage.getItem(KEY + S.id); if (json === seen.json) return;
  const mine = core(S) !== core(JSON.parse(seen.json)), now = json && JSON.parse(json);
  if (now && core(now) === core(S) && now.stage === 'draft') return adopt(now);
  if (!mine) { if (now && now.stage === 'draft') { carryOpened(S, now); adopt(now); msg = 'This packet was just updated in another tab or device.'; } else { startNew(); msg = 'The packet you had open was finished or removed elsewhere.'; } }
  else if (now) { S = { ...S, id:newId(), code:newCode(), stage:'draft', vc: bumpVc(S.vc) }; seen = { id:'', json:'' }; msg = `This packet was changed elsewhere at the same time. Your version is kept as packet ${S.code}. Compare the two before printing.`; }
  else seen = { id:'', json:'' };
  swapped = true; renderStory();
}
const save = () => { if (wiped()) return; reconcile(); if (S.bed || hasContent(S)) { const was = packets().find(p => p.id === S.id); if (!was || was.ep !== S.ep || core(was) !== core(S)) { S.ed = me(); S.edDev = device(); S.edAt = clock(); S.vc = bumpVc(S.vc, was && was.vc); } if (JSON.stringify(S) !== localStorage.getItem(KEY + S.id)) put(S); try { sessionStorage.setItem(KEY + 'current', S.id); } catch {} } };
function render() {
  if (typeof vaultBlocked === 'function' && vaultBlocked()) return;
  stopTransfer(); incoming = []; rxExtra = null; rxLibWarn = null;
  $('#draft').hidden = !!REVIEWED;
  const isRN = typeof currentRole === 'function' && currentRole() === 'RN' && !document.querySelector('meta[name="icu-station"]');
  const actsList = isRN ? ACTS.filter(([k]) => !['orders', 'sets'].includes(k)) : ACTS;
  const isDemo = typeof PACK_CONFIG !== 'undefined' && !!PACK_CONFIG.demo;
  const tabs = a => a.map(([k, l]) => `<button data-tab="${k}" aria-current="${shownTab() === k && !prev}">${l}${k === 'outbox' ? ` (${packets().filter(p => p.stage === 'outbox' && inView(p)).length})` : ''}</button>`).join(''); $('#tabs').innerHTML = `${tabs(TABS)}<button id="rxgo" type="button" class="rxnav" ${isDemo ? 'disabled title="QR Receive is disabled in Educational Demo mode"' : 'title="Scan a QR code from another device (routes beds, orders, labs, course &amp; notes automatically)"'}>Receive QR</button>`; $('#acts').innerHTML = tabs(actsList);
  $('#cols').hidden = !!prev; $('#print').hidden = !prev;
  // Show per-patient sub-tabs ONLY when a bed is open (or when viewing Notes/Course/Labs directly)
  const inBed = !!loc() || noBed();
  $('#acts').hidden = !!prev || (!inBed && !['notes', 'course', 'labs'].includes(tab));
  const bar = $('#pbar'); if (bar) bar.remove();
  renderBedBar();
  showLocalBar();
  if (prev) { layout(); return renderPreview(); }
  syncPageOrient(false);
  fitPrintPreview();
  $('#print').innerHTML = '';
  renderMain(); renderCart();
}
// The patient strip: a read-only summary once the details are in, the entry boxes while they are being typed.
let storyOpen = true;
function layout() { // the patient strip and the order list take no room when no bed is open
  const none = !loc() && !noBed(), st = none, ct = (none || (['notes','labs'].includes(tab) && !S.orders.length && !document.querySelector('meta[name="icu-station"]'))) && storeOK;
  $('#story').hidden = st; $('#cart').hidden = ct; $('#cols').className = (st ? 'nostory ' : '') + (ct ? 'nocart' : ''); $('#cart').classList.toggle('note', none); $('#mbar').hidden = !!prev || !S.orders.length; fitCart();
}
const badFacts = () => !!bedProblem(S.bed) || !!nameish(S.bed) || (!!S.wt && !wt()) || (!!S.ht && !(exact(S.ht) >= 140 && exact(S.ht) <= 215)) || !!tooLong(); // a mistake keeps the boxes, and its message, on screen
function showStory(v) { storyOpen = v || badFacts(); $('#form').hidden = !storyOpen; $('#sum').hidden = storyOpen; $('#calc').hidden = !storyOpen; if (!storyOpen) $('#story').scrollTop = 0; }
function renderSum() {
  const line = (l, v, must, age) => `<div class="${v ? '' : must ? 'miss' : 'none'}"><dt>${l}${age ? ` <span class="fage">${esc(age)}</span>` : ''}</dt><dd>${esc(v || 'Not entered')}</dd></div>`;
  const bRec = bedRec(S.bed), fa = (bRec && bRec.ep === S.ep && bRec.factAt) || {};
  $('#sum').innerHTML = `<div class="who"><span class="av">${esc(S.bed)}</span><div><b>Bed ${esc(S.bed)}</b><span>Packet ${S.code} · Stay ${esc(stayCodeOf(S.ep))}</span></div></div><dl>${line('Allergies', S.all, 1, fa.all ? factAgeStr(fa.all) : '')}${line('Weight', wt() ? `${num(wt())} kg` : '', 1, fa.wt ? factAgeStr(fa.wt) : '')}${line('Kidney function', S.renal, 1, fa.renal ? factAgeStr(fa.renal) : '')}${line('Height', S.ht && `${S.ht} cm`)}${line('Sex', S.sex && (S.sex === 'M' ? 'Male' : 'Female'))}${pbw() ? line('Predicted body weight', `${num(Math.round(pbw() * 10) / 10)} kg`) : ''}</dl>${isRNView() ? '' : `<button id="storyedit">Change details</button>${canMove && S.bed ? '<button id="movebed">Move or edit bed</button>' : ''}`}`;
}
function renderStory() {
  if (typeof vaultBlocked === 'function' && vaultBlocked()) return;
  $('#story').innerHTML = `<div id="bedask" class="wide"></div><div id="sum"></div><div id="form"><label for="bed" class="wide">Bed or room (change if moved)</label><input id="bed" class="wide" data-s="bed" maxlength="20" value="${esc(S.bed)}" placeholder="12, or ICU 4B" autocomplete="off"><p class="small wide">Packet code <b>${S.code}</b>, printed on every page</p>
  <label for="wt">Weight (kg)</label><input id="wt" data-s="wt" maxlength="6" inputmode="decimal" value="${esc(S.wt)}">
  <label for="ht">Height (cm)</label><input id="ht" data-s="ht" maxlength="6" inputmode="decimal" value="${esc(S.ht)}">
  <label for="sex">Sex (for predicted weight)</label><select id="sex" data-s="sex"><option value="">Not set</option><option value="F">Female</option><option value="M">Male</option></select>
  <label for="renal">Kidney function</label><input id="renal" maxlength="100" data-s="renal" value="${esc(S.renal)}" placeholder="CrCl, dialysis">
  <label for="all" class="wide">Allergies</label><input id="all" class="wide" maxlength="300" data-s="all" value="${esc(S.all)}" placeholder="Drug and reaction, or none known">
  <button id="storysave" class="wide">Save bed to My beds</button>
  <button id="storyok" class="go wide">Done, write orders</button></div>
  <p id="calc" class="small wide" aria-live="polite"></p>
  <p class="small wide">${SYNC ? 'Work is shared with everyone who has the team passcode.' : 'Work is saved only in this browser on this device.'}</p>
  ${isRNView() ? '' : '<button id="next" class="wide">Another bed</button>'}`;
  $('#sex').value = S.sex; showStory(storyOpen); calc(); askBed();
}
function tooLong() { // checked while typing, not at the printer
  const f = formFor('orders'); if (!f) return ''; const bad = [];
  for (const [k, v, l] of [['allergies', S.all, 'Allergies'], ['renal', S.renal, 'Kidney function']]) {
    const z = f.zones.find(x => x.k === k); if (!z || !v) continue;
    const p = el('', 'pg form'), d = el('', 'z'); Object.assign(p.style, { position:'absolute', left:0, top:0, visibility:'hidden', width:f.w + 'in', height:f.h + 'in' }); Object.assign(d.style, { width:z.w + 'in', height:z.h + 'in', fontSize:'7.5pt', lineHeight:(z.lh || .2) + 'in' });
    d.textContent = (z.pre || '') + v; p.append(d); document.body.append(p); if (d.scrollHeight > d.clientHeight + 1) bad.push(l); p.remove();
  }
  return bad.length ? `${bad.join(' and ')} too long for the hospital form. Shorten it` : '';
}
function calc() {
  const a = [];
  if (S.bed && (bedProblem(S.bed) || nameish(S.bed))) a.push(`<span class="err">${bedProblem(S.bed) || nameish(S.bed)}</span>`);
  if (S.wt) a.push(wt() ? `${num(wt())} kg = ${num(Math.round(wt() * 2.2046))} lb` : '<span class="err">Weight must be a number from 30 to 300, in kg</span>');
  if (S.ht && !(exact(S.ht) >= 140 && exact(S.ht) <= 215)) a.push('<span class="err">Height must be a number from 140 to 215, in cm</span>');
  if (pbw()) a.push(`Predicted body weight ${num(Math.round(pbw() * 10) / 10)} kg`);
  if (tooLong()) a.push(`<span class="err">${tooLong()}</span>`);
  renderSum(); showStory(storyOpen);
  $('#calc').innerHTML = a.join('<br>');
}
const undecided = () => { const r = !bedProblem(S.bed) && bedRec(S.bed); return r && r.ep !== S.ep && !(S.newIn === bedKey(S.bed) && r.upd <= (S.newAt || 0)) ? r : null; };
const twinAsk = () => S.notTwin === bedKey(S.bed) ? '' : twin(S.bed); // newAt: the saved patient this person was looking at when they said "new patient"
const facts = r => [r.wt ? `${r.wt} kg` : 'no weight', r.all ? `allergies: ${r.all}` : 'allergies not entered', r.renal ? `kidneys: ${r.renal}` : '', r.ht ? `${r.ht} cm` : '', r.sex ? (r.sex === 'M' ? 'male' : 'female') : ''].filter(Boolean).join('; ');
const openElsewhere = p => p.stage === 'draft' && p.edDev && p.edDev !== device() && clock() - p.edAt < 15 * 60e3;
const ownBed = () => beds().filter(b => b.ep === S.ep && bedKey(b.bed) !== bedKey(S.bed)).sort((a, b) => b.upd - a.upd)[0]; // this patient's saved bed, when it is a different one
const movedAway = () => { const o = !bedProblem(S.bed) && ownBed(); return o && o.upd > (S.factsAt || 0) ? o : null; };
const newFacts = () => { const r = !bedProblem(S.bed) && bedRec(S.bed); return r && r.ep === S.ep && r.upd > (S.factsAt || 0) && !sameFacts(r, S) ? r : null; };
const bedQuestion = () => twinAsk() ? `Say whether bed ${S.bed} is the same as bed ${twinAsk()}, in the yellow box` : undecided() ? `Say who is in bed ${S.bed} first, in the yellow box` : movedAway() ? 'This patient is saved in another bed. Answer the yellow box first' : newFacts() ? 'The saved patient details are different. Answer the yellow box first' : '';
function askBed() {
  const r = undecided(), o = r && ownBed(), mv = movedAway(), nf = newFacts(), box = (t, b) => `<div class="warn">${t}<div class="bar">${b}</div></div>`;
  const tw = twinAsk(); let h = tw ? box(`<b>Bed ${esc(tw)} is already in use here.</b> Is bed ${esc(S.bed)} the same bed?`, `<button id="sametwin">Yes, use ${esc(tw)}</button><button id="nottwin">No, a different bed</button>`)
    : mv && r ? box(`<b>This patient is saved in bed ${esc(mv.bed)}</b>, and <b>bed ${esc(r.bed)} has a different patient</b>: ${esc(facts(r))}. Which bed is the patient of these orders in now?`, `<button id="gomoved">Bed ${esc(mv.bed)}</button><button id="moved">Bed ${esc(r.bed)}: the other patient has left it</button><button id="openbed">Not now, open bed ${esc(r.bed)}'s saved patient</button>`)
    : mv ? box(`<b>This patient is saved in bed ${esc(mv.bed)}, but these orders say bed ${esc(S.bed)}.</b> Someone changed the bed. Which bed is the patient in now?`, `<button id="gomoved">Bed ${esc(mv.bed)}</button><button id="staybed">Bed ${esc(S.bed)}</button>`)
    : o ? box(`<b>Bed ${esc(r.bed)} already has another patient saved</b>: ${esc(facts(r))}.`, `<button id="openbed">Open bed ${esc(r.bed)}</button><button id="moved">Bed ${esc(o.bed)}'s patient moved here</button>`)
    : r ? box(`<b>Bed ${esc(r.bed)} is saved</b> from ${esc(when(r.upd))}: ${esc(facts(r))}.<br>Is it the same patient?`, `<button data-same="${esc(r.bed)}">Same patient</button><button id="newin">New patient</button>`)
    : nf ? box(`<b>The saved details for this patient are different.</b><br>Saved for this patient: ${esc(facts(nf))}.<br>Yours: ${esc(facts(S))}.`, '<button id="theirs">Use saved</button><button id="keepmine">Keep mine</button>')
    : S.carried ? box(`Filled in from ${esc(when(S.carried))}. Re-check weight, kidney function and allergies.`, '<button id="newin">Different patient now</button>') : '';
  const k = h; if (S.bed) packets().filter(p => p.id !== S.id && bedKey(p.bed) === bedKey(S.bed) && openElsewhere(p)).forEach(p => { h += `<div class="warn"><b>${esc(p.ed || 'Someone')} is writing for this bed now</b> (${esc(contents(p))}, ${ago(p.edAt)}). Check with them first.</div>`; });
  const now = $('#bedtabs [aria-current=true]');
  if (now && now.parentElement.scrollWidth > now.parentElement.clientWidth + 2) {
    const bt = now.parentElement, l = now.offsetLeft - bt.offsetLeft, r = l + now.offsetWidth;
    if (l < bt.scrollLeft || r > bt.scrollLeft + bt.clientWidth) bt.scrollLeft = Math.max(0, l - 48);
    syncBedTabNav();
  }
  if ($('#bedask').dataset.h !== h) { $('#bedask').innerHTML = h; $('#bedask').dataset.h = h; $('#story').scrollTop = 0; }
  $('#bedask').dataset.k = k;
}
function startSame(r, keep) { allBeds = false; if (!keep) storyOpen = false; // keep: the bed was typed into work already started, so only fill the patient details
  if (!keep) { save(); putBack(); S = fresh(); picks.clear(); setIx = -1; }
  const typed = keep && !S.carried, clash = typed && FACTS.some(k => S[k] && S[k] !== (r[k] || '')); // typed by hand and different: ask, never drop either
  Object.assign(S, { bed:r.bed, ep:r.ep, ...Object.fromEntries(FACTS.map(k => [k, (typed && S[k]) || r[k] || ''])), carried:r.upd, factsAt: clash ? 0 : r.upd }); // a carried-over patient's details are replaced whole: never a mix of two patients
  renderStory();
}
// Moving a patient, or correcting a bed number: the saved bed and every order not yet printed and done change together.
let factsSaid = null; // the press for which the station has already asked which details are right
let moveTo = null, canMove = true; // { ep, from, to, err, back }: the row on My beds that is being changed
const moveRow = b => `<div class="mv"><label for="mvto">Bed ${esc(b.bed)}: new bed number</label><input id="mvto" maxlength="20" value="${esc(moveTo.to)}" placeholder="12, or ICU 4B" autocomplete="off"><button class="go" id="mvok">Move</button><button id="mvx">Cancel</button>${moveTo.err ? `<p class="err" role="alert">${esc(moveTo.err)}</p>` : ''}</div>`;
function startMove(bed, back) { if (typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.demo) { alert('Moving or renaming beds is disabled in Educational Demo mode.'); return; } // the patient on screen is put away first, so nothing half typed moves with the wrong bed
  const r = bedRec(bed); msg = ''; if (r) { save(); startNew(); moveTo = { ep:r.ep, from:r.bed, to:'', err:'', back }; } tab = 'beds'; prev = null; render(); const i = $('#mvto'); if (i) { i.focus(); i.scrollIntoView({ block:'center' }); }
}
const begun = (ep, key) => packets().filter(x => x.ep !== ep && x.stage === 'draft' && !hasContent(x) && bedKey(x.bed) === key && FACTS.some(k => x[k])); // another patient whose details were typed for that bed, with no orders yet
function moveProblem(rec, to) {
  const key = bedKey(to); if (to === rec.bed) return 'That is the bed number it has now'; const e = bedProblem(to) || nameish(to) || (idHits({ bed:to, orders:[], notes:{} }).length ? 'That looks like a patient identifier. Use only the bed number' : ''); if (e) return e;
  const r = bedRec(to); if (r && r.ep === rec.ep && r.bed !== rec.bed && !sameFacts(r, rec)) return `This patient is already saved in bed ${r.bed} with different details (${facts(r)}). Find out which are right, then remove the wrong entry`; if (r && r.ep !== rec.ep) return `Bed ${r.bed} already has a patient. Move or remove that patient first. To swap two patients, move one to an unused number first`;
  const p = packets().find(x => x.ep !== rec.ep && x.stage !== 'archived' && hasContent(x) && bedKey(x.bed) === key); if (p) return `Bed ${p.bed} still has orders for another patient (${p.code}: ${p.stage === 'outbox' ? 'waiting to print' : 'not finished'}). Print, finish or delete those first`;
  const n = begun(rec.ep, key).find(openElsewhere); return n ? `${n.ed || 'Someone'} is entering another patient for bed ${n.bed} right now. Check with them first` : '';
}
function doMove() { if (typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.demo) { moveTo = null; return render(); }
  const m = moveTo; if (!m) return; const again = () => { const i = $('#mvto'); if (i) i.focus(); }, find = () => beds().find(b => b.ep === m.ep && b.bed === m.from), rec = find(), to = normBed(m.to);
  if (!rec) { const now = beds().find(b => b.ep === m.ep); moveTo = null; msg = now ? `This patient was just moved to bed ${now.bed} on another device. Nothing was changed.` : `Bed ${m.from} was just removed on another device. Nothing was changed.`; return render(); }
  m.err = moveProblem(rec, to); if (m.err) { render(); return again(); }
  const key = bedKey(to), tw = twin(to, rec.ep); if (tw && !confirm(`Bed ${tw} is already in use here. Is bed ${to} a DIFFERENT bed?`)) return again();
  const other = begun(rec.ep, key); if (other.length && !confirm(`Someone started entering ANOTHER patient for bed ${to}, with no orders yet: ${other.map(facts).join(' / ')}.\n\nOK erases those details, so that bed ${to} holds only the patient you are moving (${facts(rec)}). Cancel changes nothing.`)) return again();
  const all = packets().filter(p => p.ep === rec.ep && p.stage !== 'archived'), busy = all.filter(openElsewhere), who = [...new Set(busy.map(p => p.ed || 'Someone'))].join(', '), mine = all.filter(p => !busy.includes(p)), n = mine.filter(hasContent), pr = packets().filter(p => p.ep === rec.ep && hasContent(p) && (p.stage === 'archived' || p.printed.length)), twice = beds().filter(b => b.ep === rec.ep && b.bed !== rec.bed && bedKey(b.bed) !== key);
  if (!confirm(`Change bed ${rec.bed} to bed ${to}${SYNC ? ' for the whole team' : ''}?\n\nSame patient: ${facts(rec)}.\n${n.length ? `${plural(n.length, 'packet')} not yet printed and done will say bed ${to}: ${n.map(p => p.code).join(', ')}.` : busy.length ? '' : 'No orders are waiting.'}${busy.length ? `\n${who} is writing for this patient now and will be asked to change the bed.` : ''}${twice.length ? `\n\nThis patient is ALSO saved in bed ${twice.map(b => `${b.bed} (${facts(b)})`).join(', bed ')}. That entry will be removed.` : ''}${pr.length ? `\n\nPages ALREADY PRINTED still say the old bed. Correct them by hand.` : ''}`)) return again();
  const cur = find(); if (!cur || moveProblem(cur, to) || !sameFacts(cur, rec) || begun(rec.ep, key).length !== other.length) return doMove(); // something arrived while the question was open
  if (wiped() || (typeof vaultBlocked === 'function' && vaultBlocked())) { m.err = 'Screen is locked — unlock before moving beds.'; return render(); }
  try { localStorage.setItem(key, JSON.stringify({ ...cur, bed:to, upd: Math.max(clock(), ...beds().filter(b => b.ep === cur.ep).map(b => b.upd + 1)) })); if (typeof markVaultDirty === 'function') markVaultDirty(); } catch { m.err = `This device could not save the change. The patient is still in bed ${cur.bed}`; return render(); } // the new bed is saved before the old one goes
  beds().forEach(b => { if (b.ep === cur.ep && bedKey(b.bed) !== key) forgetBed(b.bed); }); other.forEach(p => drop(p.id)); syncSoon();
  if (typeof labsOf === 'function' && typeof saveLabs === 'function') { const lArr = labsOf(cur.ep, true); if (lArr.length) saveLabs(cur.ep, lArr.map(x => ({ ...x, bed:to }))); }
  if (typeof courseOf === 'function' && typeof saveCourse === 'function') { const cArr = courseOf(cur.ep); if (cArr.length) saveCourse(cur.ep, cArr.map(x => ({ ...x, bed:to }))); }
  if (typeof dailyNoteOf === 'function' && typeof saveDailyNote === 'function') { const dn = dailyNoteOf(cur.ep); if (dn && typeof dailyFilledCount === 'function' && dailyFilledCount(dn) > 0) saveDailyNote(cur.ep, { ...dn, bed:to }); }
  const left = mine.filter(p => { const q = stored(p.id); if (!q || q.stage === 'archived') return false; const x = { ...q, bed:to, made:q.made + 1, ed:me(), edDev:device(), vc: bumpVc(q.vc) }; delete x.newIn; return !put(x); }).filter(hasContent); // marked as changed here, so a phone sending its old copy again cannot quietly undo the move, and a hair newer, so a laptop that already has them takes the new bed. The time written does not change to now: old orders must still look old. edAt stays: nobody is writing it now
  if (typeof auditLog === 'function') auditLog(`Moved bed ${cur.bed} to ${to}`, to);
  moveTo = null; msg = `Bed ${cur.bed} is now bed ${to}.${busy.length ? ` ${who} is writing for this patient now and will be asked to change the bed.` : ''}${left.length ? ` NOT changed, this device is full: ${left.map(p => p.code).join(', ')}.` : ''}`;
  if (m.back) { const said = msg; switchBed(key); msg = said; } render(); scrollTo(0, 0); land(m.back ? '#movebed' : `[data-bmove="${CSS.escape(to)}"]`);
}
function carryOpened(was, now) { // a packet only being looked at, moved meanwhile by someone else: it still goes back to the outbox by itself, under its new bed
  if (opened && opened.id === now.id && crc32(core(was)) === opened.c && core({ ...was, bed:now.bed }) === core(now)) setOpened({ id:now.id, c:crc32(core(now)) });
}
const unfinished = () => packets().filter(p => p.stage === 'draft' && hasContent(p)).sort(byBed);
const unfinishedBox = () => { const u = unfinished(); return u.length ? `<div class="warn compact" id="unfin"><div><b>NOT ready to print: ${plural(u.length, 'unfinished packet')}.</b> Finish and save to outbox.</div><div class="bar">${u.map(p => `<button data-act="edit" data-id="${p.id}">Bed ${esc(p.bed || '?')}: ${esc(contents(p))}${p.by && p.by !== me() ? ', by ' + esc(p.by) : ''}</button>`).join('')}</div></div>` : ''; };
function renderBeds(m) {
  const list = beds().sort((a, b) => a.bed.localeCompare(b.bed, 'en', { numeric:true })), all = packets(), wt8 = all.filter(p => p.stage === 'outbox'), rnOnly = isRNView();
  m.innerHTML = `${typeof opStatusStrip === 'function' ? opStatusStrip() : ''}${typeof renderNursePanel === 'function' ? renderNursePanel() : ''}${wt8.length ? `<div class="warn compact" id="unitwait"><div><b>${plural(wt8.length, 'packet')} waiting to print</b> <span class="small">(${esc([...new Set(wt8.sort(byBed).map(p => 'bed ' + p.bed))].join(', '))})</span></div><div class="bar"><button class="go" id="printunit">Print everything (${wt8.length})</button><button data-tab="outbox">See outbox</button></div></div>` : ''}${rnOnly ? '' : unfinishedBox()}<div class="top bedsbar"><h2>My beds (${list.length})</h2><div class="bar tools" style="margin:0">${rnOnly ? '' : '<button class="go" data-loc="+">Add a bed</button>'}<button id="roundsheet">Rounding worksheet</button><button id="recovsheet">EMR recovery sheet</button><button id="listqr" ${list.length ? '' : 'disabled'} title="Send patient list &amp; demographics via QR, with live options to add Orders, Labs, Course, and Daily Notes">List QR</button></div></div>${list.length ? `<p class="small" id="pickbed">${shownTab() !== tab ? '<b>Choose a bed to write orders.</b> ' : ''}Double-click a patient row (or tap on mobile) to open that bed.</p>` : '<p class="emptyhint">Click <b>Add a bed</b> (then <b>Save bed to My beds</b>) or <b>Receive QR</b> (top right) to build your rounding list.</p>'}
    ${list.length ? '<div class="pr ph" aria-hidden="true"><span>Bed</span><span>Allergies</span><span>Weight</span><span>CC / PMH</span><span>Last activity</span><span>Actions</span></div>' : ''}${list.map(b => { const ps = all.filter(p => p.ep === b.ep && hasContent(p)).sort((x, y) => y.made - x.made), l = ps[0], st = l && { draft:'Not finished', outbox:'Waiting in outbox', archived: wasHandedOff(l) ? 'Handed off' : 'Printed' }[l.stage], stCls = l ? (l.stage === 'outbox' ? 'st-wait' : l.stage === 'draft' ? 'st-draft' : 'st-done') : '';
      const br = typeof bedClinicalBrief === 'function' ? bedClinicalBrief(b.ep) : { cc:'', pmh:'', events:'', eventsDay:'', plan:'', planDay:'', courseCount:0 };
      const cn = br.courseCount;
      const ln = typeof labsOf === 'function' ? labsOf(b.ep, false).length : 0;
      const dn = typeof dailyNoteOf === 'function' && typeof dailyFilledCount === 'function' ? dailyFilledCount(dailyNoteOf(b.ep)) : 0;
      const ccPmhHtml = (br.cc || br.pmh)
        ? `${br.cc ? `<span class="ccrow"><b>CC:</b> ${esc(br.cc)}</span>` : ''}${br.pmh ? `<span class="ccrow"><b>PMH:</b> ${esc(br.pmh)}</span>` : ''}`
        : '<span class="none">Not entered</span>';
      const courseBar = (br.events || br.plan)
        ? `<p class="pr-course">${br.events ? `<span><b>${br.eventsDay ? esc(br.eventsDay) : 'Event'}:</b> ${esc(br.events)}</span>` : ''}${br.plan ? `<span><b>Plan/to-do${br.planDay && br.planDay !== br.eventsDay ? ` (${esc(br.planDay)})` : ''}:</b> ${esc(br.plan)}</span>` : ''}</p>`
        : '';
      const c = (h, v, req) => `<span data-h="${h}" class="${v ? '' : req ? 'missbadge' : 'none'}">${esc(v || 'Not entered')}</span>`; return `<div class="item pr" data-bcard="${esc(b.bed)}" tabindex="0"><b><span class="bedno">${esc(b.bed)}</span><span class="staypill">Stay ${esc(stayCodeOf(b.ep))}</span></b>${c('Allergies', b.all, 1)}${c('Weight', b.wt && b.wt + ' kg', 1)}<span data-h="CC / PMH" class="ccpmh">${ccPmhHtml}</span><span class="actcol">${l ? `<span class="stpill ${stCls}">${st}</span> <span class="small">${ago(l.made)} · ${esc(contents(l))}</span>` : `<span class="small">Saved ${ago(b.upd)}</span>`}${ln ? `<span class="lbadge">Labs: ${ln}</span>` : ''}${cn ? `<span class="cbadge">Course: ${cn}</span>` : ''}${dn ? `<span class="nbadge">Note</span>` : ''}</span><div class="rowacts">${rnOnly ? '' : `<button data-bnew="${esc(b.bed)}" title="Start a new patient in this bed">New pt</button>${canMove ? `<button data-bmove="${esc(b.bed)}" aria-label="Move or edit bed ${esc(b.bed)}" title="Move or edit bed">Move</button>` : ''}<button class="ghost" data-bdel="${esc(b.bed)}" aria-label="Remove bed ${esc(b.bed)}" title="Remove bed">Remove</button>`}<button data-bqr="${esc(b.bed)}" title="QR sync this patient's details, labs, course, note and orders">QR Sync</button></div>${courseBar}${moveTo && moveTo.ep === b.ep && moveTo.from === b.bed ? moveRow(b) : ''}</div>`; }).join('')}`;
}
const waiting = () => packets().filter(p => p.stage === 'outbox' && p.id !== S.id && p.ep === S.ep && p.orders.length).sort((a, b) => a.made - b.made); // this patient's orders not yet in the chart
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
function waitBox() { const w = waiting(), u = packets().filter(p => p.stage === 'draft' && p.id !== S.id && p.ep === S.ep && hasContent(p)), hasNew = S.orders.length > 0; return (u.length ? `<div class="warn" id="draftbox"><b>Unfinished orders for this patient are in another packet. They have not been printed.</b>${u.map(p => `<div><b>${esc(p.code)}</b>${p.by ? ' by ' + esc(p.by) : ''}: ${esc(p.orders.map(o => o.n).join(', '))}<div class="bar"><button data-act="edit" data-id="${p.id}">Continue that packet</button>${hasNew ? `<button class="go" data-merge="${p.id}">Combine into this order</button>` : ''}</div></div>`).join('')}</div>` : '') + (w.length ? `<div class="warn" id="waitbox"><b>Already saved for this patient, waiting to print. Do not enter these again.</b>${w.map(p => `<div><b>${esc(p.code)}</b>, ${plural(p.orders.length, 'order')}: ${esc(p.orders.map(o => o.n).join(', '))}<div class="bar"><button data-act="print" data-id="${p.id}">Print all ${p.orders.length}</button><button data-act="edit" data-id="${p.id}">${hasNew ? 'Open that packet' : 'Add orders to this packet'}</button>${hasNew ? `<button class="go" data-merge="${p.id}">Combine into this order</button>` : ''}</div></div>`).join('')}</div>` : ''); }
const ordered = (h = 24) => new Set([...S.orders, ...packets().filter(p => p.id !== S.id && p.ep === S.ep && clock() - p.made < h * H).flatMap(p => p.orders)].map(o => o.n));
function tickUsual() { picks.clear(); const have = ordered(12), // 12 hours: tomorrow's daily labs must still be ticked
  want = new Set((PRETICK[SETS[setIx]?.[0]] || []).filter(n => !have.has(n))); // the first line of each name; never one this patient already has
  SETS[setIx]?.[1].forEach((g, gi) => g[1].forEach((x, xi) => { if (want.delete([].concat(x)[0])) picks.add(gi + '.' + xi); })); }
const wasPrinted = p => p.stage === 'archived' && (p.disposition === 'printed' || (!p.disposition && !p.sent));
const wasHandedOff = p => p.stage === 'archived' && (p.disposition === 'transferred' || (!p.disposition && !!p.sent));
const snapKey = p => [p.ep, p.stage, p.code, core(p)].join('|');
function previous() { // PRINTED orders for this same patient, offered line by line. Outbox and handed-off-only packets are never offered
  const seen = new Set(S.orders.map(o => text(o, true))), have = new Set([...S.orders, ...waiting().flatMap(p => p.orders)].map(o => o.n)), out = [];
  earlier(S).filter(wasPrinted).forEach(p => p.orders.forEach(o => { const t = text(o, true); if (!seen.has(t) && !have.has(o.n) && byName.has(o.n)) { seen.add(t); out.push([p, o]); } }));
  return out.slice(0, 40);
}
const tags = e => !e ? '' : (e.ha ? '<span class="tag ha">High alert</span>' : '') + (e.rn ? '<span class="tag">Check kidneys</span>' : '');
function results() {
  const typed = query.trim(), r = findOrders(query, cat); // names, brands and slang: src/search.js
  const ordRow = e => `<div class="favrow"><button class="row" data-open="${esc(e.n)}"><span><b>${esc(e.n)}</b>${e.b ? ` <span class="small">${esc(e.b)}</span>` : ''}${tags(e)}<br><span class="small">${esc(e.kind === 'other' ? e.c : e.tpl ? text(make(e), true) : text(make(e), true).slice(e.n.length).replace(/^ \([^)]*\)/, ''))}</span></span></button>${!e.wi && typeof isFav === 'function' ? `<button type="button" class="favbtn" data-fav-ord="${esc(e.n)}" aria-label="${isFav('orders', e.n) ? 'Remove from' : 'Add to'} My Favorites" title="Favorite">${isFav('orders', e.n) ? '★' : '☆'}</button>` : ''}</div>`;
  if (!typed && !cat) {
    const pv = previous(), favs = typeof loadFavs === 'function' ? loadFavs().orders.map(n => byName.get(n)).filter(Boolean) : [];
    return '<p class="small">Type a drug, lab or order name, or pick a category.</p>'
      + (favs.length ? `<h3>My Favorites (reference-only pointers to approved library)</h3>${favs.map(ordRow).join('')}` : '')
      + (pv.length ? `<h3>Printed earlier for this patient</h3><p class="small">Tap an individual order to re-order, or add all to combine old and new orders. Check the signed paper chart for current orders.</p>${pv.length > 1 ? `<div class="bar"><button id="addallprev">Add all ${pv.length} earlier orders to active list</button></div>` : ''}${pv.map(([p, o]) => `<button class="row" data-again="${p.id}|${o.id}"><span>${esc(text(o, true))}<br><span class="small">Written ${esc(when(p.made))}</span></span></button>`).join('')}` : '');
  }
  return r.map(ordRow).join('') || '<p>No match. Tap "Free-text medication" or "Free-text order" above: what you typed goes with it.</p>';
}
const TOP = (typeof PACK_CONFIG !== 'undefined' && Array.isArray(PACK_CONFIG.topSets)) ? PACK_CONFIG.topSets : [], setList = f => SETS.map((s, i) => [s, i]).sort((a, b) => (TOP.indexOf(a[0][0]) + 1 || 99) - (TOP.indexOf(b[0][0]) + 1 || 99)).map(([s, i]) => f(s, i)); // optional pack-configured priority sets first
const setRow = (s, i, inside = []) => `<div class="favrow"><button class="row" data-set="${i}"><span><b>${esc(s[0])}</b><br><span class="small">${inside.length ? `Contains: ${esc(inside.slice(0, 4).join(', '))}${inside.length > 4 ? ` and ${inside.length - 4} more` : ''}` : esc(s[1].map(g => g[0]).join(' · '))}</span></span></button>${typeof isFav === 'function' ? `<button type="button" class="favbtn" data-fav-set="${esc(s[0])}" aria-label="${isFav('sets', s[0]) ? 'Remove from' : 'Add to'} My Favorites" title="Favorite">${isFav('sets', s[0]) ? '★' : '☆'}</button>` : ''}</div>`;
function setResults() { // order sets by name, slang, or an order they contain
  if (!setQ.trim()) {
    const favSets = typeof loadFavs === 'function' ? loadFavs().sets : [];
    const favHtml = favSets.length ? `<h3>My Favorite Sets</h3>${favSets.map(n => { const i = SETS.findIndex(s => s[0] === n); return i >= 0 ? setRow(SETS[i], i) : ''; }).join('')}<h3>All order sets</h3>` : '';
    return favHtml + setList((s, i) => setRow(s, i)).join('');
  }
  const at = new Map(setList((s, i) => i).map((i, k) => [i, k])); return findSets(setQ).sort((a, b) => a.r - b.r || at.get(a.i) - at.get(b.i)).map(x => setRow(x.s, x.i, x.inside)).join('') || '<p>No order set matches. Try the Orders tab to search single orders.</p>';
}
const addText = () => picks.size ? `Add ${picks.size} ticked order${picks.size > 1 ? 's' : ''}` : 'Tick the orders you want';
const blanks = o => fields(byName.get(o.n)).some(([k,,, req]) => req && !(o.v[k] || '').trim()); // show the blank line, not an empty gap
const noteList = (f, pre = '') => { let i = 0; return NOTE_GROUPS.map(([g, n]) => `<h3 class="sec">${pre}${esc(g)}</h3>${NOTES.slice(i, i += n).map((x, k) => f(x, i - n + k)).join('')}`).join(''); };
const freeText = n => { const o = make(byName.get(n)), typed = query.replace(/\s+/g, ' ').trim(); if (typed && typed.length <= 2000 && !findOrders(query, cat).length) o.v[fields(byName.get(n))[0][0]] = typed; return o; }; // nothing matched: what was typed in the search goes into the first box
const FREE = [['Other medication (write in)','Free-text medication'],['Other order (write in)','Free-text order']]; // always first under the search box, also while searching. The write-in category held only the first, so it has no button of its own
const here = () => loc() ? `Bed ${esc(S.bed)}` : '';
const isRNView = () => !document.querySelector('meta[name="icu-station"]') && typeof currentRole === 'function' && currentRole() === 'RN';
const denyRN = what => { if (!isRNView()) return false; alert(`${what} requires a Doctor or APP account.`); return true; };
function renderMain() {
  const m = $('#main'); if (shownTab() !== 'beds') moveTo = null;
  if (isRNView() && ['orders','sets'].includes(tab)) tab = loc() ? 'labs' : 'beds';
  if (['orders','sets'].includes(tab) && bedProblem(S.bed)) { m.innerHTML = noBed() ? `<h2 id="nobed">${newBedText()}</h2><p>Type the bed number in the ${innerWidth > 680 ? 'left' : 'blue'} panel. Orders open once it has one.</p>` : ''; if (!noBed()) renderBeds(m); }
  else if (tab === 'beds') renderBeds(m);
  else if (tab === 'orders') {
    m.innerHTML = `<h2><label for="q">${here()}: add an order</label></h2>${waitBox()}<input id="q" type="search" maxlength="2000" placeholder="Search for new orders: meds, drips, labs, imaging" value="${esc(query)}" autocomplete="off">
    <div class="chips" id="free">${FREE.map(([n, l]) => `<button data-free="${esc(n)}">${l}</button>`).join('')}</div>
    <div class="chips" id="cats" ${query ? 'hidden' : ''}>${[...new Set(LIB.map(e => e.c))].filter(c => c !== byName.get(FREE[0][0]).c).map(c => `<button data-cat="${esc(c)}" aria-pressed="${c === cat}">${esc(c)}</button>`).join('')}</div><div id="res">${results()}</div>`;
  } else if (tab === 'sets') { const have = ordered();
    if (setIx < 0) m.innerHTML = `<h2>${here()}: order sets</h2><input id="sq" type="search" aria-label="Search order sets" placeholder="Search order sets, or an order inside one" value="${esc(setQ)}" autocomplete="off"><div id="sres">${setResults()}</div>`;
    else m.innerHTML = `<div class="bar"><button data-set="-1">All order sets</button></div><h2>${here()}: ${esc(SETS[setIx][0])}</h2>${PRETICK[SETS[setIx][0]] ? '<p class="warn">The usual orders are ticked for you. <b>Read every ticked line and untick what this patient does not need.</b> Medicines, drips, blood and either/or choices are never ticked for you.</p>' : '<p class="small">Nothing is ticked for you in this set. Tick what you want, add it, then edit any line.</p>'}<div class="bar"><button id="untick">Untick all</button></div>
      ${SETS[setIx][1].map((g, gi) => `<h3 class="sec">${esc(g[0])}</h3>${g[1].map((x, xi) => { const [n, ov] = [].concat(x), e = byName.get(n), k = gi + '.' + xi;
        return `<label class="row"><input type="checkbox" data-pick="${k}" ${picks.has(k) ? 'checked' : ''}><span>${ov && ov.pri ? `<b>${esc(ov.pri)}</b> ` : ''}${esc(brief(text(make(e, ov), !wt() || blanks(make(e, ov)))))}${tags(e)}${have.has(n) ? '<span class="tag">Already ordered</span>' : ''}${e.hint ? `<br><span class="small">${esc(e.hint)}</span>` : ''}</span></label>`; }).join('')}`).join('')}
      <div class="foot"><button class="go" id="addset" ${picks.size ? '' : 'disabled'}>${addText()}</button></div>`;
  } else if (tab === 'labs') { if (typeof renderLabsTab === 'function') renderLabsTab(m);
  } else if (tab === 'course') { if (typeof renderCourseTab === 'function') renderCourseTab(m);
  } else if (tab === 'notes') { if (typeof renderDailyNoteTab === 'function') renderDailyNoteTab(m);
  } else if (tab === 'outbox') renderOutbox(m);
  else if (tab === 'archive') renderArchive(m);
  else if (tab === 'blank') {
    const formRows = FORMS.map((f, i) => ['drip','scale','attach','blood'].includes(f.use) ? `<button class="row" data-bform="${i}"><span>${esc(f.title)}</span></button>` : '').join('');
    m.innerHTML = `<h2>Blank tick-box sheets, notes &amp; downtime tools</h2><p>Print a stack ahead of time, or download blank Word (.docx) note &amp; procedure templates.</p><div class="bar"><button id="calsheet">Printer Calibration Test Page (100% scale)</button><button id="roundsheet">Bed Rounding Worksheet</button><button id="recovsheet">EMR Recovery &amp; Reconciliation Worksheet</button></div><h3 class="blank-super">Blank Order Sets</h3>${setList((s, i) => `<button class="row" data-bset="${i}"><span>${esc(s[0])} orders</span></button>`).join('')}${formRows ? `<h3 class="blank-super">Hospital Drip, Sliding Scale &amp; Transfusion Forms</h3>${formRows}` : ''}<h3 class="blank-super">Blank Notes</h3><div class="blank-notes">${noteList((s, i) => `<div class="item blanknote"><b>${esc(s[0])}</b><div>${typeof NOTE_FILES !== 'undefined' && NOTE_FILES[i] ? `<button class="go" data-docx="${i}">Download Word (.docx)</button>` : ''}<button data-bnote="${i}">Print blank</button></div></div>`)}</div><h3 class="blank-super">For the Reviewer</h3><button class="row" data-meds="1"><span>Full medication list with doses and sources</span></button>`;
  } else m.innerHTML = `<h2>Read first</h2><ul>
    <li>This prints paper orders. It sends nothing to pharmacy, lab or nursing. A printed order is only valid once it is signed, dated and timed by hand, and your hospital accepts it.</li>
    <li>Yellow warnings on this screen do not print. Put anything the nurse needs to know in Instructions.</li><li>It does <b>not</b> check allergies, drug interactions, pregnancy, kidney or liver dosing.</li>
    <li>Doses are typical adult starting points, not your hospital's formulary. Check every line. Call pharmacy when unsure.</li>
    <li>Weight-based doses use the weight you enter (actual body weight) and update if you change it. Heparin asks you to pick actual or adjusted weight; aminophylline uses ideal weight. Both of those need height and sex.</li>
    <li>Patient label goes on every page. Check that the label matches the patient before signing.</li>
    <li>Phone and laptop: write on the phone, then press <b>Send QR</b> (or <b>List QR</b> / per-patient <b>QR Sync</b> on Patient List). On the receiving device press <b>Receive QR</b>. It uses the camera, not a network.</li>
    <li>Daily Note saves locally on this device only (never cloud-synced). All other blank note and procedure forms are under <b>Blank sheets</b>.</li>
    <li>Use <b>Patient List</b> at the top left to switch beds or print for everyone. Each bed's tab bar holds Orders, Order sets, Labs, Course, and Daily Note.</li>
    <li>Patient List remembers each bed for the next round. Always choose <b>New pt</b> when the bed has someone new.</li>
    <li>Workflow: enter the bed, add orders, press "Save to outbox", go to the next patient. At the printer, open Outbox and print everything. Then mark each packet done.</li>
    <li>Match the bed and packet code printed on the page to the chart. If a patient has moved beds, change the bed before printing.</li>
    <li>Tell the nurse about STAT orders in person. Do not leave them waiting in the outbox.</li>
    <li><b>Do not enter any patient identifier:</b> no name, MRN, date of birth, phone or address. Built-in identifier-pattern screening catches common formats, not all names or dates, and does not guarantee HIPAA de-identification.</li><li>${SYNC ? 'Team sync is enabled: everyone with the team passcode can see, change, print and delete shared work. Items are encrypted in the browser before upload, but clinical use remains subject to hospital privacy and BAA policy. Log out on any device that is not yours.' : 'Local-Only mode: work is saved only in this browser on this device and is not sent to any server. Clinical use remains subject to your hospital\'s downtime, privacy and device policies. Do not use private browsing, and lock your device.'}</li><li>Sign only orders you wrote or have checked yourself.</li>
    <li>Retention: archived packets and unused beds expire locally after ${KEEP_DAYS} days (other unprinted items after 14 days).${SYNC ? ' On an idle signed-in device, shared copies and local keys are dropped after 36 hours (unshared edits stay). The team server deletes items 14 days after their last change; provider backups may persist longer.' : ''} The signed paper is the record.</li>
    <li>A device keeps readable local copies until you clear them${SYNC ? ' or press Log out' : ''}. Clear data on any device that is shared, lent or left behind.</li></ul>
    <p>Medication list: ${REVIEWED ? 'reviewed ' + esc(REVIEWED) : '<b class="err">not yet reviewed</b>'}.</p>`;
  if (msg && !m.querySelector('.topmsg')) m.insertAdjacentHTML('afterbegin', topMsgHtml());
}

const contents = p => [p.orders.length ? `${p.orders.length} order${p.orders.length > 1 ? 's' : ''}` : '', ...usedNotes(p).map(n => n[0])].filter(Boolean).join(', ') || 'empty';
const when = t => new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short', ...(typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.timeZone ? { timeZone: PACK_CONFIG.timeZone } : {}) });
const stamp = () => when(clock());
const inked = p => crc32(core({ ...p, notes:{} })); // what is on paper: old typed notes never travel, so they do not count
const lastPrint = p => (p.printed || []).at(-1);
const lastConfirmed = p => (p.printed || []).filter(x => x.ok !== false).at(-1);
const basePrint = p => lastConfirmed(p) || lastPrint(p);
const altered = p => { const a = p.printed || [], h = inked(p), i = a.findLastIndex(x => x.ok !== false); return a.slice(Math.max(i, 0)).some(x => x.c && x.c !== h); }; // changed since last confirmed print OR any unconfirmed print attempt since
const reprint = p => !basePrint(p) ? 'Printed ' : altered(p) ? `REVISED (CHANGED) vs ${p.revises || p.code}: omitted NOT discontinued; keep prior. ` : basePrint(p).c ? 'REPRINT ' : 'PRINTED BEFORE, compare with the chart. Printed ';
const tagLine = () => !S.bed ? `Printed ${stamp()}` : altered(S) ? `${label(S)}${S.by ? ' ' + S.by : ''}. ${reprint(S)}${stamp()}` : `${label(S)}. Written${S.by ? ' by ' + S.by : ''} ${when(S.made)}. ${reprint(S)}${stamp()}`;
const URGENT = 'Every ICU order prints as STAT. Tell the nurse directly about anything needed right away.';
const priTag = (o, all) => all || o.v.pri === 'STAT' && all !== false ? '' : o.v.pri.toUpperCase() + ': ';
// The app works on one bed at a time. allBeds = no bed chosen, lists show every bed.
let allBeds = true, adding = false; // adding: "Add a bed" was pressed and no number is typed yet
const noBed = () => !loc() && (adding || !!S.bed || hasContent(S) || FACTS.some(k => S[k])); // a patient is being entered, or lost their bed number. Never shown as "All beds"
const shownTab = () => ['orders','sets'].includes(tab) && !loc() && !noBed() ? 'beds' : tab; // All beds has one screen, My beds: orders need a bed
let TO_BEDS = ['orders','sets','labs','course','notes','blank','help']; // "All beds" goes to My beds from here. Outbox and Archive stay and list every bed
const loc = () => allBeds || bedProblem(S.bed) ? '' : bedKey(S.bed);
const newBedText = () => hasContent(S) ? 'Bed number needed' : 'New bed';
const atLoc = p => !loc() || bedKey(p.bed) === loc();
function bedChoices() {
  const m = new Map(); beds().forEach(b => m.set(bedKey(b.bed), { bed:b.bed, d:0, o:0 }));
  [...packets().filter(hasContent), ...(bedProblem(S.bed) ? [] : [S])].forEach(p => { if (bedProblem(p.bed) || (p.stage === 'archived')) return; const k = bedKey(p.bed), x = m.get(k) || { bed:p.bed, d:0, o:0 }; if (hasContent(p) && !(p === S)) x[p.stage === 'outbox' ? 'o' : 'd']++; m.set(k, x); });
  return [...m].sort((a, b) => a[1].bed.localeCompare(b[1].bed, 'en', { numeric:true }));
}
function syncBedTabNav() {
  const el = $('#bedtabs'), wrap = $('#bedtabswrap'), pr = $('#bedprev'), nx = $('#bednext');
  if (!el || !pr || !nx) return;
  const avail = wrap ? wrap.clientWidth : el.clientWidth;
  const over = el.scrollWidth > avail + 2;
  pr.hidden = nx.hidden = !over;
  if (over) { pr.disabled = el.scrollLeft <= 1; nx.disabled = el.scrollLeft >= el.scrollWidth - el.clientWidth - 2; }
}
function renderBedBar() {
  const at = loc(), onHome = !at && !noBed() && shownTab() === 'beds' && !prev, isStn = !!document.querySelector('meta[name="icu-station"]'), rnOnly = isRNView();
  const prevX = $('#bedtabs') ? $('#bedtabs').scrollLeft : 0;
  $('#bedbar').innerHTML = `${isStn ? '' : `<button id="homebtn" type="button" data-tab="beds" aria-current="${onHome}" title="Home: Patient List">${ic('home')}Patient List</button>`}<label for="loc">Bed</label><select id="loc">${noBed() ? `<option value="?" selected>${newBedText()}</option>` : ''}<option value="">All beds</option>${bedChoices().map(([k, x]) => `<option value="${esc(k)}" ${k === at ? 'selected' : ''}>${esc(x.bed)}${x.d ? ` (${x.d} unfinished)` : ''}${x.o ? ` (${x.o} to print)` : ''}</option>`).join('')}${rnOnly ? '' : '<option value="+">+ Add a bed</option>'}</select><span id="bedfacts">${at ? `<b>Allergies:</b> ${S.all ? esc(S.all) : '<mark>not entered</mark>'} · <b>${wt() ? num(wt()) + ' kg' : 'No weight'}</b>${S.renal ? ` · Kidneys: ${esc(S.renal)}` : ''}` : noBed() ? 'Type the bed number to write orders' : 'Choose a bed from the Patient List'}</span><div id="bedtabswrap"><button type="button" class="tabnav" id="bedprev" aria-label="Scroll bed tabs left" hidden>&#8249;</button><div id="bedtabs">${bedChoices().map(([k, x]) => `<button data-loc="${esc(k)}" aria-label="Bed ${esc(x.bed)}" aria-current="${k === at}">${esc(x.bed)}</button>`).join('')}${rnOnly ? '' : '<button class="addtab" data-loc="+" title="Add a bed">+ Add bed</button>'}</div><button type="button" class="tabnav" id="bednext" aria-label="Scroll bed tabs right" hidden>&#8250;</button></div>`;
  const bt = $('#bedtabs');
  if (bt) {
    bt.scrollLeft = prevX;
    const cur = $('#bedtabs [aria-current=true]');
    if (cur && bt.scrollWidth > bt.clientWidth + 2) {
      const l = cur.offsetLeft - bt.offsetLeft, r = l + cur.offsetWidth;
      if (l < bt.scrollLeft || r > bt.scrollLeft + bt.clientWidth) bt.scrollLeft = Math.max(0, l - 48);
    }
    bt.addEventListener('scroll', syncBedTabNav, { passive:true });
  }
  layout(); syncBedTabNav();
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(syncBedTabNav);
}
const dropTicks = () => { if (picks.size && !confirm(`${plural(picks.size, 'ticked order')} for bed ${S.bed} ${picks.size === 1 ? 'is' : 'are'} NOT added yet and will be dropped. Leave anyway?`)) return false; picks.clear(); return true; }; // every way of leaving a bed asks
function switchBed(key) { if (typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.demo && key === '+') { alert('Educational Demo uses 4 fixed fictional ICU beds only. Download the open-source Generic template to customize for your hospital.'); return renderBedBar(); } if ((key !== loc() || !key) && !dropTicks()) return renderBedBar(); if (key !== loc() && typeof confirmLeaveLabs === 'function' && !confirmLeaveLabs(key)) return renderBedBar(); if (key !== loc() && typeof flushDailyNote === 'function' && !flushDailyNote(true)) return renderBedBar(); clearMsg(false); if (typeof rxPrev !== 'undefined') rxPrev = null; // the last bed's message must not sit beside this bed's orders
  if (key === '+' && isRNView() && typeof vaultEnabled === 'function' && vaultEnabled() && typeof vaultIsV2 === 'function' && vaultIsV2()) { alert('Adding beds or writing orders requires a Doctor or APP account.'); return renderBedBar(); }
  if (key === '+' || !key) { save(); startNew(); adding = !!key; if (key || TO_BEDS.includes(tab)) tab = key ? (isRNView() ? 'labs' : 'orders') : 'beds'; prev = null; render(); if (key) $('#bed').focus(); return; }
  if (key === loc()) return; save(); putBack(); const r = beds().find(b => bedKey(b.bed) === key), all = packets().filter(p => hasContent(p) && bedKey(p.bed) === key).sort((a, b) => b.made - a.made);
  // my own unfinished work for this bed comes back first, whichever patient it was for
  const mine = packets().filter(p => p.stage === 'draft' && bedKey(p.bed) === key && !openElsewhere(p) && (!p.by || p.by === me()) && (hasContent(p) || (r && p.ep !== r.ep && FACTS.some(k => p[k])))).sort((a, b) => (b.edAt || b.made) - (a.edAt || a.made))[0];
  if (!mine && !r && !all.length) { msg = 'That bed was just removed on another device.'; render(); return; }
  if (mine) { storyOpen = false; adopt(mine); picks.clear(); setIx = -1; renderStory(); } else startSame(r || { ...all[0], upd: all[0].made });
  allBeds = false; if (tab === 'beds' || (isRNView() && ['orders','sets'].includes(tab))) tab = isRNView() ? 'labs' : 'orders'; query = cat = setQ = ''; prev = null; render(); scrollTo(0, 0);
}
let who = 'all'; // the person at the printer must see everyone's orders
const inView = p => atLoc(p) && (who === 'all' || !me() || p.by === me());
const byBed = (a, b) => a.bed.localeCompare(b.bed, 'en', { numeric:true }) || a.made - b.made;
function strayed(p) { // orders waiting to print whose patient is no longer the one saved in that bed
  if (p.stage !== 'outbox') return ''; const cur = bedRec(p.bed), at = beds().find(b => b.ep === p.ep && bedKey(b.bed) !== bedKey(p.bed));
  if (cur && cur.ep === p.ep) return sameFacts(cur, p) ? '' : `The patient details saved for bed ${p.bed} are now different (${facts(cur)}), so these doses may be wrong`;
  return at ? `This patient is saved in bed ${at.bed}. These orders say bed ${p.bed}` : cur ? `This is for an EARLIER patient in bed ${p.bed}` : '';
}
function archivedProblem(p) { // historical reprint safety check: warn if bed, encounter, or saved patient facts no longer match
  if (p.stage !== 'archived') return ''; const cur = bedRec(p.bed), at = beds().find(b => b.ep === p.ep && bedKey(b.bed) !== bedKey(p.bed));
  if (cur && cur.ep === p.ep) return sameFacts(cur, p) ? '' : `Saved patient details for bed ${p.bed} have changed (${facts(cur)}), so archived doses may be out of date`;
  return at ? `This patient is now saved in bed ${at.bed}, not bed ${p.bed}` : cur ? `Bed ${p.bed} now holds a DIFFERENT patient` : `Bed ${p.bed} is no longer saved on this device`;
}
function printable(ids, verb) { // the ones that may go to paper or QR; says why the others may not
  ids = ids.filter(id => { const p = stored(id); return p && p.stage !== 'draft'; });
  const bad = ids.map(stored).filter(strayed), flagged = ids.map(stored).filter(p => !bad.includes(p) && idHits(p).length);
  if (bad.length) alert(`CHECK THE PATIENT. Not ${verb}:\n\n${bad.map(p => `${label(p)}: ${strayed(p)}.`).join('\n')}\n\nPress Edit on that packet and answer the yellow box, or delete it if it is no longer needed.`);
  if (flagged.length) alert(`REMOVE THE PATIENT IDENTIFIER. Not ${verb}:\n\n${flagged.map(p => `${label(p)}: looks like ${idHits(p).join(' and ')}.`).join('\n')}\n\nPress Edit and remove the identifier first.`);
  return ids.filter(id => !bad.some(p => p.id === id) && !flagged.some(p => p.id === id));
}
function card(p, buttons) {
  const w = [];
  const away = strayed(p); if (away) w.push(`${away}. Press Edit and answer the yellow box, or delete it`);
  if (p.stage === 'outbox' && sentAt(p)) w.push(`Sent to a laptop ${ago(sentAt(p))}. Print it there, not here. Mark done only after it printed`);
  if (p.stage === 'outbox' && sentOld(p)) w.push('CHANGED since it was sent to a laptop. The laptop has the OLD version: send this one again, or print it here, and discard the old one');
  if (p.stage === 'outbox' && clock() - p.made > 12 * H) w.push(`Written ${ago(p.made)}. Re-check before printing`);
  if (p.stage !== 'archived' && p.printed.length) { const l = p.printed.at(-1); w.push(`A version was sent to the printer ${ago(l.t)}${l.by ? ' by ' + l.by : ''} but not marked done. Check the chart before printing again`); };
  const archLabel = p.disposition === 'transferred' ? 'Handed off, not printed here' : p.disposition === 'printed' ? 'Printed and done' : p.sent ? 'Handed off (not confirmed printed here)' : 'Printed or handed off';
  return `<div class="item"><b style="font-size:17px">Bed ${esc(p.bed || '?')}</b> <span class="small">${esc(p.code)}${p.sentCode && p.sentCode !== p.code ? ` (sent as ${esc(p.sentCode)})` : ''} · Stay ${esc(stayCodeOf(p.ep))}</span><br>${esc(contents(p))}<br><span class="small">Written${p.by ? ' by ' + esc(p.by) : ''} ${esc(when(p.made))}${p.stage === 'archived' ? `. ${archLabel} ${esc(when(p.done))}` : ''}</span>${w.map(x => `<div class="warn">${esc(x)}</div>`).join('')}<div>${buttons.map(([a, l, cls]) => `<button${cls ? ` class="${cls}"` : ''} data-act="${a}" data-id="${p.id}" aria-label="${l}, bed ${esc(p.bed)}">${l}</button>`).join('')}${typeof reconEnabled === 'function' && reconEnabled() && p.orders.length && p.stage !== 'draft' ? `<button data-recon="${p.id}">Reconciliation checklist</button>` : ''}</div></div>`;
}
function renderOutbox(m) {
  const all = packets().filter(inView), out = all.filter(p => p.stage === 'outbox').sort(byBed), dr = all.filter(p => p.stage === 'draft' && p.id !== S.id && hasContent(p)).sort(byBed), rnOnly = isRNView();
  const byEp = new Map(); out.forEach(p => { if (!p.ep) return; const g = byEp.get(p.ep) || []; g.push(p); byEp.set(p.ep, g); });
  const multiBeds = rnOnly ? [] : [...byEp.entries()].filter(([, g]) => g.length > 1);
  const combineBar = multiBeds.length ? `<div class="warn" id="combinebox"><b>Multiple unprinted packets for the same patient:</b>${multiBeds.map(([ep, g]) => `<div class="bar" style="margin:6px 0 0"><span><b>Bed ${esc(g[0].bed || '?')}</b> (${g.map(p => esc(p.code)).join(' + ')}, ${g.reduce((s, p) => s + p.orders.length, 0)} orders)</span><button class="go" data-combine-ep="${esc(ep)}">Combine ${g.length} packets into 1</button></div>`).join('')}</div>` : '';
  const outBtns = rnOnly ? [['print','Print','go'],['send','Send QR'],['done','Mark done']] : [['print','Print','go'],['send','Send QR'],['edit','Edit'],['done','Mark done'],['del','Delete','ghost']];
  m.innerHTML = `${typeof opStatusStrip === 'function' ? opStatusStrip() : ''}<h2>${here() || 'All beds'}: outbox, ready to print (${out.length})</h2>${loc() ? `<div class="bar"><button data-loc="">Show all beds</button>${packets().filter(p => p.stage === 'outbox').length > out.length ? `<button id="printunit">Print everything, all beds (${packets().filter(p => p.stage === 'outbox').length})</button>` : ''}</div>` : ''}${me() ? `<div class="chips"><button data-who="me" aria-pressed="${who === 'me'}">Written by me (${esc(me())})</button><button data-who="all" aria-pressed="${who === 'all'}">Everyone</button></div>` : ''}${out.length ? `<div class="bar"><button class="go" id="printall">Preview and print all ${out.length}</button><button id="txall">Send QR</button></div>` : '<p class="small">Nothing waiting. Press "Save to outbox" after writing orders, or use <b>Receive QR</b> (top right) to scan from another device.</p>'}${combineBar}${dr.length && out.length ? `<div class="warn"><b>${plural(dr.length, 'unfinished packet')} will NOT print</b>: ${esc([...new Set(dr.map(p => 'bed ' + (p.bed || '?')))].join(', '))}. See the end of this list.</div>` : ''}${out.map(p => card(p, outBtns)).join('')}
    ${dr.length ? `<h3>Not finished (${dr.length})</h3>${dr.map(p => card(p, rnOnly ? [] : [['edit','Continue','go'],['del','Delete','ghost']])).join('')}` : ''}`;
}
function renderArchive(m) {
  const a = packets().filter(p => p.stage === 'archived' && atLoc(p)).sort((x, y) => y.done - x.done), rnOnly = isRNView();
  m.innerHTML = `<h2>${here() || 'All beds'}: archive, printed or handed off (${a.length})</h2>${loc() ? '<div class="bar"><button data-loc="">Show all beds</button></div>' : ''}<p class="small">Kept for ${KEEP_DAYS} days, then erased. The signed paper is the record.</p>${a.length ? a.map(p => card(p, rnOnly ? [['print','View or reprint','go']] : [['print','View or reprint','go'],...(p.orders.length ? [['addold','Add to active orders']] : []),['same','New packet, same patient'],['back','Return to outbox'],['del','Delete','ghost']])).join('') : '<p class="emptyhint">No printed or handed-off packets in the archive yet.</p>'}${a.length && !loc() && !rnOnly ? '<div class="bar"><button id="wipe">Erase the whole archive now</button></div>' : ''}`;
}
function expire(id, key) { const m = loadMeta(); if (id && m.m[id]) { delete m.m[id]; saveMeta(m); } else if (key.startsWith(BED) && Object.keys(m.m).length) return; localStorage.removeItem(key); if (typeof markVaultDirty === 'function') markVaultDirty(); } // forget here without telling the team to delete
function purge() {
  if (typeof vaultBlocked === 'function' && vaultBlocked()) return;
  packets().forEach(p => { if (p.stage === 'draft' && !hasContent(p) && clock() - Math.max(p.made || 0, p.rxAt || 0) > 24 * H) return expire('p' + p.id, KEY + p.id); if (p.stage === 'archived' ? clock() - p.done > KEEP_DAYS * 24 * H : p.id !== S.id && clock() - Math.max(p.made || 0, p.edAt || 0, p.rxAt || 0) > 14 * 24 * H) expire('p' + p.id, KEY + p.id); });
  beds().forEach(b => {
    const courseLast = typeof courseOf === 'function' ? Math.max(0, ...courseOf(b.ep).map(e => e.t || 0)) : 0;
    const noteLast = typeof dailyNoteOf === 'function' ? (dailyNoteOf(b.ep).upd || 0) : 0;
    const labLast = typeof labsOf === 'function' ? Math.max(0, ...labsOf(b.ep, true).map(e => e.upd || e.t || 0)) : 0;
    if (clock() - Math.max(b.upd, courseLast, noteLast, labLast) > KEEP_DAYS * 24 * H) expire(bedIds.get(bedKey(b.bed)), bedKey(b.bed));
  });
  // Expire orphaned Hospital Course, Daily Notes, Labs, unsaved Course drafts, and RN status records once their stay/packet is gone for > KEEP_DAYS
  const liveEps = new Set([...beds().map(b => b.ep), ...packets().map(p => p.ep)]), livePids = new Set(packets().map(p => p.id));
  try {
    Object.keys(localStorage).forEach(k => {
      if (k.startsWith(COURSE)) { const x = JSON.parse(localStorage.getItem(k) || 'null'); const last = x && x.entries && x.entries.length ? Math.max(...x.entries.map(e => e.t || 0)) : 0; if (!liveEps.has(k.slice(COURSE.length)) && clock() - last > KEEP_DAYS * 24 * H) { localStorage.removeItem(k); if (typeof markVaultDirty === 'function') markVaultDirty(); } }
      else if (k.startsWith(COURSE_DRAFT)) { const x = JSON.parse(localStorage.getItem(k) || 'null'); const last = (x && x.t) || 0; if (!liveEps.has(k.slice(COURSE_DRAFT.length)) && (!last || clock() - last > KEEP_DAYS * 24 * H)) { localStorage.removeItem(k); if (typeof markVaultDirty === 'function') markVaultDirty(); } }
      else if (k.startsWith(DNOTE)) { const x = JSON.parse(localStorage.getItem(k) || 'null'); const last = (x && x.upd) || 0; if (!liveEps.has(k.slice(DNOTE.length)) && (!last || clock() - last > KEEP_DAYS * 24 * H)) { localStorage.removeItem(k); if (typeof markVaultDirty === 'function') markVaultDirty(); } }
      else if (k.startsWith(LABS)) { const x = JSON.parse(localStorage.getItem(k) || 'null'); const last = x && x.entries && x.entries.length ? Math.max(...x.entries.map(e => e.upd || e.t || 0)) : 0; if (!liveEps.has(k.slice(LABS.length)) && clock() - last > KEEP_DAYS * 24 * H) { localStorage.removeItem(k); if (typeof markVaultDirty === 'function') markVaultDirty(); } }
      else if (k.startsWith(NURSE_ST)) { const x = JSON.parse(localStorage.getItem(k) || 'null'); const last = x && x.fields ? Math.max(0, ...Object.values(x.fields).map(f => f && f.t || 0)) : 0; if (!livePids.has(k.slice(NURSE_ST.length)) && clock() - last > KEEP_DAYS * 24 * H) { localStorage.removeItem(k); if (typeof markVaultDirty === 'function') markVaultDirty(); } }
    });
  } catch {}
}
let removed = null; // the last order (or cleared batch) taken off, for Undo
function takeOff(id) { const i = S.orders.findIndex(o => o.id === id); if (i < 0) return; removed = { ep:S.ep, id:S.id, i, o:S.orders[i] }; S.orders = S.orders.filter(o => o.id !== id); }
const undoRow = i => removed && removed.id === S.id && removed.i === i ? `<div class="item undo"><span>${removed.list ? `Removed all ${removed.list.length} orders` : `Removed: ${esc(removed.o.n)}`}</span><button id="undo">Undo</button></div>` : '';
const OPENED = KEY + 'opened', setOpened = o => { opened = o; try { if (o) sessionStorage.setItem(OPENED, JSON.stringify(o)); else sessionStorage.removeItem(OPENED); } catch {} }; // survives a reload
let opened = null; try { opened = JSON.parse(sessionStorage.getItem(OPENED)); } catch {} // a packet taken out of the outbox to look at. Left unchanged, it goes back by itself
function putBack() { if (picks.size) { setOpened(null); return false; } const o = opened, p = o && packets().find(x => x.id === o.id); setOpened(null); if (p && S.id === o.id && p.stage === 'draft' && crc32(core(p)) === o.c && crc32(core(S)) === o.c) { S.stage = 'outbox'; put({ ...p, stage:'outbox' }); return true; } return false; }
function startNew() { putBack(); allBeds = storyOpen = true; adding = false; query = cat = setQ = ''; S = fresh(); picks.clear(); setIx = -1; try { sessionStorage.removeItem(KEY + 'current'); } catch {} renderStory(); }
function offPaper() { // draws the pages out of sight: an order too long for its form is found now, not at the printer
  const r = $('#print'), was = r.hidden; r.hidden = false; r.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden;zoom:1'; r.innerHTML = ''; const over = drawOrders(); r.innerHTML = ''; r.style.cssText = ''; r.hidden = was;
  return over.length ? `Too long for the hospital form: ${over.join(', ')}. Shorten it` : '';
}
function offPaperFor(p) { const mine = S; S = p; try { return offPaper(); } finally { S = mine; } }
function mergeOrdersInto(targetOrders, srcOrders, useReorder = false) {
  const out = [...targetOrders];
  const orderSig = o => (o.v && o.v.pri ? o.v.pri : 'STAT') + '|' + text(o, true);
  const seenSig = new Set(out.map(orderSig));
  let added = 0, duped = 0;
  const remMax = removed ? (removed.list ? Math.max(0, ...removed.list.map(o => Number(o && o.id) || 0)) : (Number(removed.o && removed.o.id) || 0)) : 0;
  let nextId = Math.max(0, ...out.map(o => Number(o.id) || 0), remMax);
  for (const raw of (srcOrders || [])) {
    if (!raw || !byName.has(raw.n)) continue;
    const o = useReorder ? reorder(raw) : { ...raw, v: { ...(raw.v || {}) } };
    const sig = orderSig(o);
    if (seenSig.has(sig)) { duped++; continue; }
    seenSig.add(sig);
    o.id = ++nextId;
    out.push(o); added++;
  }
  return { orders: out, added, duped };
}
let noStore = false;
function toOutbox() { // returns the packet id, or '' when something still needs attention
  if (isRNView()) { msg = 'Order entry requires a Doctor or APP account.'; renderCart(); return ''; }
  noStore = false; if (picks.size) { msg = `${plural(picks.size, 'ticked order')} in the order set ${picks.size === 1 ? 'is' : 'are'} not added yet. Add ${picks.size === 1 ? 'it' : 'them'} or press Untick all first.`; renderCart(); return ''; }
  const e = bedProblem(S.bed) || nameish(S.bed) || bedQuestion() || (idHits(S).length ? `REMOVE THE PATIENT IDENTIFIER: this looks like ${idHits(S).join(' and ')}` : '') || (S.wt && !wt() ? 'Weight must be a number from 30 to 300, in kg' : S.ht && !(exact(S.ht) >= 140 && exact(S.ht) <= 215) ? 'Height must be a number from 140 to 215, in cm' : '') || (!hasContent(S) ? 'Add an order first' : S.orders.some(o => problems(o).length) ? 'Some orders need detail first' : tooLong() || offPaper());
  if (e) { msg = e; renderCart(); if (bedProblem(S.bed)) $('#bed').focus(); return ''; }
  const same = packets().find(p => p.id !== S.id && p.stage !== 'archived' && hasContent(p) && p.bed.toLowerCase() === S.bed.toLowerCase());
  if (same && !confirm(`Bed ${S.bed} already has a packet waiting (${same.code}: ${contents(same)}). ${(d => d.length ? `IN BOTH, so they would be ordered twice: ${d.join(', ')}. ` : '')([...new Set(S.orders.map(o => o.n))].filter(n => same.orders.some(x => x.n === n)))}Save this as a second packet for the same bed?`)) return '';
  if (!S.all && S.orders.some(o => byName.get(o.n).kind !== 'other') && !confirm(`Allergies are not entered for bed ${S.bed}. The form will print with that line blank. Save anyway?`)) return '';
  const wasOut = stored(S.id);
  if (!hasVc(S.vc) || !wasOut || wasOut.ep !== S.ep || core(wasOut) !== core(S)) S.vc = bumpVc(S.vc, wasOut && wasOut.vc);
  S.stage = 'outbox'; S.made = S.mergedMade ? Math.min(S.mergedMade, clock()) : clock(); delete S.mergedMade;
  if (!put(S)) { S.stage = 'draft'; noStore = true; msg = 'This browser could not save it. Print it now, or leave private browsing.'; renderCart(); return ''; }
  const savedAt = rememberBed(S, true);
  if (savedAt) { S.factsAt = savedAt; put(S); } else { storeOK = false; }
  return S.id;
}
const SENT = STORE_PFX + 'sent', sentMap = () => { try { return JSON.parse(localStorage.getItem(SENT) || '{}'); } catch { return {}; } }, sentAt = p => { const x = sentMap()[p.id]; return x && x.c === crc32(core(p)) ? x.t : 0; }, sentOld = p => { const x = sentMap()[p.id]; return x && x.c !== crc32(core(p)) ? x.t : 0; };
function markSent(ids) { const m = sentMap(), t = clock(); Object.keys(m).forEach(k => { if (t - m[k].t > 14 * 24 * H) delete m[k]; }); ids.forEach(id => { const p = stored(id); if (p) m[id] = { t, c:crc32(core(p)) }; }); try { localStorage.setItem(SENT, JSON.stringify(m)); } catch {} } // this device's own note; never shared, because the laptop still has to print it
function archive(id, sent) {
  const p = packets().find(x => x.id === id); if (!p) return;
  const now = clock(); let printed = p.printed || [];
  if (!sent) {
    const h = inked(p), idx = printed.findLastIndex(x => x.c === h);
    if (idx >= 0) printed = printed.map((x, i) => i === idx ? { ...x, ok:true } : x);
    else printed = [...printed, { t:now, by:me(), d:device(), c:h, ok:true }].slice(-20);
  }
  put({ ...p, printed, stage:'archived', done: now, sent: !!sent, disposition: sent ? 'transferred' : 'printed' });
}
const isOkMsg = m => /^(Bed .+ saved|Accepted |Saved |Combined |Added |Hospital Course entry (appended|updated|addended)|Marked as handed off|Sent\.|\d+ orders? added)/.test(m || '');
const canAutoDismiss = m => isOkMsg(m) && !/Review |Check that the receiving device|not printed here/i.test(m || '');
const topMsgHtml = () => msg ? `<div class="warn topmsg${isOkMsg(msg) ? ' okmsg' : ''}" role="status"><span>${esc(msg)}</span><button type="button" class="ghost msgx" data-dismissmsg="1" aria-label="Dismiss message">&times;</button></div>` : '';
let msgTimer = 0;
function clearMsg(redraw, soft) {
  if (msgTimer) { clearTimeout(msgTimer); msgTimer = 0; }
  msg = ''; shown = { t:'', at:0 };
  if (soft) {
    document.querySelectorAll('.topmsg').forEach(el => { el.classList.add('msg-faded'); el.setAttribute('aria-hidden', 'true'); });
    document.querySelectorAll('#cfoot .msgbox').forEach(el => el.remove());
  } else {
    document.querySelectorAll('.topmsg, #cfoot .msgbox').forEach(el => el.remove());
  }
  if (redraw) layout();
}
function armMsgTimer() {
  if (msgTimer) { clearTimeout(msgTimer); msgTimer = 0; }
  if (!msg) { shown = { t:'', at:0 }; return; }
  if (msg !== shown.t) shown = { t:msg, at:Date.now() };
  if (canAutoDismiss(msg)) {
    const snap = msg, rem = Math.max(0, 10000 - (Date.now() - shown.at));
    msgTimer = setTimeout(() => { if (msg === snap) clearMsg(false, true); }, rem);
  }
}
function renderCart() {
  save(); if (swapped) { swapped = false; render(); return; } askBed();
  const bad = S.orders.filter(o => problems(o).length).length, at = $('#clist') ? $('#clist').scrollTop : 0;
  $('#cart').innerHTML = `<div class="chead"><h2>${S.bed ? 'Bed ' + esc(S.bed) : 'This patient'}: ${S.orders.length} order${S.orders.length === 1 ? '' : 's'}</h2>${S.orders.length && !isRNView() ? '<button type="button" class="ghost" id="clearcart" title="Remove all orders from this unsaved list">Clear all</button>' : ''}</div><div id="clist">${S.orders.length ? '<p class="small">Tap an order to change it.</p>' : ''}${S.orders.map((o, i) => { const p = problems(o), w = [...dupes(o), ...unsafe(o)];
    return undoRow(i) + `<div class="item ord${p.length ? ' bad' : ''}"><button class="ot" data-edit="${o.id}">${p.length ? ic('need') : ''}${i + 1}. ${o.v.pri !== 'STAT' ? `<b>${esc(o.v.pri)}</b> ` : ''}${esc(brief(text(o, p.length > 0)))}${tags(byName.get(o.n))}${p.length ? `<br><span class="err">${esc(p.join('. '))}</span>` : ''}</button><button class="ox" data-del="${o.id}" aria-label="Remove ${esc(o.n)}" title="Remove">${ic('x')}</button>${w.length ? `<div class="warn">${esc(w.join('. '))}</div>` : ''}</div>`; }).join('') || '<p class="small">No orders yet.</p>'}${undoRow(S.orders.length)}</div><div id="cfoot">
    ${storeOK ? '' : '<p class="err">This browser is not saving. Print before you leave this page.</p>'}${S.orders.length ? `<p class="small">${URGENT}</p>` : ''}${idHits(S).length ? `<p class="idbad">REMOVE THE PATIENT IDENTIFIER. This looks like ${esc(idHits(S).join(' and '))}. It will not be saved to the team, sent or printed.</p>` : ''}<div aria-live="polite">${msg ? `<div class="warn msgbox${isOkMsg(msg) ? ' okmsg' : ''}"><span>${esc(msg)}</span><button type="button" class="ghost msgx" data-dismissmsg="1" aria-label="Dismiss message">&times;</button></div>` : ''}</div>
    ${bad ? `<button class="need" data-next="1">${nextText(bad)}</button>` : ''}${picks.size ? `<p class="warn" id="unadded"><b>${plural(picks.size, 'ticked order')} not added yet.</b>${tab === 'sets' ? '' : ' <button data-tab="sets">Go to the order set</button>'}</p>` : ''}
    <div class="bar"><button class="go" id="outbox" ${!hasContent(S) || bad ? 'disabled' : ''}>Save to outbox</button><button id="porders" ${!hasContent(S) || bad ? 'disabled' : ''}>Print now</button>${document.querySelector('meta[name="icu-station"]') ? '' : `<button id="qrorders" ${!hasContent(S) || bad ? 'disabled' : ''}>Send QR</button>`}</div></div>`; $('#clist').scrollTop = at;
  const m = $('#main'), curTop = m && m.querySelector('.topmsg');
  if (msg) { if (curTop) curTop.outerHTML = topMsgHtml(); else if (m) m.insertAdjacentHTML('afterbegin', topMsgHtml()); }
  else if (curTop) curTop.remove();
  armMsgTimer();
  $('#cartbtn').textContent = `See ${S.orders.length} order${S.orders.length === 1 ? '' : 's'}`; $('#nextbtn').hidden = !bad; $('#nextbtn').innerHTML = nextText(bad); layout();
}

const nextText = n => `${ic('need')}Next required (${n})`;
const lacking = o => byName.has(o.n) && problems(o).some(p => !/^Enter weight|on the main screen/.test(p)); // something this order's own window can fix
function nextRequired(after) { // open the unfinished orders one after another
  const i = S.orders.findIndex(o => o.id === after) + 1, o = [...S.orders.slice(i), ...S.orders.slice(0, i)].find(lacking);
  if (o) { openEditor(o, false, true); return; }
  if (S.orders.some(o => problems(o).length)) { showStory(true); calc(); $('#wt').focus(); }
}

/* ---- editor ---- */
let ed = null;
function openEditor(o, isNew, chain) { if (typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.demo && o && /write in/i.test(o.n)) { alert('Free-text clinical order entry is disabled in Educational Demo mode.'); return; }
  if (!byName.has(o.n)) return alert(`${o.n}: ${GONE}.`);
  const left = chain ? S.orders.filter(lacking).length : 0; typing.clear();
  ed = { chain, at:Date.now(), o: { ...o, v: { ...o.v } }, isNew, was: isNew ? '' : text(o), ep:S.ep, bed:S.bed };
  const e = byName.get(o.n);
  $('#dlg').setAttribute('aria-label', `${o.n}, bed ${S.bed}`); $('#dlg').innerHTML = `<div class="dh">${esc(e.n)} ${e.b ? `(${esc(e.b)})` : ''}<span>Bed ${esc(S.bed)}${left ? `. ${left} left to complete` : ''}</span></div><div class="db">${tags(e)}${e.hint ? `<p class="warn">${esc(e.hint)}</p>` : ''}
    ${fields(e).map(([k, l, opts, req], i) => `<div class="fld" data-fk="${esc(k)}"><label for="f${i}">${esc(l)}${req ? ' *' : ''}</label><div><div class="chips" role="group" aria-label="${esc(l)}">${opts.filter(Boolean).map(x => `<button type="button" data-k="${esc(k)}" data-v="${esc(x)}">${esc(chipText(k, x))}</button>`).join('')}${opts.filter(Boolean).length ? `<button type="button" class="ty" data-type="${esc(k)}">Type</button>` : ''}</div><textarea maxlength="2000" id="f${i}" data-f="${esc(k)}" rows="1"></textarea></div></div>`).join('')}
    <div id="edmsg" aria-live="polite"></div></div><div class="df">${chain ? '<button id="edrm">Remove this order</button>' : ''}<button id="edx">${ic('x')}Cancel</button><button class="go ok" id="edok">${ic('ok')}${left > 1 ? 'Accept, next' : 'Accept'}</button></div>`;
  ed.v0 = JSON.stringify(ed.o.v); syncEditor(); if (!$('#dlg').open) $('#dlg').showModal(); if (typeof applyDemoLocks === 'function') applyDemoLocks(); $('#dlg').scrollTop = 0;
  const n = $('#dlg .fld.need'), box = n && n.querySelector('textarea'); // start at the first blank
  if (n) { const c = n.querySelector('.chips button'); if (!box.hidden) { box.focus(); const at = box.value.indexOf('____'); if (at >= 0) box.setSelectionRange(at, at + /_+/.exec(box.value.slice(at))[0].length); } else c.focus(); }
}
const typing = new Set(); // boxes the person asked to type in
function syncEditor(skip) {
  const o = ed.o;
  fields(byName.get(o.n)).forEach(([k,, opts, req]) => { const f = $(`#dlg [data-fk="${CSS.escape(k)}"]`), raw = o.v[k] || '', t = f.querySelector('textarea'); // a ready-made choice needs no second copy of itself; a calculated dose does
    f.classList.toggle('need', !!req && (!raw.trim() || !dose(raw, 0, wtOf(o)) || raw.includes('____')));
    if (t !== skip) t.hidden = !typing.has(k) && opts.some(Boolean) && !parseKg(raw) && dose(raw, 0, wtOf(o)) === raw && (!raw || (opts.includes(raw) && !raw.includes('____'))); });
  $('#dlg').querySelectorAll('[data-f]').forEach(t => { if (t !== skip) { const r = o.v[t.dataset.f]; t.value = dose(r, 0, wtOf(o)); t.placeholder = parseKg(r) && !wtOf(o) ? byName.get(o.n).hw ? 'Choose the weight to use first' : 'Enter weight on the main screen, or type the dose' : ''; } t.style.height = 'auto'; t.style.height = Math.max(38, t.scrollHeight + 2) + 'px'; });
  $('#dlg').querySelectorAll('[data-k]').forEach(b => b.setAttribute('aria-pressed', o.v[b.dataset.k] === b.dataset.v));
  const p = problems(o), w = [...dupes(o), ...unsafe(o)];
  $('#edmsg').innerHTML = (p.length ? `<p class="err">${esc(p.join('. '))}</p>` : `<h3>Will print as</h3><div class="pv">${rich(text(o).replace(/\f/g, '\n'))}</div>`) + (w.length ? `<p class="warn">${esc(w.join('. '))}</p>` : '');
}

/* ---- printing ---- */
const el = (h, c) => { const d = document.createElement('div'); if (c) d.className = c; d.innerHTML = h; return d; };

function page(title, sign, info) {
  const p = el(`<div class="hd"><div><h1>${esc(title)}</h1><p>EMR DOWNTIME. Not valid until signed, dated and timed.</p>${info ? `<p><b>Allergies:</b> ${esc(S.all) || '______________________________'}</p><p><b>Weight:</b> ${wt() ? num(wt()) + ' kg' : '________ kg'} &nbsp; <b>Kidney function:</b> ${esc(S.renal) || '______________'}</p>` : ''}</div><div class="stk">PATIENT LABEL (name, MRN, date of birth)${S.bed ? `<br><b style="font-size:13pt">${esc(label(S))}</b>` : ''}</div></div><div class="bd"></div>
  <div class="sg">${sign ? `<p>Prescriber signature ______________________________ &nbsp; Printed name / ID ____________________________</p><p>Date ______________ &nbsp; Time ____________ &nbsp; Pager / phone ______________${sign === 'o' ? ' &nbsp; Nurse noted ______________ Time ________' : ''}</p>` : ''}<div class="ft"><span>${REVIEWED ? 'Doses are typical adult starting points; prescriber verified by signature.' : 'DRAFT MEDICATION LIST - NOT APPROVED FOR PATIENT CARE'}</span><span>${esc(tagLine())}</span><span class="no"></span></div></div>`, 'pg');
  return { p, b: p.querySelector('.bd') };
}
function splitBlock(b) { // halve an over-long text block at a word boundary
  const t = b.textContent, at = t.lastIndexOf(' ', t.length / 2), i = at > 0 ? at : Math.floor(t.length / 2);
  return [t.slice(0, i), t.slice(at > 0 ? i + 1 : i)].map(x => { const c = b.cloneNode(); c.textContent = x; return c; });
}
function flow(blocks, newPage) {
  const root = $('#print'); const pg = []; const add = () => { const c = newPage(); root.append(c.p); pg.push(c.p); return c; }; let cur = add(); const q = [...blocks];
  while (q.length) {
    const b = q.shift(); cur.b.append(b);
    if (cur.b.scrollHeight <= cur.b.clientHeight + 1) continue;
    b.remove();
    if (cur.b.childElementCount) { const moved = [b]; const last = cur.b.lastElementChild; if (last.tagName === 'H4' || last.classList.contains('hh')) { last.remove(); moved.unshift(last); }
      if (cur.b.childElementCount) { cur = add(); } else if (moved.length > 1) { cur.b.append(moved.shift()); if (b.classList.contains('t') && b.textContent.length > 40) { q.unshift(...splitBlock(b)); continue; } }
      q.unshift(...moved); continue; }
    if (b.classList.contains('t') && b.textContent.length > 40) q.unshift(...splitBlock(b));
    else { cur.b.append(b); }
  }
  pg.forEach((p, i) => { p.querySelector('.no').textContent = `Page ${i + 1} of ${pg.length}`; });
}
function noteBlocks(n, t, blank) {
  const out = [];
  n[1].forEach(([l, h, st]) => {
    const x = blank ? '' : (t[l] || '').trim(); out.push(el(`<h4>${esc(l)}</h4>`, 'hh'));
    if (x && x !== (st || '').trim()) x.split('\n').forEach(p => { const d = el('', 't'); d.textContent = p || ' '; out.push(d); });
    else { const s = st ? st.split('\n') : []; for (let i = 0; i < Math.max(h, s.length); i++) out.push(el(esc(s[i] || ''), 'ln')); }
  });
  return out;
}
function formFor(use) { return FORMS.find(f => f.use === use); }
function footer(t) { // on every hospital form: the room large, then what this page is and which packet it belongs to
  return el(`<b>ROOM ${S.bed ? esc(S.bed) : '________'}${altered(S) ? ' - REVISED' : ''}</b><span>${REVIEWED ? '' : 'DRAFT - NOT APPROVED FOR PATIENT CARE. '}${esc(t)}<br>${esc(S.bed ? tagLine().replace(/^Bed .*? \/ /, 'Packet ') : tagLine())}</span>`, 'strip');
}
function bedMark(p, f) { if (!f.label) return; const d = zoneBox(f.label, `BED ${S.bed || '________'}`); d.classList.add('bedid'); p.append(d); shrink(d, f.label); } // inside the patient label box: says which sticker goes here, then the sticker covers it
function hospitalPages(f, zones, orders, mark = i => `${i + 1}. `, tail = '', end = `END OF ORDERS (${orders.length} total)`) { // zones: {key: text}; orders: list of strings that may run to extra copies
  const parts = orders.flatMap((t, n) => t.split('\f').map((x, k) => ({ t: k ? `${mark(n).trim()} (continued) `.replace(/^\u2610/, '') + x : mark(n) + x, n }))); // \f: an order long enough to run on to the next copy
  const root = $('#print'); let pg = [], i = 0, over = [];
  const lay = tight => { pg = []; i = 0; over = []; do {
    const p = el(`<img alt="" src="${f.img}">`, 'pg form' + (textOnly ? ' txt' : '')); p.style.width = f.w + 'in'; p.style.height = f.h + 'in'; root.append(p); pg.push(p); bedMark(p, f);
    f.zones.forEach(z => {
      const d = el('', 'z'); Object.assign(d.style, { left:z.x+'in', top:z.y+'in', width:z.w+'in', height:z.h+'in', fontSize:(z.fs||10)+'pt', lineHeight:(z.lh||.2)+'in' }); if (z.k === 'stat') d.classList.add('st'); p.append(d);
      if (z.k !== 'orders') { d.textContent = (z.pre && (zones[z.k] || z.k === 'weight') ? z.pre : '') + (zones[z.k] || ''); let s = z.fs || 10; while (d.scrollHeight > d.clientHeight + 1 && s > 7.5) d.style.fontSize = (s -= .5) + 'pt'; if (d.scrollHeight > d.clientHeight + 1) over.push(z.k); return; }
      const start = i; d.classList.add('lines');
      while (i < parts.length) { const r = el(rich(parts[i].t)), gap = !tight && i > start && parts[i].n !== parts[i - 1].n && el('&nbsp;'); if (gap) d.append(gap); d.append(r); // one empty line between orders
        if (d.scrollHeight > d.clientHeight + 1) { if (i === start) { over.push(`order ${parts[i].n + 1}`); i++; } else { r.remove(); if (gap) gap.remove(); } break; } i++; }
    });
  } while (i < parts.length); };
  lay(false); const box = pg[pg.length - 1].querySelector('.lines'), end1 = box && box.lastElementChild;
  if (pg.length > 1 && end1 && end1.offsetTop + end1.offsetHeight < box.clientHeight * .45) { const pg1 = pg, over1 = over; lay(true); if (pg.length < pg1.length) pg1.forEach(p => p.remove()); else { pg.forEach(p => p.remove()); pg = pg1; over = over1; } } // a nearly empty last sheet: drop the blank lines between orders if that saves it
  pg.forEach((p, k) => p.append(footer(`Page ${k + 1} of ${pg.length}${orders.length ? (k === pg.length - 1 ? `. ${end}${tail}` : '. ORDERS CONTINUE ON NEXT PAGE') : ''}`)));
  return over;
}
function zoneBox(z, t) { const d = el('', 'z'); Object.assign(d.style, { left:z.x+'in', top:z.y+'in', width:z.w+'in', height:z.h+'in', fontSize:(z.fs||9)+'pt', lineHeight:(z.lh||z.h)+'in', textIndent:(z.in||0)+'in' }); d.textContent = t || ''; return d; }
function shrink(d, z) { let s = z.fs || 9; const big = () => d.scrollHeight > d.clientHeight + 1 || d.scrollWidth > d.clientWidth + 1; while (big() && s > 7.5) d.style.fontSize = (s -= .5) + 'pt'; return !big(); }
function fits(z, t) { const p = el('', 'pg form'), d = zoneBox(z, t); p.append(d); $('#print').append(p); const ok = shrink(d, z); p.remove(); return ok; }
function requestPage(f, zones, ticks, lines, name) { // one lab or imaging form; returns anything that did not fit
  const p = el(`<img alt="" src="${f.img}">`, 'pg form' + (textOnly ? ' txt' : '')), over = []; p.style.width = f.w + 'in'; p.style.height = f.h + 'in'; $('#print').append(p); bedMark(p, f);
  const mark = ([x, y]) => { const d = el('X', 'x'); d.style.left = x + 'in'; d.style.top = y + 'in'; p.append(d); };
  for (const t of [...(f.always || []), ...ticks]) mark(f.checks[t]);
  f.zones.forEach(z => { const d = zoneBox(z, z.text || zones[z.k]); p.append(d); if (!shrink(d, z)) over.push(`${z.k} (${name.toLowerCase()})`); });
  lines.forEach((t, i) => { const w = f.write[i]; if (!w) return over.push(`${t} (${name.toLowerCase()})`); mark(w.box); const d = zoneBox(w, t); p.append(d); if (!shrink(d, w)) over.push(`${t} (${name.toLowerCase()})`); });
  p.append(footer(name)); return over;
}
function dripPage(g, name) { // the hospital's own drip form: ticks, short blanks, STAT; weight and allergies go in the footer because the form has no place for them
  const f = g.f, p = noteSheet(f), over = [], who = g.blank ? '' : [`WEIGHT ${wt() ? num(wt()) : '________'} KG`, `ALLERGIES: ${typeof allergyPrint === 'function' ? allergyPrint(S.all) : (S.all || '________________')}`, S.renal && `KIDNEY FUNCTION: ${S.renal}`].filter(Boolean).join('. ');
  g.ticks.forEach(t => { const d = el('X', 'x sm'); d.style.left = f.checks[t][0] + 'in'; d.style.top = f.checks[t][1] + 'in'; p.append(d); });
  const st = zoneBox(f.stat, g.blank ? '' : 'STAT'); st.classList.add('st'); p.append(st);
  Object.entries(g.write).forEach(([k, t]) => { const z = f.write[k], d = zoneBox(z, t); d.classList.add(f.use === 'scale' ? 'more' : 'wr'); p.append(d); if (!shrink(d, z)) over.push(`${t} (${name.toLowerCase()})`); });
  p.append(footer(`${name}${who ? `. ${who}` : ''}`)); return over;
}
function attached(a) { const p = noteSheet(a); p.classList.remove('txt'); p.append(footer('NURSE TITRATION TABLE for the insulin infusion order')); } // not a pre-printed form: always shown, even in text-only printing
function imagingPages(orders) { // up to three exams on one form when the boxes, priority and reason are the same, as the unit writes them
  const im = formFor('imaging'), z = im.zones.find(z => z.k === 'exam'), one = { ...z, h:z.lh }, pages = [];
  orders.forEach(o => { const x = imagingText(o), key = JSON.stringify([im.orders[o.n].t, x.box, x.row, x.reason]), short = fits(one, x.exam), g = short && pages.find(g => g.key === key && g.exams.length < 3 && !g.exams.includes(x.exam));
    if (g) { g.exams.push(x.exam); g.orders.push(o); } else pages.push({ key: short ? key : '', exams:[x.exam], orders:[o], x }); });
  return pages;
}
function bloodPage(g, name) {
  const f = bloodForm(), before = $('#print').children.length, over = requestPage(f, { room: S.bed ? `Room ${S.bed}` : '', at:g.at, notes:g.notes.join('\n') }, [...g.ticks].filter(Boolean), [], name), p = $('#print').children[before];
  Object.entries(g.units).forEach(([k, t]) => { const z = f.units[k], d = zoneBox(z, t); p.append(d); if (!shrink(d, z)) over.push(`${t} (${name.toLowerCase()})`); });
  return over;
}
function drawOrders() {
  const gone = S.orders.filter(o => !byName.has(o.n)); if (gone.length) return gone.map(o => `"${o.n}" is no longer in the order list; remove it and order it again`);
  const { sheet, labs, imaging, drips, scales, blood } = splitOrders(S.orders), scans = imaging.length ? imagingPages(imaging) : [], over = [], many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`, count = a => a.reduce((n, g) => n + g.orders.length, 0), nl = count(labs);
  if (sheet.length + nl + count(scans) + count(drips) + count(scales) + count(blood) !== S.orders.length) over.push('an order has no place to print');
  const extra = [drips, scales, labs, scans, blood].reduce((n, a) => n + a.length, 0), also = extra ? `${[drips.length && `${drips.length} DRIP`, scales.length && `${scales.length} SLIDING SCALE`, nl && `${labs.length} LAB`, blood.length && `${blood.length} TRANSFUSION`, scans.length && `${scans.length} IMAGING`].filter(Boolean).join(' + ')} FORM${extra === 1 ? '' : 'S'}` : '';
  const f = formFor('orders'), allStat = sheet.every(o => o.v.pri === 'STAT'), lines = sheet.map(o => priTag(o, allStat ? true : false) + text(o)); // all STAT: once, in the form's STAT label box
  if (f && lines.length) over.push(...hospitalPages(f, { stat: allStat ? 'STAT' : '', allergies: typeof allergyPrint === 'function' ? allergyPrint(S.all) : S.all, weight:wt() ? num(wt()) + ' kg' : '', renal:S.renal }, lines, undefined, also && ` + ${also}`));
  else if (lines.length) flow([...lines.map((t, i) => el(`<i>${i + 1}.</i><span>${esc(t)}</span><u>Noted / time</u>`, 'o')), el(`END OF ORDERS (${lines.length} total). Nothing below this line is part of this order.`, 'end'), ...(also ? [el(`PLUS ${also}`, 't')] : [])], () => page('Physician Orders', 'o', 1));
  drips.forEach((g, i) => over.push(...dripPage(g, `DRIP FORM ${i + 1} of ${drips.length}: ${many(g.orders.length, 'order')}`)));
  scales.forEach((g, i) => over.push(...dripPage(g, `SLIDING SCALE FORM ${i + 1} of ${scales.length}: ${many(g.orders.length, 'order')}`)));
  FORMS.filter(a => a.use === 'attach' && S.orders.some(o => a.for.includes(o.n))).forEach(attached);
  labs.forEach((g, i) => over.push(...requestPage(formFor('lab'), { room: S.bed ? `Room ${S.bed}` : '', at:g.at, drug:g.drug }, g.ticks, g.lines, `LAB FORM ${i + 1} of ${labs.length}: ${many(g.orders.length, 'order')}`)));
  blood.forEach((g, i) => over.push(...bloodPage(g, `TRANSFUSION FORM ${i + 1} of ${blood.length}: ${many(g.orders.length, 'order')}`)));
  scans.forEach((g, i) => { const o = g.orders[0], x = g.x, kid = S.renal ? `Kidney function: ${S.renal}` : '', im = formFor('imaging'), z = im.zones.find(z => z.k === 'allergies'), allTxt = typeof allergyPrint === 'function' ? allergyPrint(S.all) : S.all, long = allTxt && !fits(z, allTxt);
    over.push(...requestPage(im, { room:S.bed, exam:g.exams.join('\n'), row:x.row, allergies: long ? 'See reason line below' : allTxt, reason:[x.reason, long && `ALLERGIES: ${allTxt}`, kid].filter(Boolean).join('. ') }, [...im.orders[o.n].t, ...x.box], [], `IMAGING FORM ${i + 1} of ${scans.length}: ${many(g.orders.length, 'exam')}`)); });
  return over;
}
function noteSheet(f, plain) { const p = el(`<img alt="" src="${plain ? f.plain : f.img}">`, 'pg form' + (textOnly ? ' txt' : '')); p.style.width = f.w + 'in'; p.style.height = f.h + 'in'; $('#print').append(p); bedMark(p, f); return p; }
function noteText(p, x, y, w, t, cls = '') { const d = el(esc(t), 'z nt ' + cls); Object.assign(d.style, { left:x + 'in', top:(y - .22) + 'in', width:w + 'in', height:'.2in' }); p.append(d); } // sits on the line at y
function numberSheets(f, pg) { pg.forEach((p, i) => [i + 1, pg.length].forEach((n, k) => { const [a, b] = f.page[k]; noteText(p, a, f.pageY, b - a, String(n), 'c'); })); }
const CC_BLANK_ATTEST = 'Critical care attestation: Total time documented above was personally spent evaluating, managing, and providing direct critical care to this critically ill patient (including bedside care, review of labs/imaging/records, care coordination, and family/surrogate discussions when the patient was unable to participate), exclusive of time spent performing separately billable procedures, teaching, and care of other patients.';
function blankNote([title, secs]) { // the hospital's Progress Notes form, with this note's headings on its lines
  const f = formFor('note'), pg = [], free = !secs[0][0]; let p, row = f.rows; // free: a blank page with no headings at all
  // If a 1-page note ends on row f.rows with Critical care time, reserve 1 line from the tallest blank writing block so the CMS attestation fits cleanly on row f.rows without overlapping the PROHIBITED ABBREVIATIONS footer
  const adj = secs.map(s => [...s]);
  const ccIdx = adj.findIndex(([l]) => /^Critical care time/i.test(l || ''));
  if (ccIdx === adj.length - 1) {
    let sim = f.rows, pages = 0;
    adj.forEach(([, h, st]) => { const m = st ? st.split('\n').length + 1 : h; if (m > 1 && sim === f.rows - 1) sim = f.rows; for (let i = 0; i < m; i++) { if (sim >= f.rows) { pages++; sim = 0; } sim++; } });
    if (sim === f.rows) {
      let best = -1;
      for (let i = 0; i < ccIdx; i++) if (!adj[i][2] && adj[i][1] >= 4 && (best < 0 || adj[i][1] > adj[best][1])) best = i;
      if (best >= 0) adj[best][1] -= 1;
    }
  }
  const next = () => { if (row >= f.rows) { p = noteSheet(f); pg.push(p); if (!free) noteText(p, f.x, f.rule, f.right - f.x, title + (pg.length > 1 ? ' (continued)' : ''), 'b'); row = 0; } return f.rule + ++row * f.pitch; };
  adj.forEach(([l, h, st]) => { const s = st ? st.split('\n') : [], n = s.length ? s.length + 1 : h; if (n > 1 && row === f.rows - 1) row = f.rows; for (let i = 0; i < n; i++) { const y = next(); if (!i) { if (l) noteText(p, f.x, y, f.right - f.x, l + ':', 'b'); } else if (s[i - 1]) noteText(p, f.x, y, f.right - f.x, s[i - 1].replace(/ {4}/g, ' '.repeat(16))); if (i === n - 1 && /^Critical care time/i.test(l || '')) { const d = el(esc(CC_BLANK_ATTEST), 'z ccfine'); Object.assign(d.style, { left: f.x + 'in', top: (y + .02) + 'in', width: (f.right - f.x) + 'in' }); p.append(d); } } });
  numberSheets(f, pg); return [];
}
function drawCert(c) { // a legal form with its own wording, label box and signatures on every copy
  const t = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\{(.+?)\}/g, '<span class="fill"></span>'), one = ([h, s]) => `<td><b>${t(h)}</b><p>${t(s)}</p>${['Printed Name',(typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.licenseLabel) || 'License #','Signature','Date / Time'].map(x => `<p class="sl">${x}:</p>`).join('')}</td>`;
  const b = c.blocks.flatMap(([k, a, x]) => k === 'h' ? [el(`<h4>${t(a)}</h4>`, 'hh')] : k === 'c' ? [el(`<i>&#9744;</i><span>${t(a)}</span>`, 'ck')] : k === 'f' ? [el(`<b>${t(a)}</b>${'<div class="ln"></div>'.repeat(x)}`, 'fl')] : k === 's' ? [el(`<table class="two"><tr>${one(a)}${one(x)}</tr></table>`)] : [el(t(a), 'cp')]);
  const f = formFor('note'), pg = [], [x0, y0, x1, y1] = f.frame;
  b.unshift(el(`<h1>${esc(c.title)}</h1><i>${esc(c.sub)}</i>`, 'cp'));
  flow(b, () => { const p = noteSheet(f, true), d = el('', 'z cert'); Object.assign(d.style, { left:x0 + 'in', top:y0 + 'in', width:(x1 - x0) + 'in', height:(y1 - y0) + 'in' }); p.append(d, el(esc(c.foot) + '<span class="no" hidden></span>', 'strip nf')); pg.push(p); return { p, b:d }; }); numberSheets(f, pg);
  return [];
}
function drawLines(c) { // a one-page note with its own wording, one entry per ruled line
  const f = formFor('note'), p = noteSheet(f), t = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\[\]/g, '&#9744;').replace(/\{[^|}]*\|([\d.]+)\}/g, '<span class="fill" style="width:$1in"></span>');
  noteText(p, f.x, f.rule, f.right - f.x, c.title, 'b c');
  c.rows.forEach((r, i) => r.split('\t').forEach((s, k) => { const x = f.x + k * 3.25, d = el(t(s), 'z nt ln1'); Object.assign(d.style, { left:x + 'in', top:(f.rule + (i + 1) * f.pitch - .22) + 'in', width:(f.right - x) + 'in', height:'.2in' }); p.append(d); }));
  numberSheets(f, [p]); return [];
}
function drawNote(n, blank) {
  if (n[2]) return drawCert(n[2]); if (n[3]) return drawLines(n[3]); if (blank && formFor('note')) return blankNote(n);
  const f = formFor(n[0]), t = blank ? {} : S.notes[n[0]] || {};
  if (f) return hospitalPages(f, t, []);
  flow(noteBlocks(n, t, blank), () => page(n[0], 'n', 0)); return [];
}
function syncPageOrient(land) {
  let st = $('#dynpage');
  if (!land) { if (st) st.remove(); return; }
  if (!st) { st = document.createElement('style'); st.id = 'dynpage'; document.head.append(st); }
  const sz = (typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.paper === 'a4') ? 'A4 landscape' : 'letter landscape';
  st.textContent = `@media print{@page{size:${sz};margin:0}}`;
}
function fitPrintPreview() {
  const root = $('#print');
  const on = !!(prev && root && !root.hidden);
  document.documentElement.classList.toggle('in-preview', on);
  document.body.classList.toggle('in-preview', on);
  if (!root) return;
  root.style.zoom = '';
  if (!on) {
    root.style.transform = ''; root.style.transformOrigin = ''; root.style.width = ''; root.style.marginBottom = ''; root.style.marginLeft = '';
    return;
  }
  const wide = !!root.querySelector('.pg.land');
  const isA4 = typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.paper === 'a4';
  const baseW = wide ? (isA4 ? 1100 : 1044) : 840;
  const vw = document.documentElement.clientWidth;
  if (vw >= baseW) {
    root.style.transform = ''; root.style.transformOrigin = ''; root.style.width = ''; root.style.marginBottom = ''; root.style.marginLeft = '';
    return;
  }
  const s = Math.max(0.25, Math.min(1, vw / baseW));
  root.style.width = baseW + 'px';
  root.style.transformOrigin = 'top left';
  root.style.transform = `scale(${s})`;
  root.style.marginLeft = Math.max(0, Math.floor((vw - baseW * s) / 2)) + 'px';
  root.style.marginBottom = '';
  const h = root.offsetHeight;
  root.style.marginBottom = Math.round(h * (s - 1)) + 'px';
}
function renderPreview() {
  const oldBar = $('#pbar'); if (oldBar) oldBar.remove();
  const root = $('#print'), mine = S; root.innerHTML = ''; root.style.zoom = ''; root.style.transform = ''; root.style.width = ''; root.style.marginBottom = ''; root.style.marginLeft = ''; const over = [];
  const list = prev.t === 'packets' ? prev.ids.map(id => packets().find(p => p.id === id)).filter(Boolean) : [];
  if (prev.t === 'packets') {
    if (!prev.sent) prev.snap = Object.fromEntries(list.map(p => [p.id, { is: snapKey(p), others: p.printed.filter(x => !isMine(x)).length }]));
    const groups = [];
    for (const p of list) {
      const beforeN = root.children.length;
      S = p; const o = [...(p.orders.length ? drawOrders() : []), ...usedNotes(p).flatMap(n => drawNote(n, false))]; over.push(...o.map(x => `${label(p)} ${x}`));
      groups.push({ p, pages: [...root.children].slice(beforeN).filter(el => el.classList.contains('pg')) });
    }
    S = mine;
    if (typeof decoratePacketPages === 'function') decoratePacketPages(root, groups, { canJamReprint: !!prev.sent });
  } else if (prev.t === 'onlysheet') {
    const p = stored(prev.pid);
    if (p) {
      const beforeN = root.children.length;
      S = p; drawOrders(); usedNotes(p).forEach(n => drawNote(n, false)); S = mine;
      const pages = [...root.children].slice(beforeN).filter(el => el.classList.contains('pg'));
      if (typeof decoratePacketPages === 'function') decoratePacketPages(root, [{ p, pages }], { onlySheet: prev.sheet });
      [...root.querySelectorAll('.pg')].forEach(pg => { if (+pg.dataset.sheet !== prev.sheet) pg.remove(); });
    }
  } else if (prev.t === 'open') {
    const beforeN = root.children.length;
    over.push(...drawOrders());
    const pages = [...root.children].slice(beforeN).filter(el => el.classList.contains('pg'));
    if (typeof decoratePacketPages === 'function') decoratePacketPages(root, [{ p:S, pages }], { canJamReprint: false });
  } else if (prev.t === 'cal') { renderCalibrationPage();
  } else if (prev.t === 'rounding') { renderRoundingWorksheet();
  } else if (prev.t === 'recovery') { renderRecoveryWorksheet();
  } else if (prev.t === 'course') { renderCoursePrint(prev.bed, prev.ep);
  } else if (prev.t === 'labs') { if (typeof renderLabsPrint === 'function') renderLabsPrint(prev.bed, prev.ep);
  } else if (prev.t === 'dnote') { if (typeof renderDailyNotePrint === 'function') renderDailyNotePrint(prev.bed, prev.ep, prev.noteType);
  } else if (prev.t === 'rnhandoff') { renderNurseHandoffPrint();
  } else if (prev.t === 'recon') { const p = stored(prev.id); if (p) renderReconPreview(p);
  } else if (prev.t === 'accesslog') { if (typeof renderAccessLogPrint === 'function') renderAccessLogPrint();
  } else if (prev.t === 'clrreport') { renderClearingReport(prev.report);
  } else if (prev.t === 'note') { S = fresh(); drawNote(NOTES[prev.i], true); S = mine;
  } else if (['drip','scale'].includes(prev.t)) { S = fresh(); dripPage({ f:FORMS[prev.i], ticks:new Set(), write:{}, blank:1 }, 'BLANK FORM'); S = mine;
  } else if (prev.t === 'blood') { S = fresh(); bloodPage({ at:'', ticks:new Set(), units:{}, notes:[] }, 'BLANK FORM'); S = mine;
  } else if (prev.t === 'attach') { S = fresh(); attached(FORMS[prev.i]); S = mine;
  } else if (prev.t === 'set') {
    const s = SETS[prev.i], b = [el('Tick each order you want. Cross out and initial changes. Unticked orders are not active.', 't')];
    s[1].forEach(g => { b.push(el(`<h4>${esc(g[0])}</h4>`, 'hh')); g[1].forEach(x => { const [n, ov] = [].concat(x), e = byName.get(n); b.push(el(`<i>&#9744;</i><span>${ov && ov.pri ? `<b>${esc(ov.pri.toUpperCase())}:</b> ` : ''}${esc(text(make(e, ov), true))}${e.rn ? ' <b>[Check kidney function]</b>' : ''}</span><u>Noted / time</u>`, 'o')); }); });
    for (let i = 0; i < 3; i++) b.push(el('<i>&#9744;</i><span>Other: </span><u>Noted / time</u>', 'o'));
    S = fresh(); const hf = formFor('orders'), nm = x => [].concat(x)[0], bank = s[1].flatMap(g => g[1]).filter(x => isBlood(nm(x))), s0 = s[1].reduce((n, g) => n + g[1].length, 0) - bank.length;
    const own = splitOrders(s[1].flatMap(g => g[1].map(x => { const [n, ov] = [].concat(x); return make(byName.get(n), ov); })));
    if (s0 && !own.sheet.length && !own.drips.length && !own.scales.length) { S.orders = [...own.labs.flatMap(g => g.orders), ...own.blood.flatMap(g => g.orders), ...own.imaging]; drawOrders(); } // every line has its own requisition: print those, filled in, for the label and signature
    else if (!s0) bloodPage({ at:'', ticks:new Set(), units:{}, notes:[] }, 'BLANK TRANSFUSION FORM');
    else if (hf) { const rows = [[`${s[0]} orders. Tick each order you want. Unticked orders are not active.`, ''], ...s[1].flatMap(g => [[g[0].toUpperCase(), ''], ...g[1].filter(x => !isBlood(nm(x))).map(x => { const [n, ov] = [].concat(x), e = byName.get(n); return [`${text(make(e, ov), true)}${e.rn ? ' [Check kidney function]' : ''}`, '\u2610 ']; }), ...(g[1].some(x => isBlood(nm(x))) ? [[`${g[1].map(nm).filter(isBlood).join(', ')}: order ONLY on the Transfusion Services form printed with this sheet.`, '']] : [])]), ...Array.from({ length:3 }, () => ['Other:', '\u2610 '])];
      hospitalPages(hf, { stat:'STAT' }, rows.map(r => r[0]), i => rows[i][1], '', `END OF SHEET (${s0} orders to tick, 3 blank)`); if (bank.length) bloodPage({ at:'', ticks:new Set(), units:{}, notes:[] }, 'BLANK TRANSFUSION FORM'); }
    else flow(b, () => page(s[0] + ' Orders', 'o', 1)); S = mine;
  } else {
    const rows = LIB.filter(e => e.kind !== 'other').flatMap(e => e.own ? text(make(e), true).split('\f').map((t, i) => el(`<table><tr><td style="width:24%"><b>${esc(e.n)}</b>${i ? ' (continued)' : '<br>' + esc(e.b)}</td><td>${rich(t).replace(/\n/g, '<br>')}</td><td style="width:27%">${esc(i ? '' : e.hint)}</td><td style="width:13%">${esc(e.s)}</td></tr></table>`)) : el(`<table><tr><td style="width:24%"><b>${esc(e.n)}</b><br>${esc(e.b)}</td><td>${e.kind === 'med' ? `${esc((e.d.filter(Boolean).length ? e.d.filter(Boolean).map(kgLabel) : ['prescriber enters']).join(' / '))}<br>${esc(e.r.join(', '))}; ${esc(e.f.join(', '))}${e.pd ? `<br>as needed: ${esc(e.p.join(' / '))}` : ''}` : `Start ${esc(e.st.map(kgLabel).join(' / '))}<br>${esc(e.ti.join(' / '))}<br>Goal ${esc(e.g.filter(Boolean).join(' / '))}<br>Max ${esc(e.mx.filter(x => !x.includes('____')).join(' / '))}<br>Strength ${esc((e.cn || ['Hospital standard']).join(' / '))}${(e.tpl || '').split('\n').filter(l => l.includes('{@')).map(l => '<br>' + esc(l.replace(/\{(@[^}]+)\}/g, (_, k) => kgLabel(k)))).join('')}`}${e.i ? `<br>${esc(e.i)}` : ''}</td><td style="width:27%">${esc(e.hint || '')}</td><td style="width:13%">${esc(e.s || '')}</td></tr></table>`));
    LIB.filter(e => e.kind === 'other' && (e.ha || e.fields.some(f => f[1].some(x => /\d ?(mg|mL|g|units?)\b|sodium chloride|dextrose|iodine/i.test(x))) || /iodine|sodium chloride/i.test(e.n)) && e.c !== 'Labs' && e.c !== 'Blood products').forEach(e => rows.push(el(`<table><tr><td style="width:24%"><b>${esc(e.n)}</b><br>order with a drug or fluid in it</td><td>${e.fields.map(f => `${esc(f[0])}: ${esc(f[1].filter(Boolean).join(' / '))}`).join('<br>')}</td><td style="width:27%">${esc(e.hint || '')}</td><td style="width:13%">${esc(e.s || '')}</td></tr></table>`)));
    S = fresh(); flow(rows, () => page('Medication List for Review', 0, 0)); S = mine;
  }
  const jobs = list.filter(p => p.stage === 'outbox'), form = !!root.querySelector('.form'), n = root.querySelectorAll('.pg').length;
  const hasRevised = list.some(altered) || (prev.t === 'open' && altered(S));
  const isAdminSheet = ['accesslog','clrreport','cal'].includes(prev.t);
  const wide = !!root.querySelector('.pg.land');
  syncPageOrient(wide);
  const printHint = isAdminSheet
    ? `Print one-sided at 100% scale ${typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.paper === 'a4' ? 'on A4 paper.' : 'on letter paper.'} Administrative / system record — do NOT attach a patient label.`
    : prev.t === 'rounding'
      ? `Print landscape, one-sided at 100% scale. Verify every bed against the current paper chart and wristband; shred after use.`
      : `Print one-sided at 100% scale ${typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.paper === 'a4' ? 'on A4 paper.' : 'on letter paper.'} Match the bed and packet code to the chart, attach the patient label to every page, check every line, then sign, date and time.${root.querySelector('.x') ? ' Single lab collections, sliding scales, blood and imaging print on their own hospital forms; sign, date and time every one of those too.' : ''}`;
  const bar = el(prev.sent && jobs.length ? `<div class="panel"><h2>Did it print?</h2><p>Look at the physical paper, then tick each packet that printed completely. Ticked packets move to the archive; the rest stay in the outbox.</p>${jobs.map(p => `<label class="row"><input type="checkbox" data-ok="${p.id}"><span><b>Bed ${esc(p.bed)}</b> ${esc(p.code)}: ${esc(contents(p))}</span></label>`).join('')}<div class="bar"><button class="go" id="alldone" disabled>Mark ticked as printed</button>${jobs.length > 1 ? `<button id="tickall">All ${jobs.length} packets printed</button>` : ''}<button id="back">Keep all in outbox</button><button id="doprint">Print again</button></div></div>`
    : `<div class="bar" style="padding:0 12px"><button id="back">Back</button><button class="go" id="doprint" ${over.length || !n ? 'disabled' : ''}>Print ${n} page${n === 1 ? '' : 's'}</button>${form ? `<label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="tonly" style="width:20px;min-height:20px" ${textOnly ? 'checked' : ''}>Text only, for pre-printed forms</label>` : ''}</div><p style="padding:0 12px">${printHint}</p>${hasRevised ? `<p class="warn" style="margin:8px 12px"><b>REVISED ORDERS:</b> This revises a previously printed packet. Omitted orders are <b>NOT discontinued</b> — write a separate discontinue order to stop a prior order. Reconcile with the signed chart, notify nursing and pharmacy, and keep prior signed pages per hospital policy.</p>` : ''}${over.length ? `<p class="err" style="padding:0 12px">Too long for the form: ${esc(over.join(', '))}. Shorten it before printing.</p>` : ''}`);
  if (jobs.length && unfinished().length) bar.prepend(el(`<b>NOT in this print: unfinished orders for ${esc([...new Set(unfinished().map(p => 'bed ' + (p.bed || '?')))].join(', '))}.</b> They are under My beds.`, 'warn'));
  bar.id = 'pbar'; $('#app').append(bar);
  fitPrintPreview(); scrollTo(0, 0);
}

/* ---- events ---- */
function reorder(o) { // a past line as a new order; weight-based doses are worked out again from today's weight
  const e = byName.get(o.n), n = make(e), k = e.kind === 'med' ? 'd' : 'st'; n.v = { ...n.v, ...o.v, pri:'STAT' };
  if (e.hw) { if (n.v.b) n.v.b = 'None'; n.v.when = ''; } // a renewed heparin drip must not repeat the bolus or an old start time
  const m = /\(([^()]*?\/kg[^()]*?) x [\d,.]+ kg/.exec(n.v[k] || ''), again = m && (e[k] || []).find(x => kgLabel(x) === m[1]); if (again) n.v[k] = again;
  return n;
}
const stored = id => packets().find(p => p.id === id);
const isMine = x => x.d === device();
const histSig = list => list.filter(p => p && p.stage === 'archived').map(p => { const c = bedRec(p.bed); return [p.id, archivedProblem(p), c ? c.ep : '', c ? facts(c) : ''].join('|'); }).join('\n');
let appManagedPrint = false;
function runManagedPrint() { appManagedPrint = true; try { print(); } finally { appManagedPrint = false; } }
if (!document.querySelector('meta[name="icu-station"]')) {
  addEventListener('beforeprint', () => {
    if (!appManagedPrint && typeof auditLog === 'function') auditLog('Printed via browser command (Ctrl+P / menu)', (prev && prev.bed) || '');
  });
}
async function doPrint(b) { // claim the print on the server before the dialog opens, so two people cannot print the same order
  if ((typeof vaultBlocked === 'function' && vaultBlocked()) || document.body.classList.contains('screen-locked')) return;
  const logPrint = (labelTxt, bedVal = '') => { if (typeof auditLog === 'function') auditLog(`Printed ${labelTxt}`, bedVal); };
  if (prev.t === 'recon' || prev.t === 'onlysheet') {
    const p = stored(prev.t === 'onlysheet' ? prev.pid : prev.id);
    if (!p || (prev.snap && snapKey(p) !== prev.snap)) { prev = null; render(); return alert('This packet changed after preview opened. Re-open preview before printing.'); }
    if (prev.t === 'onlysheet' && (!p.printed || !p.printed.some(x => x.c === inked(p)))) { prev = null; render(); return alert('Orders changed since the last print — print the full revised packet instead of a single sheet.'); }
    const err = checkReconSafety(p); if (err) { if (err !== 'CANCELLED') alert(err); return; }
    if ([...document.querySelectorAll('#print .pg')].some(pg => pg.scrollHeight > pg.clientHeight + 2)) return alert('Content overflows the page boundary. Shorten or split before printing.');
    logPrint(prev.t === 'onlysheet' ? `single sheet ${prev.sheet} of packet ${p.code}` : `reconciliation checklist (${p.code})`, p.bed);
    return runManagedPrint();
  }
  if (['labs','course','dnote'].includes(prev.t)) {
    // Re-render fresh right before printing so edits made in another tab never print stale clinical data
    renderPreview();
    logPrint(prev.t === 'labs' ? 'lab flowsheet' : prev.t === 'course' ? 'Hospital Course' : 'Daily Note', prev.bed || '');
    return runManagedPrint();
  }
  if (prev.t !== 'packets') {
    const map = { accesslog:'Access Log', recovery:'EMR Recovery Worksheet', rounding:'Rounding Worksheet', rnhandoff:'Nurse Handoff', cal:'Printer Calibration Page', clrreport:'End-of-Downtime Clearing Report', open:'order preview' };
    logPrint(map[prev.t] || 'blank form / sheet', prev.bed || '');
    if (prev.t === 'accesslog' && typeof markAuditPrinted === 'function') markAuditPrinted();
    return runManagedPrint();
  }
  const view = prev, stop = t => { prev = null; tab = tab === 'archive' ? 'archive' : 'outbox'; render(); alert(t); };
  b.disabled = true; await syncNow(); const online = !SYNC || (!syncMsg && !signedOut); if (prev !== view) return; b.disabled = false;
  const now = view.ids.map(stored), others = p => p.printed.filter(x => !isMine(x)).length;
  if (now.some(p => !p || snapKey(p) !== view.snap[p.id].is || others(p) > view.snap[p.id].others)) return stop('Someone on the team just printed, changed or removed one of these. Check the outbox before printing.');
  const unfit = p => p.stage === 'draft' || !hasContent(p) || (p.stage === 'outbox' && badOrders(p)) || idHits(p).length;
  if (now.some(unfit)) return stop(`Nothing was printed. Not finished: ${now.filter(unfit).map(label).join(', ')}. Press Edit, complete it and save it to the outbox again.`);
  if (now.some(p => (loadMeta().u || {})['p' + p.id])) return stop('Nothing was printed. A newer version of one of these is on the server, but this page is too old to read it. Reload the page first.');
  if (now.some(strayed)) return stop(`CHECK THE PATIENT. Nothing was printed. ${now.filter(strayed).map(p => `${label(p)}: ${strayed(p)}`).join('. ')}. Press Edit on that packet and answer the yellow box.`);
  const hist = now.filter(p => p.stage === 'archived' && archivedProblem(p)), hSig = histSig(now);
  if (hist.length && view.histSig !== hSig) { const notes = hist.map(p => `${label(p)}: ${archivedProblem(p)}`).join('\n'); if (!confirm(`CHECK THE PATIENT — archived copy mismatch:\n\n${notes}\n\nVerify wristband, current bed, weight, and allergies before printing. Print anyway?`)) return; view.histSig = hSig; }
  if (!online && !confirm('No connection, so this device cannot tell whether someone else already printed these. Print anyway?')) return;
  const again = view.sent ? [] : now.filter(p => p.stage === 'outbox' && p.printed.length);
  if (again.length && !confirm(`Already sent to the printer and not marked done: ${again.map(p => `${label(p)} (${p.printed.at(-1).by || 'this device'}, ${ago(p.printed.at(-1).t)})`).join('; ')}. Printing again can put the same orders in the chart twice. Print anyway?`)) return;
  const gone = view.sent ? [] : now.filter(p => p.stage === 'outbox' && sentAt(p)); if (gone.length && !confirm(`Already sent to a laptop for printing: ${gone.map(p => `${label(p)} (${ago(sentAt(p))})`).join('; ')}. Printing here too can put the same orders in the chart twice. Print anyway?`)) return;
  const t = clock(), unclaim = () => { view.ids.map(stored).forEach(p => { if (p) put({ ...p, printed: p.printed.filter(x => !(isMine(x) && x.t === t)) }); }); syncNow(); }; view.printed = {};
  let markFailed = false;
  now.forEach(p => { view.printed[p.id] = snapKey(p); if (p.stage === 'outbox') { if (!put({ ...p, printed: [...p.printed, { t, by: me(), d: device(), c: inked(p), ok: false }].slice(-20) })) markFailed = true; } });
  if (markFailed && !confirm('Browser storage is full — print history could not be saved, so this device will NOT warn if someone prints these orders again.\n\nPrint anyway?')) { unclaim(); return; }
  if (online) { b.disabled = true; await syncNow(); if (prev !== view) return; b.disabled = false;
    const after = view.ids.map(stored);
    if (after.some(p => !p || snapKey(p) !== view.printed[p.id] || others(p) > view.snap[p.id].others)) {
      unclaim(); return stop('A teammate is printing one of these at this same moment. Agree who prints it, then check the outbox.'); }
    if (after.some(unfit)) {
      unclaim(); return stop(`Nothing was printed. Not finished: ${after.filter(unfit).map(label).join(', ')}. Press Edit, complete it and save it to the outbox again.`); }
    if (after.some(p => (loadMeta().u || {})['p' + p.id])) {
      unclaim(); return stop('Nothing was printed. A newer version of one of these is on the server, but this page is too old to read it. Reload the page first.'); }
    if (after.some(strayed)) {
      unclaim(); return stop(`CHECK THE PATIENT. Nothing was printed. ${after.filter(strayed).map(p => `${label(p)}: ${strayed(p)}`).join('. ')}. Press Edit on that packet and answer the yellow box.`); }
    if (after.some(p => p.stage === 'archived' && archivedProblem(p)) && histSig(after) !== view.histSig) {
      unclaim(); return stop('The patient or bed details changed while preparing to print this archived packet. Check the bed and archive before printing.'); }
  }
  if (SYNC && online && view.ids.map(stored).some(p => { const k = loadMeta().m['p' + p.id]; return p.stage === 'outbox' && (!k || k.h !== crc32(localStorage.getItem(KEY + p.id))); }) && !confirm('The team could not be told that you are printing these, so someone else may print them too. Print anyway?')) return unclaim();
  logPrint(`order packet(s): ${view.ids.map(i => (stored(i) || {}).code || '?').join(', ')}`, view.ids.length === 1 ? ((stored(view.ids[0]) || {}).bed || '') : '');
  runManagedPrint(); view.sent = true; $('#pbar').remove(); renderPreview();
}
function saveFile(data, name, type) { if (typeof auditLog === 'function') auditLog(`Exported file: ${name}`); const a = document.createElement('a'), u = URL.createObjectURL(new Blob([data], { type })); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); }
function act(a, id) {
  const p = packets().find(x => x.id === id); if (!p) return render();
  if (a === 'print') {
    if (!printable([id], 'printed').length) return render();
    const ap = p.stage === 'archived' ? archivedProblem(p) : '';
    if (ap && !confirm(`CHECK THE PATIENT — archived copy mismatch:\n\n${label(p)}: ${ap}.\n\nVerify wristband, current bed, weight, and allergies before use. Open print preview?`)) return render();
    prev = { t:'packets', ids:[id], histSig: ap ? histSig([p]) : '' }; return render();
  }
  if (a === 'edit') { if (denyRN('Editing orders')) return render(); if (openElsewhere(p) && !confirm(`${p.ed || 'Someone'} is editing this packet on another device (${ago(p.edAt)}). If you both change it, both versions are kept and must be sorted out. Open it anyway?`)) return; if (!openElsewhere(p) && p.by && me() && p.by !== me() && !confirm(`${p.by} wrote this packet. Edit it anyway?`)) return; query = cat = setQ = ''; save(); if (S.id !== p.id) putBack(); allBeds = storyOpen = false; const wait = p.stage === 'outbox'; S = { ...p, stage:'draft' }; put(S); setOpened(wait ? { id:p.id, c:crc32(core(p)) } : opened && opened.id === p.id ? opened : null); msg = wait ? 'If you change this packet, press "Save to outbox" again or it will not print. Unchanged, it goes back by itself.' : ''; picks.clear(); setIx = -1; tab = 'orders'; renderStory(); }
  if (a === 'done') { const sk = snapKey(p); if (confirm(`Bed ${p.bed} (${p.code}) is printed, signed and in the chart?`)) { const now = stored(id); if (!now || snapKey(now) !== sk) alert(`Bed ${p.bed} (${p.code}) changed while that question was open, so it was NOT marked printed. Check it again.`); else archive(id); } }
  if (a === 'back') { if (denyRN('Returning orders to outbox')) return render(); const { disposition, done, ...rest } = p; put({ ...rest, stage:'outbox', sent:false }); }
  if (a === 'send') { if (!printable([id], 'sent').length) return render(); tab = 'outbox'; render(); return sendScreen([id]); }
  if (a === 'addold') {
    if (denyRN('Order entry')) return render();
    if (!p.orders.length) return;
    if (!confirm(`Copy ${plural(p.orders.length, 'order')} from packet ${p.code} (Bed ${p.bed}) into active orders?\n\nWeight-based doses recalculate from current weight. Check the signed paper chart before saving.`)) return;
    if (S.ep !== p.ep) {
      const r = bedRec(p.bed);
      const base = (r && r.ep === p.ep) ? r : { ...p, upd: p.made };
      const own = packets().find(x => x.stage === 'draft' && x.ep === p.ep && hasContent(x) && !openElsewhere(x) && (!x.by || x.by === me()));
      if (own) { save(); putBack(); adopt(own); allBeds = false; storyOpen = false; renderStory(); }
      else { startSame(base); }
    }
    const res = mergeOrdersInto(S.orders, p.orders, true);
    S.orders = res.orders;
    tab = 'orders'; msg = `Added ${plural(res.added, 'order')} from packet ${p.code}${res.duped ? ` (${res.duped} already in list skipped)` : ''}. Review before saving or printing.`;
    return render();
  }
  if (a === 'same') { if (denyRN('Writing orders')) return render(); if (confirm(`Is the same patient still in bed ${p.bed}? This copies the weight, allergies and kidney function. Earlier orders are offered one by one.`)) { msg = ''; startSame({ ...p, upd:p.made }); tab = 'orders'; } }
  if (a === 'del') {
    if (typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.demo) { alert('Deleting packets is disabled in Educational Demo mode.'); return; }
    if (denyRN('Deleting order packets')) return render();
    if (confirm(`Delete the packet for bed ${p.bed} (${p.code}): ${contents(p)}${SYNC ? ', for the whole team' : ''}? This cannot be undone.`)) { drop(id); if (typeof auditLog === 'function') auditLog(`Deleted packet ${p.code}`, p.bed); }
  }
  render();
}
document.addEventListener('click', ev => {
  const b = ev.target.closest('button'); if (!b) return; const d = b.dataset;
  if (b.closest('#bedask')) { const k = $('#bedask').dataset.k; askBed(); if ($('#bedask').dataset.k !== k) { msg = 'That just changed on another device. Read the yellow box again.'; renderCart(); return; } } // act only on what was on screen
  if (!storeOK && hasContent(S) && (d.loc !== undefined || d.bstart || d.bnew || d.bmove || b.id === 'homebtn' || b.id === 'next' || b.id === 'movebed' || b.id === 'openbed') && !confirm('This browser is not saving. The orders on screen will be LOST if you leave this bed. Leave anyway?')) return;
  if (picks.size && (d.bstart || d.bnew || d.bmove || d.act === 'edit' || d.act === 'same' || b.id === 'next' || b.id === 'movebed' || b.id === 'openbed') && !dropTicks()) return;
  if (d.dismissmsg) { clearMsg(true); return; }
  if (d.loc !== undefined) switchBed(d.loc);
  else if (b.id === 'homebtn') { if (picks.size && !dropTicks()) return; if (typeof confirmLeaveLabs === 'function' && !confirmLeaveLabs('')) return; if (typeof flushDailyNote === 'function' && !flushDailyNote(true)) return; clearMsg(false); if (typeof rxPrev !== 'undefined') rxPrev = null; if (opened && !picks.size) { save(); if (putBack()) { startNew(); } } if (loc() || noBed()) { tab = 'beds'; switchBed(''); } else { tab = 'beds'; adding = false; prev = null; render(); } toMain(); }
  else if (d.tab) { if (d.tab !== tab && typeof flushDailyNote === 'function' && !flushDailyNote(true)) return; clearMsg(false); if (typeof rxPrev !== 'undefined') rxPrev = null; tab = d.tab; setQ = ''; prev = null; const isUnitTab = tab === 'help' || TABS.some(a => a[0] === tab); if (isUnitTab) adding = false; if (opened && !picks.size && isUnitTab) { save(); if (putBack()) { startNew(); } } if (ACTS.some(a => a[0] === tab) && storyOpen) showStory(false); render(); toMain(); toAsk(); }
  else if (d.next) nextRequired();
  else if (b.id === 'storysave') { if (typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.demo) { alert('Bed demographics are read-only in Educational Demo mode.'); return; }
    if (denyRN('Adding or editing bed demographics')) return;
    if (bedProblem(S.bed) || nameish(S.bed)) return $('#bed').focus();
    if (badFacts()) { calc(); return toAsk(); }
    if (bedQuestion()) { askBed(); return toAsk(); }
    const hits = idHits({ bed:S.bed, wt:S.wt, ht:S.ht, all:S.all, renal:S.renal, orders:[], notes:{} });
    if (hits.length) { alert(`REMOVE THE PATIENT IDENTIFIER first: this looks like ${hits.join(' and ')}.`); return; }
    S.factsAt = rememberBed(S, true);
    if (!S.factsAt) { alert('Could not save this bed (storage full or locked).'); return; }
    allBeds = false; adding = false; showStory(false);
    msg = `Bed ${S.bed} saved to My beds. Write orders, open Course, or click Patient List to add another patient.`;
    render();
  }
  else if (b.id === 'storyok') { if (bedProblem(S.bed) || nameish(S.bed)) return $('#bed').focus(); showStory(false); if (storyOpen) return toAsk(); tab = isRNView() ? 'labs' : 'orders'; render(); toMain(); toAsk(); }
  else if (b.id === 'storyedit') { if (typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.demo) { alert('Bed demographics are read-only in Educational Demo mode.'); return; } showStory(true); calc(); $('#wt').focus(); }
  else if (d.type) { if (typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.demo) { alert('Free-text typing inside order fields is disabled in Educational Demo mode. Choose from the preset chips.'); return; } typing.add(d.type); syncEditor(); const t = $(`#dlg [data-f="${CSS.escape(d.type)}"]`); t.focus(); t.select(); }
  else if (b.id === 'edrm') { if (Date.now() - ed.at < 500) return; const id = ed.o.id; $('#dlg').close(); takeOff(id); renderCart(); if (S.orders.some(lacking)) nextRequired(); }
  else if (d.cat) { cat = cat === d.cat ? '' : d.cat; renderMain(); }
  else if (d.free) { if (denyRN('Order entry')) return; openEditor(freeText(d.free), true); }
  else if (d.open) { if (denyRN('Order entry')) return; openEditor(make(byName.get(d.open)), true); }
  else if (d.set) { setIx = +d.set; tickUsual(); renderMain(); renderCart(); scrollTo(0, 0); }
  else if (b.id === 'addset') {
    if (denyRN('Order entry')) return;
    if (!picks.size) return;
    SETS[setIx][1].forEach((g, gi) => g[1].forEach((x, xi) => { if (picks.has(gi + '.' + xi)) { const [n, ov] = [].concat(x); S.orders.push(make(byName.get(n), ov)); } }));
    msg = `${picks.size} order${picks.size > 1 ? 's' : ''} added.`; picks.clear(); renderMain(); renderCart(); if (innerWidth <= 1050) $('#cartbtn').click();
  }
  else if (d.edit) { if (denyRN('Order entry')) return; openEditor(S.orders.find(o => o.id === +d.edit), false); }
  else if (d.who) { who = d.who; render(); }
  else if (b.id === 'logout') logout();
  else if (b.id === 'clearlocal') {
    if ((typeof isVaultLead === 'function' && !isVaultLead()) || (typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.demo)) return;
    const open = packets().filter(p => p.stage !== 'archived' && hasContent(p)).length;
    if (!confirm(open ? `${plural(open, 'unprinted packet')} on this device will be ERASED permanently. Erase all local data on this device?` : 'Erase all beds, packets and history stored in this browser? This cannot be undone.')) return;
    allowLeaveApp = true;
    clearLocalAppData({ keepAppCache: true }).then(() => location.reload());
  }
  else if (b.id === 'reload') { save(); allowLeaveApp = true; location.reload(); }
  else if (b.id === 'signin') signIn();
  else if (d.docx) saveFile(Uint8Array.from(atob(NOTE_FILES[+d.docx]), c => c.charCodeAt(0)), `${NOTES[+d.docx][0].replace(/[^\w &-]+/g, '-')} - blank.docx`, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  else if (d.act) act(d.act, d.id);
  else if (d.bstart) openBedCard(d.bstart);
  else if (d.bcourse) { const r = bedRec(d.bcourse); if (r) { msg = ''; const own = packets().some(p => p.stage === 'draft' && p.ep === r.ep && hasContent(p)); if (own && loc() !== bedKey(r.bed)) { switchBed(bedKey(r.bed)); } else if (!(own && S.ep === r.ep)) { startSame(r); } tab = 'course'; render(); scrollTo(0, 0); } }
  else if (d.bnew) { if (typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.demo) { alert('Creating new patients is disabled in Educational Demo mode.'); return; } if (denyRN('Starting a new patient or writing orders')) return; msg = ''; save(); startNew(); allBeds = false; S.bed = d.bnew; S.newIn = bedKey(d.bnew); S.newAt = (bedRec(d.bnew) || {}).upd || 0; renderStory(); query = cat = setQ = ''; tab = 'orders'; render(); $('#wt').focus(); }
  else if (d.bmove) { if (denyRN('Moving beds')) return; startMove(d.bmove); }
  else if (b.id === 'movebed') { if (typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.demo) { alert('Moving or renaming beds is disabled in Educational Demo mode.'); return; } if (denyRN('Moving beds')) return; const r = bedRec(S.bed); if (r && r.ep === S.ep && sameFacts(r, S)) startMove(S.bed, true); else { showStory(true); calc(); $('#bed').focus(); $('#bed').select(); } } // not saved as a bed yet, or details changed since: the bed box takes everything typed along
  else if (b.id === 'mvok') { if (denyRN('Moving beds')) return; doMove(); }
  else if (b.id === 'mvx') { const k = moveTo && moveTo.back && bedKey(moveTo.from); moveTo = null; if (k && beds().some(x => bedKey(x.bed) === k)) switchBed(k); else render(); }
  else if (d.bdel) { if (typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.demo) { alert('Removing demo beds is disabled in Educational Demo mode.'); return; }
    if (denyRN('Removing beds')) return;
    const r = bedRec(d.bdel);
    const activePks = r ? packets().filter(p => p.ep === r.ep && p.stage !== 'archived') : [];
    const sentToPrinter = activePks.filter(p => p.printed && p.printed.length > 0);
    const unprinted = activePks.filter(p => !(p.printed && p.printed.length > 0));
    const outN = unprinted.filter(p => p.stage === 'outbox' && hasContent(p)).length;
    const draftN = unprinted.filter(p => p.stage === 'draft' && hasContent(p)).length;
    const openAlso = [outN && plural(outN, 'unprinted outbox packet'), draftN && plural(draftN, 'unfinished draft')].filter(Boolean).join(' and ');
    const keptNote = sentToPrinter.length ? ` ${plural(sentToPrinter.length, 'packet already sent to a printer')} will stay in Outbox so its print record is preserved.` : '';
    const promptTxt = openAlso
      ? `Remove bed ${d.bdel}${SYNC ? ' for the whole team' : ' from this device'}?\n\nIts weight, allergies, kidney function, and ${openAlso} will be removed.${keptNote} Already-printed packets stay in Archive.`
      : `Remove bed ${d.bdel}${SYNC ? ' for the whole team' : ' from this device'}? Its weight, allergies and kidney function are erased.${keptNote} Already-printed packets stay in Archive.`;
    if (confirm(promptTxt)) {
      forgetBed(d.bdel);
      unprinted.forEach(p => {
        const curP = stored(p.id);
        if (curP && curP.stage !== 'archived' && !(curP.printed && curP.printed.length)) drop(curP.id);
      });
      if (r && S.ep === r.ep && !(S.printed && S.printed.length)) {
        setOpened(null);
        S = fresh();
        allBeds = storyOpen = true;
        adding = false;
        picks.clear();
        removed = null;
        try { sessionStorage.removeItem(KEY + 'current'); } catch {}
        renderStory();
      }
      if (typeof auditLog === 'function') auditLog(`Removed bed ${d.bdel}${openAlso ? ` (${openAlso} removed)` : ''}`, d.bdel);
      render();
    }
  }
  else if (d.same) { const r = bedRec(d.same); if (r) { startSame(r, true); renderMain(); renderCart(); } }
  else if (b.id === 'newin') { if (typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.demo) { alert('Creating new patients is disabled in Educational Demo mode.'); return; } if (S.carried) { if (hasContent(S) && !confirm('Clear the weight, allergies and kidney function and treat this as a new patient? Orders and notes already written here stay in this packet.')) return; S.wt = S.ht = S.sex = S.all = S.renal = ''; } S.newIn = bedKey(S.bed); S.ep = newId(); delete S.carried; S.newAt = (bedRec(S.bed) || {}).upd || 0; renderStory(); renderMain(); renderCart(); }
  else if (b.id === 'nottwin') { S.notTwin = bedKey(S.bed); renderStory(); render(); }
  else if (b.id === 'sametwin') { const k = twinAsk(); if (k) { S.bed = k; delete S.newIn; renderStory(); render(); } }
  else if (b.id === 'openbed' && movedAway() && undecided()) { // nobody has said which bed these orders are for: they stay as they are, unfinished, and still ask
    const r = undecided(), was = S.id; save(); startNew(); const own = packets().filter(p => p.stage === 'draft' && p.ep === r.ep && hasContent(p) && !openElsewhere(p) && (!p.by || p.by === me())).sort((a, b) => (b.edAt || b.made) - (a.edAt || a.made))[0]; if (own) { adopt(own); storyOpen = false; renderStory(); } else startSame(r); allBeds = false; tab = 'orders'; msg = (stored(was) || {}).stage === 'outbox' ? 'The other orders are back in the outbox. They will not print until someone says which bed.' : 'The other orders are kept under Not finished. They still need a bed.'; render(); }
  else if (b.id === 'openbed') { const o = ownBed(), k = bedKey(S.bed); S.bed = o.bed; if (movedAway()) S.factsAt = Math.max(S.factsAt || 0, sameFacts(o, S) ? o.upd : 0); save(); startNew(); switchBed(k); }
  else if (b.id === 'moved' || b.id === 'staybed') { const r = undecided(); if (r && !confirm(`This replaces the patient saved in bed ${r.bed} (${facts(r)}) for the whole team. Is that patient gone from bed ${r.bed}?`)) return;
    const bHits = idHits({ bed:S.bed, wt:S.wt, ht:S.ht, all:S.all, renal:S.renal, orders:[], notes:{} });
    if (bHits.length) { alert(`REMOVE THE PATIENT IDENTIFIER from patient details first: this looks like ${bHits.join(' and ')}.`); return; }
    const o = ownBed(), unseen = factsSaid !== ev && o && o.upd > (S.factsAt || 0) && !sameFacts(o, S); S.newIn = bedKey(S.bed); S.newAt = clock();
    if (unseen) rememberBed({ ...S, ...Object.fromEntries(FACTS.map(k => [k, o[k] || ''])) }, true); else S.factsAt = rememberBed(S, true); // the bed was answered, not the details: a newer allergy or weight saved under the other bed is kept, and the yellow box asks about it next
    renderStory(); render(); }
  else if (b.id === 'gomoved') { const o = movedAway(); if (o) { S.bed = o.bed; if (sameFacts(o, S)) S.factsAt = o.upd; renderStory(); render(); } }
  else if (b.id === 'theirs' || b.id === 'keepmine') { const r = newFacts(); if (r) { if (b.id === 'theirs') FACTS.forEach(k => { S[k] = r[k] || ''; }); S.factsAt = r.upd; renderStory(); render(); } }
  else if (d.again) { const [pid, oid] = d.again.split('|'), p = packets().find(x => x.id === pid), o = p && p.orders.find(x => x.id === +oid); if (o) openEditor(reorder(o), true); }
  else if (b.id === 'addallprev') {
    const pv = previous(); if (!pv.length) return;
    if (!confirm(`Add all ${plural(pv.length, 'earlier printed order')} to Bed ${S.bed}'s active order list?\n\nWeight-based doses recalculate from current weight. Check the signed paper chart before saving.`)) return;
    const res = mergeOrdersInto(S.orders, pv.map(([, o]) => o), true);
    S.orders = res.orders;
    msg = `Added ${plural(res.added, 'earlier order')} to active list. Review every line before saving or printing.`;
    renderMain(); renderCart();
  }
  else if (d.merge) {
    if (denyRN('Combining orders')) return;
    const p = stored(d.merge); if (!p || !['draft','outbox'].includes(p.stage) || p.ep !== S.ep || p.id === S.id) return render();
    const srcLbl = p.stage === 'outbox' ? 'outbox' : 'unfinished drafts';
    if (!confirm(`Combine Bed ${p.bed} packet ${p.code} (${plural(p.orders.length, 'order')}) into your active order list?\n\nPacket ${p.code} will be merged and removed from ${srcLbl} so nothing prints twice.`)) return;
    const pNow = stored(d.merge); if (!pNow || !['draft','outbox'].includes(pNow.stage) || pNow.ep !== S.ep) { alert('That packet changed or was already printed while the prompt was open. Check the outbox.'); return render(); }
    const res = mergeOrdersInto(S.orders, pNow.orders, false);
    if (res.orders.length > MAX_ORDERS) return alert(`Combined packet would exceed ${MAX_ORDERS} orders. Keep them as separate packets.`);
    const prevOrders = S.orders, prevPrinted = S.printed, prevRev = S.revises, prevMade = S.made, prevMergedMade = S.mergedMade, prevBy = S.by, prevVc = S.vc;
    S.orders = res.orders;
    S.printed = marks(S.printed || [], pNow.printed || []);
    S.made = Math.min(S.made || clock(), pNow.made || clock());
    S.mergedMade = Math.min(S.mergedMade || S.made, pNow.made || clock());
    S.vc = bumpVc(S.vc, pNow.vc);
    if (!S.by && pNow.by) S.by = pNow.by;
    if (!S.revises && (pNow.revises || (pNow.printed && pNow.printed.length))) S.revises = pNow.revises || pNow.code;
    if (!put(S)) { S.orders = prevOrders; S.printed = prevPrinted; S.revises = prevRev; S.made = prevMade; S.mergedMade = prevMergedMade; S.by = prevBy; S.vc = prevVc; return alert('Could not save combined orders (storage full or locked). The source packet was NOT deleted.'); }
    drop(pNow.id);
    msg = `Combined ${plural(res.added, 'order')} from packet ${pNow.code}${res.duped ? ` (${res.duped} duplicate skipped)` : ''}. Review and save to outbox when ready.`;
    renderMain(); renderCart();
  }
  else if (d.combineEp) {
    if (denyRN('Combining order packets')) return;
    const group0 = packets().filter(p => p.stage === 'outbox' && p.ep === d.combineEp).sort((a, b) => a.made - b.made);
    if (group0.length < 2) return render();
    const bad = group0.filter(p => strayed(p) || idHits(p).length || badOrders(p));
    if (bad.length) return alert(`Cannot combine yet — review packet(s) with warnings first: ${bad.map(label).join(', ')}.`);
    if (!confirm(`Combine ${group0.length} outbox packets for Bed ${group0[0].bed} (${group0.map(p => `${p.code}: ${p.orders.length} ord`).join(' + ')}) into 1 packet?`)) return;
    const group = group0.map(x => stored(x.id)).filter(p => p && p.stage === 'outbox' && p.ep === d.combineEp);
    if (group.length !== group0.length) { alert('One of those packets changed or printed while the prompt was open. Check the outbox.'); return render(); }
    let combinedOrders = [...group[0].orders], combinedPrinted = [...(group[0].printed || [])], rev = group[0].revises || (group[0].printed && group[0].printed.length ? group[0].code : ''), totalDuped = 0;
    for (const p of group.slice(1)) {
      const r = mergeOrdersInto(combinedOrders, p.orders, false);
      combinedOrders = r.orders; totalDuped += r.duped;
      combinedPrinted = marks(combinedPrinted, p.printed || []);
      if (!rev && (p.revises || (p.printed && p.printed.length))) rev = p.revises || p.code;
    }
    if (combinedOrders.length > MAX_ORDERS) return alert(`Combined packet would have ${combinedOrders.length} orders (max ${MAX_ORDERS}). Keep separate.`);
    const combinedVc = group.reduce((acc, p) => hasVc(p.vc) ? mergeVc(acc, p.vc) : acc, {});
    const merged = { ...group[0], by: group[0].by || me(), made: Math.min(...group.map(p => p.made || clock())), orders: combinedOrders, printed: combinedPrinted, ...(rev ? { revises: rev } : {}), ed: me(), edDev: device(), edAt: clock(), vc: bumpVc(combinedVc) };
    const overMsg = offPaperFor(merged);
    if (overMsg) return alert(`Cannot combine: ${overMsg}.`);
    if (!put(merged)) return alert('Could not save combined packet (storage full or locked).');
    group.slice(1).forEach(p => drop(p.id));
    msg = `Combined ${group.length} packets for Bed ${merged.bed} into packet ${merged.code} (${plural(merged.orders.length, 'order')}${totalDuped ? `, ${totalDuped} duplicate skipped` : ''}).`;
    render();
  }
  else if (b.id === 'untick') { picks.clear(); renderMain(); renderCart(); }
  else if (b.id === 'txall') { const ids = printable(packets().filter(p => p.stage === 'outbox' && inView(p)).map(p => p.id), 'sent'); if (ids.length) sendScreen(ids); }
  else if (b.id === 'txslow') { tx.ms = Math.min(1500, tx.ms + 250); tx.run(); }
  else if (b.id === 'rxstop') { incoming = []; rxLibWarn = null; rxExtra = null; if (typeof rxPrev !== 'undefined' && rxPrev) { prev = rxPrev; rxPrev = null; } render(); scrollTo(0, 0); }
  else if (b.id === 'txstop') { const wasExtra = !!(tx && tx.extraOnly), isStn = !!document.querySelector('meta[name="icu-station"]'); incoming = []; rxLibWarn = null; rxExtra = null; if (!wasExtra || !loc()) tab = isStn ? (wasExtra ? 'board' : 'outbox') : (wasExtra ? 'beds' : 'outbox'); render(); scrollTo(0, 0); }
  else if (b.id === 'txdone') { if (confirm('Does the laptop show all of these packets in its outbox?')) {
    const moved = [], nextBatch = tx.rest || [], nextMeta = { allSnaps: tx.allSnaps, batchNo: (tx.batchNo || 1) + 1, totalBatches: tx.totalBatches, skipped: tx.skipped };
    tx.ids.forEach(id => { const p = stored(id); if (!p || p.stage !== 'outbox' || (tx.snap && snapKey(p) !== tx.snap[id])) moved.push(p ? label(p) : id); else if (SYNC) markSent([id]); else archive(id, true); });
    if (moved.length) { alert(`Changed while the QR code was open, so NOT marked handed off: ${moved.join(', ')}. Check the outbox.`); return render(); }
    if (nextBatch.length) {
      const dropped = [], keep = [];
      nextBatch.forEach(id => {
        const p = stored(id);
        if (!p || p.stage !== 'outbox' || (nextMeta.allSnaps && snapKey(p) !== nextMeta.allSnaps[id]) || strayed(p) || badOrders(p) || idHits(p).length || p.orders.length > MAX_ORDERS) dropped.push(p ? label(p) : id);
        else keep.push(id);
      });
      if (dropped.length) alert(`Next batch skipped packet(s) that changed or are no longer ready: ${dropped.join(', ')}. Check the outbox.`);
      if (keep.length) return sendScreen(keep, nextMeta);
    }
    msg = SYNC ? 'Sent. These stay in the outbox until someone confirms they printed.' : 'Marked as handed off (not printed here). Check that the receiving device printed them.';
    render();
  } }
  else if (b.id === 'txfile') { const payload = [MAGIC, 'AAA', 0, 1, crc32(tx.body), tx.body].join('.'); const txtOut = (typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.demo) ? '# EDUCATIONAL DEMO — FAKE PATIENTS — NOT FOR CLINICAL USE\n' + payload : payload; saveFile(txtOut, `clinical-orders-${new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-')}${tx.totalBatches > 1 ? `-batch${tx.batchNo}of${tx.totalBatches}` : ''}.txt`, 'text/plain'); }
  else if (b.id === 'rxgo' || b.id === 'rxagain' || b.id === 'rxlist') { if (typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.demo) { alert('QR Receive is disabled in Educational Demo mode to prevent importing real patient data.'); return; } receiveScreen(b.id === 'rxagain'); }
  else if (b.id === 'rxok') {
    const ex = rxExtra, conflicts = typeof rxBedConflicts === 'function' ? rxBedConflicts(incoming, ex) : [];
    const sameStayDiffs = typeof rxSameStayFactDiffs === 'function' ? rxSameStayFactDiffs(ex) : [];
    // Verify that no local bed changed encounter in another tab since Receive QR rendered
    let staleTarget = false;
    document.querySelectorAll('.rxconf[data-rxconf]').forEach(box => {
      if (!conflicts.some(c => c.key === box.dataset.rxconf)) staleTarget = true;
    });
    document.querySelectorAll('.rxfconf[data-rxfconf]').forEach(box => {
      if (!sameStayDiffs.some(c => c.key === box.dataset.rxfconf)) staleTarget = true;
    });
    if (staleTarget) {
      alert('A bed on this device changed in another tab while this screen was open. Review the updated conflicts before accepting.');
      if (typeof renderReceivedView === 'function') renderReceivedView(incoming);
      return;
    }
    const choices = new Map(), epMap = new Map(), bedMap = new Map(), skipEps = new Set(), factChoices = new Map();
    conflicts.forEach(c => {
      const box = $(`.rxconf[data-rxconf="${CSS.escape(c.key)}"]`);
      const sel = box && box.querySelector('input[type="radio"]:checked');
      const v = (sel && sel.value) || 'hold';
      choices.set(c.key, v);
      if (v === 'merge-local' || v === 'merge-incoming') {
        epMap.set(c.inEp, c.local.ep);
        bedMap.set(c.inEp, c.bed);
      } else {
        skipEps.add(c.inEp);
      }
    });
    sameStayDiffs.forEach(c => {
      const box = $(`.rxfconf[data-rxfconf="${CSS.escape(c.key)}"]`);
      const sel = box && box.querySelector('input[type="radio"]:checked');
      factChoices.set(c.key, (sel && sel.value) || 'keep-local');
    });
    // Merge bed records first (so merge-incoming / update-incoming updates local demographics before packet checks run)
    let bRes = { added:0, merged:0, failed:0, conflicts:[] };
    const bedsIn = (ex && ex.beds) ? [...ex.beds] : [];
    conflicts.forEach(c => {
      if (choices.get(c.key) === 'merge-incoming' && !bedsIn.some(x => x && x.ep === c.inEp && bedKey(x.bed) === bedKey(c.bed))) {
        bedsIn.push({ ...c.incoming, ep: c.inEp, factAt: c.inFactAt });
      }
    });
    if (bedsIn.length && typeof mergeExtraBeds === 'function') bRes = mergeExtraBeds(bedsIn, { choices, factChoices });
    if (bRes.failed) {
      alert(`Storage full or locked: ${bRes.failed} bed update(s) could NOT be saved. Free space and press Accept again.`);
      return;
    }
    if (bRes.blockedEps && bRes.blockedEps.size) bRes.blockedEps.forEach(ep => skipEps.add(ep));
    const remapped = incoming.map(p => {
      if (!epMap.has(p.ep)) return p;
      const targetEp = epMap.get(p.ep), targetBed = bedMap.get(p.ep) || p.bed;
      const heldOld = stored(p.id);
      if (heldOld && heldOld.stage === 'draft' && heldOld.ep === p.ep) {
        const hRel = packetRel(p, heldOld);
        if (hRel === 'before') {
          // Local held draft strictly supersedes incoming QR: preserve local edits under the merged stay instead of dropping them
          put({ ...heldOld, ep: targetEp, bed: targetBed });
        } else if (hRel !== 'concurrent' && !editedHere(heldOld, p)) {
          drop(heldOld.id);
        }
      }
      return { ...p, ep: targetEp, bed: targetBed };
    });
    rxAcceptFailed = 0;
    const savedLibWarn = rxLibWarn;
    const n = accept(remapped);
    const pFailed = rxAcceptFailed || 0;
    let cRes = { added:0, failed:0, held:0 }, lRes = { added:0, updated:0, failed:0, held:0 }, rRes = { added:0, failed:0 }, dRes = { added:0, merged:0, kept:0, failed:0, held:0 }, prRes = { marked:0, failed:0 };
    if (ex) {
      if (ex.course && typeof mergeCourseEntries === 'function') cRes = mergeCourseEntries(ex.course, { epMap, bedMap, skipEps });
      if (ex.labs && typeof mergeLabEntries === 'function') lRes = mergeLabEntries(ex.labs, { epMap, bedMap, skipEps });
      if (ex.nurse && typeof mergeNurseRecs === 'function') rRes = mergeNurseRecs(ex.nurse, { epMap, skipEps });
      if (ex.printed && typeof mergePrintedReceipts === 'function') prRes = mergePrintedReceipts(ex.printed, { epMap, skipEps });
      if (ex.dnotes && typeof mergeDailyNotes === 'function') {
        const noteChoices = new Map();
        document.querySelectorAll('.rxnconf[data-rxnconf]').forEach(box => {
          const sel = box.querySelector('input[type="radio"]:checked');
          noteChoices.set(box.dataset.rxnconf, (sel && sel.value) || 'keep');
        });
        dRes = mergeDailyNotes(ex.dnotes, { epMap, bedMap, skipEps, noteChoices });
      }
    }
    if (pFailed || cRes.failed || lRes.failed || rRes.failed || dRes.failed || prRes.failed) {
      const partBits = [];
      if (n) partBits.push(`${n} packet${n === 1 ? '' : 's'}`);
      if (bRes.added) partBits.push(`${bRes.added} new bed${bRes.added === 1 ? '' : 's'}`);
      if (bRes.merged) partBits.push(`${bRes.merged} merged bed${bRes.merged === 1 ? '' : 's'}`);
      if (lRes.added || lRes.updated) partBits.push(`${lRes.added + lRes.updated} lab(s)`);
      if (cRes.added) partBits.push(`${cRes.added} course`);
      if (dRes.added || dRes.merged) partBits.push(`${dRes.added + dRes.merged} Daily Note(s)`);
      if (rRes.added) partBits.push(`${rRes.added} RN status`);
      if (prRes.marked) partBits.push(`${prRes.marked} marked printed`);
      if (partBits.length && typeof auditLog === 'function') auditLog(`Partially accepted QR transfer (storage full): ${partBits.join(', ')}`);
      rxLibWarn = savedLibWarn; // preserve medication-list mismatch hold across retry
      alert(`Storage full or locked: ${pFailed + cRes.failed + lRes.failed + rRes.failed + dRes.failed + prRes.failed} imported item(s) could NOT be saved. Free space and press Accept again.`);
      return;
    }
    rxLibWarn = null;
    incoming = []; rxExtra = null;
    if (typeof rxPrev !== 'undefined') rxPrev = null;
    const bits = [];
    if (n) bits.push(`${n} packet${n === 1 ? '' : 's'}`);
    if (bRes.added) bits.push(`${bRes.added} new bed${bRes.added === 1 ? '' : 's'}`);
    if (bRes.merged) bits.push(`${bRes.merged} merged bed${bRes.merged === 1 ? '' : 's'}`);
    if (lRes.added) bits.push(`${lRes.added} lab result${lRes.added === 1 ? '' : 's'}`);
    if (lRes.updated) bits.push(`${lRes.updated} updated lab${lRes.updated === 1 ? '' : 's'}`);
    if (cRes.added) bits.push(`${cRes.added} course entr${cRes.added === 1 ? 'y' : 'ies'}`);
    if (dRes.added) bits.push(`${dRes.added} Daily Note${dRes.added === 1 ? '' : 's'}`);
    if (dRes.merged) bits.push(`${dRes.merged} updated Daily Note${dRes.merged === 1 ? '' : 's'}`);
    if (rRes.added) bits.push(`${rRes.added} RN status update${rRes.added === 1 ? '' : 's'}`);
    if (prRes.marked) bits.push(`${prRes.marked} packet${prRes.marked === 1 ? '' : 's'} marked printed`);
    const warns = [...bRes.conflicts];
    if (lRes.held) warns.push(`${lRes.held} lab result${lRes.held === 1 ? '' : 's'} held for unmerged bed(s) — re-scan and select "Same patient" if same patient.`);
    if (cRes.held) warns.push(`${cRes.held} Hospital Course entr${cRes.held === 1 ? 'y' : 'ies'} held for unmerged bed(s) — re-scan and select "Same patient" if same patient.`);
    if (dRes.held) warns.push(`${dRes.held} Daily Note${dRes.held === 1 ? '' : 's'} held for unmerged bed(s) — re-scan and select "Same patient" if same patient.`);
    if (dRes.kept) warns.push(`${dRes.kept} existing Daily Note${dRes.kept === 1 ? '' : 's'} kept untouched (not overwritten).`);
    if (warns.length) alert(`Sync note(s) / conflict(s):\n${warns.join('\n')}`);
    if (typeof auditLog === 'function' && bits.length) auditLog(`Accepted QR transfer: ${bits.join(', ')}`);
    const isStn = !!document.querySelector('meta[name="icu-station"]');
    if (isStn && typeof log === 'function' && bits.length) log(`Received QR sync: ${bits.join(', ')}`);
    const hasExtra = !!(cRes.added || lRes.added || lRes.updated || rRes.added || bRes.added || bRes.merged || dRes.added || dRes.merged || prRes.marked);
    const acceptedEps = new Set(), acceptedBeds = new Set();
    const noteTarget = (ep, bed) => {
      const mEp = epMap.get(ep) || ep;
      if (skipEps.has(ep) && !epMap.has(ep)) return;
      if (mEp) acceptedEps.add(mEp);
      const bName = bedMap.get(ep) || bed || (beds().find(x => x.ep === mEp) || {}).bed || '';
      if (bName) acceptedBeds.add(bName);
    };
    if (n) remapped.forEach(p => noteTarget(p.ep, p.bed));
    if (ex && (lRes.added || lRes.updated)) (ex.labs || []).forEach(x => noteTarget(x.ep, x.bed));
    if (ex && (dRes.added || dRes.merged)) (ex.dnotes || []).forEach(x => noteTarget(x.ep, x.bed));
    if (ex && cRes.added) (ex.course || []).forEach(x => noteTarget(x.ep, x.bed));
    if (ex && (bRes.added || bRes.merged)) (ex.beds || []).forEach(x => noteTarget(x.ep, x.bed));
    const onlyCurrentEp = !!loc() && acceptedEps.size === 1 && acceptedEps.has(S.ep);
    let filterHint = '';
    if (!n && (lRes.added || lRes.updated) && !cRes.added && !dRes.added && !dRes.merged && !rRes.added && !bRes.added && onlyCurrentEp) tab = 'labs';
    else if (!n && (dRes.added || dRes.merged) && !cRes.added && !lRes.added && !lRes.updated && !rRes.added && !bRes.added && onlyCurrentEp) tab = 'notes';
    else if (!n && hasExtra) {
      if (loc() && !onlyCurrentEp && !picks.size) { save(); putBack(); startNew(); }
      tab = isStn ? 'board' : 'beds';
    } else {
      const hasOtherBed = n > 0 && !!loc() && remapped.some(p => bedKey(p.bed) !== loc());
      if (hasOtherBed) {
        if (!picks.size) { save(); putBack(); startNew(); }
        else filterHint = ' (filtered to current bed — press "Show all beds" to see imported packets)';
      }
      tab = 'outbox';
    }
    const bedNames = [...acceptedBeds];
    const bedTag = !onlyCurrentEp && bedNames.length && bedNames.length <= 3 ? ` (${bedNames.map(b => 'Bed ' + b).join(', ')})` : '';
    msg = bits.length ? `Accepted ${bits.join(', ')}${bedTag}${filterHint}.` : '0 new items added (already up to date).';
    if (!hasContent(S) && !bedProblem(S.bed)) { const freshCur = bedRec(S.bed); if (freshCur && freshCur.ep === S.ep) { FACTS.forEach(k => S[k] = freshCur[k] || ''); S.factsAt = freshCur.upd; } }
    renderStory(); render();
  }
  else if (d.del) { takeOff(+d.del); renderCart(); }
  else if (b.id === 'clearcart') {
    if (denyRN('Removing orders')) return;
    if (!S.orders.length) return;
    if (S.orders.length > 1 && !confirm(`Remove all ${S.orders.length} orders from Bed ${S.bed || '?'}'s active order list?`)) return;
    removed = { ep:S.ep, id:S.id, i:0, list:[...S.orders] };
    S.orders = [];
    renderCart();
  }
  else if (b.id === 'undo') {
    if (removed && removed.id === S.id) {
      if (removed.list) S.orders.splice(removed.i, 0, ...removed.list);
      else S.orders.splice(removed.i, 0, removed.o);
    }
    removed = null; renderCart();
  }
  else if (d.k) {
    const e = byName.get(ed.o.n), v = ed.o.v, opt = !fields(e).find(f => f[0] === d.k)[3];
    v[d.k] = opt && v[d.k] === d.v ? '' : d.v; typing.delete(d.k);
    if (e.kind === 'drip' && d.k === 'st') ['ti','mx'].forEach(k => { const u = unitOf(d.v), m = e[k].find(x => unitOf(x) === u); if (u && m && unitOf(v[k]) !== u) v[k] = m; });
    syncEditor();
  }
  else if (b.id === 'edx') { $('#dlg').close(); renderCart(); }
  else if (b.id === 'edok') { if (typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.demo && ed && ed.o && (typeof isDemoPacketAllowed !== 'function' || !isDemoPacketAllowed({ ...S, orders:[ed.o], notes:{} }))) { alert('Free-text clinical values are disabled in Educational Demo mode. Choose only preset example options.'); return; } if (problems(ed.o).some(p => !/^Enter weight|on the main screen/.test(p))) { $('#edmsg').scrollIntoView(); return; }
    if (S.ep !== ed.ep || S.bed !== ed.bed) { $('#edmsg').innerHTML = `<p class="err">Bed ${esc(ed.bed)}'s packet was finished or moved on another device, so this order was NOT added. Note it down, press Cancel, and open the bed again.</p>`; $('#edmsg').scrollIntoView(); return; }
    const cur = S.orders.find(o => o.id === ed.o.id), now = cur ? text(cur) : '';
    if (now !== ed.was && now !== text(ed.o)) { const yes = confirm(`${now ? 'A teammate CHANGED this order while you were editing it' : 'A teammate REMOVED this order while you were editing it'}.\n\nTheirs: ${brief(now) || 'no order'}\n\nYours: ${brief(text(ed.o))}\n\nOK uses yours instead of theirs. Cancel changes nothing.`); if (!yes) return; }
    if (S.orders.some(o => o.id === ed.o.id)) S.orders = S.orders.map(o => o.id === ed.o.id ? ed.o : o); else S.orders.push(ed.o); const was = ed; if (!was.chain || !S.orders.some(lacking)) $('#dlg').close();
    if (was.isNew && query && tab === 'orders') { query = ''; renderMain(); if (innerWidth > 680) $('#q').focus(); } // ready for the next search
    renderCart(); if (was.chain && S.orders.some(lacking)) nextRequired(was.o.id); }
  else if (b.id === 'outbox') { const bed = S.bed; if (toOutbox()) { startNew(); msg = `Bed ${bed} saved to the outbox. Ready for the next patient. ${URGENT}`; tab = 'beds'; setIx = -1; query = cat = setQ = ''; render(); scrollTo(0, 0); $('#bed').focus(); } }
  else if (b.id === 'porders') { if (typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.demo && (typeof isDemoPacketAllowed !== 'function' || !isDemoPacketAllowed(S))) { alert('Educational Demo only permits printing preset orders on the 4 fixed fictional beds.'); return; } const id = toOutbox(); if (noStore) { prev = { t:'open' }; return render(); } if (id) { startNew(); prev = { t:'packets', ids:[id] }; render(); } }
  else if (b.id === 'qrorders') { if (typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.demo && (typeof isDemoPacketAllowed !== 'function' || !isDemoPacketAllowed(S))) { alert('Educational Demo only permits preset orders on the 4 fixed fictional beds.'); return; } const id = toOutbox(); if (noStore) { alert('This browser could not save the packet (storage full or locked). Free space or use Print now.'); return; } if (id) { startNew(); tab = 'outbox'; render(); sendScreen([id]); } }
  else if (b.id === 'printunit') { const ids = printable(packets().filter(p => p.stage === 'outbox').sort(byBed).map(p => p.id), 'printed'); if (ids.length) prev = { t:'packets', ids }; render(); scrollTo(0, 0); }
  else if (b.id === 'printall') { const ids = printable(packets().filter(p => p.stage === 'outbox' && inView(p)).sort(byBed).map(p => p.id), 'printed'); if (ids.length) prev = { t:'packets', ids }; render(); }
  else if (b.id === 'tickall') { document.querySelectorAll('[data-ok]').forEach(c => { c.checked = true; }); $('#alldone').disabled = false; }
  else if (b.id === 'alldone') { const late = []; document.querySelectorAll('[data-ok]').forEach(c => { const p = stored(c.dataset.ok); if (!c.checked || !p) return; if (prev.printed && (p.stage !== 'outbox' || snapKey(p) !== prev.printed[p.id])) late.push(label(p)); else archive(p.id); }); if (late.length) alert(`Changed after you printed, so NOT marked done: ${late.join(', ')}. Print the revised version, reconcile with the signed chart, notify nursing and pharmacy, and keep prior signed pages per hospital policy.`); prev = null; tab = 'outbox'; render(); scrollTo(0, 0); }
  else if (b.id === 'wipe') { if (denyRN('Erasing archived packets')) return; if (confirm(`Erase every archived packet${SYNC ? ' for the WHOLE TEAM' : ' from this device'}? This cannot be undone.`)) { packets().forEach(p => { if (p.stage === 'archived') drop(p.id); }); if (typeof auditLog === 'function') auditLog('Erased all archived packets'); render(); } }
  else if (d.bform) { prev = { t:FORMS[+d.bform].use, i:+d.bform }; render(); }
  else if (d.bset) { prev = { t:'set', i:+d.bset }; render(); }
  else if (d.bnote) { prev = { t:'note', i:+d.bnote }; render(); }
  else if (d.meds) { prev = { t:'meds' }; render(); }
  else if (b.id === 'back') { if (typeof rxPrev !== 'undefined') rxPrev = null; if (prev.t === 'onlysheet' && prev.parentPrev) { prev = prev.parentPrev; return render(); } if (prev.t === 'packets') tab = tab === 'archive' ? 'archive' : 'outbox'; prev = null; render(); }
  else if (b.id === 'doprint') doPrint(b);
  else if (b.id === 'next') { if (typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.demo) { alert('Adding new beds is disabled in Educational Demo mode.'); return; } if (denyRN('Adding beds or writing orders')) return; if (typeof confirmLeaveLabs === 'function' && !confirmLeaveLabs('+')) return; if (typeof flushDailyNote === 'function' && !flushDailyNote(true)) return; const kept = hasContent(S); save(); startNew(); adding = true; tab = 'orders'; msg = kept ? 'The last patient is saved under Outbox, Not finished.' : ''; render(); $('#bed').focus(); }
  else if (b.id === 'bedprev' || b.id === 'bednext') { const bt = $('#bedtabs'); if (bt) { const step = Math.max(180, Math.round(bt.clientWidth * 0.6)); bt.scrollBy({ left: b.id === 'bedprev' ? -step : step, behavior:'smooth' }); setTimeout(syncBedTabNav, 250); } }
  else if (b.id === 'cartbtn') scrollTo(0, $('#cart').getBoundingClientRect().top + scrollY - $('#wsp').offsetHeight - 32);
});
new IntersectionObserver(e => { $('#idstrip').hidden = e.at(-1).isIntersecting; }).observe($('#idwarn')); // the warning stays on screen after scrolling
function toAsk() { const e = $('#calc .err') || $('#bedask .warn'); if (e && ACTS.some(a => a[0] === tab) && !bedProblem(S.bed)) e.scrollIntoView({ block:'nearest' }); } // an unanswered question or a wrong number is never left off screen
function toMain() { if (innerWidth <= 680) { const y = $('#wsp').offsetTop; if (scrollY > y || $('#main').getBoundingClientRect().top > innerHeight / 2) scrollTo(0, y); } }
document.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.id === 'mvto') { ev.preventDefault(); doMove(); } });
document.addEventListener('keydown', ev => { if (ev.key === 'Enter' && (ev.target.id === 'q' ? query : ev.target.id === 'sq' ? setQ : '').trim()) { const b = $(ev.target.id === 'q' ? '#res [data-open]' : '#sres [data-set]'); if (b) { ev.preventDefault(); b.click(); } } }); // opens the first match to check; it never adds it
document.addEventListener('input', ev => {
  const t = ev.target, d = t.dataset;
  if (d.s) { S[d.s] = d.s === 'bed' ? normBed(t.value) : t.value.trim(); // the screen already says "Bed" and valid locations uppercase automatically
    const was = !!$('#nobed'); if (d.s === 'bed') { delete S.newIn; allBeds = !!bedProblem(S.bed); if (allBeds) adding = true; } calc(); askBed(); renderCart(); renderBedBar(); if (d.s === 'bed' && (['labs','course'].includes(tab) || (['orders','sets'].includes(tab) && (was || bedProblem(S.bed))))) renderMain(); else if (d.s === 'bed') { const h = $('#main h2'); if (h) { const l = h.querySelector('label') || h; l.textContent = l.textContent.replace(/^Bed [^:]*:/, `Bed ${S.bed}:`); } } if (tab === 'sets') renderMain(); }
  else if (t.id === 'sq') { setQ = t.value; $('#sres').innerHTML = setResults(); }
  else if (t.id === 'q') { query = t.value; if (query && cat) { cat = ''; document.querySelectorAll('#cats button').forEach(b => b.setAttribute('aria-pressed', false)); } $('#cats').hidden = !!query; /* typing searches everything */ $('#res').innerHTML = results(); }
  else if (d.f) { ed.o.v[d.f] = t.value.replace(/\t/g, ' '); syncEditor(t); } // a tab means a table cell in print
  else if (d.ok) $('#alldone').disabled = !document.querySelector('[data-ok]:checked');
  else if (d.pick) { picks[t.checked ? 'add' : 'delete'](d.pick); $('#addset').textContent = addText(); $('#addset').disabled = !picks.size; renderCart(); }
  else if (t.id === 'loc') { if (!locKey && t.value !== '?') switchBed(t.value); }
  else if (t.id === 'mvto') { if (moveTo) moveTo.to = t.value; }
  else if (t.id === 'tonly') { textOnly = t.checked; render(); }
});
let locKey = false, bed0 = null; const barAt = () => noBed() ? '?' : loc();
const shut = () => { const c = JSON.stringify(ed.o.v) !== ed.v0; return !c || confirm('Discard what you entered in this order?'); };
$('#dlg').addEventListener('cancel', ev => { if (!shut()) ev.preventDefault(); });
document.addEventListener('pointerdown', ev => { if (ev.target.id === 'loc') locKey = false; });
document.addEventListener('keydown', ev => { const t = ev.target; if (t.id !== 'loc') return; if (ev.key === 'Enter') { if (locKey && t.value !== barAt()) { ev.preventDefault(); locKey = false; switchBed(t.value); if (document.activeElement === document.body) $('#loc').focus(); } } else if (ev.key !== 'Tab' && ev.key !== 'Shift') locKey = true; }); // arrows only move the choice; Enter goes to that bed
document.addEventListener('focusout', ev => { if (ev.target.id === 'loc' && locKey) { locKey = false; ev.target.value = barAt(); } });
document.addEventListener('focusin', ev => { if (ev.target.id === 'bed') bed0 = { bed:S.bed, newIn:S.newIn, id:S.id }; });
document.addEventListener('change', ev => { // retyping the bed moves this patient: ask once, when the box is left
  if (ev.target.id !== 'bed' || !bed0 || bed0.id !== S.id || !bed0.bed || bedProblem(bed0.bed) || bedProblem(S.bed) || bedKey(bed0.bed) === bedKey(S.bed) || !(hasContent(S) || S.carried || FACTS.some(k => S[k]))) return;
  const was = bed0; bed0 = { bed:S.bed, newIn:S.newIn, id:S.id };
  if (confirm(`MOVE this patient from bed ${was.bed} to bed ${S.bed}?\n\nTheir ${plural(S.orders.length, 'order')}, weight and allergies go with them.\n\nTo write for someone else in bed ${S.bed}, press Cancel, then "Another bed".`)) return;
  S.bed = was.bed; if (was.newIn) S.newIn = was.newIn; allBeds = false; bed0 = null; renderStory(); render();
});
// Keyboard and screen readers keep their place when a press redraws the screen.
const spot = e => e && (e.id ? '#' + CSS.escape(e.id) : [...e.attributes].filter(x => x.name.startsWith('data-')).map(x => `[${x.name}="${CSS.escape(x.value)}"]`).join(''));
let pressed = '', opener = '';
document.addEventListener('click', ev => { const b = ev.target.closest('button'); pressed = !b ? '' : b.closest('#dlg') ? opener : spot(b); if (b && !$('#dlg').open) opener = pressed; }, true);
const land = s => { if (document.activeElement && document.activeElement !== document.body) return; let e = s && document.querySelector(s); if (!e || !e.offsetParent) e = [...document.querySelectorAll('#pbar h2,#pbar #back,#main h2')].find(x => x.offsetParent); if (e) { if (e.tagName === 'H2') e.tabIndex = -1; e.focus({ preventScroll:true }); } };
document.addEventListener('click', ev => { if (ev.target.closest('button') && !$('#dlg').open) land(pressed); });
$('#dlg').addEventListener('close', () => { renderCart(); setTimeout(() => { if (!$('#dlg').open) land(opener); }); });
// The order list always fits between its top and the bottom of the window, so Save and Print stay on screen.
function fitCart() { const c = $('#cart'); c.style.maxHeight = innerWidth > 1050 && !c.hidden ? Math.max(240, innerHeight - Math.max(132, c.getBoundingClientRect().top) - 10) + 'px' : ''; }
addEventListener('scroll', fitCart, { passive:true }); addEventListener('resize', () => { fitCart(); syncBedTabNav(); if (prev) fitPrintPreview(); });
$('#bedbar').addEventListener('wheel', ev => { if (ev.ctrlKey || ev.metaKey) return; const bt = $('#bedtabs'); if (!bt || !ev.target.closest('#bedtabswrap') || bt.scrollWidth <= bt.clientWidth + 2) return; if (Math.abs(ev.deltaY) > Math.abs(ev.deltaX)) { ev.preventDefault(); const dy = ev.deltaMode === 1 ? ev.deltaY * 32 : ev.deltaMode === 2 ? ev.deltaY * bt.clientWidth : ev.deltaY; bt.scrollLeft += dy; syncBedTabNav(); } }, { passive:false });
document.addEventListener('change', async ev => { if (ev.target.id !== 'rxfile' || !ev.target.files[0]) return; const r = { parts:new Map(), key:'' };
  if (ev.target.files[0].size < 100000 && collect(r, (await ev.target.files[0].text()).trim())) received(r.body); else $('#rxn').textContent = 'That is not a valid or supported transfer file.'; });
function openBedCard(bed) {
  const r = bedRec(bed); if (!r) return;
  if (!storeOK && hasContent(S) && !confirm('This browser is not saving. The orders on screen will be LOST if you leave this bed. Leave anyway?')) return;
  if (picks.size && !dropTicks()) return;
  clearMsg(false);
  const own = packets().some(p => p.stage === 'draft' && p.ep === r.ep && hasContent(p));
  if (own && loc() !== bedKey(r.bed)) { switchBed(bedKey(r.bed)); return; }
  if (own && S.ep === r.ep) { tab = isRNView() ? 'labs' : 'orders'; render(); scrollTo(0, 0); return; }
  startSame(r); query = cat = setQ = ''; tab = isRNView() ? 'labs' : 'orders'; render(); scrollTo(0, 0);
}
const isCardInteractive = t => !!t.closest('button, a, input, select, textarea, label, .mv');
const isMobileCardTap = () => innerWidth <= 680 || (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches);
document.addEventListener('dblclick', ev => {
  const card = ev.target.closest('.item.pr[data-bcard]');
  if (!card || isCardInteractive(ev.target)) return;
  ev.preventDefault();
  openBedCard(card.dataset.bcard);
});
document.addEventListener('click', ev => {
  if (!isMobileCardTap()) return;
  const card = ev.target.closest('.item.pr[data-bcard]');
  if (!card || isCardInteractive(ev.target)) return;
  if (window.getSelection && String(window.getSelection()).trim()) return;
  openBedCard(card.dataset.bcard);
});
document.addEventListener('keydown', ev => {
  if ((ev.key === 'Enter' || ev.key === ' ') && ev.target && ev.target.matches && ev.target.matches('.item.pr[data-bcard]')) {
    ev.preventDefault();
    openBedCard(ev.target.dataset.bcard);
  }
});
let allowLeaveApp = false, backGuardArmed = false, leaveResetT = 0;
function armBackGuard() {
  if (document.querySelector('meta[name="icu-station"]')) return;
  try {
    if (!history.state || !history.state.icudtGuard) history.pushState({ icudtGuard: 1 }, '');
    backGuardArmed = true;
  } catch {}
}
function unsavedWorkBits() {
  const bits = [];
  if (!storeOK && hasContent(S)) bits.push('unsaved active orders');
  if (picks.size > 0) bits.push(`${picks.size} ticked order-set item${picks.size === 1 ? '' : 's'}`);
  if (typeof labDraftCount === 'function' && labDraftCount() > 0) bits.push(`${labDraftCount()} unsaved lab${labDraftCount() === 1 ? '' : 's'}`);
  if (typeof dnDirty !== 'undefined' && dnDirty) bits.push('unsaved Daily Note changes');
  return bits;
}
if (!document.querySelector('meta[name="icu-station"]')) {
  armBackGuard();
  addEventListener('pointerdown', armBackGuard, { once: true, passive: true });
  addEventListener('keydown', armBackGuard, { once: true, passive: true });
  addEventListener('pageshow', () => { allowLeaveApp = false; armBackGuard(); });
  addEventListener('popstate', () => {
    if (allowLeaveApp || !backGuardArmed) return;
    const bits = unsavedWorkBits();
    const extra = bits.length ? `\n\nUnsaved on this screen (${bits.join(', ')}) will be lost.` : '';
    if (confirm(`Leave Clinical Downtime?${extra}\n\nPress Cancel to stay in the app.`)) {
      allowLeaveApp = true;
      clearTimeout(leaveResetT);
      leaveResetT = setTimeout(() => { allowLeaveApp = false; armBackGuard(); }, 1500);
      history.back();
    } else {
      try { history.pushState({ icudtGuard: 1 }, ''); } catch {}
    }
  });
}
addEventListener('pagehide', () => { if (typeof flushDailyNote === 'function') flushDailyNote(); if (picks.size) setOpened(null); }); // ticks do not survive a reload, so the packet they were for stays listed as unfinished
addEventListener('beforeunload', ev => {
  if (typeof flushDailyNote === 'function') flushDailyNote();
  if (allowLeaveApp) return;
  const unsaved = (!storeOK && hasContent(S)) || picks.size > 0 || (typeof labDraftCount === 'function' && labDraftCount() > 0) || (typeof dnDirty !== 'undefined' && dnDirty);
  if (unsaved) { ev.preventDefault(); ev.returnValue = ''; }
});
addEventListener('storage', e => { if (e.key === KEY + S.id) { reconcile(); if (swapped) refresh(); return; } if (!prev && !(typeof rx !== 'undefined' && rx) && !(typeof incoming !== 'undefined' && incoming.length) && !$('#rxok') && !$('#rxagain') && (tab === 'outbox' || tab === 'archive')) render(); });
if (!SYNC) purge(); setInterval(() => { if (!syncing && (!SYNC || lastSync)) purge(); }, 36e5); // the team version waits until it knows the server's time
try { const c = packets().find(p => p.id === sessionStorage.getItem(KEY + 'current') && p.stage === 'draft'); if (c) { adopt(c); allBeds = storyOpen = !!bedProblem(S.bed); if (!allBeds) tab = 'orders'; } } catch {}
if (typeof initV2 === 'function') initV2();
if (typeof seedDemoData === 'function') seedDemoData(); renderStory(); render(); startSync(); if (typeof initDemoChrome === 'function') initDemoChrome();
