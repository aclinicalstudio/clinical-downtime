// Bedside Lab Results Flowsheet (numeric + 1-tap categorical entry, QR sync, printable flowsheet)
// and Live Per-Patient QR Sync across phone, laptop, and Offline Nursing Station.
// Reference aid only — never an official lab report or EHR record.

const LAB_PANELS = [
  { id:'bmp', name:'BMP / Chem', short:'BMP', kind:'num', items:[
    { k:'na', lbl:'Na', u:'mEq/L', lo:136, hi:145, cLo:120, cHi:160 },
    { k:'k', lbl:'K', u:'mEq/L', lo:3.5, hi:5.1, cLo:2.8, cHi:6.0 },
    { k:'cl', lbl:'Cl', u:'mEq/L', lo:98, hi:107 },
    { k:'hco3', lbl:'HCO3', u:'mEq/L', lo:22, hi:29, cLo:12, cHi:40 },
    { k:'bun', lbl:'BUN', u:'mg/dL', lo:7, hi:20 },
    { k:'cr', lbl:'Cr', u:'mg/dL', lo:0.6, hi:1.3 },
    { k:'glu', lbl:'Glucose', u:'mg/dL', lo:70, hi:140, cLo:55, cHi:400 },
    { k:'ca', lbl:'Ca', u:'mg/dL', lo:8.5, hi:10.5, cLo:6.5, cHi:13.0 },
    { k:'ica', lbl:'iCa', u:'mmol/L', lo:1.12, hi:1.32, cLo:0.85, cHi:1.60 },
    { k:'mg', lbl:'Mg', u:'mg/dL', lo:1.7, hi:2.4, cLo:1.0, cHi:4.5 },
    { k:'phos', lbl:'Phos', u:'mg/dL', lo:2.5, hi:4.5, cLo:1.0 }
  ]},
  { id:'cbc', name:'CBC', short:'CBC', kind:'num', items:[
    { k:'wbc', lbl:'WBC', u:'K/uL', lo:4.0, hi:11.0, cLo:1.5, cHi:30.0 },
    { k:'hgb', lbl:'Hgb', u:'g/dL', lo:12.0, hi:16.0, cLo:7.0 },
    { k:'hct', lbl:'Hct', u:'%', lo:36, hi:48, cLo:21 },
    { k:'plt', lbl:'Plt', u:'K/uL', lo:150, hi:400, cLo:50 }
  ]},
  { id:'coags', name:'Coags', short:'Coags', kind:'num', items:[
    { k:'inr', lbl:'INR', u:'', lo:0.8, hi:1.2, cHi:5.0 },
    { k:'pt', lbl:'PT', u:'sec', lo:11, hi:14 },
    { k:'aptt', lbl:'aPTT', u:'sec', lo:25, hi:36, cHi:100 },
    { k:'fib', lbl:'Fibrinogen', u:'mg/dL', lo:200, hi:400, cLo:100 },
    { k:'antixa', lbl:'Anti-Xa', u:'U/mL' }
  ]},
  { id:'lfts', name:'LFTs / Hepatic', short:'LFTs', kind:'num', items:[
    { k:'ast', lbl:'AST', u:'U/L', lo:10, hi:40 },
    { k:'alt', lbl:'ALT', u:'U/L', lo:7, hi:56 },
    { k:'alp', lbl:'Alk Phos', u:'U/L', lo:40, hi:130 },
    { k:'tbili', lbl:'T. Bili', u:'mg/dL', lo:0.1, hi:1.2 },
    { k:'alb', lbl:'Albumin', u:'g/dL', lo:3.5, hi:5.0 },
    { k:'lip', lbl:'Lipase', u:'U/L', lo:10, hi:60 }
  ]},
  { id:'abg', name:'ABG / VBG & Lactate', short:'ABG/Lact', kind:'num', items:[
    { k:'lact', lbl:'Lactate', u:'mmol/L', lo:0.5, hi:2.0, cHi:4.0 },
    { k:'ph', lbl:'pH', u:'', lo:7.35, hi:7.45, cLo:7.20, cHi:7.60 },
    { k:'pco2', lbl:'pCO2', u:'mmHg', lo:35, hi:45, cLo:20, cHi:70 },
    { k:'po2', lbl:'pO2', u:'mmHg', lo:80, hi:100, cLo:55 },
    { k:'abghco3', lbl:'ABG HCO3', u:'mEq/L', lo:22, hi:26 },
    { k:'be', lbl:'Base Excess', u:'mEq/L', lo:-2, hi:2 },
    { k:'sao2', lbl:'SaO2 / SvO2', u:'%' }
  ]},
  { id:'cardiac', name:'Cardiac & Sepsis', short:'Cardiac', kind:'num', items:[
    { k:'trop', lbl:'Troponin', u:'ng/L' },
    { k:'bnp', lbl:'BNP', u:'pg/mL' },
    { k:'pct', lbl:'Procalcitonin', u:'ng/mL', lo:0, hi:0.5 },
    { k:'crp', lbl:'CRP', u:'mg/L', lo:0, hi:10 },
    { k:'ck', lbl:'CK', u:'U/L' }
  ]},
  { id:'cat', name:'Micro & Categoricals', short:'Categoricals', kind:'cat', items:[
    { k:'bldcx', lbl:'Blood Cultures', opts:['Pending','No growth','GPC','GNR','Yeast','MRSA','MSSA','E. coli','Pseudomonas','Contaminant'] },
    { k:'resp', lbl:'Resp Viral / COVID', opts:['Pending','Neg','COVID+','Flu A+','Flu B+','RSV+','Rhino/Entero+'] },
    { k:'ua', lbl:'Urinalysis', opts:['Pending','Neg','LE+','Nitrite+','LE+ / Nit+','Blood+','Pyuria','Contaminated'] },
    { k:'ucx', lbl:'Urine Culture', opts:['Pending','No growth','GNR','GPC','Yeast','Mixed flora'] },
    { k:'spucx', lbl:'Sputum / BAL Cx', opts:['Pending','No growth','GPC','GNR','MRSA','Pseudomonas','Normal flora'] },
    { k:'cdiff', lbl:'C. diff', opts:['Pending','Neg','Toxin+','GDH+ / Toxin-','PCR+'] },
    { k:'utox', lbl:'Urine Tox', opts:['Pending','Neg','Opioids+','Cocaine+','Benzo+','Amphet+','THC+','Fentanyl+','Poly+'] },
    { k:'type', lbl:'Blood Type & Scr', opts:['Pending','O+','O-','A+','A-','B+','B-','AB+','AB-','Ab Scr+'] },
    { k:'preg', lbl:'Pregnancy (hCG)', opts:['Pending','Negative','Positive'] }
  ]}
];
const LAB_BY_KEY = new Map();
LAB_PANELS.forEach(p => p.items.forEach(it => LAB_BY_KEY.set(it.k, { ...it, panel:p.id, panelName:p.name, kind:p.kind })));
const LAB_CAT_ABN = /\+$|^(positive|gpc|gnr|yeast|mrsa|mssa|e\. coli|pseudomonas|pyuria|contaminated|contaminant|poly\+)$/i;

function labAutoFlag(def, valStr) {
  const s = String(valStr || '').trim();
  if (!s) return '';
  if (def && def.k === 'type') return /^ab scr\+$/i.test(s) ? 'H' : '';
  if (!def || def.kind === 'cat') return LAB_CAT_ABN.test(s) ? 'H' : '';
  const m = /^([<>]=?)?\s*(-?\d+(?:\.\d+)?)$/.exec(s);
  if (!m) return '';
  const op = m[1] || '', n = Number(m[2]);
  if (!Number.isFinite(n)) return '';
  if (def.cLo !== undefined && (n < def.cLo || (op === '<' && n <= def.cLo))) return 'C';
  if (def.cHi !== undefined && (n > def.cHi || (op === '>' && n >= def.cHi))) return 'C';
  if (def.lo !== undefined && (n < def.lo || (op === '<' && n <= def.lo))) return 'L';
  if (def.hi !== undefined && (n > def.hi || (op === '>' && n >= def.hi))) return 'H';
  return '';
}
const labRefText = def => !def || def.kind === 'cat' ? '' : (def.lo !== undefined && def.hi !== undefined ? `${def.lo}-${def.hi}` : def.lo !== undefined ? `>=${def.lo}` : def.hi !== undefined ? `<=${def.hi}` : '');
const labFloorMin = ms => Math.floor(ms / 60e3) * 60e3;

