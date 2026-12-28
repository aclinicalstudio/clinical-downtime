// Generic example pack search aliases — matches ONLY items in packs/generic/library.js.
const SLANG = [
  ['Example Vasopressor A infusion', 'pressor, vasopressor, shock, MAP'],
  ['Example Sedative B infusion', 'sedation, drip, infusion'],
  ['Example Glycemic Infusion C', 'glycemic, DKA, glucose drip'],
  ['Example Analgesic A', 'analgesic, fever, pain'],
  ['Example Antibiotic A', 'abx, antibiotic, sepsis'],
  ['Example Weight-Based Antibiotic B', 'weight based, antibiotic, sepsis'],
  ['Example Loop Diuretic A', 'diuretic, fluid overload'],
  ['Example Crystalloid Bolus', 'IVF, fluid bolus, crystalloid'],
  ['Example VTE Prophylaxis Agent', 'DVT ppx, VTE ppx'],
  ['Example Acid Suppressant', 'GI ppx, stress ulcer'],
  ['Example Antiemetic', 'antiemetic, nausea'],
  ['Example Electrolyte Replacement', 'electrolyte, replete'],
  ['Vital signs monitoring', 'VS, vitals'],
  ['Intake and output', 'I&O, urine output'],
  ['Point-of-care blood glucose', 'POC glucose, fingerstick, BG'],
  ['Supplemental oxygen', 'O2, nasal cannula, HFNC'],
  ['Mechanical ventilation', 'vent, intubated, ETT'],
  ['Basic metabolic panel', 'BMP, lytes, electrolytes, chem'],
  ['Complete blood count', 'CBC, Hgb, WBC, platelets'],
  ['Serum lactate', 'lactic acid, sepsis'],
  ['Blood cultures x2', 'BCx, cultures, sepsis'],
  ['Arterial blood gas', 'ABG, blood gas'],
  ['Portable chest radiograph', 'CXR, chest xray'],
  ['12-lead ECG', 'EKG, ECG'],
  ['Other medication (write in)', 'free text, custom med'],
  ['Other order (write in)', 'free text, custom order']
];
const SET_SLANG = {
  'Example ICU Admission Bundle': 'admit, admission',
  'Example Sepsis Evaluation Bundle': 'sepsis, shock, infection',
  'Example Respiratory Support Bundle': 'vent, hypoxia, O2'
};
const squash = s => s.toLowerCase().replace(/[^a-z0-9%]+/g, ''), phrases = s => s.split(',').map(x => x.trim()).filter(Boolean);
const covers = (key, n) => key.endsWith('*') ? n.startsWith(key.slice(0, -1)) : n === key;
const slangOf = new Map(LIB.map(e => { const p = SLANG.filter(([k]) => covers(k, e.n)).flatMap(x => phrases(x[1])); return [e.n, { whole: p.map(squash), parts: p.flatMap(x => x.toLowerCase().split(/\s+/)).map(squash) }]; }));
const setSlang = new Map(SETS.map(([n]) => { const p = phrases(SET_SLANG[n] || ''); return [n, { whole: p.map(squash), parts: p.flatMap(x => x.toLowerCase().split(/\s+/)).map(squash) }]; }));
const within = (h, w) => /^\d/.test(w) ? h.split(w).slice(0, -1).some((x, i, a) => !/\d$/.test(a.slice(0, i + 1).join(w))) : h.includes(w);
function rank(q, hay, name, brand, sl) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean), all = squash(q); if (!words.length) return 3;
  if (all && (sl.whole.includes(all) || squash(name) === all)) return 0;
  const h = hay.toLowerCase(), byWord = words.every(w => within(h, w) || (squash(w) && sl.parts.some(p => p.startsWith(squash(w)))));
  if (byWord && [name, brand || ''].some(x => x.toLowerCase().startsWith(words[0]))) return 1;
  if (all.length > 1 && sl.whole.some(p => p.startsWith(all))) return 2;
  return byWord ? 3 : -1;
}
const orderRank = (e, q) => rank(q, `${e.n} ${e.b || ''} ${e.a || ''} ${e.c} ${e.kind === 'drip' ? 'drip infusion gtt' : ''}`, e.n, e.b, slangOf.get(e.n));
const best = (list, f) => list.map(x => [x, f(x)]).filter(x => x[1] >= 0).sort((a, b) => a[1] - b[1]).map(x => x[0]);
const findOrders = (q, c) => best(LIB.filter(e => !c || e.c === c), e => orderRank(e, q));
function findSets(q) {
  return SETS.map((s, i) => { const r = rank(q, `${s[0]} ${s[1].map(g => g[0]).join(' ')}`, s[0], '', setSlang.get(s[0]));
    const inside = r >= 0 ? [] : [...new Set(s[1].flatMap(g => g[1].map(x => [].concat(x)[0])))].map(n => [n, orderRank(LIB.find(e => e.n === n), q)]).filter(x => x[1] >= 0).sort((a, b) => a[1] - b[1]);
    return { s, i, r: r >= 0 ? r : inside.length ? 4 + inside[0][1] : -1, inside: inside.map(x => x[0]) }; }).filter(x => x.r >= 0);
}