function labFmtLocalInput(ms) {
  const d = new Date(ms);
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function labParseLocalInput(str) {
  if (!str) return labFloorMin(clock());
  const ms = Date.parse(str);
  return Number.isFinite(ms) ? labFloorMin(ms) : labFloorMin(clock());
}
function labColHeader(ms) {
  const d = new Date(ms);
  const mo = d.toLocaleDateString('en-US', { month:'short', day:'numeric' });
  const hm = d.toLocaleTimeString('en-US', { hour:'2-digit', minute:'2-digit', hourCycle:'h23' });
  return { mo, hm, full: `${mo} ${hm}` };
}

/* ---- Storage & conflict-free QR merge ---- */
function labsOf(ep, includeDeleted = false) {
  if (!ep) return [];
  try {
    const raw = JSON.parse(localStorage.getItem(LABS + ep) || 'null');
    const arr = raw && Array.isArray(raw.entries) ? raw.entries : [];
    const list = includeDeleted ? arr.slice() : arr.filter(e => e && !e.del);
    return list.sort((a, b) => (a.colT - b.colT) || (a.t - b.t));
  } catch { return []; }
}
function saveLabs(ep, entries) {
  if (!ep || wiped() || (typeof vaultBlocked === 'function' && vaultBlocked())) { storeOK = false; return false; }
  const isStn = !!document.querySelector('meta[name="icu-station"]');
  if (isStn && typeof sget === 'function' && !sget('ok')) return false;
  try {
    const row = { ep, entries, ...(!SYNC && !isStn ? { localOnly:true } : {}) };
    localStorage.setItem(LABS + ep, JSON.stringify(row));
    if (typeof markVaultDirty === 'function') markVaultDirty();
    return true;
  } catch { storeOK = false; return false; }
}
function allLabs(activeOnly = false, includeDeleted = true) {
  const activeEps = activeOnly ? new Set(beds().map(b => b.ep)) : null;
  const out = [];
  try {
    Object.keys(localStorage).filter(k => k.startsWith(LABS)).forEach(k => {
      const x = JSON.parse(localStorage.getItem(k) || 'null');
      if (x && Array.isArray(x.entries) && (!activeEps || activeEps.has(x.ep))) {
        x.entries.forEach(e => { if (e && (includeDeleted || !e.del)) out.push(e); });
      }
    });
  } catch {}
  return out.sort((a, b) => (a.colT - b.colT) || (a.t - b.t));
}
function cleanLabEntry(e) {
  if (!e || typeof e !== 'object') return null;
  const s = (v, n) => typeof v === 'string' ? stripXmlCtrl(v).trim().slice(0, n) : '';
  if (!/^[a-z0-9_-]{6,32}$/i.test(e.entryId) || !/^[a-z0-9_-]{6,32}$/i.test(e.ep)) return null;
  const rawK = s(e.k, 30);
  const builtIn = LAB_BY_KEY.get(rawK);
  if (!builtIn && !/^c:[a-z0-9_-]{1,24}$/.test(rawK)) return null;
  const del = e.del ? 1 : 0;
  const v = s(e.v, 40);
  if (!del && !v) return null;
  const lbl = builtIn ? builtIn.lbl : s(e.lbl, 28);
  if (!lbl) return null;
  const u = builtIn ? (builtIn.u || '') : s(e.u, 12);
  const kind = builtIn ? builtIn.kind : (e.kind === 'cat' ? 'cat' : 'num');
  const flag = ['L','H','C'].includes(e.flag) ? e.flag : '';
  const note = s(e.note, 80);
  const bed = s(e.bed, 10);
  const now = clock();
  const t = Number.isFinite(e.t) && e.t > 0 && e.t <= TS_MAX ? e.t : now;
  const colT = Number.isFinite(e.colT) && e.colT > 0 && e.colT <= TS_MAX ? labFloorMin(e.colT) : labFloorMin(t);
  const upd = Number.isFinite(e.upd) && e.upd > 0 && e.upd <= TS_MAX ? e.upd : t;
  const vc = cleanVc(e.vc);
  const by = /^[A-Z]{2,4}$/.test(e.by || '') ? e.by : '';
  const role = e.role === 'RN' ? 'RN' : 'MD/APP';
  const probe = { bed, wt:'', ht:'', all:'', renal:'', orders:[{ n:'', v:{ a:lbl, b:v, c:note, d:u } }], notes:{} };
  if (typeof idHits === 'function' && idHits(probe).length) return null;
  return { entryId:e.entryId, ep:e.ep, bed, colT, k:rawK, lbl, u, kind, v, flag, note, t, upd, ...(vc ? { vc } : {}), by, role, ...(del ? { del:1 } : {}) };
}
function mergeLabEntries(incomingEntries, opts) {
  let added = 0, updated = 0, failed = 0, held = 0;
  const epMap = (opts && opts.epMap) || null, skipEps = (opts && opts.skipEps) || null, bedMap = (opts && opts.bedMap) || null;
  const byEp = new Map();
  const sameLabVal = (a, b) => !!a.del === !!b.del && a.v === b.v && (a.flag || '') === (b.flag || '') && (a.note || '') === (b.note || '') && a.colT === b.colT;
  for (const raw of (incomingEntries || [])) {
    if (!raw || !raw.ep || !raw.entryId) continue;
    if (skipEps && skipEps.has(raw.ep)) { held++; continue; }
    const targetEp = (epMap && epMap.get(raw.ep)) || raw.ep;
    const targetBed = (bedMap && bedMap.get(raw.ep)) || raw.bed;
    const e = targetEp !== raw.ep ? { ...raw, ep:targetEp, bed:targetBed } : raw;
    if (!byEp.has(e.ep)) byEp.set(e.ep, { map: new Map(labsOf(e.ep, true).map(x => [x.entryId, x])), deltaAdd:0, deltaUpd:0 });
    const rec = byEp.get(e.ep);
    const cur = rec.map.get(e.entryId);
    if (!cur) {
      // Avoid ping-pong duplicate when a conflict copy comes back to the device that already holds the same live value under the original entryId
      if (e.entryId.startsWith('cf') && !e.del && [...rec.map.values()].some(x => !x.del && x.k === e.k && sameLabVal(x, e))) continue;
      rec.map.set(e.entryId, e);
      if (!e.del) rec.deltaAdd++;
      else rec.deltaUpd++;
    } else {
      const rel = hasVc(e.vc) && hasVc(cur.vc) ? cmpVc(e.vc, cur.vc) : '';
      if (rel) {
        if (rel === 'after') {
          rec.map.set(e.entryId, e);
          rec.deltaUpd++;
        } else if (rel === 'concurrent' || (rel === 'eq' && !sameLabVal(cur, e))) {
          if (sameLabVal(cur, e)) {
            const mv = mergeVc(cur.vc, e.vc);
            if (cmpVc(mv, cur.vc) !== 'eq') { rec.map.set(e.entryId, { ...cur, vc: mv }); rec.deltaUpd++; }
          } else if (cur.del && !e.del) {
            const mv = mergeVc(cur.vc, e.vc);
            // If an identical live value already exists in this slot (e.g. resolved conflict copy), keep tombstone deleted and absorb causal vector instead of creating a duplicate live value
            if ([...rec.map.values()].some(x => !x.del && x.k === e.k && sameLabVal(x, e))) {
              if (cmpVc(mv, cur.vc) !== 'eq') { rec.map.set(e.entryId, { ...cur, vc: mv }); rec.deltaUpd++; }
            } else {
              rec.map.set(e.entryId, { ...e, vc: mv });
              rec.deltaUpd++;
            }
          } else if (!cur.del && e.del) {
            const mv = mergeVc(cur.vc, e.vc);
            if (cmpVc(mv, cur.vc) !== 'eq') { rec.map.set(e.entryId, { ...cur, vc: mv }); rec.deltaUpd++; }
          } else {
            // Stable author-origin conflict slot so repeated edits from the same peer update one conflict entry instead of proliferating copies
            const cfOrig = Object.keys(e.vc).filter(k => e.vc[k] > ((cur.vc && Object.hasOwn(cur.vc, k)) ? cur.vc[k] : 0)).sort().join(',') || e.by || 'r';
            const cfId = 'cf' + crc32(e.entryId + '|' + cfOrig);
            const prevCf = rec.map.get(cfId);
            if (!prevCf) {
              if (![...rec.map.values()].some(x => !x.del && x.k === e.k && sameLabVal(x, e))) {
                rec.map.set(cfId, { ...e, entryId: cfId });
                rec.deltaAdd++;
              }
            } else if (hasVc(prevCf.vc) && cmpVc(e.vc, prevCf.vc) === 'after') {
              rec.map.set(cfId, { ...e, entryId: cfId });
              rec.deltaUpd++;
            }
          }
        }
      } else {
        const curUpd = cur.upd || cur.t || 0, inUpd = e.upd || e.t || 0;
        if (inUpd > curUpd || (inUpd === curUpd && e.del && !cur.del)) {
          rec.map.set(e.entryId, e);
          rec.deltaUpd++;
        }
      }
    }
  }
  byEp.forEach((rec, ep) => {
    if (!rec.deltaAdd && !rec.deltaUpd) return;
    const merged = [...rec.map.values()].sort((a, b) => (a.colT - b.colT) || (a.t - b.t));
    if (saveLabs(ep, merged)) { added += rec.deltaAdd; updated += rec.deltaUpd; }
    else failed += rec.deltaAdd + rec.deltaUpd;
  });
  return { added, updated, failed, held };
}

function labEnsureBed(ep, bed) {
  if (typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.demo) return 'Educational Demo uses fixed fictional lab results only.';
  if (bedQuestion()) return bedQuestion();
  if (bedProblem(bed)) return 'Choose or enter a bed number first.';
  if (!bedRec(bed) || bedRec(bed).ep !== ep) {
    if (idHits({ bed, wt:S.wt, ht:S.ht, all:S.all, renal:S.renal, orders:[], notes:{} }).length) return 'Remove the patient identifier from the patient details panel before saving.';
    if (!rememberBed(S, true) || !bedRec(bed) || bedRec(bed).ep !== ep) return 'Could not save the bed record (storage full or locked).';
  }
  return '';
}

function addLabBatch(ep, bed, colT, items) {
  const err0 = labEnsureBed(ep, bed);
  if (err0) return { err: err0 };
  if (!items || !items.length) return { err: 'Enter at least one lab result before saving.' };
  const now = clock(), col = labFloorMin(colT || now), who = me() || (currentRole() === 'RN' ? 'RN' : 'MD'), role = currentRole();
  const next = labsOf(ep, true);
  const addedList = [];
  for (const it of items) {
    const built = LAB_BY_KEY.get(it.k);
    const lbl = built ? built.lbl : stripXmlCtrl(it.lbl || '').trim().slice(0, 28);
    const u = built ? (built.u || '') : stripXmlCtrl(it.u || '').trim().slice(0, 12);
    const kind = built ? built.kind : (it.kind === 'cat' ? 'cat' : 'num');
    const v = stripXmlCtrl(it.v || '').trim().slice(0, 40);
    const note = stripXmlCtrl(it.note || '').trim().slice(0, 80);
    if (!v || !lbl) continue;
    if (kind === 'num' && !/^[<>]=?\s*-?\d+(?:\.\d+)?$|^-?\d+(?:\.\d+)?(\s*[-/]\s*\d+(?:\.\d+)?)?$/.test(v) && v.length > 20) {
      return { err: `${lbl}: enter a numeric value (or short lab result).` };
    }
    const probe = { bed:bed || '', wt:'', ht:'', all:'', renal:'', orders:[{ n:'', v:{ a:lbl, b:v, c:note, d:u } }], notes:{} };
    const hits = idHits(probe);
    if (hits.length) return { err: `REMOVE THE PATIENT IDENTIFIER in ${lbl}: looks like ${hits.join(' and ')}.` };
    const slug = lbl.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 16);
    const kHash = crc32(lbl.toLowerCase() + '|' + u.toLowerCase()).slice(0, 5);
    const k = built ? built.k : (/^c:[a-z0-9_-]{1,24}$/.test(it.k || '') ? it.k : ('c:' + ((slug || 'lab') + '_' + kHash).slice(0, 24)));
    const flag = ['L','H','C'].includes(it.flag) ? it.flag : labAutoFlag(built || { kind }, v);
    const rec = { entryId: newId(), ep, bed: bed || '', colT: col, k, lbl, u, kind, v, flag, note, t: now, upd: now, vc: bumpVc(null), by: /^[A-Z]{2,4}$/.test(who) ? who : '', role };
    next.push(rec);
    addedList.push(rec);
  }
  if (!addedList.length) return { err: 'Enter at least one lab result before saving.' };
  if (!saveLabs(ep, next)) return { err: 'This browser could not save lab results (storage full or locked).' };
  if (typeof log === 'function' && document.querySelector('meta[name="icu-station"]')) {
    log(`Entered ${plural(addedList.length, 'lab result')}: ${addedList.map(x => `${x.lbl}=${x.v}`).slice(0, 6).join(', ')}`, bed);
  }
  return { ok: true, count: addedList.length };
}

function updateLabEntry(ep, bed, entryId, patch) {
  const err0 = labEnsureBed(ep, bed);
  if (err0) return { err: err0 };
  const all = labsOf(ep, true);
  const idx = all.findIndex(x => x.entryId === entryId);
  if (idx < 0) return { err: 'Lab entry not found.' };
  const old = all[idx], now = clock();
  if (patch.del) {
    all[idx] = { ...old, del: 1, upd: Math.max(now, (old.upd || old.t || 0) + 1), vc: bumpVc(old.vc) };
    if (!saveLabs(ep, all)) return { err: 'Could not save deletion (storage full or locked).' };
    if (typeof log === 'function' && document.querySelector('meta[name="icu-station"]')) log(`Removed lab ${old.lbl}=${old.v}`, bed);
    return { ok: true };
  }
  const v = stripXmlCtrl(patch.v ?? old.v).trim().slice(0, 40);
  const note = stripXmlCtrl(patch.note ?? old.note).trim().slice(0, 80);
  if (!v) return { err: 'Enter a result value, or press Remove entry.' };
  const probe = { bed:bed || '', wt:'', ht:'', all:'', renal:'', orders:[{ n:'', v:{ a:old.lbl, b:v, c:note } }], notes:{} };
  const hits = idHits(probe);
  if (hits.length) return { err: `REMOVE THE PATIENT IDENTIFIER: looks like ${hits.join(' and ')}.` };
  const flag = ['','L','H','C'].includes(patch.flag) ? patch.flag : old.flag;
  const colT = Number.isFinite(patch.colT) ? labFloorMin(patch.colT) : old.colT;
  const who = me() || old.by || '';
  all[idx] = { ...old, v, note, flag, colT, upd: Math.max(now, (old.upd || old.t || 0) + 1), vc: bumpVc(old.vc), by: /^[A-Z]{2,4}$/.test(who) ? who : old.by, role: currentRole() };
  if (!saveLabs(ep, all)) return { err: 'Could not save lab change (storage full or locked).' };
  if (typeof log === 'function' && document.querySelector('meta[name="icu-station"]')) log(`Updated lab ${old.lbl}=${v}${flag ? ` (${flag})` : ''}`, bed);
  return { ok: true };
}

/* ---- Flowsheet UI state ---- */
let labState = { ep:'', panel:'bmp', filter:'entered', newestFirst:true, entryOpen:null, timeStr:'', vals:{}, crits:{}, cust:{ lbl:'', u:'', kind:'num', v:'', flag:'', note:'' } };
function labResetDraft(ep, keepTime = false) {
  if (labState.ep !== (ep || '')) labState.entryOpen = null;
  labState.ep = ep || '';
  labState.vals = {};
  labState.crits = {};
  labState.cust = { lbl:'', u:'', kind:'num', v:'', flag:'', note:'' };
  if (!keepTime || !labState.timeStr) labState.timeStr = labFmtLocalInput(labFloorMin(clock()));
}
function labDraftCount() {
  let n = Object.values(labState.vals).filter(v => String(v || '').trim()).length;
  if (labState.cust.lbl.trim() && labState.cust.v.trim()) n++;
  return n;
}
function confirmLeaveLabs(nextKey) {
  const n = labDraftCount();
  if (!n || !labState.ep) return true;
  if (nextKey && S && nextKey === bedKey(S.bed)) return true;
  if (!confirm(`You have ${plural(n, 'unsaved lab entry')} on screen. Leave without saving?`)) return false;
  labResetDraft('', false);
  return true;
}
const labFlagRank = f => f === 'C' ? 3 : (f === 'H' || f === 'L') ? 2 : 1;
function labRowsFor(entries, filter) {
  // Returns ordered row descriptors { k, lbl, u, kind, panel, def }
  const seenKeys = new Set(entries.map(e => e.k));
  const rows = [];
  LAB_PANELS.forEach(p => {
    if (filter !== 'entered' && filter !== 'all' && filter !== p.id) return;
    p.items.forEach(it => {
      if (filter === 'entered' && !seenKeys.has(it.k)) return;
      rows.push({ k:it.k, lbl:it.lbl, u:it.u || '', kind:p.kind, panel:p.id, def:LAB_BY_KEY.get(it.k) });
    });
  });
  // Append any custom labs present in entries
  if (filter === 'entered' || filter === 'all' || filter === 'custom') {
    const custSeen = new Map();
    entries.forEach(e => { if (!LAB_BY_KEY.has(e.k) && !custSeen.has(e.k)) custSeen.set(e.k, { k:e.k, lbl:e.lbl, u:e.u || '', kind:e.kind, panel:'custom', def:null }); });
    custSeen.forEach(r => rows.push(r));
  }
  return rows;
}
function labMatrix(entries, newestFirst = true) {
  const colsSet = new Set(entries.map(e => e.colT));
  const cols = [...colsSet].sort((a, b) => newestFirst ? b - a : a - b);
  const cells = new Map(); // `${k}|${colT}` -> { e: highest-severity/newest entry, all: [...entries], n }
  for (const e of entries) {
    const ck = e.k + '|' + e.colT;
    const prev = cells.get(ck);
    if (!prev) {
      cells.set(ck, { e, all: [e], n: 1 });
    } else {
      prev.all.push(e);
      prev.n++;
      const rNew = labFlagRank(e.flag), rOld = labFlagRank(prev.e.flag);
      if (rNew > rOld || (rNew === rOld && (e.upd || e.t) >= (prev.e.upd || prev.e.t))) prev.e = e;
    }
  }
  return { cols, cells };
}

function renderLabEntryFields() {
  const isDemo = typeof PACK_CONFIG !== 'undefined' && !!PACK_CONFIG.demo;
  const dis = isDemo ? 'disabled' : '';
  if (labState.panel === 'custom') {
    const c = labState.cust;
    return `<div class="labcust">
      <div><label for="lc_lbl">Lab name</label><input id="lc_lbl" data-lc="lbl" maxlength="28" value="${esc(c.lbl)}" placeholder="e.g. Ammonia, Cortisol, LDH" autocomplete="off" ${dis}></div>
      <div><label for="lc_u">Unit (optional)</label><input id="lc_u" data-lc="u" maxlength="12" value="${esc(c.u)}" placeholder="e.g. umol/L" autocomplete="off" ${dis}></div>
      <div><label for="lc_v">Result value</label><input id="lc_v" data-lc="v" inputmode="${c.kind === 'num' ? 'decimal' : 'text'}" maxlength="40" value="${esc(c.v)}" placeholder="Value" autocomplete="off" autocorrect="off" spellcheck="false" ${dis}></div>
      <div><label for="lc_kind">Type</label><select id="lc_kind" data-lc="kind" ${dis}><option value="num" ${c.kind === 'num' ? 'selected' : ''}>Numeric</option><option value="cat" ${c.kind === 'cat' ? 'selected' : ''}>Categorical</option></select></div>
      <div><label for="lc_flag">Flag</label><select id="lc_flag" data-lc="flag" ${dis}><option value="" ${!c.flag ? 'selected' : ''}>None</option><option value="L" ${c.flag === 'L' ? 'selected' : ''}>Low (L)</option><option value="H" ${c.flag === 'H' ? 'selected' : ''}>High / Abnormal (H)</option><option value="C" ${c.flag === 'C' ? 'selected' : ''}>Critical (CRIT)</option></select></div>
      <div><label for="lc_note">Note (optional)</label><input id="lc_note" data-lc="note" maxlength="80" value="${esc(c.note)}" placeholder="e.g. hemolyzed, post-KCl" autocomplete="off" ${dis}></div>
    </div>`;
  }
  const p = LAB_PANELS.find(x => x.id === labState.panel) || LAB_PANELS[0];
  if (p.kind === 'cat') {
    return `<div class="labcatlist">${p.items.map(it => {
      const val = labState.vals[it.k] || '', isCrit = !!labState.crits[it.k];
      return `<div class="labcatrow">
        <div class="labcathead"><label for="labin_${esc(it.k)}"><b>${esc(it.lbl)}</b></label><button type="button" class="labcritbtn" data-labcrit="${esc(it.k)}" aria-pressed="${isCrit}" aria-label="Mark ${esc(it.lbl)} critical" title="Mark Critical" ${dis}>!</button></div>
        <div class="chips labchips">${it.opts.map(opt => `<button type="button" data-labchip="${esc(it.k)}|${esc(opt)}" aria-pressed="${val === opt}" ${dis}>${esc(opt)}</button>`).join('')}<input type="text" id="labin_${esc(it.k)}" class="labcatin" data-labk="${esc(it.k)}" maxlength="40" value="${esc(it.opts.includes(val) ? '' : val)}" placeholder="Other..." autocomplete="off" autocorrect="off" spellcheck="false" ${dis}></div>
      </div>`;
    }).join('')}</div>`;
  }
  return `<div class="labgrid">${p.items.map((it, idx) => {
    const val = labState.vals[it.k] || '', isCrit = !!labState.crits[it.k];
    const autoF = isCrit ? 'C' : labAutoFlag(LAB_BY_KEY.get(it.k), val);
    const ref = labRefText(it);
    const badge = autoF ? `<span class="labflg f-${autoF.toLowerCase()}">${autoF === 'C' ? 'CRIT' : autoF}</span>` : '';
    return `<div class="labfld">
      <label for="labin_${esc(it.k)}"><b>${esc(it.lbl)}</b>${it.u ? ` <span class="small">${esc(it.u)}</span>` : ''}${ref ? ` <span class="labref">${esc(ref)}</span>` : ''}</label>
      <div class="labinw">
        <input type="text" id="labin_${esc(it.k)}" data-labk="${esc(it.k)}" inputmode="decimal" enterkeyhint="${idx === p.items.length - 1 ? 'done' : 'next'}" maxlength="16" value="${esc(val)}" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" ${dis}>
        <span class="labflgw" data-labflgw="${esc(it.k)}">${badge}</span>
        <button type="button" class="labcritbtn" data-labcrit="${esc(it.k)}" aria-pressed="${isCrit}" aria-label="Mark ${esc(it.lbl)} critical" title="Mark Critical" ${dis}>!</button>
      </div>
    </div>`;
  }).join('')}</div>`;
}

function renderLabsTab(m) {
  if (bedProblem(S.bed)) { m.innerHTML = `<h2 id="nobed">${newBedText()}</h2><p>Choose or enter a bed first to view or enter lab results.</p>`; return; }
  if (labState.ep !== S.ep) labResetDraft(S.ep, false);
  if (!labState.timeStr) labState.timeStr = labFmtLocalInput(labFloorMin(clock()));
  const entries = labsOf(S.ep, false), sc = stayCodeOf(S.ep), bq = bedQuestion();
  const isDemo = typeof PACK_CONFIG !== 'undefined' && !!PACK_CONFIG.demo;
  const openEntry = labState.entryOpen === null ? (entries.length === 0 && !isDemo) : labState.entryOpen;
  const draftN = labDraftCount();
  const hasCustom = entries.some(e => !LAB_BY_KEY.has(e.k));
  const filter = (!entries.length && labState.filter === 'entered') ? 'all' : (labState.filter === 'custom' && !hasCustom ? 'entered' : labState.filter);
  const { cols, cells } = labMatrix(entries, labState.newestFirst);
  const rows = labRowsFor(entries, filter);

  const tableHtml = !cols.length
    ? `<p class="small">No lab results entered for Bed ${esc(S.bed)} yet. Enter values above or tap <b>Receive QR</b> (top right) to import from another device.</p>`
    : `<div tabindex="0" role="region" aria-labelledby="labcap" class="labwrap">
        <table class="labtbl">
          <caption id="labcap" class="visually-hidden">Lab results flowsheet for Bed ${esc(S.bed)}</caption>
          <thead><tr>
            <th scope="col" class="labcorner">Lab</th>
            ${cols.map(ct => { const h = labColHeader(ct); return `<th scope="col"><button type="button" class="labcolbtn" data-labcol="${ct}" title="Add more labs to ${esc(h.full)}" ${bq || isDemo ? 'disabled' : ''}><b>${esc(h.hm)}</b><span>${esc(h.mo)}</span></button></th>`; }).join('')}
          </tr></thead>
          <tbody>
            ${rows.length ? rows.map(r => {
              const ref = labRefText(r.def);
              return `<tr><th scope="row"><b>${esc(r.lbl)}</b>${r.u ? ` <span class="labu">${esc(r.u)}</span>` : ''}${ref ? `<span class="labref">${esc(ref)}</span>` : ''}</th>${cols.map(ct => {
                const hit = cells.get(r.k + '|' + ct);
                if (!hit) return `<td><button type="button" class="labcell empty" data-labadd="${esc(r.k)}|${ct}" aria-label="Add ${esc(r.lbl)} at ${esc(labColHeader(ct).full)}" ${bq || isDemo ? 'disabled' : ''}>—</button></td>`;
                const e = hit.e, flg = e.flag || '', cls = flg === 'C' ? 'f-c' : flg === 'H' ? 'f-h' : flg === 'L' ? 'f-l' : '';
                const badge = flg ? `<span class="labflg ${cls}">${flg === 'C' ? 'CRIT' : flg}</span>` : '';
                const more = hit.n > 1 ? `<span class="labstack" title="${hit.n} entries at this time: ${esc(hit.all.map(x => x.v + (x.flag ? ' [' + x.flag + ']' : '')).join(' / '))}">+${hit.n - 1}</span>` : '';
                return `<td><button type="button" class="labcell ${cls}" data-labedit="${esc(e.entryId)}" title="${esc([hit.n > 1 ? hit.all.map(x => `${x.v}${x.flag ? ' [' + (x.flag === 'C' ? 'CRIT' : x.flag) + ']' : ''}`).join(' | ') : e.v, e.u, e.note, e.by && `by ${e.by} (${e.role})`].filter(Boolean).join(' · '))}"><span class="labv">${esc(e.v)}</span>${badge}${more}${e.note ? '<span class="labndot" aria-label="Has note">•</span>' : ''}</button></td>`;
              }).join('')}</tr>`;
            }).join('') : '<tr><td colspan="99" class="small">No results in this panel filter yet.</td></tr>'}
          </tbody>
        </table>
      </div>`;

  m.innerHTML = `<div class="top"><h2>Bed ${esc(S.bed)}: Lab Results <span class="small">Stay ${esc(sc)}</span></h2>
      <div class="bar tools" style="margin:0">
        <button type="button" class="${openEntry ? '' : 'go'}" id="labtoggle" aria-expanded="${openEntry}" ${bq || isDemo ? 'disabled' : ''}>${openEntry ? 'Hide entry' : '+ Enter labs'}</button>
        <button type="button" id="labqr" ${!bq ? '' : 'disabled'}>QR Sync Bed</button>
        <button type="button" id="labprint" ${entries.length && !bq ? '' : 'disabled'}>Print flowsheet</button>
      </div>
    </div>
    <p class="small">Downtime reference flowsheet — <b>not an official lab report</b>. Anyone (MD/APP or RN) can enter results and QR-sync across devices. Never enter patient name, MRN, or DOB.</p>
    ${bq ? `<p class="warn"><b>Resolve the yellow box first:</b> ${esc(bq)}. Lab entry, printing, and QR sync wait until the patient in this bed is confirmed.</p>` : ''}
    ${openEntry && !bq ? `<form id="labform" class="panel labentry" aria-labelledby="labformh" novalidate>
      <div class="labentry-top">
        <h3 id="labformh" style="margin:0">Quick Lab Entry</h3>
        <div class="labtimebar">
          <label for="labtime">Result / draw time</label>
          <input type="datetime-local" id="labtime" value="${esc(labState.timeStr)}" ${isDemo ? 'disabled' : ''}>
          <div class="chips" style="margin:0">
            <button type="button" data-labt="now" ${isDemo ? 'disabled' : ''}>Now</button>
            <button type="button" data-labt="-15" ${isDemo ? 'disabled' : ''}>-15m</button>
            <button type="button" data-labt="-30" ${isDemo ? 'disabled' : ''}>-30m</button>
            <button type="button" data-labt="-60" ${isDemo ? 'disabled' : ''}>-1h</button>
            <button type="button" data-labt="04:00" ${isDemo ? 'disabled' : ''}>04:00</button>
            <button type="button" data-labt="06:00" ${isDemo ? 'disabled' : ''}>06:00</button>
          </div>
        </div>
      </div>
      <div class="chips labpanels" role="group" aria-label="Lab entry panels">
        ${LAB_PANELS.map(p => {
          const cnt = p.items.filter(it => String(labState.vals[it.k] || '').trim()).length;
          return `<button type="button" data-labp="${p.id}" aria-pressed="${labState.panel === p.id}">${esc(p.short)}${cnt ? ` (${cnt})` : ''}</button>`;
        }).join('')}
        <button type="button" data-labp="custom" aria-pressed="${labState.panel === 'custom'}">+ Custom${labState.cust.lbl.trim() && labState.cust.v.trim() ? ' (1)' : ''}</button>
      </div>
      ${renderLabEntryFields()}
      <p id="laberr" class="err" role="alert"></p>
      <div class="bar" style="margin-bottom:0">
        <button type="submit" class="go" id="labsave" ${isDemo ? 'disabled' : ''}>Save${draftN ? ` ${draftN} entered lab${draftN === 1 ? '' : 's'}` : ' entered labs'}</button>
        <button type="button" id="labclear" ${draftN && !isDemo ? '' : 'disabled'}>Clear form</button>
        <span class="small">Tip: press Enter to jump to the next numeric field. Switch panels freely before saving.</span>
      </div>
    </form>` : ''}
    <div class="labfbar">
      <div class="chips" style="margin:0">
        <button type="button" data-labf="entered" aria-pressed="${filter === 'entered'}">Entered (${entries.length})</button>
        <button type="button" data-labf="all" aria-pressed="${filter === 'all'}">All labs</button>
        ${LAB_PANELS.map(p => `<button type="button" data-labf="${p.id}" aria-pressed="${filter === p.id}">${esc(p.short)}</button>`).join('')}
        ${hasCustom ? `<button type="button" data-labf="custom" aria-pressed="${filter === 'custom'}">Custom</button>` : ''}
      </div>
      <button type="button" id="laborder" class="small">${labState.newestFirst ? 'Newest first ▾' : 'Oldest first ▾'}</button>
    </div>
    ${tableHtml}`;
}

function openLabCellDialog(opts) {
  const isDemo = typeof PACK_CONFIG !== 'undefined' && !!PACK_CONFIG.demo;
  let d = $('#labdlg');
  if (!d) {
    d = document.createElement('dialog');
    d.id = 'labdlg';
    d.setAttribute('closedby', 'any');
    $('#app').append(d);
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      let outDown = false;
      const isOut = e => { const r = d.getBoundingClientRect(); return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom; };
      d.addEventListener('pointerdown', e => { outDown = isOut(e); });
      d.addEventListener('pointerup', e => { if (outDown && isOut(e)) d.close(); });
    }
  }
  const allLive = labsOf(S.ep, false);
  const existing = opts.entryId ? allLive.find(x => x.entryId === opts.entryId) : null;
  const sample = !existing && opts.k ? allLive.find(x => x.k === opts.k) : null;
  const def = LAB_BY_KEY.get(existing ? existing.k : opts.k);
  const lbl = existing ? existing.lbl : (def ? def.lbl : (sample ? sample.lbl : opts.k));
  const u = existing ? existing.u : (def ? def.u : (sample ? sample.u : ''));
  const kind = existing ? existing.kind : (def ? def.kind : (sample ? sample.kind : 'num'));
  const colT = existing ? existing.colT : (opts.colT || labFloorMin(clock()));
  const val = existing ? existing.v : '';
  const flag = existing ? (existing.flag || '') : '';
  const note = existing ? (existing.note || '') : '';
  const ref = labRefText(def);
  const catChips = def && def.opts ? `<div class="chips" style="margin:6px 0">${def.opts.map(opt => `<button type="button" data-ldchip="${esc(opt)}" aria-pressed="${val === opt}" ${isDemo ? 'disabled' : ''}>${esc(opt)}</button>`).join('')}</div>` : '';
  const sameSlot = existing ? allLive.filter(x => x.k === existing.k && x.colT === existing.colT) : [];
  const siblingsHtml = sameSlot.length > 1 ? `<div class="warn" style="margin:0 0 8px"><b>${sameSlot.length} conflicting values recorded at ${esc(labColHeader(colT).full)}</b> — select an entry to edit or remove duplicates:<div class="chips" style="margin:6px 0 0">${sameSlot.map(s => `<button type="button" data-labedit="${esc(s.entryId)}" aria-pressed="${s.entryId === existing.entryId}">${esc(s.v)}${s.flag ? ` [${s.flag === 'C' ? 'CRIT' : s.flag}]` : ''}${s.by ? ` (${esc(s.by)})` : ''}</button>`).join('')}</div></div>` : '';
  const metaLine = existing ? `<p class="small">Entered ${esc(when(existing.t))}${existing.by ? ` by <b>${esc(existing.by)}</b> (${esc(existing.role || 'MD/APP')})` : ''}${existing.upd && existing.upd !== existing.t ? ` · updated ${esc(when(existing.upd))}` : ''}</p>` : '';
  d.dataset.mode = existing ? 'edit' : 'add';
  d.dataset.entryId = existing ? existing.entryId : '';
  d.dataset.k = existing ? existing.k : (opts.k || '');
  d.dataset.lbl = lbl;
  d.dataset.u = u;
  d.dataset.kind = kind;
  d.dataset.flagManual = '';
  d.innerHTML = `<form id="labdlgform" novalidate>
    <div class="dh"><h1>${esc(lbl)}${u ? ` (${esc(u)})` : ''}</h1><span>Bed ${esc(S.bed)}${ref ? ` · Ref ${esc(ref)}` : ''}</span></div>
    <div class="db">
      ${siblingsHtml}
      ${metaLine}
      <label for="ld_time">Result / draw time</label>
      <input type="datetime-local" id="ld_time" value="${esc(labFmtLocalInput(colT))}" ${isDemo ? 'disabled' : ''}>
      <label for="ld_val">Result value</label>
      ${catChips}
      <input type="text" id="ld_val" inputmode="${kind === 'num' ? 'decimal' : 'text'}" maxlength="40" value="${esc(val)}" autocomplete="off" autocorrect="off" spellcheck="false" autofocus ${isDemo ? 'disabled' : ''}>
      <label for="ld_flag">Flag</label>
      <select id="ld_flag" ${isDemo ? 'disabled' : ''}>
        <option value="" ${!flag ? 'selected' : ''}>Normal / None</option>
        <option value="L" ${flag === 'L' ? 'selected' : ''}>Low (L)</option>
        <option value="H" ${flag === 'H' ? 'selected' : ''}>High / Abnormal (H)</option>
        <option value="C" ${flag === 'C' ? 'selected' : ''}>Critical (CRIT)</option>
      </select>
      <label for="ld_note">Short note (optional — no patient identifiers)</label>
      <input type="text" id="ld_note" maxlength="80" value="${esc(note)}" placeholder="e.g. hemolyzed, post-KCl, 2/2 bottles" autocomplete="off" ${isDemo ? 'disabled' : ''}>
      <p id="ld_err" class="err" role="alert"></p>
    </div>
    <div class="df">
      ${existing && !isDemo ? '<button type="button" id="ld_del" style="margin-right:auto;border-color:var(--bad);color:var(--bad)">Remove entry</button>' : ''}
      <button type="button" id="ld_cancel">Cancel</button>
      ${!isDemo ? '<button type="submit" class="go" id="ld_save">Save</button>' : ''}
    </div>
  </form>`;
  d.setAttribute('aria-labelledby', '');
  d.removeAttribute('aria-labelledby');
  d.setAttribute('aria-label', `${lbl} result`);
  if (!d.open) d.showModal();
  if ($('#ld_val') && !isDemo) { $('#ld_val').focus(); $('#ld_val').select(); }
}

function renderLabsPrint(bed, ep) {
  const root = $('#print'); root.innerHTML = '';
  const entries = labsOf(ep, false), sc = stayCodeOf(ep);
  // Look up bed demographics strictly by ep so a reassigned bed never mixes two patients
  const b = beds().find(x => x.ep === ep) || (S.ep === ep ? S : null);
  const bedLbl = (b && b.bed) || bed || '____';
  const { cols, cells } = labMatrix(entries, true);
  const rows = labRowsFor(entries, 'entered');
  const MAX_COLS = 6;
  const colChunks = [];
  for (let i = 0; i < cols.length; i += MAX_COLS) colChunks.push(cols.slice(i, i + MAX_COLS));
  if (!colChunks.length) colChunks.push([]);
  const allPages = [];
  colChunks.forEach((chunk, ci) => {
    const trs = rows.map(r => {
      const ref = labRefText(r.def);
      return `<tr><td><b>${esc(r.lbl)}</b>${r.u ? ` <span class="covsub">${esc(r.u)}</span>` : ''}${ref ? `<br><span class="covsub">${esc(ref)}</span>` : ''}</td>${chunk.map(ct => {
        const hit = cells.get(r.k + '|' + ct);
        if (!hit) return '<td></td>';
        return `<td>${hit.all.map(e => `<div><b>${esc(e.v)}</b>${e.flag ? ` <b>[${e.flag === 'C' ? 'CRIT' : e.flag}]</b>` : ''}${e.note ? `<br><span class="covsub">${esc(e.note)}</span>` : ''}</div>`).join('')}</td>`;
      }).join('')}</tr>`;
    });
    allPages.push(...paginateTable(root, trs, () => el(`<div class="covhd"><b>LAB RESULTS FLOWSHEET — REFERENCE ONLY</b><span class="pgnum"></span></div>
      <div class="covmeta"><div><b>BED ${esc(bedLbl)}</b> · Stay <b>${esc(sc)}</b> <span class="covsub">(App code — verify wristband)</span><br>${b ? `<b>Allergies:</b> ${esc(allergyPrint(b.all))} · <b>Wt:</b> ${b.wt ? esc(b.wt) + ' kg' : 'Not recorded'}` : ''}${colChunks.length > 1 ? `<br>Time columns ${ci * MAX_COLS + 1}–${ci * MAX_COLS + chunk.length} of ${cols.length} (newest first)` : ''}</div>
      <div class="stk">PATIENT LABEL (verify wristband)<br><b style="font-size:12pt">Bed ${esc(bedLbl)}</b> · Stay ${esc(sc)}</div></div>
      <p class="covwarn"><b>NOT AN OFFICIAL LAB REPORT.</b> Manually entered downtime reference only. Verify critical and clinical values against official hospital lab reports.</p>
      <table class="rtbl rlabs"><thead><tr><th style="width:22%">Lab (Ref)</th>${chunk.map(ct => `<th>${esc(labColHeader(ct).full)}</th>`).join('')}</tr></thead><tbody></tbody></table>
      <p class="covfoot">Printed ${esc(stamp())} · App v${APP_VERSION}</p>`, 'pg')));
  });
  allPages.forEach((p, i) => { const n = p.querySelector('.pgnum'); if (n) n.textContent = `Page ${i + 1} of ${allPages.length}`; });
}

const LAB_SHORT = {
  na:'Na', k:'K', cl:'Cl', hco3:'HCO3', bun:'BUN', cr:'Cr', glu:'Glu', ca:'Ca', ica:'iCa', mg:'Mg', phos:'Phos',
  wbc:'WBC', hgb:'Hgb', hct:'Hct', plt:'Plt',
  inr:'INR', pt:'PT', aptt:'aPTT', fib:'Fib', antixa:'aXa',
  ast:'AST', alt:'ALT', alp:'ALP', tbili:'TBil', alb:'Alb', lip:'Lip',
  lact:'Lact', ph:'pH', pco2:'pCO2', po2:'pO2', abghco3:'aHCO3', be:'BE', sao2:'SaO2',
  trop:'Trop', bnp:'BNP', pct:'PCT', crp:'CRP', ck:'CK',
  bldcx:'BCx', resp:'RVP', ua:'UA', ucx:'UCx', spucx:'SpCx', cdiff:'Cdiff', utox:'UTox', type:'T&S', preg:'hCG'
};
const LAB_FB_BMP = ['na','k','cl','hco3','bun','cr','glu'];
const LAB_FB_CBC = ['wbc','hgb','hct','plt'];
const LAB_FB_COAG = ['pt','aptt','inr'];
const LAB_FB_ALL = new Set([...LAB_FB_BMP, ...LAB_FB_CBC, ...LAB_FB_COAG]);

function collect24hLabs(ep, noteDate = '') {
  if (!ep) return null;
  if (noteDate && typeof dailyTodayStr === 'function' && noteDate !== dailyTodayStr()) return { skippedDate: true };
  const now = clock(), cutoff = now - 24 * H;
  const live = labsOf(ep, false).filter(e => {
    const ts = e && (e.colT || e.t || 0);
    return ts >= cutoff && ts <= now;
  });
  if (!live.length) return null;
  // Keep latest result per lab key within last 24h so notes stay ultra-compact
  const latest = new Map();
  let newestT = 0, oldestT = Infinity;
  for (const e of live) {
    const ts = e.colT || e.t || 0;
    const prev = latest.get(e.k);
    if (!prev || ts > (prev.colT || prev.t || 0) || (ts === (prev.colT || prev.t || 0) && (e.upd || 0) >= (prev.upd || 0))) {
      latest.set(e.k, e);
    }
  }
  for (const e of latest.values()) {
    const ts = e.colT || e.t || 0;
    if (ts > newestT) newestT = ts;
    if (ts < oldestT) oldestT = ts;
  }
  const hasBmp = LAB_FB_BMP.some(k => latest.has(k));
  const hasCbc = LAB_FB_CBC.some(k => latest.has(k));
  const hasCoag = LAB_FB_COAG.some(k => latest.has(k));
  const others = [];
  for (const [k, e] of latest.entries()) {
    if (!LAB_FB_ALL.has(k)) others.push(e);
  }
  return { latest, newestT, oldestT: oldestT === Infinity ? newestT : oldestT, hasBmp, hasCbc, hasCoag, others, count: latest.size };
}

function fmt24hLabStamp(data) {
  if (!data || !data.newestT) return '';
  const hi = labColHeader(data.newestT).full;
  if (data.oldestT && data.newestT - data.oldestT > 15 * 60e3) {
    return `${labColHeader(data.oldestT).full} – ${hi}`;
  }
  return hi;
}

function fmtLabValHtml(e) {
  if (!e) return '<span class="fb-na">—</span>';
  const f = e.flag === 'C' ? '!' : (e.flag || '');
  const cls = e.flag === 'C' ? 'fb-crit' : e.flag ? 'fb-abn' : '';
  return cls ? `<b class="${cls}">${esc(e.v)}${f}</b>` : esc(e.v);
}
function fmtLabValTxt(e) {
  if (!e) return '-';
  return `${e.v}${e.flag === 'C' ? '!' : (e.flag || '')}`;
}
function shortLabLbl(e) {
  return LAB_SHORT[e.k] || String(e.lbl || e.k).slice(0, 10);
}

function render24hLabsHtml(ep, forPrint = false, noteDate = '') {
  const data = collect24hLabs(ep, noteDate);
  if (!data) return '';
  if (data.skippedDate) return forPrint ? '' : `<div class="dn-labs" id="dn24labs"><div class="dn-labs-h"><b>Last 24h Labs</b><span>Skipped — note date (${esc(noteDate)}) is not today</span></div></div>`;
  const g = k => data.latest.get(k);
  const bones = [];
  if (data.hasBmp) {
    bones.push(`<div class="fb fb-bmp" aria-label="BMP fishbone"><span class="fb-lbl">BMP</span><div class="fb-grid"><span class="fb-c fb-t fb-r" title="Na">${fmtLabValHtml(g('na'))}</span><span class="fb-c fb-t fb-r" title="Cl">${fmtLabValHtml(g('cl'))}</span><span class="fb-c fb-t" title="BUN">${fmtLabValHtml(g('bun'))}</span><span class="fb-c fb-r" title="K">${fmtLabValHtml(g('k'))}</span><span class="fb-c fb-r" title="HCO3">${fmtLabValHtml(g('hco3'))}</span><span class="fb-c" title="Cr">${fmtLabValHtml(g('cr'))}</span></div><span class="fb-fork fb-fork-r" title="Glucose"><svg class="fb-v" viewBox="0 0 8 26" aria-hidden="true"><path d="M8 1L1 13L8 25"/></svg><span>${fmtLabValHtml(g('glu'))}</span></span></div>`);
  }
  if (data.hasCbc) {
    bones.push(`<div class="fb fb-cbc" aria-label="CBC fishbone"><span class="fb-lbl">CBC</span><span class="fb-fork fb-fork-l" title="WBC"><span>${fmtLabValHtml(g('wbc'))}</span><svg class="fb-v" viewBox="0 0 8 26" aria-hidden="true"><path d="M0 1L7 13L0 25"/></svg></span><div class="fb-stack"><span class="fb-c fb-t" title="Hgb">${fmtLabValHtml(g('hgb'))}</span><span class="fb-c" title="Hct">${fmtLabValHtml(g('hct'))}</span></div><span class="fb-fork fb-fork-r" title="Plt"><svg class="fb-v" viewBox="0 0 8 26" aria-hidden="true"><path d="M8 1L1 13L8 25"/></svg><span>${fmtLabValHtml(g('plt'))}</span></span></div>`);
  }
  if (data.hasCoag) {
    bones.push(`<div class="fb fb-coag" aria-label="Coags fishbone"><span class="fb-lbl">Coag</span><div class="fb-stack"><span class="fb-c fb-t" title="PT">${fmtLabValHtml(g('pt'))}</span><span class="fb-c" title="aPTT">${fmtLabValHtml(g('aptt'))}</span></div><span class="fb-fork fb-fork-r" title="INR"><svg class="fb-v" viewBox="0 0 8 26" aria-hidden="true"><path d="M0 1L7 13L0 25"/></svg><span>${fmtLabValHtml(g('inr'))}</span></span></div>`);
  }
  const otherBits = data.others.map(e => `${esc(shortLabLbl(e))} ${fmtLabValHtml(e)}`).join(' · ');
  const stampTxt = fmt24hLabStamp(data);
  return `<div class="${forPrint ? 'dn-labs-prt' : 'dn-labs'}" id="${forPrint ? '' : 'dn24labs'}"><div class="dn-labs-h"><b>Last 24h Labs${forPrint ? '' : ' (auto-pulled)'}</b>${stampTxt ? `<span>${esc(stampTxt)}</span>` : ''}</div>${bones.length ? `<div class="fbarrow">${bones.join('')}</div>` : ''}${otherBits ? `<div class="fb-other">${otherBits}</div>` : ''}</div>`;
}

function format24hLabsText(ep, noteDate = '') {
  const data = collect24hLabs(ep, noteDate);
  if (!data || data.skippedDate) return '';
  const g = k => data.latest.get(k);
  const lines = [];
  const stampTxt = fmt24hLabStamp(data);
  if (stampTxt) lines.push(`[${stampTxt}]`);
  const head = [];
  if (data.hasBmp) head.push(`BMP: ${fmtLabValTxt(g('na'))}|${fmtLabValTxt(g('cl'))}|${fmtLabValTxt(g('bun'))} / ${fmtLabValTxt(g('k'))}|${fmtLabValTxt(g('hco3'))}|${fmtLabValTxt(g('cr'))} < ${fmtLabValTxt(g('glu'))}`);
  if (data.hasCbc) head.push(`CBC: ${fmtLabValTxt(g('wbc'))} > ${fmtLabValTxt(g('hgb'))}/${fmtLabValTxt(g('hct'))} < ${fmtLabValTxt(g('plt'))}`);
  if (data.hasCoag) head.push(`Coag: ${fmtLabValTxt(g('pt'))}/${fmtLabValTxt(g('aptt'))} > INR ${fmtLabValTxt(g('inr'))}`);
  if (head.length) lines.push(head.join('   '));
  if (data.others.length) lines.push(data.others.map(e => `${shortLabLbl(e)} ${fmtLabValTxt(e)}`).join(' · '));
  return lines.join('\n');
}

/* ---- Live Per-Patient & List QR Sync (launchable right from Patient List / Unit Board / Labs) ---- */
let patQrCtx = null, listQrCtx = null, qrDrawSeq = 0;
async function launchPatientQR(bed, opts = {}) {
  listQrCtx = null;
  const r = bedRec(bed);
  if (!r) return alert(`Bed ${bed} is not saved yet.`);
  const isStn = !!document.querySelector('meta[name="icu-station"]');
  const labs = labsOf(r.ep, true).map(x => ({ ...x, bed: r.bed }));
  const liveLabsN = labs.filter(x => !x.del).length;
  const course = courseOf(r.ep).map(x => ({ ...x, bed: r.bed }));
  const dnote = !isStn && typeof dailyNoteOf === 'function' ? dailyNoteOf(r.ep) : null;
  const hasDnote = !!(dnote && typeof dailyFilledCount === 'function' && dailyFilledCount(dnote) > 0);
  const nurse = !isStn && typeof allNurseRecs === 'function' ? allNurseRecs().filter(x => x.ep === r.ep) : [];
  const outAll = !isStn ? packets().filter(p => p.ep === r.ep && p.stage === 'outbox' && hasContent(p)).sort(byBed) : [];
  const goodPks = outAll.filter(p => !strayed(p) && !badOrders(p) && !idHits(p).length && !(typeof offPaperFor === 'function' && offPaperFor(p)));
  const skippedPks = outAll.filter(p => !goodPks.includes(p));
  const printed = typeof collectPrintedReceipts === 'function' ? collectPrintedReceipts(new Set([r.ep])) : [];

  patQrCtx = {
    bed: r.bed, ep: r.ep, bedRec: r, isStn,
    labs, liveLabsN, course, dnote: hasDnote ? { ...dnote, bed: r.bed } : null, nurse, goodPks, skippedPks, printed,
    inc: {
      labs: opts.labs !== undefined ? !!opts.labs : labs.length > 0,
      course: opts.course !== undefined ? !!opts.course : course.length > 0,
      dnote: opts.dnote !== undefined ? !!opts.dnote : hasDnote,
      nurse: opts.nurse !== undefined ? !!opts.nurse : nurse.length > 0,
      orders: isStn ? false : (opts.orders !== undefined ? !!opts.orders : goodPks.length > 0)
    },
    committedInc: null
  };
  await redrawPatientQR();
}

async function redrawPatientQR() {
  const ctx = patQrCtx; if (!ctx) return 'stale';
  const seq = ++qrDrawSeq;
  const snapInc = { ...ctx.inc };
  const extra = {
    beds: [ctx.bedRec],
    ...(snapInc.labs && ctx.labs.length ? { labs: ctx.labs } : {}),
    ...(snapInc.course && ctx.course.length ? { course: ctx.course } : {}),
    ...(snapInc.dnote && ctx.dnote ? { dnotes: [ctx.dnote] } : {}),
    ...(snapInc.nurse && ctx.nurse.length ? { nurse: ctx.nurse } : {}),
    ...(ctx.printed && ctx.printed.length ? { printed: ctx.printed } : {})
  };
  const pks = snapInc.orders ? ctx.goodPks : [];
  const res = await sendExtraQR(`QR Sync: Bed ${ctx.bed} (Stay ${stayCodeOf(ctx.ep)})`, extra, pks, { seq });
  if (res === 'stale' || patQrCtx !== ctx || qrDrawSeq !== seq) return 'stale';
  const box = $('#txbox'); if (res !== true || !box) return 'cancel';
  ctx.committedInc = snapInc;
  const labChipLbl = ctx.liveLabsN ? `Labs (${ctx.liveLabsN})` : `Lab removals (${ctx.labs.length})`;
  const chips = [
    `<span class="stpill st-done">✓ Bed details</span>`,
    ctx.labs.length ? `<button type="button" class="qrchip" data-pqr="labs" aria-pressed="${ctx.inc.labs}">${ctx.inc.labs ? '✓ ' : ''}${labChipLbl}</button>` : '',
    ctx.course.length ? `<button type="button" class="qrchip" data-pqr="course" aria-pressed="${ctx.inc.course}">${ctx.inc.course ? '✓ ' : ''}Course (${ctx.course.length})</button>` : '',
    ctx.dnote ? `<button type="button" class="qrchip" data-pqr="dnote" aria-pressed="${ctx.inc.dnote}">${ctx.inc.dnote ? '✓ ' : ''}Daily Note</button>` : '',
    ctx.nurse.length ? `<button type="button" class="qrchip" data-pqr="nurse" aria-pressed="${ctx.inc.nurse}">${ctx.inc.nurse ? '✓ ' : ''}RN status (${ctx.nurse.length})</button>` : '',
    !ctx.isStn && ctx.goodPks.length ? `<button type="button" class="qrchip" data-pqr="orders" aria-pressed="${ctx.inc.orders}">${ctx.inc.orders ? '✓ ' : ''}Outbox orders (${ctx.goodPks.length})</button>` : ''
  ].filter(Boolean).join('');
  const skipHtml = !ctx.isStn && ctx.skippedPks.length ? `<p class="warn">Skipped ${ctx.skippedPks.length} outbox packet(s) with warnings or incomplete details (${esc(ctx.skippedPks.map(label).join(', '))}).</p>` : '';
  const stnNote = ctx.isStn ? `<p class="small">Offline Station mode: syncs bed details, labs, and Hospital Course. Typed station notes and local print orders stay on this computer.</p>` : '';
  const bar = el(`<div class="pqrbar" id="pqrbar"><span class="small"><b>Tap to include/exclude:</b></span><div class="chips" style="margin:4px 0">${chips}</div>${skipHtml}${stnNote}</div>`);
  const h2 = box.querySelector('h2');
  if (h2) h2.after(bar);
  if (ctx.isStn && typeof log === 'function') log(`Opened QR Sync for bed ${ctx.bed}`, ctx.bed);
  return 'ok';
}

async function launchListQR(opts = {}) {
  patQrCtx = null;
  const isStn = !!document.querySelector('meta[name="icu-station"]');
  const list = beds().sort((a, b) => a.bed.localeCompare(b.bed, 'en', { numeric:true }));
  if (!list.length) return alert('Add at least one bed to My beds before sending a List QR.');
  const bedByEp = new Map(list.map(x => [x.ep, x.bed]));
  const epsSet = new Set(list.map(x => x.ep));
  const labs = typeof allLabs === 'function' ? allLabs(true, true).map(x => bedByEp.has(x.ep) ? { ...x, bed: bedByEp.get(x.ep) } : x) : [];
  const liveLabsN = labs.filter(x => !x.del).length;
  const courseAll = typeof allCourses === 'function' ? allCourses(true).map(x => bedByEp.has(x.ep) ? { ...x, bed: bedByEp.get(x.ep) } : x) : [];
  const cutoff = clock() - 3 * 24 * H;
  const course3d = courseAll.filter(e => Math.max(e.t || 0, e.upd || 0, e.rxAt || 0) >= cutoff);
  const dnotes = !isStn && typeof allDailyNotes === 'function' ? allDailyNotes(true) : [];
  const nurse = !isStn && typeof allNurseRecs === 'function' ? allNurseRecs() : [];
  const outAll = !isStn ? packets().filter(p => p.stage === 'outbox' && hasContent(p)).sort(byBed) : [];
  const goodPks = outAll.filter(p => !strayed(p) && !badOrders(p) && !idHits(p).length && !(typeof offPaperFor === 'function' && offPaperFor(p)));
  const skippedPks = outAll.filter(p => !goodPks.includes(p));
  const printed = typeof collectPrintedReceipts === 'function' ? collectPrintedReceipts(epsSet) : [];

  listQrCtx = {
    isStn, beds: list, labs, liveLabsN, courseAll, course3d, dnotes, nurse, goodPks, skippedPks, printed,
    inc: {
      orders: isStn ? false : !!opts.orders,
      labs: !!opts.labs,
      course: !!opts.course,
      courseRange: opts.courseRange === 'all' ? 'all' : '3d',
      dnote: isStn ? false : !!opts.dnote,
      nurse: isStn ? false : !!opts.nurse
    },
    committedInc: null
  };
  await redrawListQR();
}

async function redrawListQR() {
  const ctx = listQrCtx; if (!ctx) return 'stale';
  const seq = ++qrDrawSeq;
  const snapInc = { ...ctx.inc };
  const courseSel = !snapInc.course ? [] : (snapInc.courseRange === 'all' ? ctx.courseAll : ctx.course3d);
  const extra = {
    beds: ctx.beds,
    ...(snapInc.labs && ctx.labs.length ? { labs: ctx.labs } : {}),
    ...(courseSel.length ? { course: courseSel } : {}),
    ...(snapInc.dnote && ctx.dnotes.length ? { dnotes: ctx.dnotes } : {}),
    ...(snapInc.nurse && ctx.nurse.length ? { nurse: ctx.nurse } : {}),
    ...(ctx.printed && ctx.printed.length ? { printed: ctx.printed } : {})
  };
  const pks = snapInc.orders ? ctx.goodPks : [];
  const res = await sendExtraQR(`List QR (${ctx.beds.length} bed${ctx.beds.length === 1 ? '' : 's'})`, extra, pks, { seq });
  if (res === 'stale' || listQrCtx !== ctx || qrDrawSeq !== seq) return 'stale';
  const box = $('#txbox'); if (res !== true || !box) return 'cancel';
  ctx.committedInc = snapInc;
  const labChipLbl = ctx.liveLabsN ? `Labs (${ctx.liveLabsN})` : `Lab removals (${ctx.labs.length})`;
  const courseN = ctx.inc.courseRange === 'all' ? ctx.courseAll.length : ctx.course3d.length;
  const chips = [
    `<span class="stpill st-done">✓ Patient list &amp; demographics (${ctx.beds.length})</span>`,
    !ctx.isStn && ctx.goodPks.length ? `<button type="button" class="qrchip" data-lqr="orders" aria-pressed="${ctx.inc.orders}">${ctx.inc.orders ? '✓ ' : '+ '}Orders / Outbox (${ctx.goodPks.length})</button>` : '',
    ctx.labs.length ? `<button type="button" class="qrchip" data-lqr="labs" aria-pressed="${ctx.inc.labs}">${ctx.inc.labs ? '✓ ' : '+ '}${labChipLbl}</button>` : '',
    ctx.courseAll.length ? `<button type="button" class="qrchip" data-lqr="course" aria-pressed="${ctx.inc.course}">${ctx.inc.course ? '✓ ' : '+ '}Course (${courseN})</button>` : '',
    ctx.inc.course && ctx.courseAll.length ? `<span class="lqrsub" role="group" aria-label="Hospital Course window"><button type="button" class="qrchip" data-lqrc="3d" aria-pressed="${ctx.inc.courseRange === '3d'}">Last 3d (${ctx.course3d.length})</button><button type="button" class="qrchip" data-lqrc="all" aria-pressed="${ctx.inc.courseRange === 'all'}">Full stay (${ctx.courseAll.length})</button></span>` : '',
    !ctx.isStn && ctx.dnotes.length ? `<button type="button" class="qrchip" data-lqr="dnote" aria-pressed="${ctx.inc.dnote}">${ctx.inc.dnote ? '✓ ' : '+ '}Daily Notes (${ctx.dnotes.length})</button>` : '',
    !ctx.isStn && ctx.nurse.length ? `<button type="button" class="qrchip" data-lqr="nurse" aria-pressed="${ctx.inc.nurse}">${ctx.inc.nurse ? '✓ ' : '+ '}RN status (${ctx.nurse.length})</button>` : ''
  ].filter(Boolean).join('');
  const skipHtml = !ctx.isStn && ctx.inc.orders && ctx.skippedPks.length ? `<p class="warn">Skipped ${ctx.skippedPks.length} outbox packet(s) with warnings or incomplete details (${esc(ctx.skippedPks.map(label).join(', '))}).</p>` : '';
  const stnNote = ctx.isStn ? `<p class="small">Offline Station mode: syncs patient list, demographics, labs, and Hospital Course. Typed station notes and local print orders stay on this computer.</p>` : '';
  const bar = el(`<div class="pqrbar" id="lqrbar"><span class="small"><b>Includes patient list &amp; demographics. Tap to add tabs:</b></span><div class="chips" style="margin:4px 0">${chips}</div>${skipHtml}${stnNote}</div>`);
  const h2 = box.querySelector('h2');
  if (h2) h2.after(bar);
  if (ctx.isStn && typeof log === 'function') log(`Opened List QR (${ctx.beds.length} beds)`);
  return 'ok';
}

/* ---- Event listeners for Labs & Per-Patient QR Sync ---- */
if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('input', ev => {
    const t = ev.target; if (!t || !t.dataset) return;
    if (t.dataset.labk) {
      labState.vals[t.dataset.labk] = t.value;
      if (t.classList.contains('labcatin')) {
        t.closest('.labchips')?.querySelectorAll('[data-labchip]').forEach(btn => btn.setAttribute('aria-pressed', 'false'));
      }
      const saveBtn = $('#labsave'), clrBtn = $('#labclear');
      const n = labDraftCount();
      if (saveBtn) saveBtn.textContent = n ? `Save ${n} entered lab${n === 1 ? '' : 's'}` : 'Save entered labs';
      if (clrBtn) clrBtn.disabled = !n;
      if ($('#laberr')) $('#laberr').textContent = '';
    } else if (t.dataset.lc) {
      labState.cust[t.dataset.lc] = t.value;
      const saveBtn = $('#labsave'), clrBtn = $('#labclear');
      const n = labDraftCount();
      if (saveBtn) saveBtn.textContent = n ? `Save ${n} entered lab${n === 1 ? '' : 's'}` : 'Save entered labs';
      if (clrBtn) clrBtn.disabled = !n;
      if ($('#laberr')) $('#laberr').textContent = '';
    } else if (t.id === 'labtime') {
      labState.timeStr = t.value;
    } else if (t.id === 'ld_val') {
      const dlg = $('#labdlg');
      if (dlg && !dlg.dataset.flagManual) {
        const def = LAB_BY_KEY.get(dlg.dataset.k || '');
        if ($('#ld_flag')) $('#ld_flag').value = labAutoFlag(def || { kind: dlg.dataset.kind || 'num' }, t.value);
      }
      if ($('#ld_err')) $('#ld_err').textContent = '';
    }
  });
  document.addEventListener('change', ev => {
    const t = ev.target; if (!t) return;
    if (t.id === 'lc_kind') { labState.cust.kind = t.value; renderMain(); }
    else if (t.id === 'lc_flag') { labState.cust.flag = t.value; }
    else if (t.id === 'labtime') { labState.timeStr = t.value; }
    else if (t.id === 'ld_flag') { const dlg = $('#labdlg'); if (dlg) dlg.dataset.flagManual = '1'; }
  });
  document.addEventListener('focusout', ev => {
    const t = ev.target;
    if (!t || !t.dataset || !t.dataset.labk) return;
    const k = t.dataset.labk, def = LAB_BY_KEY.get(k);
    if (!def || def.kind !== 'num') return;
    const f = labState.crits[k] ? 'C' : labAutoFlag(def, t.value);
    const w = $(`[data-labflgw="${CSS.escape(k)}"]`);
    if (w) w.innerHTML = f ? `<span class="labflg f-${f.toLowerCase()}">${f === 'C' ? 'CRIT' : f}</span>` : '';
  });
  document.addEventListener('keydown', ev => {
    if (ev.key !== 'Enter' || ev.isComposing) return;
    const t = ev.target;
    if (t && t.dataset && t.dataset.labk && t.closest('#labform')) {
      ev.preventDefault();
      const inputs = [...document.querySelectorAll('#labform input[data-labk]')];
      const i = inputs.indexOf(t);
      if (i >= 0 && i < inputs.length - 1) inputs[i + 1].focus();
      else $('#labsave')?.focus();
    }
  });
  document.addEventListener('submit', ev => {
    if (ev.target && ev.target.id === 'labdlgform') {
      ev.preventDefault();
      const dlg = $('#labdlg'); if (!dlg) return;
      const val = $('#ld_val')?.value || '', flag = $('#ld_flag')?.value || '', note = $('#ld_note')?.value || '';
      const colT = labParseLocalInput($('#ld_time')?.value || '');
      let res;
      if (dlg.dataset.mode === 'edit' && dlg.dataset.entryId) {
        res = updateLabEntry(S.ep, S.bed, dlg.dataset.entryId, { v:val, flag, note, colT });
      } else {
        res = addLabBatch(S.ep, S.bed, colT, [{ k:dlg.dataset.k, lbl:dlg.dataset.lbl, u:dlg.dataset.u, kind:dlg.dataset.kind, v:val, flag, note }]);
      }
      if (res.err) { if ($('#ld_err')) $('#ld_err').textContent = res.err; return; }
      dlg.close(); renderBedBar(); renderMain();
      return;
    }
    if (ev.target && ev.target.id === 'labform') {
      ev.preventDefault();
      const items = [];
      Object.entries(labState.vals).forEach(([k, v]) => {
        if (!String(v || '').trim()) return;
        items.push({ k, v, flag: labState.crits[k] ? 'C' : '' });
      });
      if (labState.cust.lbl.trim() && labState.cust.v.trim()) {
        items.push({ k:'', lbl:labState.cust.lbl, u:labState.cust.u, kind:labState.cust.kind, v:labState.cust.v, flag:labState.cust.flag, note:labState.cust.note });
      }
      const colT = labParseLocalInput($('#labtime')?.value || labState.timeStr);
      const res = addLabBatch(S.ep, S.bed, colT, items);
      if (res.err) { if ($('#laberr')) $('#laberr').textContent = res.err; return; }
      labResetDraft(S.ep, false);
      labState.entryOpen = false;
      msg = `Saved ${plural(res.count, 'lab result')} for Bed ${S.bed}.`;
      renderBedBar(); renderMain();
    }
  });
  document.addEventListener('click', async ev => {
    const b = ev.target.closest('button'); if (!b) return; const d = b.dataset;
    if (b.id === 'labtoggle') { labState.entryOpen = !(labState.entryOpen === null ? (labsOf(S.ep, false).length === 0) : labState.entryOpen); renderMain(); return; }
    if (d.labp) { labState.panel = d.labp; renderMain(); const first = $('#labform input[data-labk], #lc_lbl'); if (first && !first.disabled) first.focus(); return; }
    if (d.labf) { labState.filter = d.labf; renderMain(); return; }
    if (b.id === 'laborder') { labState.newestFirst = !labState.newestFirst; renderMain(); return; }
    if (d.labt) {
      const now = clock();
      let ms = now;
      if (d.labt === 'now') ms = now;
      else if (d.labt.startsWith('-')) ms = now + (+d.labt) * 60e3;
      else if (/^\d\d:\d\d$/.test(d.labt)) {
        const dt = new Date(now), [hh, mm] = d.labt.split(':').map(Number);
        dt.setHours(hh, mm, 0, 0);
        ms = dt.getTime();
      }
      labState.timeStr = labFmtLocalInput(labFloorMin(ms));
      if ($('#labtime')) $('#labtime').value = labState.timeStr;
      return;
    }
    if (d.labchip) {
      const i = d.labchip.indexOf('|'), k = d.labchip.slice(0, i), val = d.labchip.slice(i + 1);
      labState.vals[k] = labState.vals[k] === val ? '' : val;
      renderMain(); return;
    }
    if (d.labcrit) {
      const k = d.labcrit;
      labState.crits[k] = !labState.crits[k];
      renderMain(); return;
    }
    if (b.id === 'labclear') { labResetDraft(S.ep, true); renderMain(); return; }
    if (b.id === 'labprint') { if (bedQuestion()) return alert(bedQuestion()); prev = { t:'labs', bed:S.bed, ep:S.ep }; render(); return; }
    if (b.id === 'labqr') {
      if (bedQuestion()) return alert(bedQuestion());
      if (!bedRec(S.bed) || bedRec(S.bed).ep !== S.ep) {
        const err = labEnsureBed(S.ep, S.bed);
        if (err) return alert(err);
      }
      await launchPatientQR(S.bed);
      return;
    }
    if (b.id === 'labrx') {
      if (typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.demo) { alert('QR Receive is disabled in Educational Demo mode to prevent importing real patient data.'); return; }
      receiveScreen(); return;
    }
    if (d.labcol) {
      labState.timeStr = labFmtLocalInput(+d.labcol);
      labState.entryOpen = true;
      renderMain();
      $('#labform')?.scrollIntoView({ behavior:'smooth', block:'nearest' });
      return;
    }
    if (d.labedit) { openLabCellDialog({ entryId: d.labedit }); return; }
    if (d.labadd) {
      const [k, ct] = d.labadd.split('|');
      openLabCellDialog({ k, colT: +ct });
      return;
    }
    if (d.ldchip) {
      if ($('#ld_val')) $('#ld_val').value = d.ldchip;
      document.querySelectorAll('#labdlg [data-ldchip]').forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.ldchip === d.ldchip)));
      const dlg = $('#labdlg'), def = LAB_BY_KEY.get(dlg?.dataset.k || '');
      if (dlg) dlg.dataset.flagManual = '';
      if ($('#ld_flag') && def) $('#ld_flag').value = labAutoFlag(def, d.ldchip);
      return;
    }
    if (b.id === 'ld_cancel') { $('#labdlg')?.close(); return; }
    if (b.id === 'ld_del') {
      const dlg = $('#labdlg'), id = dlg && dlg.dataset.entryId;
      if (!id || !confirm('Remove this lab entry from the flowsheet?')) return;
      const res = updateLabEntry(S.ep, S.bed, id, { del: 1 });
      if (res.err) { if ($('#ld_err')) $('#ld_err').textContent = res.err; return; }
      dlg.close(); renderMain(); return;
    }
    if (d.blabs) {
      const r = bedRec(d.blabs);
      if (r) {
        msg = '';
        const own = packets().some(p => p.stage === 'draft' && p.ep === r.ep && hasContent(p));
        if (own && loc() !== bedKey(r.bed)) switchBed(bedKey(r.bed));
        else if (!(own && S.ep === r.ep)) startSame(r);
        tab = 'labs'; render(); scrollTo(0, 0);
      }
      return;
    }
    if (d.bqr) {
      await launchPatientQR(d.bqr);
      return;
    }
    if (b.id === 'txstop') { qrDrawSeq++; patQrCtx = null; listQrCtx = null; return; }
    if (d.pqr && patQrCtx) {
      const ctx = patQrCtx, fallback = ctx.committedInc ? { ...ctx.committedInc } : { ...ctx.inc };
      ctx.inc[d.pqr] = !ctx.inc[d.pqr];
      if ((await redrawPatientQR()) === 'cancel' && patQrCtx === ctx) ctx.inc = ctx.committedInc ? { ...ctx.committedInc } : fallback;
      return;
    }
    if (d.lqr && listQrCtx) {
      const ctx = listQrCtx, fallback = ctx.committedInc ? { ...ctx.committedInc } : { ...ctx.inc };
      ctx.inc[d.lqr] = !ctx.inc[d.lqr];
      if ((await redrawListQR()) === 'cancel' && listQrCtx === ctx) ctx.inc = ctx.committedInc ? { ...ctx.committedInc } : fallback;
      return;
    }
    if (d.lqrc && listQrCtx) {
      const ctx = listQrCtx, fallback = ctx.committedInc ? { ...ctx.committedInc } : { ...ctx.inc };
      ctx.inc.course = true;
      ctx.inc.courseRange = d.lqrc === 'all' ? 'all' : '3d';
      if ((await redrawListQR()) === 'cancel' && listQrCtx === ctx) ctx.inc = ctx.committedInc ? { ...ctx.committedInc } : fallback;
      return;
    }
  });
}
