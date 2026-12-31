// Phase B (v2.0) bedside upgrades: Packet Completeness Manifest & Stay Code (B.1),
// Opt-in Per-Packet Reconciliation Checklist (B.2), Daily Hospital Course + .docx export +
// Rounding & EMR Recovery Worksheets (B.3), Operational Status & Reference-Only Favorites (B.4),
// Provider/Nurse Views + Bidirectional QR Merge + Printer Calibration Sheet (B.5),
// and Honest Security & Data Handling Drawer + Hide/Lock Screen + Optional Local Vault Lock (B.6).

/* ---- B.1: Per-fact freshness & whole-packet pagination / cover manifest ---- */
function stampFactAt(rec, prevRec, isImport) {
  const now = clock(), sameEp = !!(prevRec && prevRec.ep === rec.ep), prev = (sameEp && prevRec.factAt) || {}, inc = (rec && rec.factAt) || {}, out = {};
  for (const k of ['wt', 'all', 'renal']) {
    const cur = (rec[k] || '').trim(), old = sameEp ? (prevRec[k] || '').trim() : '';
    if (!cur) out[k] = 0;
    else if (isImport) out[k] = Number.isFinite(inc[k]) && inc[k] > 0 && inc[k] <= now ? inc[k] : (sameEp && cur === old ? (prev[k] || 0) : 0);
    else if (sameEp && cur === old) out[k] = prev[k] || 0;
    else out[k] = now;
  }
  return out;
}
const factAgeStr = t => !t ? 'age unknown' : (clock() - t < 60e3 ? 'entered just now' : `entered ${ago(t)}`);
const allergyPrint = v => (v || '').trim() ? v : 'NOT RECORDED — VERIFY WRISTBAND';

function sheetKindOf(pg) {
  const txt = (pg.querySelector('.strip')?.textContent || pg.querySelector('h1')?.textContent || '').trim();
  if (/END OF ORDERS|Page \d+ of \d+/i.test(txt)) return 'Physician order sheet';
  if (/DRIP FORM/i.test(txt)) return 'Drip form';
  if (/SLIDING SCALE/i.test(txt)) return 'Sliding scale form';
  if (/NURSE TITRATION/i.test(txt)) return 'Insulin titration table';
  if (/LAB FORM/i.test(txt)) return 'Lab requisition';
  if (/TRANSFUSION FORM/i.test(txt)) return 'Transfusion form';
  if (/IMAGING FORM/i.test(txt)) return 'Imaging requisition';
  return 'Order / note sheet';
}

// Measured-height paginator for table/list clinical printouts (never clips rows silently under overflow:hidden)
function paginateTable(root, rowsHtml, makePageShell) {
  const pages = [];
  let pg = null, tbody = null;
  const openPage = () => {
    pg = makePageShell(pages.length + 1);
    root.append(pg);
    pages.push(pg);
    tbody = pg.querySelector('tbody');
  };
  openPage();
  const list = rowsHtml.length ? rowsHtml : ['<tr><td colspan="10">None on this device.</td></tr>'];
  for (const rHtml of list) {
    const tmp = document.createElement('tbody'); tmp.innerHTML = rHtml;
    const trs = [...tmp.children]; if (!trs.length) continue;
    const beforeLen = tbody.children.length;
    trs.forEach(tr => tbody.append(tr));
    if (pg.scrollHeight > pg.clientHeight + 2 && beforeLen > 0) {
      trs.forEach(tr => tr.remove());
      openPage();
      trs.forEach(tr => tbody.append(tr));
    }
  }
  pages.forEach((p, i) => { const n = p.querySelector('.pgnum'); if (n) n.textContent = `Page ${i + 1} of ${pages.length}`; });
  return pages;
}

function buildCoverManifests(root, beforeNode, p, pages) {
  const sc = stayCodeOf(p.ep);
  const rev = altered(p) ? `<p class="covwarn"><b>REVISED PACKET:</b> Revises ${esc(p.revises || p.code)}. Omitted orders are NOT discontinued — write a separate discontinue order. Keep prior signed pages per hospital policy.</p>` : '';
  const items = pages.map((pg, i) => `<tr><td style="width:18%">&#9744; <b>Sheet ${i + 1}/${pages.length}</b></td><td>${esc(sheetKindOf(pg))}</td></tr>`);
  const covPages = [];
  let pg = null, tbody = null;
  const openCov = () => {
    pg = el(`<div class="covhd"><b>COVER — NOT AN ORDER</b><span class="pgnum">PACKET COMPLETENESS MANIFEST</span></div>
      <div class="covmeta"><div><b>BED ${esc(p.bed || '____')}</b> · Stay <b>${esc(sc)}</b> <span class="covsub">(App code — verify wristband)</span><br>Packet <b>${esc(p.code)}</b>${p.sentCode && p.sentCode !== p.code ? ` (sent as ${esc(p.sentCode)})` : ''} · ${plural(p.orders.length, 'order')} · ${pages.length} sheets expected</div>
      <div class="stk">PATIENT LABEL (verify wristband)<br><b style="font-size:12pt">Bed ${esc(p.bed || '?')} / ${esc(p.code)}</b><br>Stay ${esc(sc)}</div></div>
      ${covPages.length === 0 ? rev : ''}
      <p><b>Allergies:</b> ${esc(allergyPrint(p.all))} &nbsp;·&nbsp; <b>Weight:</b> ${p.wt ? esc(p.wt) + ' kg' : 'NOT RECORDED'}${p.renal ? ` &nbsp;·&nbsp; <b>Kidneys:</b> ${esc(p.renal)}` : ''}</p>
      <table class="rtbl"><thead><tr><th style="width:22%">Expected Sheet</th><th>Form / Contents</th></tr></thead><tbody></tbody></table>
      <p class="covfoot">This cover sheet is NOT an order and does not count in sheet numbering. App v${APP_VERSION} · Medication list ${esc(typeof LIB_HASH === 'string' ? LIB_HASH : 'n/a')} · Printed ${esc(stamp())}</p>`, 'pg cover');
    root.insertBefore(pg, beforeNode);
    covPages.push(pg);
    tbody = pg.querySelector('tbody');
  };
  openCov();
  for (const rHtml of items) {
    const tmp = document.createElement('tbody'); tmp.innerHTML = rHtml;
    const tr = tmp.firstElementChild; tbody.append(tr);
    if (pg.scrollHeight > pg.clientHeight + 2 && tbody.children.length > 1) {
      tr.remove(); openCov(); tbody.append(tr);
    }
  }
  if (covPages.length > 1) covPages.forEach((c, i) => { const n = c.querySelector('.pgnum'); if (n) n.textContent = `MANIFEST ${i + 1} of ${covPages.length}`; });
}

function decoratePacketPages(root, groups, opts = {}) {
  const canJamReprint = !!(opts.canJamReprint);
  for (const { p, pages } of groups) {
    if (!pages.length) continue;
    const total = pages.length, sc = stayCodeOf(p.ep);
    const allowSingle = canJamReprint || (p.printed && p.printed.length > 0 && p.printed.some(x => x.c === inked(p)));
    pages.forEach((pg, i) => {
      pg.dataset.pkt = p.id; pg.dataset.sheet = String(i + 1); pg.dataset.total = String(total);
      const jamTag = opts.onlySheet ? ` · REPRINT (REPLACES JAMMED SHEET)` : '';
      const badge = el(`PACKET ${esc(p.code)} · STAY ${esc(sc)} · SHEET ${i + 1}/${total}${altered(p) ? ' · REVISED' : ''}${jamTag}`, 'pktpg');
      pg.append(badge);
      if (total > 1 && allowSingle && !opts.onlySheet) {
        const btn = el(`<button type="button" class="reprint1" data-reprint1="${esc(p.id)}|${i + 1}">Reprint sheet ${i + 1}/${total} only</button>`, 'reprint1w');
        pg.append(btn);
      }
    });
    if (total >= 2 && !opts.onlySheet) buildCoverManifests(root, pages[0], p, pages);
  }
}

/* ---- B.2: Opt-in Per-Packet Order Reconciliation Checklist (OFF by default) ---- */
const reconEnabled = () => { try { return localStorage.getItem(RECON_OPT) === '1'; } catch { return false; } };
function setReconEnabled(v) { try { if (v) localStorage.setItem(RECON_OPT, '1'); else localStorage.removeItem(RECON_OPT); } catch {} }
function checkReconSafety(p) {
  if (!p || p.stage === 'draft') return 'This packet is not finished yet.';
  if (idHits(p).length) return `REMOVE THE PATIENT IDENTIFIER first: looks like ${idHits(p).join(' and ')}.`;
  if (p.stage === 'outbox' && strayed(p)) return `CHECK THE PATIENT: ${strayed(p)}.`;
  if (p.stage === 'archived' && archivedProblem(p)) {
    if (!confirm(`CHECK THE PATIENT — archived copy mismatch:\n\n${label(p)}: ${archivedProblem(p)}.\n\nVerify wristband, current bed, weight, and allergies before printing this checklist. Continue?`)) return 'CANCELLED';
  }
  return '';
}
function renderReconPreview(p) {
  const root = $('#print'); root.innerHTML = '';
  if (!p) return;
  const sc = stayCodeOf(p.ep), mine = S; S = p;
  const rows = p.orders.map((o, i) => `<tr><td>${i + 1}</td><td><b>${esc(o.v.pri)}</b>: ${esc(text(o))}</td><td>&#9744;</td><td>&#9744;</td><td>&#9744;</td><td>&#9744;</td></tr>`);
  S = mine;
  paginateTable(root, rows, () => el(`<div class="covhd"><b>NOT AN ORDER — PER-PACKET RECONCILIATION CHECKLIST</b><span class="pgnum"></span></div>
    <div class="covmeta"><div><b>BED ${esc(p.bed || '____')}</b> · Stay <b>${esc(sc)}</b> <span class="covsub">(App code — verify wristband)</span><br>Packet <b>${esc(p.code)}</b>${altered(p) ? ` · REVISED (vs ${esc(p.revises || p.code)})` : ''} · ${plural(p.orders.length, 'order')} in this packet ONLY</div>
    <div class="stk">PATIENT LABEL (verify wristband)<br><b style="font-size:12pt">Bed ${esc(p.bed || '?')} / ${esc(p.code)}</b></div></div>
    <p class="covwarn"><b>NOT AN ORDER AND NOT A MAR.</b> Lists ONLY the exact orders from packet ${esc(p.code)}. Does NOT include handwritten, verbal, consultant, or earlier orders. Do not chart medication administration on this sheet.</p>
    <table class="rtbl"><thead><tr><th style="width:4%">#</th><th style="width:60%">Order text (packet ${esc(p.code)} only)</th><th style="width:9%">Signed in hand</th><th style="width:9%">On official MAR</th><th style="width:9%">Pharm notified</th><th style="width:9%">Clarify</th></tr></thead><tbody></tbody></table>
    <p class="covfoot">Reconciled by (RN/Pharm initials &amp; time): __________________________ &nbsp;·&nbsp; App v${APP_VERSION} · Printed ${esc(stamp())}</p>`, 'pg'));
}

/* ---- B.3: Daily Hospital Course ("Clinical Diary") + .docx Export + Rounding & Recovery Worksheets ---- */
const COURSE_EV_MAX = 1500, COURSE_PL_MAX = 1000;
function parseCourseSlotT(day, ampm, fallbackT) {
  const raw = String(day || '').trim().replace(/\b(am|pm)$/i, '').trim();
  const ap = normAmPm(ampm) || (/\bpm$/i.test(String(day || '').trim()) ? 'PM' : (/\bam$/i.test(String(day || '').trim()) ? 'AM' : ''));
  const hr = ap === 'PM' ? 20 : ap === 'AM' ? 8 : 12;
  const ref = new Date(fallbackT || clock());
  let y = ref.getFullYear(), mo = -1, dd = 0;
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(raw);
  if (m) { y = +m[1]; mo = +m[2] - 1; dd = +m[3]; }
  else if ((m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/.exec(raw))) {
    mo = +m[1] - 1; dd = +m[2];
    if (m[3]) y = m[3].length === 2 ? 2000 + (+m[3]) : +m[3];
  } else if ((m = /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:,?\s*(\d{4}))?$/i.exec(raw))) {
    mo = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].indexOf(m[1].slice(0, 3).toLowerCase());
    dd = +m[2];
    if (m[3]) y = +m[3];
  }
  if (mo < 0 || mo > 11 || dd < 1 || dd > 31) return fallbackT || clock();
  const buildValid = yr => {
    const dt = new Date(yr, mo, dd, hr, 0, 0, 0);
    return (dt.getFullYear() === yr && dt.getMonth() === mo && dt.getDate() === dd) ? dt.getTime() : NaN;
  };
  let cand = buildValid(y);
  if (!Number.isFinite(cand)) return fallbackT || clock();
  if (!m[3]) {
    const nowT = fallbackT || clock();
    if (cand - nowT > 180 * 864e5) cand = buildValid(y - 1);
    else if (nowT - cand > 180 * 864e5) cand = buildValid(y + 1);
  }
  return Number.isFinite(cand) ? cand : (fallbackT || clock());
}
const courseSortKey = e => (Number.isFinite(e && e.slotT) && e.slotT > 0 ? e.slotT : parseCourseSlotT(e && e.day, e && e.ampm, (e && e.t) || 0));
function courseOf(ep) {
  if (!ep) return [];
  try {
    const x = JSON.parse(localStorage.getItem(COURSE + ep) || 'null');
    return x && Array.isArray(x.entries)
      ? x.entries.slice().sort((a, b) => (courseSortKey(a) - courseSortKey(b)) || ((a.t || 0) - (b.t || 0)))
      : [];
  } catch { return []; }
}
function saveCourse(ep, entries) {
  if (!ep || wiped() || vaultBlocked()) { storeOK = false; return false; }
  const isStn = !!document.querySelector('meta[name="icu-station"]');
  if (isStn && typeof sget === 'function' && !sget('ok')) return false;
  try {
    const row = { ep, entries, ...(!SYNC && !isStn ? { localOnly:true } : {}) }; // append-only: never silently trim old history
    localStorage.setItem(COURSE + ep, JSON.stringify(row));
    markVaultDirty();
    return true;
  } catch { storeOK = false; return false; }
}
function courseDraftOf(ep) {
  if (!ep) return { day:'', ampm:'', events:'', plan:'', editId:'', isNew:0 };
  try {
    const d = JSON.parse(localStorage.getItem(COURSE_DRAFT + ep) || 'null');
    if (!d || typeof d !== 'object') return { day:'', ampm:'', events:'', plan:'', editId:'', isNew:0 };
    return { day:d.day || '', ampm:normAmPm(d.ampm), events:courseEventText(d), plan:d.plan || '', editId:String(d.editId || ''), isNew:d.isNew ? 1 : 0 };
  } catch { return { day:'', ampm:'', events:'', plan:'', editId:'', isNew:0 }; }
}
function saveCourseDraft(ep, d) {
  if (!ep || wiped() || vaultBlocked()) return false;
  if (document.querySelector('meta[name="icu-station"]') && typeof sget === 'function' && !sget('ok')) return false;
  try {
    const evTxt = courseEventText(d);
    if (!evTxt && !d.plan) localStorage.removeItem(COURSE_DRAFT + ep);
    else localStorage.setItem(COURSE_DRAFT + ep, JSON.stringify({ day:d.day || '', ampm:normAmPm(d.ampm), events:evTxt, plan:d.plan || '', editId:String(d.editId || ''), isNew:d.isNew ? 1 : 0, t: clock() }));
    markVaultDirty();
    return true;
  } catch { storeOK = false; return false; }
}
let courseEditId = '', courseEditEp = '', courseNewMode = false;
const courseTodayStr = () => new Date(clock()).toLocaleDateString('en-US', { month:'short', day:'numeric' });
const courseTodayAmPm = () => {
  const hr = Number(new Intl.DateTimeFormat('en-US', { hour:'numeric', hour12:false }).format(new Date(clock())));
  return hr >= 12 && hr < 24 ? 'PM' : 'AM';
};
const normAmPm = v => { const s = String(v || '').trim().toUpperCase(); return s === 'AM' || s === 'PM' ? s : ''; };
function courseStamp(e) {
  const d = String((e && e.day) || '').trim();
  const ap = normAmPm(e && e.ampm);
  if (!d) return ap;
  if (!ap || new RegExp(`\\b${ap}$`, 'i').test(d)) return d;
  return `${d} ${ap}`;
}
const courseSlotKey = (day, ampm) => courseStamp({ day, ampm }).toLowerCase().replace(/\s+/g, ' ');
const courseEventText = e => [e && e.events, e && e.progress].map(v => String(v || '').trim()).filter(Boolean).join(' — ');
function addCourseEntry(ep, bed, fieldsObj, editId = '') {
  if (typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.demo) return { err: 'Educational Demo uses fixed fictional Hospital Course entries only.' };
  if (bedQuestion()) return { err: bedQuestion() };
  const events = stripXmlCtrl(courseEventText(fieldsObj)).trim(), planTxt = stripXmlCtrl(fieldsObj.plan || '').trim(), day = stripXmlCtrl(fieldsObj.day || '').trim().slice(0, 20);
  const ampm = normAmPm(fieldsObj.ampm);
  if (!events && !planTxt) return { err:'Enter an event or plan / to-do before saving.' };
  if (events.length > COURSE_EV_MAX) return { err:`Event text is ${events.length} characters (max ${COURSE_EV_MAX}). Shorten it or start a "+ New entry" so nothing is cut off.` };
  if (planTxt.length > COURSE_PL_MAX) return { err:`Plan / to-do text is ${planTxt.length} characters (max ${COURSE_PL_MAX}). Shorten it or start a "+ New entry" so nothing is cut off.` };
  const probe = { bed:bed || '', wt:'', ht:'', all:'', renal:'', orders:[{ n:'', v:{ a:events, b:planTxt, c:day, d:ampm } }], notes:{} };
  const hits = idHits(probe);
  if (hits.length) return { err:`REMOVE THE PATIENT IDENTIFIER first: this looks like ${hits.join(' and ')}.` };
  // Ensure the stay has a durable bed record so leaving and returning never hides its Hospital Course
  if (!bedRec(bed) || bedRec(bed).ep !== ep) {
    if (idHits({ bed, wt:S.wt, ht:S.ht, all:S.all, renal:S.renal, orders:[], notes:{} }).length) return { err:'Remove the patient identifier from the patient details panel before saving.' };
    if (!rememberBed(S, true) || !bedRec(bed) || bedRec(bed).ep !== ep) return { err:'Could not save the bed record (storage full or locked). Free space first.' };
  }
  const cur = courseOf(ep);
  const targetDay = day || courseTodayStr();
  const targetAmPm = ampm || (/\b(am|pm)$/i.test(targetDay) ? '' : courseTodayAmPm());
  const nowT = clock(), whoNow = me() || 'USER', roleNow = currentRole();
  const mergeTxt = (a, b, max, labelName) => {
    const x = String(a || '').trim(), y = String(b || '').trim();
    if (!y) return { text: x };
    if (!x) return y.length > max ? { err:`${labelName} exceeds ${max} characters (${y.length}). Shorten it or start a "+ New entry".` } : { text: y };
    if (y === x || y.startsWith(x + '\n')) return y.length > max ? { err:`${labelName} exceeds ${max} characters (${y.length}). Shorten it or start a "+ New entry".` } : { text: y };
    const lines = x.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (lines.includes(y)) return { text: x };
    const joined = `${x}\n${y}`;
    if (joined.length > max) return { err:`Combined ${labelName} for ${courseStamp({ day: targetDay, ampm: targetAmPm })} would be ${joined.length} characters (max ${max}). Edit the entry directly or start a "+ New entry" so nothing is lost.` };
    return { text: joined };
  };
  let entry = null, mode = 'added';
  const editIdx = editId ? cur.findIndex(x => x.entryId === editId) : -1;
  if (editIdx >= 0) {
    const { progress: _dropP, conflict: _dropC, ...prevE } = cur[editIdx];
    const nextSlotT = parseCourseSlotT(targetDay, targetAmPm, prevE.t || nowT);
    entry = { ...prevE, bed: bed || prevE.bed || '', day: targetDay, ...(targetAmPm ? { ampm: targetAmPm } : { ampm: '' }), slotT: nextSlotT, upd: nowT, edBy: whoNow, vc: bumpVc(prevE.vc), events, plan: planTxt };
    if (!entry.ampm) delete entry.ampm;
    cur[editIdx] = entry;
    mode = 'updated';
  } else {
    // Only auto-addend into an existing same-slot entry from the SAME role so RN and MD/APP notes never collapse or lose attribution
    const sameIdx = cur.findIndex(x => !x.conflict && courseSlotKey(x.day, x.ampm) === courseSlotKey(targetDay, targetAmPm) && (x.role || 'MD/APP') === roleNow);
    if (sameIdx >= 0) {
      const { progress: _dropP, ...prevE } = cur[sameIdx];
      const mEv = mergeTxt(courseEventText(cur[sameIdx]), events, COURSE_EV_MAX, 'Event');
      if (mEv.err) return { err: mEv.err };
      const mPl = mergeTxt(prevE.plan, planTxt, COURSE_PL_MAX, 'Plan / to-do');
      if (mPl.err) return { err: mPl.err };
      const effAp = prevE.ampm || targetAmPm;
      entry = {
        ...prevE, bed: bed || prevE.bed || '', day: prevE.day, ...(effAp ? { ampm: effAp } : {}), slotT: parseCourseSlotT(prevE.day, effAp, prevE.t || nowT), upd: nowT, edBy: whoNow, vc: bumpVc(prevE.vc),
        events: mEv.text, plan: mPl.text
      };
      cur[sameIdx] = entry;
      mode = 'addended';
    } else {
      const slotT = parseCourseSlotT(targetDay, targetAmPm, nowT);
      entry = { entryId: newId(), ep, bed: bed || '', day: targetDay, ...(targetAmPm ? { ampm: targetAmPm } : {}), slotT, t: nowT, vc: bumpVc(null), by: whoNow, role: roleNow, events, plan: planTxt };
      cur.push(entry);
    }
  }
  if (!saveCourse(ep, cur)) return { err:'This browser could not save the entry (storage full). Print or clear archived packets first.' };
  saveCourseDraft(ep, { day:'', ampm:'', events:'', plan:'' });
  courseEditId = ''; courseNewMode = false;
  return { ok:true, entry, mode };
}
function rxBedConflicts(list, ex) {
  const seen = new Map(), isStn = !!document.querySelector('meta[name="icu-station"]');
  const stnRN = isStn && typeof user !== 'undefined' && user && user.r === 'RN';
  const canonBedByEp = new Map();
  ((ex && ex.beds) || []).forEach(b => { if (b && b.ep && b.bed && !bedProblem(b.bed)) canonBedByEp.set(b.ep, b.bed); });
  (list || []).forEach(p => { if (p && p.ep && p.bed && !bedProblem(p.bed) && !canonBedByEp.has(p.ep)) canonBedByEp.set(p.ep, p.bed); });
  const addCand = (rawBed, ep, src) => {
    const bed = (ep && canonBedByEp.get(ep)) || rawBed;
    if (!bed || !ep || bedProblem(bed)) return;
    const cur = bedRec(bed);
    if (!cur || cur.ep === ep) return;
    // Skip room-transfer mismatch (same ep already saved in a DIFFERENT bed here)
    if (beds().some(x => x.ep === ep && bedKey(x.bed) !== bedKey(cur.bed))) return;
    const k = bedKey(cur.bed) + '|' + cur.ep + '|' + ep;
    if (!seen.has(k)) {
      const bRec = ((ex && ex.beds) || []).find(b => b && b.ep === ep && bedKey(b.bed) === bedKey(cur.bed));
      const inRec = bRec || src || {};
      const inFactsObj = { bed:cur.bed, wt:inRec.wt || '', ht:inRec.ht || '', sex:inRec.sex || '', all:inRec.all || '', renal:inRec.renal || '' };
      const inHasId = idHits({ ...inFactsObj, orders:[], notes:{} }).length > 0;
      const pkCount = (list || []).filter(p => p && p.ep === ep && bedKey(canonBedByEp.get(p.ep) || p.bed) === bedKey(cur.bed)).length;
      const cCount = ((ex && ex.course) || []).filter(e => e && e.ep === ep).length;
      const labCount = ((ex && ex.labs) || []).filter(e => e && e.ep === ep && !e.del).length;
      const stnTyped = isStn && typeof typedFor === 'function' && !!typedFor(cur.ep);
      const wasLeft = isStn && typeof whereIs === 'function' && !!whereIs(ep).left;
      seen.set(k, {
        key: k, bed: cur.bed, local: cur, inEp: ep, incoming: inFactsObj, inFactAt: inRec.factAt || {},
        inUpd: inRec.upd || inRec.made || 0, diffFacts: !sameFacts(cur, inFactsObj),
        canUseIncoming: !inHasId && !sameFacts(cur, inFactsObj) && !stnTyped && !stnRN && !wasLeft,
        wasLeft, pkCount, cCount, labCount
      });
    }
  };
  ((ex && ex.beds) || []).forEach(b => addCand(b && b.bed, b && b.ep, b));
  (list || []).forEach(p => addCand(p && p.bed, p && p.ep, p));
  ((ex && ex.course) || []).forEach(e => addCand(e && e.bed, e && e.ep, e));
  ((ex && ex.dnotes) || []).forEach(d => addCand(d && d.bed, d && d.ep, d));
  ((ex && ex.labs) || []).forEach(l => addCand(l && l.bed, l && l.ep, l));
  return [...seen.values()].sort((a, b) => a.bed.localeCompare(b.bed, 'en', { numeric:true }));
}
function rxSameStayFactDiffs(ex) {
  const out = [], seen = new Set(), isStn = !!document.querySelector('meta[name="icu-station"]');
  const stnRN = isStn && typeof user !== 'undefined' && user && user.r === 'RN';
  for (const b of ((ex && ex.beds) || [])) {
    if (!b || !b.bed || !b.ep || bedProblem(b.bed)) continue;
    const cur = bedRec(b.bed);
    if (!cur || cur.ep !== b.ep || sameFacts(cur, b)) continue;
    const k = bedKey(cur.bed) + '|' + cur.ep + '|' + crc32(facts(cur));
    if (seen.has(k)) continue;
    seen.add(k);
    const inFactsObj = { bed:cur.bed, wt:b.wt || '', ht:b.ht || '', sex:b.sex || '', all:b.all || '', renal:b.renal || '' };
    const inHasId = idHits({ ...inFactsObj, orders:[], notes:{} }).length > 0;
    const stnTyped = isStn && typeof typedFor === 'function' && !!typedFor(cur.ep);
    out.push({ key: k, bed: cur.bed, local: cur, incoming: inFactsObj, inFactAt: b.factAt || {}, canUseIncoming: !inHasId && !stnTyped && !stnRN });
  }
  return out.sort((a, b) => a.bed.localeCompare(b.bed, 'en', { numeric:true }));
}
function mergeCourseEntries(incomingEntries, opts) {
  let added = 0, failed = 0, held = 0;
  const epMap = (opts && opts.epMap) || null, skipEps = (opts && opts.skipEps) || null, bedMap = (opts && opts.bedMap) || null;
  const byEp = new Map();
  const sameCourseBody = (a, b) => courseStamp(a) === courseStamp(b) && courseEventText(a) === courseEventText(b) && String(a.plan || '').trim() === String(b.plan || '').trim();
  const isCleanAddendum = (older, newer) => {
    if (courseStamp(older) !== courseStamp(newer)) return false;
    const oEv = courseEventText(older), nEv = courseEventText(newer), oPl = String(older.plan || '').trim(), nPl = String(newer.plan || '').trim();
    const okEv = !oEv || nEv === oEv || nEv.startsWith(oEv + '\n');
    const okPl = !oPl || nPl === oPl || nPl.startsWith(oPl + '\n');
    return okEv && okPl;
  };
  for (const raw of (incomingEntries || [])) {
    if (!raw || !raw.ep || !raw.entryId) continue;
    if (skipEps && skipEps.has(raw.ep)) { held++; continue; }
    const targetEp = (epMap && epMap.get(raw.ep)) || raw.ep;
    const targetBed = (bedMap && bedMap.get(raw.ep)) || raw.bed;
    const e = targetEp !== raw.ep ? { ...raw, ep:targetEp, bed:targetBed } : raw;
    if (!byEp.has(e.ep)) byEp.set(e.ep, { list: courseOf(e.ep), delta: 0 });
    const rec = byEp.get(e.ep);
    const idx = rec.list.findIndex(x => x.entryId === e.entryId);
    const stampedE = { ...e, rxAt: clock() };
    if (idx < 0) {
      if (e.conflict && rec.list.some(x => sameCourseBody(x, e))) continue;
      rec.list.push(stampedE); rec.delta++;
    } else {
      const loc = rec.list[idx];
      const rel = hasVc(loc.vc) && hasVc(e.vc) ? cmpVc(e.vc, loc.vc) : '';
      if (rel) {
        if (sameCourseBody(loc, e)) {
          if (rel === 'after') { rec.list[idx] = stampedE; rec.delta++; }
          else if (rel === 'concurrent') {
            const mv = mergeVc(loc.vc, e.vc);
            if (cmpVc(mv, loc.vc) !== 'eq') { rec.list[idx] = { ...loc, vc: mv }; rec.delta++; }
          }
        } else if (rel === 'after') {
          rec.list[idx] = stampedE; rec.delta++;
        } else if (rel !== 'before') {
          // Concurrent divergent edits on both devices: keep local on entryId and preserve/update incoming in a stable per-peer conflict slot (clock-free)
          const cfOrig = Object.keys(e.vc).filter(k => e.vc[k] > ((loc.vc && Object.hasOwn(loc.vc, k)) ? loc.vc[k] : 0)).sort().join(',') || e.edBy || e.by || 'r';
          const cfId = 'cf' + crc32(e.entryId + '|' + cfOrig);
          const cfIdx = rec.list.findIndex(x => x.entryId === cfId);
          if (cfIdx < 0) {
            if (!rec.list.some(x => sameCourseBody(x, e))) {
              rec.list.push({ ...stampedE, entryId: cfId, conflict: 1 });
              rec.delta++;
            }
          } else if (hasVc(rec.list[cfIdx].vc) && cmpVc(e.vc, rec.list[cfIdx].vc) === 'after') {
            rec.list[cfIdx] = { ...stampedE, entryId: cfId, conflict: 1 };
            rec.delta++;
          }
        }
      } else {
        const locTs = loc.upd || loc.t || 0, incTs = e.upd || e.t || 0;
        if (sameCourseBody(loc, e)) {
          if (incTs > locTs) { rec.list[idx] = stampedE; rec.delta++; }
        } else {
          const locEdited = !!(loc.upd && loc.upd > (loc.t || 0));
          const incEdited = !!(e.upd && e.upd > (e.t || 0));
          if (incTs > locTs && (!locEdited || isCleanAddendum(loc, e))) {
            rec.list[idx] = stampedE; rec.delta++;
          } else if (locTs >= incTs && (!incEdited || isCleanAddendum(e, loc))) {
            // Local already supersedes incoming cleanly
          } else {
            // Concurrent divergent edits on both devices: NEVER silently overwrite — keep newer on entryId and preserve other as a separate idempotent conflict copy
            const keep = incTs >= locTs ? stampedE : loc, other = incTs >= locTs ? loc : stampedE;
            const cfId = 'cf' + crc32([other.entryId, courseStamp(other), courseEventText(other), other.plan || '', other.edBy || other.by || ''].join('|'));
            if (incTs >= locTs) { rec.list[idx] = keep; rec.delta++; }
            if (!rec.list.some(x => x.entryId === cfId)) {
              rec.list.push({ ...other, entryId: cfId, conflict: 1 });
              rec.delta++;
            }
          }
        }
      }
    }
  }
  byEp.forEach((rec, ep) => {
    if (!rec.delta) return;
    if (saveCourse(ep, rec.list.sort((a, b) => (courseSortKey(a) - courseSortKey(b)) || ((a.t || 0) - (b.t || 0))))) added += rec.delta;
    else failed += rec.delta;
  });
  return { added, failed, held };
}
function mergeExtraBeds(bedsIn, opts) {
  let added = 0, merged = 0, failed = 0, conflicts = [];
  const blockedEps = new Set();
  const choices = (opts && opts.choices) || null;
  const factChoices = (opts && opts.factChoices) || null;
  const isStn = !!document.querySelector('meta[name="icu-station"]');
  const stnRN = isStn && typeof user !== 'undefined' && user && user.r === 'RN';
  const writeBed = (key, val, stayEp) => {
    const doSet = () => localStorage.setItem(key, JSON.stringify(val));
    if (isStn && typeof tracked === 'function') tracked(doSet, stayEp);
    else doSet();
  };
  for (const b of (bedsIn || [])) {
    if (isStn && typeof sget === 'function' && !sget('ok')) { failed++; continue; }
    const cur = bedRec(b.bed);
    if (!cur) {
      const elsewhere = beds().find(x => x.ep === b.ep);
      if (elsewhere) { conflicts.push(`Patient sent as bed ${b.bed} is saved as bed ${elsewhere.bed} here — verify wristband`); continue; }
      if (isStn && ((typeof whereIs === 'function' && whereIs(b.ep).left) || (typeof notesAll === 'function' && notesAll().some(x => x.ep === b.ep)))) {
        blockedEps.add(b.ep);
        conflicts.push(`Patient sent as bed ${b.bed} previously left this station — check Unit board before re-adding`);
        continue;
      }
      if (vaultBlocked()) { failed++; continue; }
      try {
        writeBed(bedKey(b.bed), { ...b, upd: clock(), factAt: stampFactAt(b, null, true), ...(!SYNC && !isStn ? { localOnly:true } : {}) }, b.ep);
        markVaultDirty(); added++;
      } catch { storeOK = false; failed++; }
    } else if (cur.ep !== b.ep) {
      const k = bedKey(cur.bed) + '|' + cur.ep + '|' + b.ep, act = choices && choices.get(k);
      if (isStn && typeof whereIs === 'function' && whereIs(b.ep).left) {
        blockedEps.add(b.ep);
        conflicts.push(`Patient sent as bed ${b.bed} previously left this station — kept separate`);
        continue;
      }
      if (act === 'merge-local') {
        merged++;
      } else if (act === 'merge-incoming') {
        if (stnRN) { conflicts.push(`Bed ${cur.bed} demographic updates require a doctor or APP on this station — local details kept`); merged++; continue; }
        if (isStn && typeof typedFor === 'function' && typedFor(cur.ep)) { conflicts.push(`Bed ${cur.bed} has unconfirmed details on this station — local details kept`); merged++; continue; }
        const cleanObj = { bed:cur.bed, wt:b.wt || '', ht:b.ht || '', sex:b.sex || '', all:b.all || '', renal:b.renal || '' };
        if (idHits({ ...cleanObj, orders:[], notes:{} }).length) { conflicts.push(`Bed ${cur.bed} incoming details contained a patient identifier — local details kept`); merged++; continue; }
        if (vaultBlocked()) { failed++; continue; }
        try {
          const next = { ...cur, ...cleanObj, upd: clock(), factAt: stampFactAt({ ...cleanObj, ep: cur.ep, factAt: b.factAt }, cur, true) };
          writeBed(bedKey(cur.bed), next, cur.ep);
          markVaultDirty(); merged++;
          if (isStn && typeof log === 'function') log(`QR sync updated bed details: ${facts(next)}`, cur.bed);
        } catch { storeOK = false; failed++; }
      } else {
        conflicts.push(`Bed ${b.bed} already holds a different patient here (kept separate)`);
      }
    } else if (!sameFacts(cur, b)) {
      const fk = bedKey(cur.bed) + '|' + cur.ep + '|' + crc32(facts(cur));
      if (factChoices && factChoices.get(fk) === 'use-incoming') {
        if (stnRN) { conflicts.push(`Bed ${cur.bed} demographic updates require a doctor or APP on this station — local details kept`); continue; }
        if (isStn && typeof typedFor === 'function' && typedFor(cur.ep)) { conflicts.push(`Bed ${cur.bed} has unconfirmed details on this station — local details kept`); continue; }
        const cleanObj = { bed:cur.bed, wt:b.wt || '', ht:b.ht || '', sex:b.sex || '', all:b.all || '', renal:b.renal || '' };
        if (idHits({ ...cleanObj, orders:[], notes:{} }).length) { conflicts.push(`Bed ${cur.bed} incoming details contained a patient identifier — local details kept`); continue; }
        if (vaultBlocked()) { failed++; continue; }
        try {
          const next = { ...cur, ...cleanObj, upd: clock(), factAt: stampFactAt({ ...cleanObj, ep: cur.ep, factAt: b.factAt }, cur, true) };
          writeBed(bedKey(cur.bed), next, cur.ep);
          markVaultDirty(); merged++;
          if (isStn && typeof log === 'function') log(`QR sync updated bed details: ${facts(next)}`, cur.bed);
        } catch { storeOK = false; failed++; }
      } else {
        conflicts.push(`Bed ${b.bed} saved details differ here (local details kept)`);
      }
    }
  }
  return { added, merged, failed, conflicts, blockedEps };
}
function allCourses(activeOnly = false) {
  const activeEps = activeOnly ? new Set(beds().map(b => b.ep)) : null;
  const out = [];
  try {
    Object.keys(localStorage).filter(k => k.startsWith(COURSE)).forEach(k => {
      const x = JSON.parse(localStorage.getItem(k) || 'null');
      if (x && Array.isArray(x.entries) && (!activeEps || activeEps.has(x.ep))) out.push(...x.entries);
    });
  } catch {}
  return out.sort((a, b) => a.t - b.t);
}

// Browser-native uncompressed ZIP .docx builder for Discharge / Transfer Summary with Hospital Course pre-filled (other clinical sections intentionally blank)
function zipBytes(files) {
  const te = new TextEncoder(), parts = [], dir = []; let at = 0;
  const u16 = (b, o, v) => { b[o] = v & 255; b[o + 1] = (v >> 8) & 255; };
  const u32 = (b, o, v) => { b[o] = v & 255; b[o + 1] = (v >> 8) & 255; b[o + 2] = (v >> 16) & 255; b[o + 3] = (v >>> 24) & 255; };
  const crcBytes = u => { let c = ~0; for (let i = 0; i < u.length; i++) { c ^= u[i]; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xEDB88320 : 0); } return (~c >>> 0); };
  for (const [name, content] of files) {
    const n = te.encode(name), d = typeof content === 'string' ? te.encode(content) : content, crc = crcBytes(d);
    const h = new Uint8Array(30), c = new Uint8Array(46);
    u32(h, 0, 0x04034b50); u16(h, 4, 20); u16(h, 12, 0x5c21); u32(h, 14, crc); u32(h, 18, d.length); u32(h, 22, d.length); u16(h, 26, n.length);
    u32(c, 0, 0x02014b50); u16(c, 4, 20); u16(c, 6, 20); u16(c, 14, 0x5c21); u32(c, 16, crc); u32(c, 20, d.length); u32(c, 24, d.length); u16(c, 28, n.length); u32(c, 42, at);
    parts.push(h, n, d); dir.push(c, n); at += 30 + n.length + d.length;
  }
  const cdLen = dir.reduce((s, a) => s + a.length, 0), e = new Uint8Array(22);
  u32(e, 0, 0x06054b50); u16(e, 8, files.length); u16(e, 10, files.length); u32(e, 12, cdLen); u32(e, 16, at);
  const all = [...parts, ...dir, e], out = new Uint8Array(all.reduce((s, a) => s + a.length, 0)); let p = 0;
  for (const a of all) { out.set(a, p); p += a.length; }
  return out;
}
function buildCourseDocx(kind, bed, ep, entries) {
  const x = s => stripXmlCtrl(s).replace(/[&<>"]/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;' }[c]));
  const title = kind === 'transfer' ? 'ICU Transfer Summary (Downtime Export)' : 'Hospital Discharge Summary (Downtime Export)';
  const runsWithBreaks = (txt, bold, sz) => {
    const lines = stripXmlCtrl(txt).replace(/\r\n/g, '\n').split('\n');
    const rPr = `<w:rPr>${bold ? '<w:b/>' : ''}<w:sz w:val="${sz}"/></w:rPr>`;
    return `<w:r>${rPr}${lines.map((l, i) => `${i ? '<w:br/>' : ''}<w:t xml:space="preserve">${x(l)}</w:t>`).join('')}</w:r>`;
  };
  const para = (txt, bold, sz = 22) => `<w:p>${runsWithBreaks(txt, bold, sz)}</w:p>`;
  const sec = (h, lines) => para(h, true, 24) + lines.map(l => para(l, false, 21)).join('');
  const courseParas = entries.length ? entries.flatMap(e => {
    const evTxt = courseEventText(e), hdr = courseStamp(e);
    const meta = ` (${e.by || 'Clinician'} ${e.role || ''}${e.upd && e.upd > e.t ? ` · edited ${when(e.upd)}${e.edBy ? ' by ' + e.edBy : ''}` : ''}${e.conflict ? ' · CONCURRENT EDIT' : ''})`;
    const line1 = `<w:p>${runsWithBreaks(hdr, true, 21)}${evTxt ? runsWithBreaks(' ' + evTxt, false, 21) : ''}${runsWithBreaks(meta, false, 18)}</w:p>`;
    return [line1, ...(e.plan ? [para(`Plan/to-do: ${e.plan}`, false, 21)] : [])];
  }).join('') : para('No Hospital Course entries recorded in app. Complete from paper chart.', false, 21);
  const isDemoDoc = typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.demo;
  const isA4Doc = typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.paper === 'a4';
  const demoBanner = isDemoDoc ? `<w:p><w:r><w:rPr><w:b/><w:color w:val="B91C1C"/><w:sz w:val="24"/></w:rPr><w:t xml:space="preserve">EDUCATIONAL DEMO — FAKE PATIENTS — NOT FOR CLINICAL USE</w:t></w:r></w:p>` : '';
  const body = demoBanner + para(title, true, 28)
    + para(`Bed ${bed || '____'} · Stay ${stayCodeOf(ep)} (App code — attach patient label & verify wristband) · Exported ${stamp()}`, false, 18)
    + para('IMPORTANT: Only the Hospital Course section below is pre-filled from the downtime diary. Complete and verify all other sections against the signed paper chart before signing.', true, 18)
    + sec('Admission Date / Admission Diagnosis', ['........'])
    + sec(kind === 'transfer' ? 'Transfer Date / Receiving Service & Destination' : 'Discharge Date / Discharge Diagnoses', ['........'])
    + para('Hospital Course (from Daily Clinical Diary)', true, 24) + courseParas
    + sec('Procedures & Major Interventions', ['........'])
    + sec('Pending Labs / Cultures / Studies at ' + (kind === 'transfer' ? 'Transfer' : 'Discharge'), ['........'])
    + sec(kind === 'transfer' ? 'Active Medications, Drips & Code Status (verify against signed paper MAR/orders)' : 'Discharge Medications & Reconciliation (verify against signed paper chart)', ['........'])
    + sec(kind === 'transfer' ? 'Handoff / Immediate Watch Items' : 'Follow-Up Appointments & Return Precautions', ['........'])
    + para('Clinician Signature: ______________________________   Date / Time: __________________', false, 21);
  const H0 = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const O = 'application/vnd.openxmlformats-officedocument.wordprocessingml.';
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
  const pgW = isA4Doc ? 11906 : 12240, pgH = isA4Doc ? 16838 : 15840;
  const hdrRef = isDemoDoc ? '<w:headerReference w:type="default" r:id="rId1"/>' : '';
  const files = [
    ['[Content_Types].xml', `${H0}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${O}document.main+xml"/>${isDemoDoc ? `<Override PartName="/word/header1.xml" ContentType="${O}header+xml"/>` : ''}</Types>`],
    ['_rels/.rels', `${H0}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}officeDocument" Target="word/document.xml"/></Relationships>`],
    ['word/document.xml', `${H0}<w:document ${W} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${body}<w:sectPr>${hdrRef}<w:pgSz w:w="${pgW}" w:h="${pgH}"/><w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080" w:header="420" w:footer="420"/></w:sectPr></w:body></w:document>`]
  ];
  if (isDemoDoc) {
    files.push(['word/_rels/document.xml.rels', `${H0}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}header" Target="header1.xml"/></Relationships>`]);
    files.push(['word/header1.xml', `${H0}<w:hdr ${W}><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:b/><w:color w:val="B91C1C"/><w:sz w:val="18"/></w:rPr><w:t xml:space="preserve">EDUCATIONAL DEMO — FAKE PATIENTS — NOT FOR CLINICAL USE</w:t></w:r></w:p></w:hdr>`]);
  }
  return zipBytes(files);
}

function courseFormDirty() {
  const frm = $('#cform'); if (!frm || !S || !S.ep) return false;
  const curEv = String($('#cevents')?.value || '').trim(), curPl = String($('#cplan')?.value || '').trim();
  const editId = frm.dataset.ceditId || '';
  if (!editId) return !!(curEv || curPl);
  const orig = courseOf(S.ep).find(x => x.entryId === editId);
  if (!orig) return !!(curEv || curPl);
  return curEv !== courseEventText(orig) || curPl !== String(orig.plan || '').trim() || String($('#cday')?.value || '').trim() !== String(orig.day || '').trim() || normAmPm($('#campm')?.value) !== normAmPm(orig.ampm);
}
function renderCourseTab(m) {
  if (bedProblem(S.bed)) { m.innerHTML = `<h2 id="nobed">${newBedText()}</h2><p>Choose or enter a bed first to view or update its Daily Hospital Course.</p>`; return; }
  if (courseEditEp !== S.ep) { courseEditId = ''; courseNewMode = false; courseEditEp = S.ep; }
  const entries = courseOf(S.ep), sc = stayCodeOf(S.ep), bq = bedQuestion(), dr = courseDraftOf(S.ep);
  const todayStr = courseTodayStr(), todayAp = courseTodayAmPm(), isDemo = isDemoPack(), roleNow = currentRole();
  const hasDraft = !!(dr.events || dr.plan);
  if (hasDraft && !courseEditId && !courseNewMode) {
    if (dr.isNew) courseNewMode = true;
    else if (dr.editId && entries.some(e => e.entryId === dr.editId)) courseEditId = dr.editId;
  }
  const todayEntry = entries.find(e => !e.conflict && courseSlotKey(e.day, e.ampm) === courseSlotKey(todayStr, todayAp) && (e.role || 'MD/APP') === roleNow) || null;
  let editing = courseEditId ? (entries.find(e => e.entryId === courseEditId) || null) : null;
  if (!editing && !courseNewMode && todayEntry) editing = todayEntry;
  const useDraft = hasDraft && (editing ? (dr.editId === editing.entryId || (!dr.isNew && !dr.editId && (!dr.day || courseSlotKey(dr.day, dr.ampm || todayAp) === courseSlotKey(editing.day, editing.ampm)))) : !dr.editId);
  const fDay = useDraft && dr.day ? dr.day : (editing ? editing.day : (dr.day || todayStr));
  const fAmPm = useDraft && dr.ampm ? dr.ampm : (editing ? (normAmPm(editing.ampm) || todayAp) : (dr.ampm || todayAp));
  const fEvents = useDraft ? dr.events : (editing ? courseEventText(editing) : '');
  const fPlan = useDraft ? dr.plan : (editing ? (editing.plan || '') : '');
  const activeEditId = editing ? editing.entryId : '';
  const formTitle = editing ? `Edit / Addend: ${esc(courseStamp(editing))}` : `New course entry`;
  const saveLbl = editing ? 'Update entry' : 'Save entry';
  m.innerHTML = `<h2>Bed ${esc(S.bed)}: Daily Hospital Course <span class="small">Stay ${esc(sc)} (App code — verify wristband)</span></h2>
    <p class="small">Consolidated hospital course (date AM/PM, event, plan/to-do). Never enter patient name, MRN, or DOB.</p>
    ${bq ? `<p class="warn"><b>Resolve the yellow box first:</b> ${esc(bq)}. Hospital Course entries, printing, and sharing wait until the patient in this bed is confirmed.</p>` : ''}
    <div class="bar"><button id="cprint" ${entries.length && !bq ? '' : 'disabled'}>Print Hospital Course</button><button id="cdocx-dc" ${entries.length && !bq ? '' : 'disabled'}>Export Discharge Summary (.docx)</button><button id="cdocx-tx" ${entries.length && !bq ? '' : 'disabled'}>Export Transfer Summary (.docx)</button><button id="cqr" ${entries.length && !bq ? '' : 'disabled'}>Send QR</button></div>
    <div class="panel" id="cform" data-cedit-id="${esc(activeEditId)}" style="margin:10px 0"><div class="citem-h"><h3 style="margin:0">${formTitle}</h3>${editing ? `<div class="bar" style="margin:0">${courseEditId && editing !== todayEntry ? '<button type="button" class="ghost" id="ccanceledit">Cancel edit</button>' : ''}<button type="button" class="ghost" id="cnewday" ${isDemo ? 'disabled' : ''}>+ New entry</button></div>` : (todayEntry ? '<button type="button" class="ghost" id="ccanceledit">Back to current entry</button>' : '')}</div>
      <div class="cdate-row"><div class="cdate-fld"><label for="cday">Date</label><input id="cday" data-cd="day" maxlength="20" value="${esc(fDay)}" autocomplete="off"></div><div class="campm-fld"><span class="campm-lbl">AM / PM</span><div class="dn-seg" id="campmseg" role="group" aria-label="AM or PM"><button type="button" data-campm="AM" aria-pressed="${fAmPm === 'AM'}" ${isDemo ? 'disabled' : ''}>AM</button><button type="button" data-campm="PM" aria-pressed="${fAmPm === 'PM'}" ${isDemo ? 'disabled' : ''}>PM</button></div><input type="hidden" id="campm" value="${esc(fAmPm)}"></div></div>
      <label for="cevents">Event</label><textarea id="cevents" data-cd="events" rows="2" maxlength="2800" placeholder="e.g. Intubated for hypoxic respiratory failure; central line placed; norepi weaning">${esc(fEvents)}</textarea>
      <label for="cplan">Plan / to-do</label><textarea id="cplan" data-cd="plan" rows="2" maxlength="1200" placeholder="e.g. Daily SBT trial, trend lactate, cardiology f/u">${esc(fPlan)}</textarea>
      <p id="cerr" class="err" role="alert"></p>
      <div class="bar"><button class="go" id="cadd" ${bq ? 'disabled' : ''}>${saveLbl}</button></div>
    </div>
    <h3>Chronological Diary (${entries.length})</h3>
    ${entries.length ? entries.slice().reverse().map(e => {
      const evTxt = courseEventText(e), hdr = courseStamp(e);
      const auth = `${e.by || ''}${e.role === 'RN' ? ' (RN)' : ''}${e.upd && e.upd > e.t ? ` · edited ${when(e.upd)}${e.edBy ? ' by ' + e.edBy : ''}` : ''}`;
      return `<div class="item citem${activeEditId === e.entryId ? ' cediting' : ''}${e.conflict ? ' citem-cf' : ''}"><div class="citem-h"><div class="diarytxt citem-ev"><b>${esc(hdr)}</b>${e.conflict ? ' <span class="missbadge">Concurrent edit — review</span>' : ''}${evTxt ? ` ${esc(evTxt)}` : ''}</div><div class="citem-m"><span class="small">${esc(auth)}</span><button type="button" class="ghost" data-cedit="${esc(e.entryId)}" ${isDemo || bq ? 'disabled' : ''}>${activeEditId === e.entryId ? 'Editing' : 'Edit / Addend'}</button></div></div>${e.plan ? `<div class="diarytxt citem-plan"><b>Plan/to-do:</b> ${esc(e.plan)}</div>` : ''}</div>`;
    }).join('') : '<p class="small">No entries yet for this stay. Add one above so the next team and discharge summary have it ready.</p>'}`;
  fitDailyBoxes();
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(fitDailyBoxes);
}

function renderCoursePrint(bed, ep) {
  const root = $('#print'); root.innerHTML = '';
  const entries = courseOf(ep), sc = stayCodeOf(ep);
  const bRec = beds().find(x => x.ep === ep) || (S.ep === ep ? S : null);
  const bedLbl = (bRec && bRec.bed) || bed || '____';
  const blocks = entries.length ? entries.flatMap(e => {
    const evTxt = courseEventText(e), hdr = courseStamp(e);
    return [
      el(`<b>${esc(hdr)}</b>${e.conflict ? ' <b>[CONCURRENT EDIT]</b>' : ''}${evTxt ? ` ${esc(evTxt)}` : ''} <span class="covsub">(${esc(when(e.t))} · ${esc(e.by || 'Clinician')} ${esc(e.role || '')}${e.upd && e.upd > e.t ? ` · edited ${esc(when(e.upd))}${e.edBy ? ' by ' + esc(e.edBy) : ''}` : ''})</span>`, 't diarytxt cprt-ev'),
      ...(e.plan ? [el(`<b>Plan/to-do:</b> ${esc(e.plan)}`, 't diarytxt cprt-plan')] : [])
    ];
  }) : [el('No Hospital Course entries recorded.', 't')];
  const makeCoursePage = () => {
    const p = el(`<div class="hd"><div><h1>Daily Hospital Course — Bed ${esc(bedLbl)} (Stay ${esc(sc)})</h1><p>EMR DOWNTIME CLINICAL DIARY. Not valid until signed, dated and timed.</p>${bRec ? `<p><b>Allergies:</b> ${esc(allergyPrint(bRec.all))} &nbsp;·&nbsp; <b>Weight:</b> ${bRec.wt ? esc(bRec.wt) + ' kg' : 'Not recorded'}</p>` : ''}</div><div class="stk">PATIENT LABEL (verify wristband)<br><b style="font-size:12pt">Bed ${esc(bedLbl)} · Stay ${esc(sc)}</b></div></div><div class="bd"></div>
    <div class="sg"><p>Clinician signature ______________________________ &nbsp; Printed name / ID ____________________________</p><p>Date ______________ &nbsp; Time ____________</p><div class="ft"><span>Downtime Clinical Diary (App v${APP_VERSION})</span><span>Bed ${esc(bedLbl)} · Stay ${esc(sc)} · Printed ${esc(stamp())}</span><span class="no"></span></div></div>`, 'pg');
    return { p, b: p.querySelector('.bd') };
  };
  flow(blocks, makeCoursePage);
}

function clipBrief(s, max, moreLbl = 'see Daily Note') {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}… (${moreLbl})` : t;
}
function bedClinicalBrief(ep) {
  const dn = typeof dailyNoteOf === 'function' ? dailyNoteOf(ep) : null;
  const f = (dn && dn.f) || {};
  const cc = clipBrief(f.cc, 160, 'see Daily Note');
  const pmh = clipBrief(f.pmh, 240, 'see Daily Note');
  const entries = typeof courseOf === 'function' ? courseOf(ep) : [];
  let events = '', eventsDay = '', plan = '', planDay = '';
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i], evTxt = courseEventText(e), stmp = courseStamp(e);
    if (!events && evTxt) { events = clipBrief(evTxt, 260, 'see Course'); eventsDay = stmp; }
    if (!plan && e.plan && String(e.plan).trim()) { plan = clipBrief(e.plan, 240, 'see Course'); planDay = stmp; }
    if (events && plan) break;
  }
  return { cc, pmh, events, eventsDay, plan, planDay, courseCount: entries.length };
}

function renderRoundingWorksheet() {
  const root = $('#print'); root.innerHTML = '';
  const list = beds().sort((a, b) => a.bed.localeCompare(b.bed, 'en', { numeric:true }));
  const rows = list.map(b => {
    const sc = stayCodeOf(b.ep), br = bedClinicalBrief(b.ep);
    const factsHtml = `<b>Allergies:</b> ${esc(allergyPrint(b.all))}<br><b>Wt:</b> ${b.wt ? esc(b.wt) + ' kg' : 'Not recorded'}`;
    const ccPmhHtml = (br.cc || br.pmh)
      ? `${br.cc ? `<div><b>CC:</b> ${esc(br.cc)}</div>` : ''}${br.pmh ? `<div><b>PMH:</b> ${esc(br.pmh)}</div>` : ''}`
      : '<span class="covsub">CC / PMH not entered</span>';
    const courseLine = (br.events || br.plan)
      ? `${br.events ? `<b>${br.eventsDay ? esc(br.eventsDay) : 'Event'}:</b> ${esc(br.events)}` : ''}${br.events && br.plan ? ' &nbsp;·&nbsp; ' : ''}${br.plan ? `<b>Plan/to-do${br.planDay && br.planDay !== br.eventsDay ? ` (${esc(br.planDay)})` : ''}:</b> ${esc(br.plan)}` : ''}`
      : `<span class="covsub"><b>Event:</b> ____________________________ &nbsp;&nbsp; <b>Plan/to-do:</b> ____________________________</span>`;
    const rbedCls = b.bed.length >= 8 ? 'rbed xs' : b.bed.length >= 5 ? 'rbed sm' : 'rbed';
    return `<tr class="rmain"><td style="height:0.9in"></td><td class="rbedcol"><div class="${rbedCls}">${esc(b.bed)}</div><div class="covsub">Stay ${esc(sc)}<br>Verify wristband</div></td><td>${factsHtml}</td><td class="diarytxt">${ccPmhHtml}</td><td></td></tr><tr class="rcourse"><td colspan="5" class="diarytxt">${courseLine}</td></tr>`;
  });
  paginateTable(root, rows, () => el(`<div class="covhd"><b>ROUNDING WORKSHEET — VERIFY AGAINST CURRENT PAPER CHART</b><span class="pgnum"></span></div>
    <p class="covwarn"><b>NOT A COMPLETE MEDICATION LIST. CONFIDENTIAL — SHRED AFTER USE.</b> Printed ${esc(stamp())} · App v${APP_VERSION}</p>
    <table class="rtbl rround"><thead><tr><th style="width:19%">Patient Sticker / Handwrite Name</th><th style="width:13%">Bed &amp; Stay</th><th style="width:20%">Allergies &amp; Weight</th><th style="width:25%">CC / PMH</th><th style="width:23%">Rounding Notes (Handwrite)</th></tr></thead><tbody></tbody></table>`, 'pg land'));
}

function renderRecoveryWorksheet() {
  const root = $('#print'); root.innerHTML = '';
  root.append(el(`<div class="covhd"><b>EMR RECOVERY &amp; RECONCILIATION WORKSHEET</b><span>ALL CLINICAL FIELDS BLANK BY DESIGN</span></div>
    <p class="covwarn"><b>USE WHEN RETURNING TO PRIMARY EHR / EMR.</b> Complete ONLY from the signed physical paper chart, active infusion pumps, and bedside verification. Never auto-fill from app history.</p>
    <div class="covmeta"><div><b>Bed / Room:</b> ____________ &nbsp; <b>EMR Cutover Date / Time:</b> ____________________<br><b>Stay Code (if used):</b> ________ &nbsp; <b>Chart Packet Codes Reviewed:</b> ________________________</div><div class="stk">PATIENT LABEL (verify wristband)</div></div>
    <table class="rtbl"><thead><tr><th style="width:32%">Reconciliation Domain</th><th style="width:52%">Verified Current Status from Signed Paper Chart &amp; Bedside (Handwrite)</th><th style="width:16%">Entered in EMR / Initials</th></tr></thead><tbody>
      <tr><td style="height:1.1in"><b>1. Active Signed Therapies</b><br><span class="covsub">Scheduled meds, anticoagulants, antibiotics, electrolytes</span></td><td></td><td>&#9744; Verified<br>Init: ______</td></tr>
      <tr><td style="height:1.1in"><b>2. Running Infusions &amp; Last Administered Doses</b><br><span class="covsub">Check pump rates &amp; paper MAR times to prevent double-dosing</span></td><td></td><td>&#9744; Verified<br>Init: ______</td></tr>
      <tr><td style="height:0.95in"><b>3. Discontinued / Held Therapies</b><br><span class="covsub">Confirm stopped orders are NOT re-entered in EMR</span></td><td></td><td>&#9744; Verified<br>Init: ______</td></tr>
      <tr><td style="height:0.95in"><b>4. Pending Labs, Cultures, Imaging &amp; Consults</b><br><span class="covsub">Include critical values and unreturned studies</span></td><td></td><td>&#9744; Verified<br>Init: ______</td></tr>
      <tr><td style="height:0.95in"><b>5. Hospital Course &amp; Notes Filing</b><br><span class="covsub">Scan paper orders/notes; file discharge/transfer diary</span></td><td></td><td>&#9744; Verified<br>Init: ______</td></tr>
    </tbody></table>
    <p class="covfoot"><b>Cutover Sign-Off:</b> MD/APP ___________________ &nbsp; RN ___________________ &nbsp; Pharmacy ___________________ &nbsp; Time ________</p>`, 'pg'));
}

/* ---- B.4: Operational Status Strip & Reference-Only Favorites ---- */
function opStatusStrip() {
  const all = packets();
  const unfin = all.filter(p => p.stage === 'draft' && hasContent(p)).length;
  const wait = all.filter(p => p.stage === 'outbox').length;
  const rev = all.filter(p => (p.stage === 'outbox' && (strayed(p) || sentOld(p))) || (p.stage === 'draft' && hasContent(p) && (p.revises || p.sentCode))).length;
  return `<div class="opstrip" id="opstrip"><span><b>${unfin}</b> unfinished</span><span>·</span><span><b>${wait}</b> awaiting print</span><span>·</span><span><b>${rev}</b> needs review</span></div>`;
}
function loadFavs() {
  try {
    const f = JSON.parse(localStorage.getItem(FAV) || 'null');
    if (f && Array.isArray(f.orders) && Array.isArray(f.sets)) {
      return { orders: f.orders.filter(n => byName.has(n) && !byName.get(n).wi), sets: f.sets.filter(n => SETS.some(s => s[0] === n)) };
    }
  } catch {}
  return { orders:[], sets:[] };
}
function saveFavs(f) { try { localStorage.setItem(FAV, JSON.stringify({ orders:[...new Set(f.orders)], sets:[...new Set(f.sets)] })); } catch {} }
function isFav(kind, name) { return loadFavs()[kind].includes(name); }
function toggleFav(kind, name) {
  if (kind === 'orders') { const e = byName.get(name); if (!e || e.wi) return; }
  if (kind === 'sets' && !SETS.some(s => s[0] === name)) return;
  const f = loadFavs();
  f[kind] = f[kind].includes(name) ? f[kind].filter(x => x !== name) : [...f[kind], name];
  saveFavs(f);
}

/* ---- B.5: Provider / Nurse Local-Only Role Switch, Revision-Bound Per-Field RN Follow-Up & Printer Calibration ---- */
function currentRole() {
  if (document.querySelector('meta[name="icu-station"]')) return (document.body && document.body.dataset.strole) || 'MD/APP';
  if (SYNC) return 'MD/APP';
  if (typeof vaultEnabled === 'function' && vaultEnabled() && typeof vaultIsV2 === 'function' && vaultIsV2()) {
    return (typeof vaultActiveUser === 'function' && vaultActiveUser()) ? vaultActiveUser().r : 'RN';
  }
  try { return localStorage.getItem(ROLE_KEY) === 'RN' ? 'RN' : 'MD/APP'; } catch { return 'MD/APP'; }
}
function setRoleLocal(r) { try { localStorage.setItem(ROLE_KEY, r === 'RN' ? 'RN' : 'MD/APP'); } catch {} }
function nurseRec(pid, pkt) {
  const empty = { pid, ep: pkt ? pkt.ep : '', bed: pkt ? pkt.bed : '', rev: pkt ? inked(pkt) : '', fields: {} };
  try {
    const raw = JSON.parse(localStorage.getItem(NURSE_ST + pid) || 'null');
    if (!raw || !raw.fields) return empty;
    if (pkt && ((raw.ep && raw.ep !== pkt.ep) || !raw.rev || raw.rev !== inked(pkt))) return { ...empty, staleRev: true }; // orders or stay changed: never carry old ticks onto revised orders
    return raw;
  } catch { return empty; }
}
function saveNurseRec(rec) {
  if (!rec || !rec.pid || wiped() || vaultBlocked()) { storeOK = false; return false; }
  try { localStorage.setItem(NURSE_ST + rec.pid, JSON.stringify(rec)); markVaultDirty(); return true; } catch { storeOK = false; return false; }
}
function allNurseRecs() {
  const activeEps = new Set(beds().map(b => b.ep)), activePids = new Set(packets().filter(p => p.stage !== 'draft' && activeEps.has(p.ep)).map(p => p.id));
  const out = [];
  try { Object.keys(localStorage).filter(k => k.startsWith(NURSE_ST)).forEach(k => { const r = JSON.parse(localStorage.getItem(k) || 'null'); if (r && r.pid && r.ep && r.rev && r.fields && activePids.has(r.pid) && activeEps.has(r.ep)) out.push(r); }); } catch {}
  return out;
}
const maxFieldT = f => Math.max(0, ...Object.values(f || {}).map(x => x && Number.isFinite(x.t) ? x.t : 0));
const unionFieldsVc = f => Object.values(f || {}).reduce((acc, x) => x && hasVc(x.vc) ? mergeVc(acc, x.vc) : acc, {});
function mergeNurseRecs(list, opts) {
  let added = 0, failed = 0;
  const epMap = (opts && opts.epMap) || null, skipEps = (opts && opts.skipEps) || null;
  for (const raw of (list || [])) {
    if (!raw || !raw.ep || !raw.rev) continue;
    if (skipEps && skipEps.has(raw.ep)) continue;
    const targetEp = (epMap && epMap.get(raw.ep)) || raw.ep;
    const r = targetEp !== raw.ep ? { ...raw, ep: targetEp } : raw;
    const pkt = stored(r.pid);
    if (pkt && (pkt.ep !== r.ep || inked(pkt) !== r.rev)) continue; // strict (pid, ep, rev) match
    const cur = nurseRec(r.pid, pkt);
    if (cur.ep && cur.ep !== r.ep) continue; // never mix encounters
    if (cur.rev && cur.rev !== r.rev) {
      // Different order revisions: NEVER merge fields across revisions; prefer packet revision causality (pvc), then field vc union, then legacy timestamps
      let newer = false;
      if (hasVc(r.pvc) && hasVc(cur.pvc)) newer = cmpVc(r.pvc, cur.pvc) === 'after';
      else {
        const inU = unionFieldsVc(r.fields), curU = unionFieldsVc(cur.fields);
        newer = hasVc(inU) && hasVc(curU) ? cmpVc(inU, curU) === 'after' : maxFieldT(r.fields) > maxFieldT(cur.fields);
      }
      if (newer) { if (saveNurseRec(r)) added++; else failed++; }
      continue;
    }
    const pvc = (pkt && hasVc(pkt.vc)) ? pkt.vc : (hasVc(r.pvc) ? r.pvc : (hasVc(cur.pvc) ? cur.pvc : null));
    const merged = { pid:r.pid, ep:r.ep, bed:(pkt && pkt.bed) || r.bed || cur.bed, rev:r.rev, ...(pvc ? { pvc } : {}), fields:{ ...(cur.fields || {}) } };
    let changed = false;
    for (const k of NURSE_FIELDS) {
      const inc = r.fields && r.fields[k]; if (!inc) continue;
      const old = merged.fields[k];
      if (!old) { merged.fields[k] = inc; changed = true; continue; }
      const rel = hasVc(inc.vc) && hasVc(old.vc) ? cmpVc(inc.vc, old.vc) : '';
      if (rel) {
        if (rel === 'after') { merged.fields[k] = inc; changed = true; }
        else if (rel === 'concurrent') {
          const mv = mergeVc(old.vc, inc.vc);
          if (inc.v === old.v) {
            if (cmpVc(mv, old.vc) !== 'eq') { merged.fields[k] = { ...old, vc: mv }; changed = true; }
          } else {
            // Concurrent opposite toggles across air-gapped devices: fail safe to unchecked (needs re-verification) with merged causal vector
            merged.fields[k] = { v: false, t: clock(), by: old.by || inc.by || '', vc: mv }; changed = true;
          }
        }
      } else if (inc.t > old.t) { merged.fields[k] = inc; changed = true; }
    }
    if (changed) { if (saveNurseRec(merged)) added++; else failed++; }
  }
  return { added, failed };
}
function renderNursePanel() {
  if (currentRole() !== 'RN' || document.querySelector('meta[name="icu-station"]')) return '';
  const all = packets().filter(p => p.stage !== 'draft' && hasContent(p)).sort(byBed);
  return `<div class="panel" id="rnpanel"><h2>Nurse View — Unit Follow-Up <span class="small">(Local-Only · Zero mandatory typing)</span></h2>
    <p class="small">1-tap status tracking bound to each packet's exact order revision. Paper remains the official chart &amp; MAR.</p>
    <div class="bar"><button id="rnprint">Print Nurse Handoff &amp; Lab Tracker</button></div>
    ${all.length ? all.map(p => { const st = nurseRec(p.id, p), sc = stayCodeOf(p.ep), f = st.fields || {};
      const btn = (k, lbl) => { const on = !!(f[k] && f[k].v); return `<button type="button" class="rntick" data-rntick="${esc(p.id)}|${k}" aria-pressed="${on}">${on ? '✓ ' : ''}${lbl}</button>`; };
      return `<div class="item"><b>Bed ${esc(p.bed)}</b> · Stay ${esc(sc)} · Packet ${esc(p.code)} <span class="small">(${esc(contents(p))})</span>${st.staleRev ? '<div class="warn">Orders in this packet changed since the last RN tick — re-verify against the revised paper printout.</div>' : ''}<div class="chips">${btn('signedInHand','Signed in hand')}${btn('onMar','On MAR')}${btn('labSent','Lab sent')}${btn('resultBack','Result back')}${btn('critTold','Critical — MD told')}</div></div>`; }).join('') : '<p class="small">No active packets on this device yet. Tap <b>Receive QR</b> (top right) to scan from a provider phone.</p>'}
  </div>`;
}
function renderNurseHandoffPrint() {
  const root = $('#print'); root.innerHTML = '';
  const list = beds().sort((a, b) => a.bed.localeCompare(b.bed, 'en', { numeric:true })), all = packets();
  const rows = list.map(b => {
    const sc = stayCodeOf(b.ep), pks = all.filter(p => p.ep === b.ep && p.stage !== 'draft' && hasContent(p));
    const pkTxt = pks.map(p => {
      const st = nurseRec(p.id, p), f = st.fields || {};
      const tags = [f.signedInHand?.v && 'Signed', f.onMar?.v && 'MAR', f.labSent?.v && 'Sent', f.resultBack?.v && 'Back', f.critTold?.v && 'Crit told'].filter(Boolean).join('/');
      return `${p.code} (${p.orders.length} ord${st.staleRev ? ': REVISED—re-verify' : tags ? ': ' + tags : ''})`;
    }).join('; ') || 'None on this device';
    const rnNotes = courseOf(b.ep).filter(e => e.role === 'RN').slice(-2).map(e => {
      const evTxt = courseEventText(e);
      const parts = [evTxt, e.plan && `Plan/to-do: ${e.plan}`].filter(Boolean).join(' | ');
      const clipped = parts.length > 240 ? parts.slice(0, 237) + '... (see full Hospital Course)' : parts;
      return `${courseStamp(e)}: ${clipped}`;
    }).join('\n');
    return `<tr><td style="height:.85in"></td><td><b>Bed ${esc(b.bed)}</b><br>Stay ${esc(sc)}</td><td><b>Allergies:</b> ${esc(allergyPrint(b.all))}<br><b>Wt:</b> ${b.wt ? esc(b.wt) + ' kg' : 'Not recorded'}</td><td>${esc(pkTxt)}${rnNotes ? `<div class="diarytxt"><b>Shift notes:</b> ${esc(rnNotes)}</div>` : ''}</td><td></td></tr>`;
  });
  paginateTable(root, rows, () => el(`<div class="covhd"><b>NURSE HANDOFF &amp; LAB TRACKER — NOT A MAR</b><span class="pgnum"></span></div>
    <p class="covwarn"><b>NOT A MEDICATION ADMINISTRATION RECORD.</b> Verify all active orders, drips, and allergies against the signed paper chart. Shred after shift.</p>
    <table class="rtbl"><thead><tr><th style="width:18%">Patient Sticker / Name</th><th style="width:12%">Bed &amp; Stay</th><th style="width:22%">Allergies &amp; Weight</th><th style="width:32%">Packet Status &amp; Shift Notes</th><th style="width:16%">Pending Labs / RN Notes</th></tr></thead><tbody></tbody></table>
    <p class="covfoot">Printed ${esc(stamp())} · App v${APP_VERSION}</p>`, 'pg'));
}
function collectPrintedReceipts(epsSet) {
  return packets()
    .filter(p => wasPrinted(p) && hasContent(p) && (!epsSet || epsSet.has(p.ep)))
    .sort((a, b) => (b.done || b.made || 0) - (a.done || a.made || 0))
    .map(p => ({ id: p.id, ep: p.ep, sig: ordersSig(p), f: crc32(facts(p)), done: p.done || p.made, ...(hasVc(p.vc) ? { vc: p.vc } : {}) }));
}
function mergePrintedReceipts(list, opts) {
  let marked = 0, failed = 0;
  const isStn = !!document.querySelector('meta[name="icu-station"]');
  const epMap = (opts && opts.epMap) || null, skipEps = (opts && opts.skipEps) || null;
  for (const r of (list || [])) {
    if (!r || !r.id || !r.sig || !r.f || !Number.isFinite(r.done) || r.done <= 0) continue;
    if (skipEps && skipEps.has(r.ep)) continue;
    const targetEp = (epMap && epMap.get(r.ep)) || r.ep;
    const local = stored(r.id);
    if (!local || local.ep !== targetEp || wasPrinted(local) || ordersSig(local) !== r.sig || crc32(facts(local)) !== r.f) continue;
    const rel = hasVc(local.vc) && hasVc(r.vc) ? cmpVc(r.vc, local.vc) : '';
    if (rel) { if (rel === 'before' || rel === 'concurrent') continue; }
    else if ((local.made || 0) > r.done) continue; // legacy fallback when either side predates version vectors
    // On Offline Station, never bypass the local print ledger for unprinted outbox orders
    if (isStn && local.stage !== 'archived') continue;
    const next = { ...local, stage: 'archived', disposition: 'printed', sent: false, done: clock() };
    if (put(next)) {
      marked++;
      if (S.id === local.id) { if (typeof setOpened === 'function') setOpened(null); S = fresh(); }
    } else failed++;
  }
  return { marked, failed };
}
function allDailyNotes(activeOnly = false) {
  const list = beds();
  const bedByEp = new Map(list.map(b => [b.ep, b.bed]));
  const out = [];
  try {
    Object.keys(localStorage).filter(k => k.startsWith(DNOTE)).forEach(k => {
      const ep = k.slice(DNOTE.length);
      if (activeOnly && !bedByEp.has(ep)) return;
      const rec = dailyNoteOf(ep);
      if (dailyFilledCount(rec) > 0) out.push({ ...rec, bed: bedByEp.get(ep) || rec.bed });
    });
  } catch {}
  return out.sort((a, b) => (a.bed || '').localeCompare(b.bed || '', 'en', { numeric: true }));
}
async function sendExtraQR(title, extra, pkList = [], opts = null) {
  const omit = [];
  let bedsOut = extra && Array.isArray(extra.beds) ? extra.beds : [];
  let courseOut = extra && Array.isArray(extra.course) ? extra.course : [];
  let nurseOut = extra && Array.isArray(extra.nurse) ? extra.nurse : [];
  let dnotesOut = extra && Array.isArray(extra.dnotes) ? extra.dnotes : [];
  let labsOut = extra && Array.isArray(extra.labs) ? extra.labs : [];
  let printedOut = extra && Array.isArray(extra.printed) ? extra.printed : [];
  const pksOut = (pkList || []).filter(Boolean);
  if (bedsOut.some(b => idHits({ ...b, orders:[], notes:{} }).length)) {
    alert('REMOVE THE PATIENT IDENTIFIER from bed details (e.g. allergies/kidneys) before sharing via QR.');
    return false;
  }
  if (pksOut.some(p => idHits(p).length)) {
    alert('REMOVE THE PATIENT IDENTIFIER from unprinted packets before sharing via QR.');
    return false;
  }
  if (dnotesOut.length && typeof cleanDailyNote === 'function') {
    const cleanedDn = dnotesOut.map(cleanDailyNote).filter(Boolean);
    if (cleanedDn.length < dnotesOut.length) {
      alert('REMOVE THE PATIENT IDENTIFIER from the Daily Note before sharing via QR.');
      return false;
    }
    dnotesOut = cleanedDn;
  }
  if (pksOut.length) {
    const again = pksOut.filter(p => p.printed && p.printed.length);
    if (again.length && !confirm(`Already sent to a printer: ${again.map(p => `${label(p)} (${ago(p.printed.at(-1).t)})`).join('; ')}.\n\nSending these orders via QR can put the same orders on paper twice. Include them anyway?`)) return false;
    const sentBefore = pksOut.filter(p => typeof sentAt === 'function' && sentAt(p));
    if (sentBefore.length && !confirm(`Already sent via QR earlier: ${sentBefore.map(p => `${label(p)} (${ago(sentAt(p))})`).join('; ')}.\n\nSend them again?`)) return false;
  }
  if (courseOut.length > 60) omit.push(`${courseOut.length - 60} oldest Hospital Course entries`);
  if (labsOut.length > 300) omit.push(`${labsOut.length - 300} oldest lab entries`);
  if (nurseOut.length > 80) omit.push(`${nurseOut.length - 80} older RN status records`);
  if (bedsOut.length > 40) omit.push(`${bedsOut.length - 40} bed summaries`);
  if (dnotesOut.length > 12) {
    const droppedBeds = dnotesOut.slice(12).map(x => x.bed).filter(Boolean);
    omit.push(`${dnotesOut.length - 12} Daily Notes${droppedBeds.length ? ` (beds ${droppedBeds.join(', ')})` : ''}`);
    dnotesOut = dnotesOut.slice(0, 12);
  }
  let body;
  const payloadExtra = () => ({
    ...(bedsOut.length ? { beds: bedsOut } : {}),
    ...(labsOut.length ? { labs: labsOut } : {}),
    ...(courseOut.length ? { course: courseOut } : {}),
    ...(dnotesOut.length ? { dnotes: dnotesOut } : {}),
    ...(nurseOut.length ? { nurse: nurseOut } : {}),
    ...(printedOut.length ? { printed: printedOut } : {})
  });
  try {
    body = await encodePackets(pksOut, payloadExtra());
  } catch (e) {
    // If oversized, gracefully trim oldest course, labs, and (last) daily notes until it fits within MAX_BODY
    let trimmedC = 0, trimmedL = 0, trimmedD = 0;
    labsOut = labsOut.slice().sort((a, b) => Math.max(a.upd || 0, a.colT || 0) - Math.max(b.upd || 0, b.colT || 0));
    dnotesOut = dnotesOut.slice().sort((a, b) => (a.upd || 0) - (b.upd || 0));
    while (courseOut.length > 0 || labsOut.length > 0 || dnotesOut.length > 0) {
      if (courseOut.length >= labsOut.length && courseOut.length > 0) {
        courseOut = courseOut.slice(Math.max(1, Math.ceil(courseOut.length * 0.25)));
        trimmedC++;
      } else if (labsOut.length > 0) {
        labsOut = labsOut.slice(Math.max(1, Math.ceil(labsOut.length * 0.25)));
        trimmedL++;
      } else if (dnotesOut.length > 0) {
        dnotesOut = dnotesOut.slice(1);
        trimmedD++;
      }
      try { body = await encodePackets(pksOut, payloadExtra()); break; } catch {}
    }
    if (!body) { alert(`${e.message}. Try unchecking extra tabs or use each patient's individual QR Sync button.`); return false; }
    if (trimmedC) omit.push('older Hospital Course entries (trimmed to fit QR size limit)');
    if (trimmedL) omit.push('older lab entries (trimmed to fit QR size limit)');
    if (trimmedD) omit.push(`${trimmedD} Daily Note${trimmedD === 1 ? '' : 's'} (trimmed to fit QR size limit — use single-patient QR Sync)`);
  }
  if (opts && opts.seq && typeof qrDrawSeq === 'number' && opts.seq !== qrDrawSeq) return 'stale';
  stopTransfer();
  const fr = frames(body), canLow = Math.ceil(body.length / LOW_CHUNK) <= MAX_FRAMES;
  const pkIds = pksOut.map(p => p.id);
  const pkSnaps = Object.fromEntries(pksOut.map(p => [p.id, snapKey(p)]));
  tx = { ids:pkIds, rest:[], snap:pkSnaps, allSnaps:pkSnaps, batchNo:1, totalBatches:1, skipped:[], body, fr, i:0, ms:350, paused:false, low:false, full:false, extraOnly:true };
  const largeWarn = (fr.length > 20 || omit.length) ? `<p class="warn" id="qrlargewarn"><b>Large QR transfer (${fr.length} code${fr.length === 1 ? '' : 's'} — slower to scan).</b> Uncheck extra tabs above (or use <b>Last 3d</b> for Hospital Course), or use each patient's individual <b>QR Sync</b> button for faster scanning.</p>` : '';
  const omitWarn = omit.length ? `<p class="warn"><b>Note:</b> QR cap omitted ${esc(omit.join(', '))}. Use single-patient QR Sync, print, or export .docx for complete history.</p>` : '';
  const dupOrderWarn = pksOut.length ? `<p class="warn"><b>Includes ${plural(pksOut.length, 'unprinted outbox packet')}:</b> once the receiving device accepts them, press <b>Receiver has orders: mark handed off</b> so the same orders are not printed on both devices.</p>` : '';
  const liveLabsOut = labsOut.filter(x => !x.del).length;
  const summaryBits = [
    bedsOut.length && `${Math.min(bedsOut.length, 40)} bed${Math.min(bedsOut.length, 40) === 1 ? '' : 's'}`,
    liveLabsOut ? `${Math.min(liveLabsOut, 300)} lab result${Math.min(liveLabsOut, 300) === 1 ? '' : 's'}` : (labsOut.length ? `${Math.min(labsOut.length, 300)} lab removal${Math.min(labsOut.length, 300) === 1 ? '' : 's'}` : ''),
    courseOut.length && `${Math.min(courseOut.length, 60)} course entr${Math.min(courseOut.length, 60) === 1 ? 'y' : 'ies'}`,
    dnotesOut.length && `${dnotesOut.length} Daily Note${dnotesOut.length === 1 ? '' : 's'}`,
    nurseOut.length && `${Math.min(nurseOut.length, 80)} RN status`,
    pksOut.length && `${pksOut.length} outbox packet${pksOut.length === 1 ? '' : 's'}`
  ].filter(Boolean).join(' · ');
  $('#main').innerHTML = `<div id="txbox"><h2>${esc(title)}</h2>${summaryBits ? `<p class="small"><b>Included:</b> ${esc(summaryBits)}</p>` : ''}${largeWarn}${dupOrderWarn}${omitWarn}<p>On the receiving device press <b>Receive QR</b> and scan this code.</p>
    <canvas id="qr" class="qr" role="img" aria-label="Transfer code"></canvas><p id="qrn" class="small"></p>
    <div class="bar">${pksOut.length ? `<button class="go" id="txdone">Receiver has orders: mark handed off</button><button id="txstop">Done (keep in outbox)</button>` : '<button class="go" id="txstop">Done</button>'}<button id="txpause">Pause</button><button id="txprev">Prev</button><button id="txnext">Next</button><button id="txslow">Slower</button>${canLow ? '<button id="txdense">Larger blocks</button>' : ''}<button id="txfull">Full screen</button><button id="txfile">Save as file instead</button></div>
    <p class="small">Anyone who can film this screen can read this clinical summary. Shield it from others.</p></div>`;
  const me = tx;
  me.draw = () => { if (!$('#qr') || tx !== me) return stopTransfer(); drawQR($('#qr'), `${me.fr[me.i]}.${String(Math.random()).slice(2, 4 + (me.pass || 0) % 4 * 6)}`); $('#qrn').textContent = `Code ${me.i + 1} of ${me.fr.length}${me.paused ? ' (paused)' : ', repeating'}`; };
  const tick = () => { if (!$('#qr') || tx !== me) return stopTransfer(); me.draw(); if (!me.paused) { if (me.i === me.fr.length - 1) me.pass = (me.pass || 0) + 1; me.i = (me.i + 1) % me.fr.length; } };
  me.run = () => { clearInterval(me.timer); if (me.fr.length > 1 && !me.paused) me.timer = setInterval(tick, me.ms); };
  me.rebuild = () => { me.fr = frames(me.body, me.low ? LOW_CHUNK : CHUNK); me.i = 0; me.pass = 0; me.draw(); me.run(); };
  tick(); me.run(); $('#main').scrollIntoView();
  if (typeof auditLog === 'function') auditLog(`Opened Send QR: ${title}${summaryBits ? ` (${summaryBits})` : ''}`, bedsOut.length === 1 ? bedsOut[0].bed : '');
  return true;
}

function renderCalibrationPage() {
  const root = $('#print'); root.innerHTML = '';
  root.append(el(`<div class="calbox">
    <div class="covhd"><b>PRINTER CALIBRATION TEST PAGE — 100% SCALE CHECK</b><span>App v${APP_VERSION}</span></div>
    <p>Print <b>one-sided at 100% scale (Actual Size / Do Not Fit to Page)</b> on US Letter or A4 paper, then measure the boxes below with a ruler.</p>
    <div class="calrow"><div class="calin" style="width:1in;height:1in">1.00 in × 1.00 in<br>Horizontal &amp; Vertical</div><div class="calin" style="width:3in;height:.5in">3.00 in wide scale bar (must measure 3.00 in exactly)</div></div>
    <h3>Font Legibility &amp; Alignment Check</h3>
    <p style="font-size:13pt"><b>13 pt Bold — ROOM ICU-104B - REVISED</b></p>
    <p style="font-size:10.5pt">10.5 pt Order Text — Norepinephrine IV infusion 0.05 mcg/kg/min, titrate to MAP &ge; 65 mmHg.</p>
    <p style="font-size:7.5pt">7.5 pt Compact Zone — Allergies: Penicillin anaphylaxis; Kidney function: CRRT</p>
    <p style="font-size:6pt"><b>6 pt Strip Footer — Packet ABC. REVISED (CHANGED) vs ABC: omitted NOT discontinued; keep prior. ${esc(stamp())}</b></p>
    <h3>Checkbox &amp; Grayscale Contrast</h3>
    <p>&#9744; STAT &nbsp; &#9744; Routine &nbsp; &#9746; Checked Box &nbsp; [X] Requisition Mark Alignment</p>
    <div class="calgray"><span style="background:#000;color:#fff">100%</span><span style="background:#444;color:#fff">75%</span><span style="background:#888;color:#fff">50%</span><span style="background:#ccc">25%</span><span style="background:#eee">10%</span></div>
    <p style="margin-top:.2in">&#9744; <b>Single-sided confirmed:</b> back of this sheet is completely blank. &nbsp; &#9744; <b>All 4 outer border lines visible</b> (0.5 in margin).</p>
    <p class="covfoot">Medication list ID: ${esc(typeof LIB_HASH === 'string' ? LIB_HASH : 'n/a')} · Printed ${esc(stamp())}</p>
  </div>`, 'pg'));
}

/* ---- Daily Note (APSO Progress Note & Comprehensive Admission H&P) ---- */
const DAILY_FIELDS = {
  hd:        { l:'Hospital / ICU day', rows:1, ph:'e.g., HD 3 / ICU Day 2' },
  cc:        { l:'Chief complaint / reason for ICU', rows:2, ph:'Reason for ICU admission' },
  hpi:       { l:'History of present illness (HPI)', rows:4, tall:true, ph:'Course leading to ICU admission' },
  pmh:       { l:'Past medical & surgical history (PMH / PSH)', rows:3, ph:'Chronic conditions and prior surgeries' },
  meds:      { l:'Home medications', rows:3, ph:'Prior-to-admission medications' },
  allergies: { l:'Allergies & reactions', rows:2, ph:'Drug / food allergies and reactions' },
  sh:        { l:'Social & family history (SH / FH)', rows:2, ph:'Tobacco, alcohol, living situation, relevant family history' },
  ros:       { l:'Review of systems (ROS)', rows:2, ph:'Pertinent positives and negatives' },
  assess:    { l:'Assessment', rows:3, tall:true, ph:'Summary statement and active diagnoses' },
  plan:      { l:'Plan by system / problem', rows:6, tall:true, ph:'Organ-system or problem-based plan', starter:'Neuro:\nCV:\nResp:\nGI / nutrition:\nRenal / electrolytes:\nID:\nHeme:\nEndocrine:' },
  subj:      { l:'Events in last 24 hours & Subjective', rows:3, ph:'Overnight events, symptoms, nursing updates' },
  vitals:    { l:'Vitals, drips, ventilator & I/O', rows:4, ph:'Vitals, active infusions, vent settings, 24h I/O', starter:'T:    HR:    BP / MAP:    RR:    SpO2:\nDrips:\nVent (mode / Vt / rate / PEEP / FiO2):\nI/O 24h:    Urine:' },
  exam:      { l:'Physical exam (PE)', rows:4, ph:'Focused bedside physical exam', starter:'General:\nNeuro (RASS, CAM-ICU):\nCV:\nResp:\nAbdomen:\nExtremities / skin:' },
  data:      { l:'Labs, cultures, imaging & ECG', rows:4, ph:'Key laboratory trends, microbiology, imaging, ECG' },
  checklist: { l:'ICU checklist', rows:3, ph:'Sedation, SBT, prophylaxis, lines, nutrition', starter:'Sedation goal:    SAT/SBT:    VTE:    Stress ulcer:\nLines / tubes and need:    Diet:    Bowel:' },
  code:      { l:'Code status & family / surrogate discussion', rows:2, ph:'Documented goals of care and family communication' },
  cctime:    { l:'Critical care time (excluding procedures)', rows:1, ph:'e.g., 45 minutes total critical care time' }
};
const CC_TIME_ATTEST = 'Critical care attestation: Total time documented above was personally spent evaluating, managing, and providing direct critical care to this critically ill patient (including bedside care, review of labs/imaging/records, care coordination, and family/surrogate discussions when the patient was unable to participate), exclusive of time spent performing separately billable procedures, teaching, and care of other patients.';
const DAILY_SCHEMAS = {
  prog: { title:'ICU Daily Progress Note (APSO)', short:'Daily Progress Note (APSO)', keys:['hd','assess','plan','subj','vitals','exam','data','checklist','code','cctime'] },
  hp:   { title:'ICU Admission H&P', short:'Admission H&P', keys:['cc','hpi','pmh','meds','allergies','sh','ros','vitals','exam','data','assess','plan','code','cctime'] }
};
const dailyTodayStr = () => new Date(clock()).toLocaleDateString('en-CA');
const dailyNowTimeStr = () => new Date(clock()).toLocaleTimeString('en-GB', { hour:'2-digit', minute:'2-digit', hourCycle:'h23' });
const isDailyDateOk = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '').trim());
const isDailyTimeOk = s => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(s || '').trim());
function fmtDailyDateTime(dateStr, timeStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || '').trim());
  const d = m ? `${m[2]}/${m[3]}/${m[1]}` : String(dateStr || '').trim();
  const t = String(timeStr || '').trim();
  return [d, t].filter(Boolean).join(' ');
}
function dailyNoteOf(ep) {
  if (!ep) return { ep:'', bed:'', type:'prog', date:dailyTodayStr(), time:'', upd:0, by:'', f:{} };
  try {
    const x = JSON.parse(localStorage.getItem(DNOTE + ep) || 'null');
    if (x && typeof x === 'object') return { ep, bed:x.bed || '', type:x.type === 'hp' ? 'hp' : 'prog', date:typeof x.date === 'string' ? x.date : dailyTodayStr(), time:isDailyTimeOk(x.time) ? x.time : '', upd:x.upd || 0, by:x.by || '', f:(x.f && typeof x.f === 'object') ? { ...x.f } : {} };
  } catch {}
  return { ep, bed:'', type:'prog', date:dailyTodayStr(), time:'', upd:0, by:'', f:{} };
}
function dailyFilledCount(rec) {
  return Object.values((rec && rec.f) || {}).filter(v => String(v || '').trim()).length;
}
const DAILY_MAX_FIELD = 12000;
let dnDirty = false;
function saveDailyNote(ep, rec) {
  if (!ep || wiped() || vaultBlocked()) { storeOK = false; return false; }
  try {
    const cleanF = {};
    for (const k of Object.keys(DAILY_FIELDS)) {
      const v = stripXmlCtrl(rec.f && rec.f[k] || '');
      if (v.trim()) cleanF[k] = v.slice(0, DAILY_MAX_FIELD);
    }
    const validDate = isDailyDateOk(rec.date) ? rec.date : '';
    const validTime = isDailyTimeOk(rec.time) ? rec.time : '';
    const updNow = clock();
    const row = { ep, bed:rec.bed || '', type:rec.type === 'hp' ? 'hp' : 'prog', date:validDate, ...(validTime ? { time:validTime } : {}), upd:updNow, by:me() || rec.by || 'USER', f:cleanF, ...(!SYNC && !document.querySelector('meta[name="icu-station"]') ? { localOnly:true } : {}) };
    localStorage.setItem(DNOTE + ep, JSON.stringify(row));
    markVaultDirty();
    const frm = $('#dnform');
    if (frm && frm.dataset.dnep === ep) { frm.dataset.dnupd = String(updNow); dnDirty = false; }
    return true;
  } catch { storeOK = false; return false; }
}
function rxDailyNoteOverlaps(ex) {
  const out = [];
  for (const d of ((ex && ex.dnotes) || [])) {
    if (!d || !d.ep || !d.bed) continue;
    const byStay = beds().find(b => b.ep === d.ep);
    const cur = byStay || bedRec(d.bed);
    const localEp = cur ? cur.ep : d.ep;
    const local = dailyNoteOf(localEp);
    const localCount = dailyFilledCount(local), inCount = dailyFilledCount(d);
    if (localCount > 0 && inCount > 0) {
      out.push({ key: bedKey(d.bed) + '|' + d.ep, bed: cur ? cur.bed : d.bed, inEp: d.ep, localEp, local, incoming: d, localCount, inCount });
    }
  }
  return out;
}
function mergeDailyNotes(dnotesIn, opts) {
  let added = 0, merged = 0, kept = 0, failed = 0, held = 0;
  const epMap = (opts && opts.epMap) || null, bedMap = (opts && opts.bedMap) || null, skipEps = (opts && opts.skipEps) || null, noteChoices = (opts && opts.noteChoices) || null;
  for (const d of (dnotesIn || [])) {
    if (!d || !d.ep || !d.bed) continue;
    if (skipEps && skipEps.has(d.ep)) { held++; continue; }
    const targetEp = (epMap && epMap.get(d.ep)) || d.ep;
    const targetBed = (bedMap && bedMap.get(d.ep)) || d.bed;
    const local = dailyNoteOf(targetEp), hasLocal = dailyFilledCount(local) > 0;
    const ck = bedKey(d.bed) + '|' + d.ep;
    const mode = hasLocal ? ((noteChoices && noteChoices.get(ck)) || 'keep') : 'replace';
    if (mode === 'keep') { kept++; continue; }
    const nextF = { ...local.f };
    if (mode === 'fill') {
      for (const [k, v] of Object.entries(d.f || {})) {
        if (String(v || '').trim() && !String(nextF[k] || '').trim()) nextF[k] = v;
      }
    } else {
      for (const [k, v] of Object.entries(d.f || {})) {
        if (String(v || '').trim()) nextF[k] = v;
      }
    }
    const nextDate = mode === 'fill' ? (local.date || d.date || dailyTodayStr()) : (d.date || local.date || dailyTodayStr());
    const nextTime = mode === 'fill' ? (local.time || d.time || '') : (d.time || local.time || '');
    const nextRec = { ep:targetEp, bed:targetBed, type: mode === 'replace' ? d.type : local.type, date: nextDate, time: nextTime, upd:clock(), by:d.by || local.by || '', f:nextF };
    if (saveDailyNote(targetEp, nextRec)) { if (hasLocal) merged++; else added++; }
    else failed++;
  }
  return { added, merged, kept, failed, held };
}

function fitDailyBox(t) {
  if (!t) return;
  const sy = window.scrollY;
  t.style.height = 'auto';
  if (t.scrollHeight > 0) t.style.height = Math.max(t.scrollHeight + 4, 42) + 'px';
  if (window.scrollY !== sy) window.scrollTo(window.scrollX, sy);
}
function fitDailyBoxes() {
  document.querySelectorAll('#dnform textarea[data-dnk], #cform textarea[data-cd]').forEach(fitDailyBox);
}
function hasPositiveCcTime(val) {
  const s = String(val || '').trim();
  if (!s) return false;
  if (/\bprocedure(?:s)?\s+only\b/i.test(s)) return false;
  if (/\b0+(?:\.0+)?\s*(?:min(?:s|utes?)?|hr(?:s)?|hour(?:s)?|m\b|h\b)/i.test(s) && !/\b(?:critical\s+care|cc)(?:\s+time)?\s*[:=]?\s*(?:0*[1-9]\d*(?:\.\d+)?|0?\.[1-9]\d*)\s*(?:min|hr|hour|m\b|h\b)/i.test(s)) return false;
  const rest = s.replace(/^(?:(?:total|approx\.?|approximately|about|critical\s+care(?:\s+time)?|cc\s+time)\s*:?\s*|~\s*)+/i, '');
  if (/^-/.test(rest)) return false;
  const m = /^(\d+(?:\.\d+)?|\.\d+)(?:\s*$|\s*(?:min(?:s|utes?)?|hr(?:s)?|hour(?:s)?|m|h)\b(?:(?![\W_]*procedures?\b)[\s,/().:;—–-][\w\s,/().:;—–-]*)?$)/i.exec(rest);
  return !!(m && parseFloat(m[1]) > 0);
}
function renderDailyNoteTab(m) {
  dnDirty = false;
  if (!loc() && !S.bed) {
    m.innerHTML = `<h2>Daily Note</h2><p class="small">Choose a bed from <b>Patient List</b> (or tap <b>+ Add bed</b>) to open or write today's Daily Note.</p><div class="bar"><button class="go" data-tab="beds">Open Patient List</button><button data-tab="blank">Blank note &amp; procedure forms</button></div>`;
    return;
  }
  const rec = dailyNoteOf(S.ep);
  const schema = DAILY_SCHEMAS[rec.type] || DAILY_SCHEMAS.prog;
  const activeSet = new Set(schema.keys);
  const otherType = rec.type === 'hp' ? 'prog' : 'hp';
  const otherSchema = DAILY_SCHEMAS[otherType];
  const isDemo = typeof PACK_CONFIG !== 'undefined' && !!PACK_CONFIG.demo;
  const sharedKeys = new Set(DAILY_SCHEMAS.prog.keys.filter(k => DAILY_SCHEMAS.hp.keys.includes(k)));
  const extraFilled = Object.keys(DAILY_FIELDS).filter(k => !activeSet.has(k) && String(rec.f[k] || '').trim());
  const savedStamp = rec.upd ? `Saved ${ago(rec.upd)}${rec.by ? ` by ${rec.by}` : ''}` : 'Not saved yet';

  m.innerHTML = `<div class="dn-head">
      <div><h2 style="margin:0">Bed ${esc(S.bed)}: Daily Note</h2><div class="small dn-meta"><span>Stay ${esc(stayCode(S.ep))}</span><span>·</span><span id="dnstatus">${esc(savedStamp)}</span></div></div>
      <div class="dn-seg" role="group" aria-label="Note type">
        <button type="button" data-dntype="prog" aria-pressed="${rec.type === 'prog'}">Daily Progress Note (APSO)</button>
        <button type="button" data-dntype="hp" aria-pressed="${rec.type === 'hp'}">Admission H&amp;P</button>
      </div>
    </div>
    <p class="small" style="margin:0 0 8px">Saved locally on this device only (no cloud sync). Overlapping sections carry between H&amp;P and Daily Progress Note automatically. <b>No names, MRN, DOB, phone, or address.</b></p>
    <div class="bar" style="margin:0 0 10px">
      <button class="go" id="dnsave" ${isDemo ? 'disabled' : ''}>Save note</button>
      <button class="go ok" id="dnprint">Print ${esc(schema.short)}</button>
      <button id="dndocx">Download Word (.docx)</button>
      <button id="dnqr">Send QR</button>
      <button id="dnstarter" ${isDemo ? 'disabled' : ''}>Insert starter prompts</button>
      <button id="dnpullc" ${isDemo ? 'disabled' : ''}>Pull Hospital Course</button>
      <button class="ghost" id="dnclear" ${isDemo ? 'disabled' : ''}>Clear note</button>
    </div>
    <p id="dnerr" class="err" role="alert" style="margin:0 0 8px"></p>
    <div id="dnform" data-dnep="${esc(S.ep)}" data-dnupd="${rec.upd || 0}">
      <div class="dn-dtrow"><label for="dndate" class="dn-dtlbl">Date<b class="dn-req">*</b>: <input type="date" id="dndate" required class="${isDailyDateOk(rec.date) ? '' : 'dn-req-miss'}" value="${esc(rec.date || '')}" ${isDemo ? 'disabled' : ''}></label><label for="dntime" class="dn-dtlbl">Time<b class="dn-req">*</b>: <input type="time" id="dntime" required class="${isDailyTimeOk(rec.time) ? '' : 'dn-req-miss'}" value="${esc(rec.time || '')}" ${isDemo ? 'disabled' : ''}></label><button type="button" class="dn-nowbtn" id="dnnow" ${isDemo ? 'disabled' : ''}>Now</button></div>
      ${schema.keys.map(k => {
      const def = DAILY_FIELDS[k];
      const ph = k === 'allergies' && S.all ? `Bed allergy header: ${S.all} (add reaction details here if needed)` : def.ph;
      const autoLabs = k === 'data' && typeof render24hLabsHtml === 'function' ? render24hLabsHtml(S.ep, false, rec.date) : '';
      const ccFine = k === 'cctime' ? `<p class="dn-attest"><b>Auto-included on print/.docx when time is entered:</b> ${esc(CC_TIME_ATTEST)}</p>` : '';
      return `<div class="dn-sec"><label for="dnf_${k}">${esc(def.l)}${sharedKeys.has(k) ? '<span>Shared between H&amp;P &amp; Progress Note</span>' : ''}</label>${autoLabs}<textarea id="dnf_${k}" data-dnk="${k}" maxlength="${DAILY_MAX_FIELD}" class="${def.tall ? 'tall' : ''}" rows="${def.rows}" placeholder="${esc(ph)}" ${isDemo ? 'disabled' : ''}>${esc(rec.f[k] || '')}</textarea>${ccFine}</div>`;
    }).join('')}</div>
    ${extraFilled.length ? `<div class="dn-tray" id="dntray">
      <h3>Saved fields from ${esc(otherSchema.short)} (reference only — NOT printed in this note)</h3>
      <p class="small" style="margin:0 0 6px">Still saved with this bed so nothing is lost when switching note type. Use <b>Copy</b> to pull any text into today's note.</p>
      ${extraFilled.map(k => `<div class="dn-ref"><div class="dn-ref-h"><span>${esc(DAILY_FIELDS[k].l)}</span><button type="button" data-dncopy="${k}">Copy</button></div><pre>${esc(rec.f[k])}</pre></div>`).join('')}
    </div>` : ''}`;
  fitDailyBoxes();
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(fitDailyBoxes);
}

function collectDailyForm(ep) {
  const frm = $('#dnform');
  if (!frm || frm.dataset.dnep !== ep) return null;
  const cur = dailyNoteOf(ep);
  const f = { ...cur.f };
  frm.querySelectorAll('textarea[data-dnk]').forEach(t => {
    const k = t.dataset.dnk, v = stripXmlCtrl(t.value || '');
    if (v.trim()) f[k] = v.slice(0, DAILY_MAX_FIELD); else delete f[k];
  });
  const dtVal = $('#dndate') ? $('#dndate').value : '';
  const tmVal = $('#dntime') ? $('#dntime').value : '';
  const date = isDailyDateOk(dtVal) ? dtVal : '';
  const time = isDailyTimeOk(tmVal) ? tmVal : '';
  return { ...cur, ep, bed: S.bed || cur.bed || '', date, time, f };
}
function requireDailyDateTime(rec, actionWord) {
  const okD = isDailyDateOk(rec && rec.date), okT = isDailyTimeOk(rec && rec.time);
  if ($('#dndate')) $('#dndate').classList.toggle('dn-req-miss', !okD);
  if ($('#dntime')) $('#dntime').classList.toggle('dn-req-miss', !okT);
  if (okD && okT) return '';
  if (!okD && !okT) { $('#dndate')?.focus(); return `Enter Note Date and Time (or tap Now) before ${actionWord}.`; }
  if (!okD) { $('#dndate')?.focus(); return `Enter Note Date before ${actionWord}.`; }
  $('#dntime')?.focus();
  return `Enter Note Time (or tap Now) before ${actionWord}.`;
}
function renderDailyNotePrint(bed, ep, noteType) {
  const rec = dailyNoteOf(ep);
  const tKey = noteType === 'hp' || noteType === 'prog' ? noteType : rec.type;
  const schema = DAILY_SCHEMAS[tKey] || DAILY_SCHEMAS.prog;
  // Look up bed facts strictly by stay ep so a reassigned bed never mixes two patients
  const r = beds().find(x => x.ep === ep) || (S.ep === ep ? S : { bed, wt:'', all:'', renal:'' });
  const bedLbl = r.bed || bed || '?';
  const dtDisp = fmtDailyDateTime(rec.date, rec.time);
  const f = formFor('note');
  const blocks = [
    el(`${f && f.frame ? `<div class="dn-prt-top"><h1>${esc(schema.title)}</h1><span class="dn-prt-dt"><b>Date/Time:</b> ${esc(dtDisp)}</span></div>` : ''}<p><b>Bed ${esc(bedLbl)}</b> · Stay ${esc(stayCode(ep))} · <b>Weight:</b> ${esc(r.wt ? r.wt + ' kg' : 'Not entered')} · <b>Allergies:</b> ${esc(allergyPrint(r.all))} · <b>Kidneys:</b> ${esc(r.renal || 'Not entered')}</p>`, 'cp')
  ];
  let count = 0;
  for (const k of schema.keys) {
    const val = String((rec.f && rec.f[k]) || '').trim();
    const autoLabsHtml = k === 'data' && typeof render24hLabsHtml === 'function' ? render24hLabsHtml(ep, true, rec.date) : '';
    if (!val && !autoLabsHtml) continue;
    count++;
    blocks.push(el(`<h4>${esc(DAILY_FIELDS[k].l)}</h4>`, 'hh'));
    if (autoLabsHtml) blocks.push(el(autoLabsHtml, 'cp'));
    if (val) val.split(/\r?\n/).forEach(line => { const p = el('', 't cp'); p.textContent = line || ' '; blocks.push(p); });
    if (k === 'cctime' && hasPositiveCcTime(val)) { const att = el('', 't cp dn-attest-prt'); att.textContent = CC_TIME_ATTEST; blocks.push(att); }
  }
  if (!count) blocks.push(el('<i>No sections filled in for this note type.</i>', 'cp'));
  blocks.push(el('<p style="margin-top:10px"><b>Provider Name / Signature / Date &amp; Time:</b> ____________________________________________</p>', 'cp'));
  if (f && f.frame) {
    const pg = [], [x0, y0, x1, y1] = f.frame;
    flow(blocks, () => {
      const p = noteSheet(f, true), d = el('', 'z cert');
      Object.assign(d.style, { left:x0 + 'in', top:y0 + 'in', width:(x1 - x0) + 'in', height:(y1 - y0) + 'in' });
      p.append(d, el(`Bed ${esc(bedLbl)} · Stay ${esc(stayCode(ep))} · ${esc(schema.short)}<span class="no" hidden></span>`, 'strip nf'));
      pg.push(p);
      return { p, b:d };
    });
    numberSheets(f, pg);
  } else {
    const makeDnPage = () => {
      const p = el(`<div class="hd"><div><div class="dn-prt-top"><h1>${esc(schema.title)}</h1><span class="dn-prt-dt"><b>Date/Time:</b> ${esc(dtDisp)}</span></div><p>EMR DOWNTIME NOTE. Not valid until signed, dated and timed.</p></div><div class="stk">PATIENT LABEL (verify wristband)<br><b style="font-size:12pt">Bed ${esc(bedLbl)} · Stay ${esc(stayCode(ep))}</b></div></div><div class="bd"></div>
      <div class="sg"><p>Provider signature ______________________________ &nbsp; Printed name / ID ____________________________</p><p>Date ______________ &nbsp; Time ____________</p><div class="ft"><span>Downtime Daily Note (App v${APP_VERSION})</span><span>Bed ${esc(bedLbl)} · Stay ${esc(stayCode(ep))}</span><span class="no"></span></div></div>`, 'pg');
      return { p, b: p.querySelector('.bd') };
    };
    flow(blocks, makeDnPage);
  }
}

function buildDailyNoteDocx(bed, ep, rec) {
  const x = s => stripXmlCtrl(s).replace(/[&<>"]/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;' }[c]));
  const schema = DAILY_SCHEMAS[rec.type] || DAILY_SCHEMAS.prog;
  const runs = (txt, bold, sz) => {
    const lines = stripXmlCtrl(txt).replace(/\r\n/g, '\n').split('\n');
    const rPr = `<w:rPr>${bold ? '<w:b/>' : ''}<w:sz w:val="${sz}"/></w:rPr>`;
    return `<w:r>${rPr}${lines.map((l, i) => `${i ? '<w:br/>' : ''}<w:t xml:space="preserve">${x(l)}</w:t>`).join('')}</w:r>`;
  };
  const para = (txt, bold, sz = 22) => `<w:p>${runs(txt, bold, sz)}</w:p>`;
  const isDemo = typeof PACK_CONFIG !== 'undefined' && !!PACK_CONFIG.demo;
  const demoBar = isDemo ? para('EDUCATIONAL DEMO — FAKE PATIENTS — NOT FOR CLINICAL USE', true, 24) : '';
  const secs = schema.keys.map(k => {
    const v = String((rec.f && rec.f[k]) || '').trim();
    const autoTxt = k === 'data' && typeof format24hLabsText === 'function' ? format24hLabsText(ep, rec.date) : '';
    const attestTxt = k === 'cctime' && hasPositiveCcTime(v) ? CC_TIME_ATTEST : '';
    const combined = [autoTxt && `Last 24h Labs:\n${autoTxt}`, v, attestTxt].filter(Boolean).join('\n');
    return combined ? para(DAILY_FIELDS[k].l, true, 24) + para(combined, false, 20) : '';
  }).join('') || para('No sections filled in for this note type.', false, 21);
  const dtDisp = fmtDailyDateTime(rec.date, rec.time);
  const body = demoBar + para(`${schema.title}   —   Date/Time: ${dtDisp}`, true, 28)
    + para(`Bed ${bed || '____'} · Stay ${stayCodeOf(ep)}`, false, 18)
    + secs
    + para('Clinician Signature: ______________________________   Date / Time: __________________', false, 21);
  const isA4 = typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.paper === 'a4';
  const pgSz = isA4 ? '<w:pgSz w:w="11906" w:h="16838"/>' : '<w:pgSz w:w="12240" w:h="15840"/>';
  const hdrRef = isDemo ? '<w:headerReference w:type="default" r:id="rId1"/>' : '';
  const H0 = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const O = 'application/vnd.openxmlformats-officedocument.wordprocessingml.';
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
  const files = [
    ['[Content_Types].xml', `${H0}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${O}document.main+xml"/>${isDemo ? `<Override PartName="/word/header1.xml" ContentType="${O}header+xml"/>` : ''}</Types>`],
    ['_rels/.rels', `${H0}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}officeDocument" Target="word/document.xml"/></Relationships>`],
    ['word/document.xml', `${H0}<w:document ${W} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${body}<w:sectPr>${hdrRef}${pgSz}<w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080" w:header="420" w:footer="420"/></w:sectPr></w:body></w:document>`]
  ];
  if (isDemo) {
    files.push(['word/_rels/document.xml.rels', `${H0}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}header" Target="header1.xml"/></Relationships>`]);
    files.push(['word/header1.xml', `${H0}<w:hdr ${W}><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:b/><w:color w:val="B91C1C"/><w:sz w:val="18"/></w:rPr><w:t xml:space="preserve">EDUCATIONAL DEMO — FAKE PATIENTS — NOT FOR CLINICAL USE</w:t></w:r></w:p></w:hdr>`]);
  }
  return zipBytes(files);
}
function saveDailyFromUI(quiet, forceOverwrite = false) {
  if (typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.demo) return { err:'Daily Note editing is disabled in Educational Demo mode.' };
  if (!S.ep || bedProblem(S.bed)) return { err:'Choose or enter a bed first.' };
  if (bedQuestion()) return { err: bedQuestion() };
  const frm = $('#dnform');
  if (!frm || frm.dataset.dnep !== S.ep) return { err:'The active patient changed — reopen this bed\'s Daily Note before saving.' };
  const storedNow = dailyNoteOf(S.ep);
  const formUpd = Number(frm.dataset.dnupd || 0);
  if (!forceOverwrite && storedNow.upd && storedNow.upd > formUpd) {
    return { err:'This Daily Note was updated in another tab. Refresh or copy your text before saving so the newer edits are not overwritten.', stale:true };
  }
  const rec = collectDailyForm(S.ep);
  if (!rec) return { err:'The active patient changed — reopen this bed\'s Daily Note before saving.' };
  const hits = idHits({ bed:S.bed, wt:'', ht:'', all:'', renal:'', orders:[], notes:{ dnote: rec.f } });
  if (hits.length) return { err:`REMOVE THE PATIENT IDENTIFIER first: this looks like ${hits.join(' and ')}.` };
  if (!bedRec(S.bed) || bedRec(S.bed).ep !== S.ep) {
    if (idHits({ bed:S.bed, wt:S.wt, ht:S.ht, all:S.all, renal:S.renal, orders:[], notes:{} }).length) return { err:'Remove the patient identifier from the patient details panel before saving.' };
    if (!rememberBed(S, true)) return { err:'Could not save bed record (storage full or locked).' };
  }
  if (!saveDailyNote(S.ep, rec)) return { err:'Browser storage is full or locked. Could not save note.' };
  if ($('#dnerr')) $('#dnerr').textContent = '';
  document.querySelectorAll('.dn-inline-err').forEach(x => x.remove());
  if ($('#dnstatus')) { $('#dnstatus').classList.remove('dn-unsaved'); $('#dnstatus').textContent = `Saved just now${me() ? ` by ${me()}` : ''}`; }
  return { ok:true, rec };
}
function flushDailyNote(interactive = false) {
  clearTimeout(window._dnSaveT);
  window._dnSaveT = 0;
  if (!dnDirty || (typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.demo)) return true;
  const frm = $('#dnform');
  if (!frm || !S || !S.ep || frm.dataset.dnep !== S.ep || bedProblem(S.bed)) { dnDirty = false; return true; }
  const res = saveDailyFromUI(true);
  if (res && res.err) {
    if ($('#dnerr')) $('#dnerr').textContent = res.err;
    if (interactive) {
      if (!confirm(`Your unsaved Daily Note edit could NOT be saved:\n${res.err}\n\nOK: Leave anyway and discard unsaved edits.\nCancel: Stay here so you can fix or copy your text.`)) return false;
      dnDirty = false;
    }
    return !interactive;
  }
  dnDirty = false;
  return true;
}

/* ---- B.6: Security & Data Handling Drawer, HIPAA / Vault Mode (Sign-On, AES-GCM, Idle Lock, Access Log) & Guided End-of-Downtime Wipe ---- */
let vaultKey = null, vaultDekRaw = null, activeVaultUser = null, lastVaultUserInit = '', vaultSaveTimer = 0, vaultEncrypted = false, vaultDirtySeq = 0, vaultDirtyMem = false, vaultSnapErr = '', vaultQueue = Promise.resolve(), vaultLastActive = Date.now(), auditPrintedAt = 0, auditLastEntryT = 0, vaultUnlockBusy = false, vaultAdminBusy = false, vaultLockBusy = false, pendingStarterNote = '', idleSavedMsg = '', inMemDailyDraft = null, inMemOrderEd = null;
const AUDIT_MAX = 5000, AUDIT_WARN = 4000, IDLE_CHOICES = [2, 3, 5, 10], STARTER_ALPHA = 'ACDEFGHJKLMNPQRTUVWXY34679', STARTER_TTL = 24 * 3600e3;
const VAULT_META_KEYS = [VAULT, VAULT_DATA, VAULT_DIRTY, VAULT_OWNER, VAULT_STRIPPED, VAULT_TRY, VAULT_PENDING_LOG];
const SNAP_FULL_MSG = 'Browser storage is nearly full — vault backup could not save. Print or clear archived packets before locking.';
const tabOwnerId = String(Date.now()) + ':' + Math.random().toString(36).slice(2, 8);
const isStation = () => !!document.querySelector('meta[name="icu-station"]');
const isDemoPack = () => typeof PACK_CONFIG !== 'undefined' && !!PACK_CONFIG.demo;
const readVaultMeta = () => { try { return JSON.parse(localStorage.getItem(VAULT) || 'null'); } catch { return null; } };
const clearVaultKeys = () => VAULT_META_KEYS.forEach(k => localStorage.removeItem(k));
const vaultLeadsText = meta => Object.keys((meta && meta.users) || {}).filter(k => meta.users[k].lead).sort().join(', ');
const starterNoteHtml = (init, code, isReset) => `${isReset ? 'New o' : 'O'}ne-time starter code for <b>${esc(init)}</b>: <b>${esc(code)}</b>.<br>Give this code in person. It works once, expires in 24 hours, and is hidden when you close this box.`;
const closeSecDlg = () => { pendingStarterNote = ''; idleSavedMsg = ''; $('#secdlg')?.close(); };
const vaultEnabled = () => { try { return !SYNC && !isStation() && !isDemoPack() && !!localStorage.getItem(VAULT); } catch { return false; } };
const vaultIsV2 = () => { const m = readVaultMeta(); return !!(m && m.v === 2 && m.users && typeof m.users === 'object'); };
const vaultIdleMin = () => { const m = readVaultMeta(); const n = m && Number(m.idleMin); return IDLE_CHOICES.includes(n) ? n : 3; };
const vaultActiveUser = () => activeVaultUser;
const vaultSnapWarning = () => vaultSnapErr;
const isVaultLead = () => !vaultEnabled() || !vaultIsV2() || !!(activeVaultUser && activeVaultUser.lead);
const vaultOwnerMatches = () => { try { return localStorage.getItem(VAULT_OWNER) === tabOwnerId; } catch { return false; } };
const vaultBlocked = () => vaultEnabled() && (!vaultKey || !vaultOwnerMatches());
const genStarterCode = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, b => STARTER_ALPHA[b % STARTER_ALPHA.length]).join('');
};
function clearVaultMemory() {
  if (vaultDekRaw) { try { vaultDekRaw.fill(0); } catch {} }
  vaultDekRaw = null; vaultKey = null; activeVaultUser = null; pendingStarterNote = ''; idleSavedMsg = '';
  clearTimeout(vaultSaveTimer); vaultEncrypted = false;
}
const isClinicalKey = k => [KEY, BED, COURSE, COURSE_DRAFT, DNOTE, LABS, NURSE_ST].some(p => k.startsWith(p)) || k === AUDIT_LOG;
async function deriveVaultKey(pin, saltB64) {
  const base = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name:'PBKDF2', hash:'SHA-256', salt:unb64(saltB64), iterations:600000 }, base, { name:'AES-GCM', length:256 }, false, ['encrypt', 'decrypt']);
}
async function importAesKey(rawBytes) {
  return crypto.subtle.importKey('raw', rawBytes, { name:'AES-GCM' }, false, ['encrypt', 'decrypt']);
}
async function vaultEncryptPayload(k, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12)), ct = new Uint8Array(await crypto.subtle.encrypt({ name:'AES-GCM', iv }, k, enc.encode(JSON.stringify(obj))));
  return { iv: b64(iv), ct: b64(ct) };
}
async function vaultDecryptPayload(k, rec) {
  const pt = await crypto.subtle.decrypt({ name:'AES-GCM', iv:unb64(rec.iv) }, k, unb64(rec.ct));
  return JSON.parse(new TextDecoder().decode(pt));
}
async function wrapDekForSecret(secret, rawDek, claims = null) {
  const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
  const kek = await deriveVaultKey(secret, salt);
  const payload = { ok:'ICUDT-VAULT-OK', dek: b64(rawDek), ...(claims ? { i: claims.i, r: claims.r, lead: claims.lead ? 1 : 0 } : {}) };
  const wrap = await vaultEncryptPayload(kek, payload);
  return { salt, wrap };
}
async function unwrapDekWithSecret(secret, salt, wrapRec) {
  try {
    const kek = await deriveVaultKey(secret, salt);
    const out = await vaultDecryptPayload(kek, wrapRec);
    if (!out || out.ok !== 'ICUDT-VAULT-OK' || typeof out.dek !== 'string') return null;
    const raw = unb64(out.dek);
    if (raw.length !== 32) return null;
    return { raw, i: typeof out.i === 'string' ? out.i : '', r: out.r === 'RN' ? 'RN' : (out.r === 'MD/APP' ? 'MD/APP' : ''), lead: out.lead === 1 || out.lead === 0 ? out.lead : null };
  } catch { return null; }
}
function readVaultTry() { try { const x = JSON.parse(localStorage.getItem(VAULT_TRY) || 'null'); return x && Number.isFinite(x.n) ? x : { n:0, t:0 }; } catch { return { n:0, t:0 }; } }
function saveVaultTry(x) { try { localStorage.setItem(VAULT_TRY, JSON.stringify(x)); return true; } catch { return false; } }
function auditEntries() {
  try { const a = JSON.parse(localStorage.getItem(AUDIT_LOG) || 'null'); return Array.isArray(a) ? a : []; } catch { return []; }
}
function saveAuditEntries(list) {
  try { localStorage.setItem(AUDIT_LOG, JSON.stringify(list)); return true; } catch { vaultSnapErr = 'Browser storage is full — Access Log entry could not be saved. Print and clear archived packets.'; showLocalBar(); return false; }
}
function queueLockedAudit(byInit, what) {
  if (isStation() || isDemoPack() || !vaultEnabled()) return;
  try {
    const cur = JSON.parse(localStorage.getItem(VAULT_PENDING_LOG) || '[]');
    const arr = Array.isArray(cur) ? cur : [];
    const byS = String(byInit || '-').slice(0, 6), wS = String(what || '').slice(0, 160);
    // Avoid flooding out real failed attempts if someone spams clicks during lockout
    const last = arr[arr.length - 1];
    if (last && /rate-limited/i.test(wS) && /rate-limited/i.test(last.what) && last.by === byS && Math.abs(clock() - (last.t || 0)) < 60e3) return;
    arr.push({ t: clock(), by: byS, role: '-', bed: '', what: wS });
    if (arr.length > 200) arr.splice(0, arr.length - 199, { t: clock(), by: '-', role: '-', bed: '', what: 'OLDER LOCK-SCREEN ENTRIES DROPPED: queue exceeded 200 entries' });
    localStorage.setItem(VAULT_PENDING_LOG, JSON.stringify(arr));
  } catch {}
}
function drainPendingAudit() {
  let pending = [];
  try {
    const raw = JSON.parse(localStorage.getItem(VAULT_PENDING_LOG) || '[]');
    if (Array.isArray(raw) && raw.length) pending = raw;
  } catch { try { localStorage.removeItem(VAULT_PENDING_LOG); } catch {} return; }
  if (!pending.length) { try { localStorage.removeItem(VAULT_PENDING_LOG); } catch {} return; }
  const list = auditEntries().concat(pending).sort((a, b) => (a.t || 0) - (b.t || 0));
  if (list.length > AUDIT_MAX) list.splice(0, list.length - AUDIT_MAX + 1, { t: clock(), by: '-', role: '-', bed: '', what: 'OLDER ENTRIES DROPPED: access log reached capacity without being printed and cleared' });
  if (saveAuditEntries(list)) {
    auditLastEntryT = Math.max(auditLastEntryT, ...list.map(x => x.t || 0));
    try { localStorage.removeItem(VAULT_PENDING_LOG); } catch {}
    markVaultDirty();
  }
}
function auditLog(what, bed = '') {
  if (isStation() || isDemoPack() || !vaultEnabled() || vaultBlocked() || wiped()) return;
  const list = auditEntries();
  const who = activeVaultUser ? activeVaultUser.i : (me() || '-');
  const role = activeVaultUser ? activeVaultUser.r : currentRole();
  const nowT = clock();
  list.push({ t: nowT, by: who, role, bed: String(bed || '').slice(0, 12), what: String(what || '').slice(0, 160) });
  if (list.length > AUDIT_MAX) list.splice(0, list.length - AUDIT_MAX + 1, { t: nowT, by: '-', role: '-', bed: '', what: 'OLDER ENTRIES DROPPED: access log reached capacity without being printed and cleared' });
  if (saveAuditEntries(list)) { auditLastEntryT = Math.max(auditLastEntryT, nowT); markVaultDirty(); }
}
const isAuditFreshPrinted = () => {
  const list = auditEntries();
  const maxT = Math.max(auditLastEntryT, ...list.map(x => x.t || 0));
  return !!(auditPrintedAt && (!maxT || auditPrintedAt >= maxT));
};
function markAuditPrinted() {
  const list = auditEntries();
  const maxT = Math.max(clock(), auditLastEntryT, ...list.map(x => x.t || 0));
  auditPrintedAt = maxT;
}
function clearAuditLog() {
  if (!isVaultLead()) return 'Only a Lead can clear the Access Log.';
  const who = activeVaultUser ? activeVaultUser.i : (me() || '-');
  const role = activeVaultUser ? activeVaultUser.r : currentRole();
  const wasPrinted = isAuditFreshPrinted();
  const nowT = clock();
  const ok = saveAuditEntries([{ t: nowT, by: who, role, bed: '', what: wasPrinted ? 'Access log cleared (printed prior)' : 'Access log cleared (NOT printed in this session)' }]);
  if (!ok) return 'Could not update browser storage.';
  auditPrintedAt = 0;
  auditLastEntryT = nowT;
  markVaultDirty();
  return '';
}
function renderAccessLogPrint() {
  const root = $('#print'); root.innerHTML = '';
  const list = auditEntries().slice().reverse();
  const rows = list.map(x => `<tr><td>${esc(when(x.t || clock()))}</td><td><b>${esc(x.by || '-')}</b>${x.role && x.role !== '-' ? ` (${esc(x.role)})` : ''}</td><td>${esc(x.bed || '')}</td><td>${esc(x.what || '')}</td></tr>`);
  paginateTable(root, rows, () => el(`<div class="covhd"><b>LOCAL ACCESS LOG — HIPAA / VAULT MODE</b><span class="pgnum"></span></div>
    <p class="covwarn"><b>LOCAL AUDIT RECORD (newest first).</b> File per hospital downtime policy before clearing or running End-of-Downtime wipe. Printed ${esc(stamp())} · App v${APP_VERSION}</p>
    <table class="rtbl"><thead><tr><th style="width:22%">When</th><th style="width:16%">User / Role</th><th style="width:10%">Bed</th><th style="width:52%">Action</th></tr></thead><tbody></tbody></table>`, 'pg'));
}
function markVaultDirty() {
  if (!vaultEnabled() || vaultBlocked()) return;
  vaultEncrypted = false;
  vaultDirtyMem = true;
  try { localStorage.setItem(VAULT_DIRTY, String(Date.now()) + ':' + (++vaultDirtySeq)); }
  catch { vaultSnapErr = SNAP_FULL_MSG; showLocalBar(); }
  scheduleVaultSync();
}
function scheduleVaultSync() {
  if (!vaultKey || !vaultEnabled() || !vaultOwnerMatches()) return;
  clearTimeout(vaultSaveTimer);
  const flagFull = () => { vaultSnapErr = SNAP_FULL_MSG; showLocalBar(); };
  vaultSaveTimer = setTimeout(() => {
    vaultSnapshotToDisk(false).then(ok => {
      if (!ok && vaultEnabled() && vaultKey && vaultOwnerMatches() && !localStorage.getItem(VAULT_DIRTY)) flagFull();
    }).catch(flagFull);
  }, 0);
}
async function _vaultSnapshotCore(stripPlaintext) {
  if (!vaultKey || !vaultEnabled() || !vaultOwnerMatches() || wiped()) return false;
  const seq = localStorage.getItem(VAULT_DIRTY) || '0';
  const dump = {};
  Object.keys(localStorage).filter(isClinicalKey).forEach(k => { dump[k] = localStorage.getItem(k); });
  const encRec = await vaultEncryptPayload(vaultKey, dump);
  if (!vaultOwnerMatches() || wiped()) return false;
  const nowSeq = localStorage.getItem(VAULT_DIRTY) || '0';
  if (nowSeq !== seq) return false;
  try { localStorage.setItem(VAULT_DATA, JSON.stringify(encRec)); }
  catch {
    vaultSnapErr = 'Browser storage is full — encrypted vault backup could not save. Print or delete archived packets to free space.';
    showLocalBar();
    return false;
  }
  localStorage.removeItem(VAULT_DIRTY);
  vaultDirtyMem = false;
  vaultEncrypted = true;
  if (vaultSnapErr) { vaultSnapErr = ''; showLocalBar(); }
  if (stripPlaintext && !localStorage.getItem(VAULT_DIRTY) && !vaultDirtyMem) {
    localStorage.setItem(VAULT_STRIPPED, '1');
    Object.keys(localStorage).filter(isClinicalKey).forEach(k => localStorage.removeItem(k));
  }
  return true;
}
function vaultSnapshotToDisk(stripPlaintext) {
  const run = () => _vaultSnapshotCore(stripPlaintext);
  vaultQueue = vaultQueue.then(run, run);
  return vaultQueue;
}
async function enableLocalVault(pin, opts = {}) {
  if (isDemoPack()) return 'HIPAA / Vault Mode is disabled in Educational Demo mode.';
  if (vaultEnabled()) return 'HIPAA / Vault Mode is already enabled.';
  const init = String(opts.initials ?? '').trim().toUpperCase();
  const role = opts.role === 'RN' ? 'RN' : 'MD/APP';
  const idleMin = IDLE_CHOICES.includes(+opts.idleMin) ? +opts.idleMin : 3;
  if (!/^[A-Z]{2,4}$/.test(init)) return 'Enter your initials (2 to 4 letters).';
  if (!pin || pin.length < 6) return 'Use a passphrase of at least 6 characters (a short 4-digit PIN is easily guessed offline).';
  if (opts.confirmPin !== undefined && pin !== opts.confirmPin) return 'The two passphrases do not match.';
  const prevAudit = localStorage.getItem(AUDIT_LOG);
  const rollback = () => {
    try {
      clearVaultKeys();
      if (prevAudit === null) localStorage.removeItem(AUDIT_LOG); else localStorage.setItem(AUDIT_LOG, prevAudit);
    } catch {}
    vaultSnapErr = ''; vaultDirtyMem = false;
    clearVaultMemory();
  };
  try {
    const rawDek = crypto.getRandomValues(new Uint8Array(32));
    const wrapped = await wrapDekForSecret(pin, rawDek, { i: init, r: role, lead: 1 });
    if (vaultEnabled() || wiped()) { rawDek.fill(0); return 'HIPAA / Vault Mode was already enabled in another tab.'; }
    const k = await importAesKey(rawDek);
    const meta = { v: 2, idleMin, users: { [init]: { r: role, lead: 1, salt: wrapped.salt, wrap: wrapped.wrap } } };
    localStorage.setItem(VAULT_OWNER, tabOwnerId);
    localStorage.setItem(VAULT, JSON.stringify(meta));
    localStorage.removeItem(VAULT_STRIPPED);
    localStorage.removeItem(VAULT_TRY);
    localStorage.removeItem(VAULT_PENDING_LOG);
    localStorage.setItem(VAULT_DIRTY, String(Date.now()) + ':init');
    vaultKey = k;
    vaultDekRaw = rawDek;
    activeVaultUser = { i: init, r: role, lead: 1 };
    lastVaultUserInit = init;
    vaultLastActive = Date.now();
    vaultSnapErr = '';
    setMe(init);
    setRoleLocal(role);
    auditLog(`HIPAA / Vault Mode enabled (${idleMin}-min idle lock)`);
    const okSnap = await vaultSnapshotToDisk(false).catch(() => false);
    if (!okSnap) { rollback(); return 'Could not encrypt vault snapshot (check browser storage space). HIPAA / Vault Mode was NOT enabled.'; }
    showLocalBar();
    render();
    return '';
  } catch {
    rollback();
    return 'Browser storage is full — could not enable HIPAA / Vault Mode. Existing clinical data was left untouched.';
  }
}
async function wrapStarterEntry(init, role, lead) {
  const code = genStarterCode(), dekCopy = new Uint8Array(vaultDekRaw);
  try {
    const wrapped = await wrapDekForSecret(code, dekCopy, { i: init, r: role, lead: lead ? 1 : 0 });
    return { code, entry: { r: role, lead: lead ? 1 : 0, salt: wrapped.salt, onceWrap: wrapped.wrap, exp: clock() + STARTER_TTL } };
  } finally { dekCopy.fill(0); }
}
async function addVaultUser(rawInit, role, lead) {
  if (!vaultIsV2() || vaultBlocked() || !vaultDekRaw) return { err:'Unlock HIPAA / Vault Mode first.' };
  if (!isVaultLead()) return { err:'Only a Lead can add users.' };
  const init = String(rawInit || '').trim().toUpperCase();
  if (!/^[A-Z]{2,4}$/.test(init)) return { err:'Enter 2 to 4 letters for initials.' };
  const r = role === 'RN' ? 'RN' : 'MD/APP';
  const meta0 = readVaultMeta();
  if (!meta0 || !meta0.users) return { err:'Vault metadata unavailable.' };
  if (meta0.users[init]) return { err:`${init} is already on this device. Use Reset Passphrase or add a middle initial.` };
  try {
    const { code, entry } = await wrapStarterEntry(init, r, lead);
    if (!vaultIsV2() || vaultBlocked() || !isVaultLead() || wiped()) return { err:'Session locked before user could be added.' };
    const meta = readVaultMeta();
    if (!meta || !meta.users) return { err:'Vault metadata unavailable.' };
    if (meta.users[init]) return { err:`${init} was already added.` };
    meta.users[init] = entry;
    localStorage.setItem(VAULT, JSON.stringify(meta));
    auditLog(`Added user ${init} (${r}${lead ? ', lead' : ''})`);
    return { ok:true, init, code };
  } catch { return { err:'Could not save user (browser storage may be full).' }; }
}
async function resetVaultUser(init) {
  if (!vaultIsV2() || vaultBlocked() || !vaultDekRaw) return { err:'Unlock HIPAA / Vault Mode first.' };
  if (!isVaultLead()) return { err:'Only a Lead can reset passphrases.' };
  const meta0 = readVaultMeta();
  if (!meta0 || !meta0.users || !meta0.users[init]) return { err:'User not found.' };
  if (activeVaultUser && activeVaultUser.i === init) {
    const otherLeads = Object.entries(meta0.users).filter(([k, u]) => k !== init && u.lead && u.wrap);
    if (!otherLeads.length) return { err:'You are the only active Lead on this device. Add another Lead first before resetting your own passphrase so you cannot lock yourself out.' };
  }
  const u0 = meta0.users[init];
  try {
    const { code, entry } = await wrapStarterEntry(init, u0.r === 'RN' ? 'RN' : 'MD/APP', !!u0.lead);
    if (!vaultIsV2() || vaultBlocked() || !isVaultLead() || wiped()) return { err:'Session locked before passphrase could be reset.' };
    const meta = readVaultMeta();
    if (!meta || !meta.users || !meta.users[init]) return { err:'User no longer exists.' };
    meta.users[init] = entry;
    localStorage.setItem(VAULT, JSON.stringify(meta));
    auditLog(`Reset passphrase for ${init}`);
    return { ok:true, init, code };
  } catch { return { err:'Could not update user (browser storage may be full).' }; }
}
function removeVaultUser(init) {
  if (!vaultIsV2() || vaultBlocked()) return 'Unlock HIPAA / Vault Mode first.';
  if (!isVaultLead()) return 'Only a Lead can remove users.';
  if (activeVaultUser && activeVaultUser.i === init) return 'Ask another Lead to remove your own account.';
  const meta = readVaultMeta();
  if (!meta || !meta.users || !meta.users[init]) return 'User not found.';
  const leads = Object.entries(meta.users).filter(([k, u]) => k !== init && u.lead);
  if (!leads.length) return 'At least one Lead must remain on this device.';
  try {
    delete meta.users[init];
    localStorage.setItem(VAULT, JSON.stringify(meta));
    auditLog(`Removed user ${init}`);
    return '';
  } catch { return 'Could not update browser storage.'; }
}
function setVaultIdleMin(mins) {
  if (!vaultIsV2() || vaultBlocked() || !isVaultLead()) return 'Only a Lead can change the idle lock timeout.';
  const m = +mins;
  if (!IDLE_CHOICES.includes(m)) return 'Invalid timeout.';
  const meta = readVaultMeta();
  if (!meta) return 'Vault not set.';
  try {
    meta.idleMin = m;
    localStorage.setItem(VAULT, JSON.stringify(meta));
    auditLog(`Idle lock timeout changed to ${m} min`);
    return '';
  } catch { return 'Could not save timeout.'; }
}
function unlockLocalVault(pin, opts = {}) {
  const run = async () => {
    const meta = readVaultMeta(); if (!meta) return 'Vault not set.';
    const initClean = String(opts.initials || '').trim().toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4) || '-';
    const tr0 = readVaultTry();
    if (tr0.n >= 5 && Math.abs(Date.now() - tr0.t) < 60e3) {
      queueLockedAudit(initClean, 'Sign-on rate-limited (5 wrong tries)');
      return 'Too many wrong tries. Wait one minute.';
    }
    const failTry = (who, msgTxt, auditWhat = 'Failed sign-on attempt') => {
      const curTr = readVaultTry();
      const nextN = (curTr.n >= 5 && Math.abs(Date.now() - curTr.t) >= 60e3) ? 1 : Math.min(curTr.n + 1, 5);
      const saved = saveVaultTry({ n: nextN, t: Date.now() });
      queueLockedAudit(who || '-', auditWhat);
      return saved ? msgTxt : `${msgTxt} (Warning: browser storage is full — retry counter could not save.)`;
    };
    let k = null, rawDek = null, signedUser = null, firstTime = false;
    if (meta.v === 2 && meta.users && typeof meta.users === 'object') {
      const init = String(opts.initials || '').trim().toUpperCase();
      if (!/^[A-Z]{2,4}$/.test(init)) return 'Enter your initials (2 to 4 letters).';
      const u = meta.users[init];
      if (!u) return failTry(init, 'Unknown initials or wrong passphrase.', 'Failed sign-on (unknown initials)');
      if (u.onceWrap && !u.wrap) {
        if (u.exp && clock() > u.exp) return 'This starter code expired after 24 hours. Ask a Lead to click Reset for a fresh starter code.';
        const codeIn = String(pin || '').trim().toUpperCase();
        const newPin = String(opts.newPin || ''), newPin2 = String(opts.newPin2 || '');
        if (!codeIn) return 'Enter the 8-character starter code given by a Lead.';
        const res = await unwrapDekWithSecret(codeIn, u.salt, u.onceWrap);
        if (!res) return failTry(init, 'Wrong starter code. Ask a Lead for a new one.', 'Failed starter-code attempt');
        if (res.i && res.i !== init) { res.raw.fill(0); return 'Account credentials did not match initials.'; }
        rawDek = res.raw;
        const authRole = res.r || (u.r === 'RN' ? 'RN' : 'MD/APP');
        const authLead = res.lead !== null ? !!res.lead : !!u.lead;
        if (newPin.length < 6 || newPin.toUpperCase() === codeIn) { rawDek.fill(0); return 'Choose a new passphrase of at least 6 characters (different from the starter code).'; }
        if (newPin !== newPin2) { rawDek.fill(0); return 'The two new passphrases do not match.'; }
        try {
          const wrapped = await wrapDekForSecret(newPin, rawDek, { i: init, r: authRole, lead: authLead ? 1 : 0 });
          const freshMeta = readVaultMeta();
          const fu = freshMeta && freshMeta.v === 2 && freshMeta.users && freshMeta.users[init];
          if (!fu || !fu.onceWrap || fu.wrap || fu.salt !== u.salt || fu.onceWrap.ct !== u.onceWrap.ct) {
            rawDek.fill(0); return 'Starter code was reset or replaced while signing on. Ask a Lead and try again.';
          }
          freshMeta.users[init] = { r: authRole, lead: authLead ? 1 : 0, salt: wrapped.salt, wrap: wrapped.wrap };
          localStorage.setItem(VAULT, JSON.stringify(freshMeta));
          firstTime = true;
          signedUser = { i: init, r: authRole, lead: authLead };
        } catch { rawDek.fill(0); return 'Could not save your new passphrase (browser storage full).'; }
      } else {
        if (!pin) return 'Enter your passphrase.';
        const res = await unwrapDekWithSecret(pin, u.salt, u.wrap);
        if (!res) return failTry(init, 'Wrong passphrase.');
        if (res.i && res.i !== init) { res.raw.fill(0); return 'Account credentials did not match initials.'; }
        rawDek = res.raw;
        const freshMeta = readVaultMeta();
        const fu = freshMeta && freshMeta.v === 2 && freshMeta.users && freshMeta.users[init];
        if (!fu || !fu.wrap || fu.salt !== u.salt) {
          rawDek.fill(0); return 'Account changed or removed while signing on. Try again.';
        }
        const authRole = res.r || (fu.r === 'RN' ? 'RN' : 'MD/APP');
        const authLead = res.lead !== null ? !!res.lead : !!fu.lead;
        signedUser = { i: init, r: authRole, lead: authLead };
      }
      k = await importAesKey(rawDek);
    } else {
      try {
        k = await deriveVaultKey(pin, meta.salt);
        const chk = await vaultDecryptPayload(k, meta.check);
        if (!chk || chk.ok !== 'ICUDT-VAULT-OK') return failTry('-', 'Wrong passphrase.');
        const freshMeta = readVaultMeta();
        if (!freshMeta || freshMeta.v !== 1) return 'Vault state changed while unlocking. Try again.';
      } catch { return failTry('-', 'Wrong passphrase.'); }
    }
    try {
      localStorage.setItem(VAULT_OWNER, tabOwnerId);
      const gen0 = localStorage.getItem(WIPE) || '0', dirty0 = localStorage.getItem(VAULT_DIRTY) || '', stripped0 = !!localStorage.getItem(VAULT_STRIPPED);
      const raw = JSON.parse(localStorage.getItem(VAULT_DATA) || 'null');
      const hasLocalClinical = Object.keys(localStorage).some(isClinicalKey);
      if ((dirty0 && !stripped0) || (!raw && hasLocalClinical)) {
        // Newer un-snapshotted working state (or missing VAULT_DATA with intact local keys) is authoritative — never wipe it!
        vaultKey = k;
        vaultDekRaw = rawDek;
      } else {
        const dump = raw && raw.iv && raw.ct ? await vaultDecryptPayload(k, raw) : {};
        if (!vaultOwnerMatches() || (localStorage.getItem(WIPE) || '0') !== gen0 || (localStorage.getItem(VAULT_DIRTY) || '') !== dirty0) {
          if (rawDek) rawDek.fill(0);
          return 'Vault state changed while unlocking. Try again.';
        }
        const overlay = {};
        if (stripped0) Object.keys(localStorage).filter(isClinicalKey).forEach(key => { overlay[key] = localStorage.getItem(key); });
        Object.keys(localStorage).filter(isClinicalKey).forEach(key => localStorage.removeItem(key));
        Object.entries(dump).forEach(([key, val]) => { if (isClinicalKey(key) && typeof val === 'string') localStorage.setItem(key, val); });
        Object.entries(overlay).forEach(([key, val]) => { if (typeof val === 'string') localStorage.setItem(key, val); });
        localStorage.removeItem(VAULT_STRIPPED);
        localStorage.removeItem(VAULT_DIRTY);
        vaultKey = k;
        vaultDekRaw = rawDek;
      }
      saveVaultTry({ n: 0, t: 0 });
      vaultLastActive = Date.now();
      let switched = false;
      if (signedUser) {
        switched = !!(lastVaultUserInit && lastVaultUserInit !== signedUser.i);
        if (switched) {
          if ($('#dlg')?.open) $('#dlg').close();
          if ($('#labdlg')?.open) $('#labdlg').close();
          if (typeof labResetDraft === 'function') { labResetDraft('', false); if (typeof labState !== 'undefined') labState.entryOpen = null; }
          inMemDailyDraft = null; inMemOrderEd = null; dnDirty = false;
          picks.clear(); prev = null; msg = ''; startNew(); tab = 'beds';
        }
        lastVaultUserInit = signedUser.i;
        activeVaultUser = signedUser;
        setMe(signedUser.i);
        setRoleLocal(signedUser.r);
      }
      if (typeof purge === 'function') purge();
      drainPendingAudit();
      auditLog(firstTime ? 'Signed on (first-time setup)' : switched ? 'Switched user / signed on' : 'Signed on');
      const okSnap = await _vaultSnapshotCore(false).catch(() => false);
      if (!okSnap) {
        // Stay unlocked in storage-full recovery mode instead of locking clinicians out of their own chart!
        vaultSnapErr = 'Browser storage is full — your edits are open but could not be backed up to the encrypted vault yet. Print or delete archived packets, then lock again.';
      } else {
        vaultSnapErr = '';
      }
      if (signedUser && signedUser.r === 'RN' && ['orders', 'sets'].includes(tab)) {
        allBeds = true; tab = 'beds';
      }
      showLocalBar();
      return '';
    } catch {
      if (rawDek && rawDek !== vaultDekRaw) rawDek.fill(0);
      clearVaultMemory();
      return 'Vault data could not be restored from browser storage (storage may be full or corrupted).';
    }
  };
  vaultQueue = vaultQueue.then(run, run);
  return vaultQueue;
}
async function disableLocalVault() {
  if (vaultEnabled() && !vaultKey) return 'Unlock HIPAA / Vault Mode first.';
  if (!isVaultLead()) return 'Only a Lead can disable HIPAA / Vault Mode.';
  drainPendingAudit();
  auditLog('HIPAA / Vault Mode disabled');
  clearVaultKeys();
  setMe('');
  vaultSnapErr = ''; vaultDirtyMem = false;
  clearVaultMemory(); showLocalBar(); render(); return '';
}

function syncVeilUserUI() {
  if (!vaultIsV2()) return;
  const meta = readVaultMeta();
  const init = ($('#vuser')?.value || '').trim().toUpperCase();
  const u = meta && meta.users && meta.users[init];
  const isFirst = !!(u && u.onceWrap && !u.wrap);
  const fbox = $('#vfirstbox'); if (fbox) fbox.hidden = !isFirst;
  const plbl = $('#vpinlbl'); if (plbl) plbl.textContent = isFirst ? 'Starter code (8 characters from Lead)' : 'Passphrase';
  const pinIn = $('#vpin');
  if (pinIn) {
    pinIn.type = isFirst ? 'text' : 'password';
    if (isFirst) pinIn.setAttribute('autocapitalize', 'characters');
    else pinIn.removeAttribute('autocapitalize');
  }
  const unote = $('#vusernote');
  if (unote) {
    if (init.length >= 2 && !u) {
      const leads = vaultLeadsText(meta);
      unote.textContent = leads ? `Not listed on this device. Ask a Lead (${leads}) to add you.` : 'Initials not listed on this device.';
      unote.hidden = false;
    } else if (isFirst && u.exp && clock() > u.exp) {
      unote.textContent = 'This starter code expired after 24 hours. Ask a Lead to click Reset for a fresh code.';
      unote.hidden = false;
    } else { unote.hidden = true; }
  }
}
function showVeil(needPin, reason = '') {
  stopTransfer();
  document.querySelectorAll('dialog[open]').forEach(dlg => { if (dlg.id !== 'gate') dlg.close(); });
  document.body.classList.add('screen-locked');
  if ($('#app')) $('#app').inert = true;
  if ($('#print')) $('#print').inert = true;
  if (needPin) {
    ['#story', '#main', '#cart', '#print'].forEach(sel => { const el0 = $(sel); if (el0) el0.innerHTML = ''; });
  }
  let v = $('#veil');
  if (!v) { v = el('', ''); v.id = 'veil'; v.setAttribute('role', 'dialog'); v.setAttribute('aria-modal', 'true'); v.setAttribute('aria-label', 'Screen hidden'); document.body.append(v); }
  v.hidden = false;
  const isV2 = needPin && vaultIsV2();
  const meta = isV2 ? readVaultMeta() : null;
  const leadsTxt = vaultLeadsText(meta);
  const defInit = lastVaultUserInit || me() || '';
  const hasUnstripped = needPin && !localStorage.getItem(VAULT_STRIPPED) && Object.keys(localStorage).some(isClinicalKey);
  const crashWarn = hasUnstripped && !reason ? 'Previous session closed before locking finished — sign on to re-encrypt saved work.' : '';
  v.innerHTML = `<div class="veilbox"><h2>${isV2 ? 'Sign On — HIPAA / Vault Locked' : 'Screen Hidden / Locked'}</h2>
    <p>${reason ? esc(reason) : crashWarn ? esc(crashWarn) : 'Unfinished orders, beds, labs, Daily Notes, and Hospital Course drafts are preserved (nothing is auto-wiped on idle). Printing and QR display are blocked while locked.'}</p>
    ${needPin ? `${isV2 ? `<label for="vuser">Your initials (2–4 letters)</label><input id="vuser" type="text" maxlength="4" autocapitalize="characters" autocomplete="off" value="${esc(defInit)}"><p class="small" style="margin:3px 0 0">New teammate with a starter code? Type your own initials above.</p><p id="vusernote" class="warn" role="alert" hidden></p>` : ''}
      <label for="vpin" id="vpinlbl">${isV2 ? 'Passphrase' : 'Enter Local Vault passphrase'}</label><input id="vpin" type="password" autocomplete="off">
      ${isV2 ? `<div id="vfirstbox" hidden><p class="small">First-time sign-on: enter the 8-character starter code above, then choose your own passphrase (6+ characters).</p><label for="vnewp">New passphrase (6+ characters)</label><input id="vnewp" type="password" autocomplete="off"><label for="vnewp2">Confirm new passphrase</label><input id="vnewp2" type="password" autocomplete="off"></div>` : ''}
      <p id="verr" class="err" role="alert"></p>
      <div class="bar"><button class="go" id="vunlock">${isV2 ? 'Sign on & Unlock' : 'Unlock'}</button></div>
      ${isV2 && leadsTxt ? `<p class="small" style="margin-top:10px"><b>Forgot your passphrase?</b> Ask a Lead (<b>${esc(leadsTxt)}</b>) to reset it instead of erasing unit data.</p>` : ''}
      <div class="bar"><button id="vclear" style="font-size:12.5px">Emergency wipe (forgot all passphrases)</button></div>
      <div id="vclearbox" class="secbox" hidden><p class="small"><b>Emergency wipe:</b> erases ALL encrypted beds, orders, labs, notes, and logs in this browser permanently. Cannot be undone.</p><label for="vclearin">Type ERASE to confirm</label><input id="vclearin" type="text" autocapitalize="characters" autocomplete="off"><p id="vclearerr" class="err" role="alert"></p><div class="bar"><button id="vcleargo" class="btnwarn">Confirm permanent erase</button><button id="vclearno">Cancel</button></div></div>`
      : `<div class="bar"><button class="go" id="vresume">Resume screen</button></div>`}
  </div>`;
  if (isV2) {
    syncVeilUserUI();
    (defInit ? $('#vpin') : $('#vuser'))?.focus();
  } else if (needPin && $('#vpin')) $('#vpin').focus();
  else if ($('#vresume')) $('#vresume').focus();
}
async function lockScreen(opts = {}) {
  if (vaultLockBusy) return;
  vaultLockBusy = true;
  try {
    const auto = !!(opts && opts.reason === 'auto');
    // Stash unsaved Daily Note text if autosave/flush cannot commit (e.g. identifier hit or stale conflict) so same-user unlock NEVER drops typed notes!
    const dnForm = $('#dnform');
    if (dnForm && dnDirty && S && S.ep && dnForm.dataset.dnep === S.ep) {
      const res = saveDailyFromUI(true);
      if (res && res.err) {
        if (!auto && !confirm(`Your unsaved Daily Note edit could NOT be saved yet (${res.err}).\n\nOK: Lock screen and keep your typed text in memory until you unlock.\nCancel: Stay here and fix it now.`)) return;
        const curRec = collectDailyForm(S.ep);
        inMemDailyDraft = curRec ? { ep: S.ep, date: curRec.date, time: curRec.time, f: curRec.f, err: res.err } : null;
      } else { inMemDailyDraft = null; dnDirty = false; }
    } else if (!flushDailyNote(!auto)) { return; }
    // Stash open order editor draft for same-user unlock
    if ($('#dlg')?.open && typeof ed !== 'undefined' && ed && ed.o) {
      inMemOrderEd = { o: JSON.parse(JSON.stringify(ed.o)), isNew: ed.isNew, chain: ed.chain, ep: ed.ep, bed: ed.bed };
    }
    save();
    if ($('#dlg')?.open) $('#dlg').close();
    if ($('#labdlg')?.open) $('#labdlg').close();
    if ($('#secdlg')?.open) $('#secdlg').close();
    if ($('#aboutdlg')?.open) $('#aboutdlg').close();
    const mins = vaultIdleMin();
    const reason = auto
      ? `Screen auto-locked after ${mins} minute${mins === 1 ? '' : 's'} of inactivity. Your unfinished orders, labs, and notes are safely preserved.`
      : '';
    if (vaultEnabled() && vaultKey && vaultOwnerMatches()) {
      auditLog(auto ? `Auto-locked after ${mins} min idle` : 'Locked screen');
      let okSnap = false;
      try { okSnap = await vaultSnapshotToDisk(true); } catch { okSnap = false; }
      if (!okSnap) {
        showVeil(true, 'Screen locked, but browser storage was too full to save the latest encrypted backup. Sign on to keep your edits safely and free space.');
        clearVaultMemory(); return;
      }
      clearVaultMemory();
    }
    showLocalBar();
    showVeil(vaultEnabled(), reason);
  } finally { vaultLockBusy = false; }
}
function hideVeil() {
  ['#vpin', '#vnewp', '#vnewp2', '#vclearin'].forEach(sel => { const el0 = $(sel); if (el0) el0.value = ''; });
  document.body.classList.remove('screen-locked');
  if ($('#app')) $('#app').inert = false;
  if ($('#print')) $('#print').inert = false;
  if ($('#veil')) { $('#veil').hidden = true; $('#veil').innerHTML = ''; }
  vaultLastActive = Date.now();
  showLocalBar();
  renderStory(); render();
  // Restore stashed same-user Daily Note draft or open order editor
  if (inMemDailyDraft && S && S.ep === inMemDailyDraft.ep && tab === 'notes' && $('#dnform')) {
    const st = inMemDailyDraft; inMemDailyDraft = null;
    if ($('#dndate') && typeof st.date === 'string') $('#dndate').value = st.date;
    if ($('#dntime') && typeof st.time === 'string') $('#dntime').value = st.time;
    Object.entries(st.f || {}).forEach(([k, v]) => { const ta = $(`#dnform textarea[data-dnk="${CSS.escape(k)}"]`); if (ta) ta.value = v; });
    fitDailyBoxes();
    dnDirty = true;
    if ($('#dnerr') && st.err) $('#dnerr').textContent = st.err;
  }
  if (inMemOrderEd && S && S.ep === inMemOrderEd.ep && typeof openEditor === 'function' && (!vaultActiveUser() || vaultActiveUser().r !== 'RN')) {
    const st = inMemOrderEd; inMemOrderEd = null;
    openEditor(st.o, st.isNew, st.chain);
  }
}
function resetInMemoryAfterWipe() {
  if (typeof labResetDraft === 'function') { labResetDraft('', false); if (typeof labState !== 'undefined') labState.entryOpen = null; }
  if (typeof ed !== 'undefined') ed = null;
  if (typeof incoming !== 'undefined') incoming = [];
  if (typeof rxExtra !== 'undefined') rxExtra = null;
  inMemDailyDraft = null; inMemOrderEd = null;
  auditPrintedAt = 0; auditLastEntryT = 0; lastVaultUserInit = ''; vaultSnapErr = ''; vaultDirtyMem = false;
  picks.clear(); dnDirty = false; removed = null; setOpened(null); allBeds = true; adding = false; tab = 'beds'; msg = '';
  ['#story', '#main', '#cart'].forEach(sel => { const el0 = $(sel); if (el0) el0.innerHTML = ''; });
}

function deviceInventoryCounts() {
  const pks = packets();
  const draftN = pks.filter(p => p.stage === 'draft' && hasContent(p)).length;
  const outN = pks.filter(p => p.stage === 'outbox' && hasContent(p)).length;
  const archN = pks.filter(p => p.stage === 'archived' && hasContent(p)).length;
  const bedsN = beds().length;
  const courseN = allCourses().length;
  let courseDraftN = 0;
  try {
    Object.keys(localStorage).filter(k => k.startsWith(COURSE_DRAFT)).forEach(k => {
      const x = JSON.parse(localStorage.getItem(k) || 'null');
      if (x && (x.events || x.progress || x.plan)) courseDraftN++;
    });
  } catch {}
  const labsN = typeof allLabs === 'function' ? allLabs(false, false).length : 0;
  const unsavedLabsN = typeof labUnsavedCount === 'function' ? labUnsavedCount() : 0;
  let dnoteN = 0;
  try {
    Object.keys(localStorage).filter(k => k.startsWith(DNOTE)).forEach(k => {
      const x = JSON.parse(localStorage.getItem(k) || 'null');
      if (x && dailyFilledCount(x) > 0) dnoteN++;
    });
  } catch {}
  const auditN = auditEntries().length;
  return { bedsN, draftN, outN, archN, labsN, unsavedLabsN, courseN, courseDraftN, dnoteN, auditN };
}

function renderClearingReport(report) {
  const root = $('#print'); root.innerHTML = '';
  const r = report || { clearedAt: clock(), remainingLocal: [], idbOk: true, clearFavorites: false };
  const statusLine = r.remainingLocal.length || !r.idbOk
    ? `<p class="covwarn"><b>INCOMPLETE CLEAR:</b> ${r.remainingLocal.length} browser key(s) remained${!r.idbOk ? ' and IndexedDB key deletion reported an error' : ''}. Clear browser site data manually in browser settings.</p>`
    : `<p><b>Verified cleared at ${esc(when(r.clearedAt))}:</b> 0 remaining clinical, vault, or access-log keys in browser storage; IndexedDB key store cleared.</p>`;
  const inv = r.inventory;
  const whoTxt = r.by ? `${esc(r.by)}${r.role ? ` (${esc(r.role)})` : ''}` : 'Local user (non-vault mode)';
  const whoLine = `<p><b>Performed by:</b> ${whoTxt} &nbsp;·&nbsp; <b>Chart / EMR reconciliation confirmed:</b> ${r.reconciled ? 'Yes' : 'Emergency wipe (no attestation)'}${inv && inv.auditN ? ` &nbsp;·&nbsp; <b>Access Log printed before wipe:</b> ${r.auditPrinted ? 'Yes (current log printed this session)' : 'Not confirmed printed after latest entry'}` : ''}</p>`;
  const invLine = inv ? `<li><b>Erased counts:</b> ${plural(inv.bedsN, 'bed')}, ${plural(inv.outN, 'outbox packet')}, ${plural(inv.draftN, 'draft')}, ${plural(inv.archN, 'archived packet')}, ${plural(inv.labsN, 'saved lab')}${inv.unsavedLabsN ? ` (+ ${inv.unsavedLabsN} unsaved)` : ''}, ${plural(inv.courseN, 'Hospital Course entry')}${inv.courseDraftN ? ` (+ ${inv.courseDraftN} draft)` : ''}, ${plural(inv.dnoteN, 'Daily Note')}${inv.auditN ? `, ${plural(inv.auditN, 'Access Log entry')}` : ''}.</li>` : '';
  root.append(el(`<div class="covhd"><b>END-OF-DOWNTIME CLEARING &amp; RECONCILIATION REPORT</b><span>App v${APP_VERSION}</span></div>
    ${statusLine}${whoLine}
    <ul>${invLine}<li>Beds, patient facts, orders, archives, lab results, Daily Notes, Hospital Course entries &amp; drafts, nursing follow-up ticks, Local Vault keys, and Access Log removed from this browser.</li>
    <li>My Favorites: <b>${r.clearFavorites ? 'Cleared' : 'Kept (unchecked)'}</b>.</li></ul>
    <p class="covwarn"><b>WHAT THIS REPORT DOES NOT ERASE (manual IT / clinical steps):</b></p>
    <ul><li>Paper printouts, printer internal memory / print spooler queues.</li>
    <li>Downloaded Word (<code>.docx</code>) notes/summaries AND saved QR transfer (<code>.txt</code>) files in Downloads or Documents (plus any consumer cloud sync such as OneDrive/iCloud).</li>
    <li>Operating system swap/hibernation files, browser crash caches, or screenshots.</li>
    <li>Team server encrypted copies or cloud backups (if Team-Sync was ever enabled — clearing this device never deletes shared team records).</li></ul>
    <p class="covfoot"><b>End-of-Downtime Sign-Off (optional):</b> Clinician / Lead ___________________ &nbsp; IT / Privacy ___________________ &nbsp; Date/Time ________</p>`, 'pg'));
}

function openSecurityDrawer(focusSel = '') {
  if (document.body.classList.contains('screen-locked') || vaultBlocked()) return;
  let d = $('#secdlg');
  if (!d) {
    d = document.createElement('dialog'); d.id = 'secdlg'; d.setAttribute('aria-label', 'Security and data handling'); $('#app').append(d);
    d.addEventListener('close', () => { pendingStarterNote = ''; idleSavedMsg = ''; });
  }
  const inv = deviceInventoryCounts();
  const modeTxt = SYNC ? 'TEAM SYNC (E2E Encrypted)' : 'LOCAL ONLY (Zero server / cloud transmission)';
  const vOn = vaultEnabled(), v2 = vOn && vaultIsV2(), rOn = reconEnabled(), demo = isDemoPack();
  const lead = isVaultLead(), meta = v2 ? readVaultMeta() : null, vu = activeVaultUser;
  const usersList = meta && meta.users ? Object.keys(meta.users).sort() : [];
  const activeLeadCount = meta && meta.users ? Object.values(meta.users).filter(u => u.lead && u.wrap).length : 0;
  const leadsTxt = vaultLeadsText(meta);
  const idleCur = vaultIdleMin();
  const auditFresh = isAuditFreshPrinted();
  const auditSectionHtml = (inv.auditN > 0 || v2) ? `<div style="margin-top:10px;border-top:1px solid var(--line-soft);padding-top:8px">
    <p class="small"><b>Access Log:</b> ${plural(inv.auditN, 'entry')}${auditFresh ? ` · Printed ${esc(ago(auditPrintedAt))}` : (auditPrintedAt ? ' · New entries added since last print' : ' · Not printed this session')}${inv.auditN >= AUDIT_WARN ? ' · <b style="color:var(--bad)">Nearly full — print and clear soon</b>' : ''}.</p>
    ${lead ? `<div class="bar"><button type="button" id="secLogPrint" ${inv.auditN ? '' : 'disabled'}>Print Access Log (${inv.auditN})</button><button type="button" id="secLogClear" ${inv.auditN ? '' : 'disabled'}>Clear Access Log</button></div>
    <div id="secLogClearBox" hidden style="margin-top:6px"><label for="secLogClearIn">Only clear after the printed copy is filed. Type CLEAR to reset the log:</label><input id="secLogClearIn" type="text" autocapitalize="characters" autocomplete="off"><p id="secLogClearErr" class="err" role="alert"></p><div class="bar"><button type="button" id="secLogClearGo" class="btnwarn">Confirm Clear Log</button><button type="button" id="secLogClearNo">Cancel</button></div></div>` : ''}
  </div>` : '';
  const vaultHtml = SYNC
    ? '<p class="small">Managed by Team-Sync passcode when Team-Sync is active.</p>'
    : demo
      ? '<p class="small">HIPAA / Vault Mode is disabled in Educational Demo mode so visitors stay unlocked on the 4 fictional demo beds.</p>'
      : vOn
        ? `<div class="secbox">
            <p><b>Status:</b> Enabled${v2 && vu ? ` · Signed in as <b>${esc(vu.i)}</b> (${esc(vu.r)}${vu.lead ? ', Lead' : ''}). Locking, idle auto-lock, or closing the tab strips plaintext after an encrypted snapshot commits.` : ' (Legacy v1 passphrase vault). Locking or closing the tab strips plaintext after an encrypted snapshot commits.'}</p>
            ${v2 ? (lead
              ? `<div class="secgrid"><div><label for="vidle">Idle auto-lock timeout</label><select id="vidle">${IDLE_CHOICES.map(m => `<option value="${m}" ${m === idleCur ? 'selected' : ''}>${m} minutes (4× during QR)</option>`).join('')}</select>${idleSavedMsg ? `<p class="okmsg" role="status">${esc(idleSavedMsg)}</p>` : ''}</div><div style="display:flex;align-items:flex-end"><button id="vdisable" class="btnwarn">Disable HIPAA / Vault Mode</button></div></div>`
              : `<p class="small"><b>Idle auto-lock:</b> ${idleCur} minutes (4× during QR). To manage users, change timeout, clear logs, or run End-of-Downtime wipe, ask a Lead: <b>${esc(leadsTxt)}</b>.</p>`)
              : `<div class="bar"><button id="vdisable" class="btnwarn">Disable Local Vault Lock</button></div>`}
            ${v2 && lead ? `<details ${pendingStarterNote ? 'open' : ''} style="margin-top:10px"><summary><b>Users on this device (${usersList.length}) — Shared-device sign-on</b></summary>
              ${pendingStarterNote ? `<div class="codebox" id="vstarterbox" role="status" aria-live="polite">${pendingStarterNote}</div>` : ''}
              <div class="utblw"><table class="utbl"><thead><tr><th>Initials</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead><tbody>
              ${usersList.map(k => {
                const u = meta.users[k];
                const isSelf = !!(vu && vu.i === k);
                const canReset = !isSelf || activeLeadCount > 1;
                const statusTxt = u.wrap ? 'Active' : (u.exp && clock() > u.exp ? 'Starter code expired' : 'Needs starter code');
                return `<tr><td><b>${esc(k)}</b></td><td>${esc(u.r)}${u.lead ? ', Lead' : ''}</td><td>${statusTxt}</td><td class="acts">${canReset ? `<button type="button" data-vreset="${esc(k)}" aria-label="Reset passphrase for ${esc(k)}">Reset</button>` : ''}${isSelf ? '' : ` <button type="button" data-vrm="${esc(k)}" aria-label="Remove ${esc(k)}">Remove</button>`}</td></tr>`;
              }).join('')}
              </tbody></table></div>
              <div class="secgrid">
                <div><label for="vaddinit">Add teammate initials (2–4 letters)</label><input id="vaddinit" type="text" maxlength="4" autocapitalize="characters" autocomplete="off"></div>
                <div><fieldset class="rgrp" style="margin-top:8px"><legend>Role</legend><div class="chips" style="margin:0"><label class="btn"><input type="radio" name="vaddrole" value="MD/APP" checked> MD/APP</label><label class="btn"><input type="radio" name="vaddrole" value="RN"> RN</label></div></fieldset></div>
              </div>
              <label class="row"><input type="checkbox" id="vaddlead"><span>Lead (may add/remove users, change timeout, print/clear Access Log, and run End-of-Downtime wipe)</span></label>
              <p id="vaddmsg" class="err" role="alert"></p>
              <div class="bar"><button type="button" id="vaddgo">Add User &amp; Generate Starter Code</button></div>
            </details>` : ''}
            ${auditSectionHtml}
          </div>`
        : `<div class="secbox">
            <p class="small">Turns on <b>individual sign-on</b> (initials + role + passphrase), <b>AES-GCM-256 browser encryption</b> (PBKDF2 600,000), <b>short idle auto-lock</b>, and a <b>printable Access Log</b>. Does not replace OS full-disk encryption (BitLocker/FileVault).</p>
            <div class="secgrid">
              <div><label for="vinit">Your initials (2–4 letters)</label><input id="vinit" type="text" maxlength="4" autocapitalize="characters" autocomplete="off" value="${esc(me() || '')}"></div>
              <div><label for="vidle0">Idle auto-lock</label><select id="vidle0">${IDLE_CHOICES.map(m => `<option value="${m}" ${m === 3 ? 'selected' : ''}>${m} minutes</option>`).join('')}</select></div>
            </div>
            <fieldset class="rgrp"><legend>Your role (you become the first Lead)</legend>
            <div class="chips" style="margin:4px 0 6px"><label class="btn"><input type="radio" name="vrole" value="MD/APP" ${currentRole() !== 'RN' ? 'checked' : ''}> MD/APP</label><label class="btn"><input type="radio" name="vrole" value="RN" ${currentRole() === 'RN' ? 'checked' : ''}> RN</label></div></fieldset>
            <div class="secgrid">
              <div><label for="vnew">Passphrase (6+ characters)</label><input id="vnew" type="password" autocomplete="off"></div>
              <div><label for="vnew2">Confirm passphrase</label><input id="vnew2" type="password" autocomplete="off"></div>
            </div>
            <p id="vmsg" class="err" role="alert"></p>
            <div class="bar"><button type="button" class="go" id="venable">Enable HIPAA / Vault Mode</button></div>
            ${auditSectionHtml}
          </div>`;

  const eodHtml = `<div class="secbox">
        <div class="eodstats"><span><b>${inv.bedsN}</b> beds</span><span><b>${inv.outN}</b> outbox</span><span><b>${inv.draftN}</b> drafts</span><span><b>${inv.archN}</b> archived</span><span><b>${inv.labsN}</b> labs${inv.unsavedLabsN ? ` (+${inv.unsavedLabsN} unsaved)` : ''}</span><span><b>${inv.courseN}</b> course${inv.courseDraftN ? ` (+${inv.courseDraftN} draft)` : ''}</span><span><b>${inv.dnoteN}</b> notes</span>${inv.auditN ? `<span><b>${inv.auditN}</b> log entries</span>` : ''}</div>
        <p class="small"><b>Step 1 — Reconcile &amp; archive records before erasing:</b></p>
        <div class="bar"><button type="button" id="secRecov">Print EMR Recovery &amp; Reconciliation Sheet</button>${inv.auditN && lead ? `<button type="button" id="eodLogPrint">Print Access Log (${inv.auditN})${auditFresh ? ' ✓' : ''}</button>` : ''}</div>
        ${lead ? `<p class="small" style="margin-top:8px"><b>Step 2 — Confirm chart reconciliation &amp; erase this browser:</b> ${demo ? 'Educational Demo: clears only isolated demo storage and re-seeds on reload.' : 'Clearing this device is structurally incapable of deleting shared team server records.'} A verified End-of-Downtime Clearing Report opens automatically.</p>
        <div class="eodreq"><p class="small" style="margin:0 0 4px"><b>Required confirmations (tick both):</b></p>
          <label class="row"><input type="checkbox" id="eodRecon"><span>Paper charts and/or primary EMR reconciliation are complete for all beds listed above</span></label>
          <label class="row"><input type="checkbox" id="eodFiles"><span>I have printed any needed Access Log and know downloaded Word (<code>.docx</code>) and QR (<code>.txt</code>) files in Downloads must be deleted separately</span></label>
        </div>
        <div class="eodopt"><label class="row"><input type="checkbox" id="clrfav"><span>Optional: also clear My Favorites</span></label></div>
        <label for="eodErase">Type ERASE to confirm permanent local wipe</label><input id="eodErase" type="text" autocapitalize="characters" autocomplete="off" placeholder="ERASE">
        <p id="eodErr" class="err" role="alert"></p>
        <div class="bar"><button type="button" id="secclear" class="btnwarn">Erase All Local Data</button></div>`
        : `<p class="small" style="margin-top:8px">End-of-Downtime wipe requires a Lead (${esc(leadsTxt)}).</p>`}
      </div>`;

  d.innerHTML = `<div class="dh"><h2>Security &amp; Data Handling</h2> <span>v${APP_VERSION}</span></div>
    <div class="db">
      <p><b>Mode:</b> ${modeTxt}<br><b>Medication list ID:</b> <code>${esc(typeof LIB_HASH === 'string' ? LIB_HASH : 'n/a')}</code> <span class="small">(for version matching only — verify file integrity externally with <code>Get-FileHash -Algorithm SHA256</code>)</span></p>
      <p class="small"><b>Offline QR transfer:</b> Transfers structured order, lab, Hospital Course, Daily Note, and nursing follow-up data only — no files, macros, or executable programs.</p>
      <div class="bar"><button class="go" id="sechide">Hide / Lock Screen now</button><button id="seccal">Printer Calibration Test Page</button></div>
      <h3>1. HIPAA / Vault Mode (Sign-On, Encryption, Idle Lock &amp; Access Log)</h3>
      ${vaultHtml}
      <h3>2. End of Downtime: Reconcile &amp; Wipe</h3>
      ${eodHtml}
      <h3>3. Opt-In Per-Packet Reconciliation Checklist</h3>
      <label class="row"><input type="checkbox" id="reconopt" ${rOn ? 'checked' : ''}><span>Enable opt-in "Reconciliation Checklist (NOT AN ORDER)" print option (requires written nursing &amp; pharmacy approval)</span></label>
      <h3>4. Endpoint Hygiene Checklist (Cyber-Downtime)</h3>
      <ul class="small"><li>Use a dedicated, OS-encrypted laptop kept off hospital Wi-Fi/LAN if network compromise is suspected.</li>
      <li>Use a clean browser profile with zero extensions and a USB-cabled printer with an offline driver.</li>
      <li>Keep spare paper and toner ready; print the Calibration Test Page once per printer setup.</li>
      <li>If endpoint compromise is suspected, preserve the device for IT forensics rather than wiping OS logs.</li></ul>
    </div>
    <div class="df"><button id="secclose">Close</button></div>`;
  if (!d.open) d.showModal();
  if (pendingStarterNote && $('#vstarterbox')) $('#vstarterbox').scrollIntoView({ block: 'nearest' });
  if (focusSel) { const t = $(focusSel); if (t) t.focus(); }
}

function openAboutModal() {
  if (document.body.classList.contains('screen-locked') || vaultBlocked()) return;
  let d = $('#aboutdlg');
  if (!d) {
    d = document.createElement('dialog');
    d.id = 'aboutdlg';
    d.setAttribute('aria-label', 'About Clinical Downtime');
    $('#app').append(d);
  }
  const ref = isDemoPack() ? 'downtime-demo' : 'clinical-downtime';
  const crest = `<svg class="acwlogo" viewBox="0 0 512 512" width="34" height="34" role="img" aria-label="A Clinical Workspace"><defs><clipPath id="acw-cap-ab"><rect x="0" y="0" width="380" height="200" rx="100" ry="100"/></clipPath><mask id="acw-cut-ab"><rect x="0" y="0" width="380" height="200" fill="white"/><polygon points="90,62 72,120 108,120" fill="black"/><polygon points="59,160 121,160 133,204 47,204" fill="black"/><rect x="170" y="40" width="40" height="120" fill="black"/><rect x="130" y="79" width="142" height="42" fill="black"/><circle cx="280" cy="100" r="50" fill="black"/><rect x="280" y="73" width="110" height="54" fill="black"/><path d="M188,0 L204,0 Q190,10 190,26 L188,26 Z" fill="black"/><path d="M188,200 L204,200 Q190,190 190,174 L188,174 Z" fill="black"/></mask></defs><rect width="512" height="512" rx="64" fill="#f8faf9"/><rect width="512" height="28" fill="#1f4d3b"/><rect y="484" width="512" height="28" fill="#1f4d3b"/><g transform="translate(40,142) scale(1.13684)" clip-path="url(#acw-cap-ab)" mask="url(#acw-cut-ab)"><rect width="190" height="200" fill="#111917"/><rect x="190" width="190" height="200" fill="#1f4d3b"/></g></svg>`;
  d.innerHTML = `<div class="dh"><div class="abhd">${crest}<div><h2>Clinical Downtime</h2><div class="absub">By A Clinical Workspace &amp; AClinical Studio</div></div></div><span>v${APP_VERSION}</span></div>
    <div class="db">
      <p>Built by <b>Drew</b> (critical care physician) with AI coding tools — <b>Claude</b>, <b>Gemini</b>, and <b>ChatGPT / Codex</b> — to help frontline teams and hospital IT cut the clinical harm of prolonged EHR outages. Runs <b>100% locally in your browser</b> — no ads, no analytics, and zero external network calls.</p>
      <div class="secbox">
        <p style="margin-top:0"><b>Free &amp; Open Source — Why GNU AGPLv3?</b></p>
        <p class="small">Copyright &copy; 2026 AClinical Studio / A Clinical Workspace. Licensed under the <b>GNU Affero General Public License v3.0 (AGPLv3)</b>. This app is fully open source, and every hospital, IT team, and clinician is encouraged to inspect, fork, and adapt it for their own use.</p>
        <p class="small"><b>Why AGPLv3 instead of MIT:</b> Chosen solely to stop anyone from taking the code, closing it off, and monetizing it as a proprietary product. Anyone who distributes or hosts a modified version over a network must keep their changes open source under AGPLv3 with source code available — ensuring this tool remains free and available to all.</p>
        <p class="small" style="margin-bottom:0"><b>Brand &amp; trademark rule:</b> AGPLv3 licenses the code, not the brand. <b>A Clinical Workspace</b>, <b>AClinical Studio</b>, and associated logos may not be used on modified forks or institutional deployments — custom builds must use their own name so modified clinical content is never mistaken for an official release.</p>
      </div>
      <h3>More Free Tools &amp; Apps</h3>
      <div class="abcards">
        <a class="abcard" href="https://aclinicaltool.com/?from=${ref}" target="_blank" rel="noopener noreferrer">
          <b>A Clinical Workspace &#8599;</b>
          <span>Free, ad-free bedside clinical tools, supply cart finders, and quick references built for real shifts.</span>
          <code>aclinicaltool.com</code>
        </a>
        <a class="abcard" href="https://aclinicalstudio.com/?from=${ref}" target="_blank" rel="noopener noreferrer">
          <b>AClinical Studio &#8599;</b>
          <span>Off-duty medical arcade games and break-time apps from the same physician-maker.</span>
          <code>aclinicalstudio.com</code>
        </a>
      </div>
      <p class="small" style="margin-top:12px">All clinical tools and browser games are free and ad-free. Optional support: <a href="https://www.patreon.com/aclinicalstudio" target="_blank" rel="noopener noreferrer">Support on Patreon &#8599;</a></p>
    </div>
    <div class="df"><button type="button" id="aboutclose">Close</button></div>`;
  if (!d.open) d.showModal();
  d.scrollTop = 0;
  d.querySelector('#aboutclose')?.focus({ preventScroll: true });
}

function checkVaultIdle() {
  if (isStation() || isDemoPack() || !vaultEnabled()) return false;
  if (document.body.classList.contains('screen-locked')) {
    if (Date.now() - vaultLastActive > 60e3) ['#vpin', '#vnewp', '#vnewp2'].forEach(s => { const el0 = $(s); if (el0 && el0.value) el0.value = ''; });
    return false;
  }
  if (!vaultIsV2() || !vaultKey || !vaultOwnerMatches()) return false;
  const qrLive = !!(tx || (rx && rx.camActive));
  const limitMs = (qrLive ? 4 : 1) * vaultIdleMin() * 60e3;
  if (Date.now() - vaultLastActive >= limitMs) { lockScreen({ reason: 'auto' }); return true; }
  return false;
}

function mountStudioBadge() {
  if (isStation() || $('#studiofoot') || !$('#cols')) return;
  const f = document.createElement('footer');
  f.id = 'studiofoot';
  f.setAttribute('aria-label', 'Made by AClinical Studio');
  f.innerHTML = `<button type="button" id="studiobadge" title="License, attribution &amp; more tools"><svg class="acwmk" viewBox="0 0 512 512" width="14" height="14" aria-hidden="true"><rect width="512" height="512" rx="64" fill="#f8faf9"/><rect width="512" height="44" fill="#1f4d3b"/><rect y="468" width="512" height="44" fill="#1f4d3b"/><rect x="220" y="132" width="72" height="248" rx="12" fill="#1f4d3b"/><rect x="132" y="220" width="248" height="72" rx="12" fill="#1f4d3b"/></svg><span>Made by <b>AClinical Studio</b></span></button>`;
  $('#cols').after(f);
}
function initV2() {
  if (isStation()) return;
  mountStudioBadge();
  if (vaultEnabled()) showVeil(true);
  ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(k => addEventListener(k, () => {
    if (checkVaultIdle()) return;
    vaultLastActive = Date.now();
  }, { passive:true, capture:true }));
  setInterval(checkVaultIdle, 10e3);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkVaultIdle(); });
  addEventListener('keydown', e => {
    if (e.key === 'Escape' && document.body.classList.contains('screen-locked')) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  addEventListener('pageshow', e => { if (e.persisted && vaultEnabled()) { allowLeaveApp = true; location.reload(); } });
  addEventListener('storage', e => {
    if (e.key === VAULT && !vaultEnabled() && document.body.classList.contains('screen-locked')) {
      clearVaultMemory();
      hideVeil();
      return;
    }
    if ((e.key === VAULT || e.key === VAULT_OWNER) && vaultEnabled() && !vaultOwnerMatches()) {
      clearVaultMemory();
      showLocalBar();
      showVeil(true, 'Another tab is now using HIPAA / Vault Mode. Sign on here to take over exclusively.');
    }
  });
  addEventListener('pagehide', () => {
    if (vaultEnabled() && vaultKey && vaultOwnerMatches() && vaultEncrypted && !vaultDirtyMem && !localStorage.getItem(VAULT_DIRTY)) {
      try { localStorage.setItem(VAULT_STRIPPED, '1'); } catch {}
      Object.keys(localStorage).filter(isClinicalKey).forEach(k => localStorage.removeItem(k));
    }
  });
}

// Event delegation for all Phase B controls
if (typeof document !== 'undefined' && document.addEventListener) {
const CLEAR_ERR_MAP = { vuser:'#verr', vpin:'#verr', vnewp:'#verr', vnewp2:'#verr', vinit:'#vmsg', vnew:'#vmsg', vnew2:'#vmsg', vaddinit:'#vaddmsg', eodErase:'#eodErr', vclearin:'#vclearerr', secLogClearIn:'#secLogClearErr' };
const ENTER_BTN_MAP = { vuser:'#vunlock', vpin:'#vunlock', vnewp:'#vunlock', vnewp2:'#vunlock', vinit:'#venable', vnew:'#venable', vnew2:'#venable', eodErase:'#secclear', vclearin:'#vcleargo', secLogClearIn:'#secLogClearGo' };
document.addEventListener('input', ev => {
  const t = ev.target; if (!t) return;
  if (CLEAR_ERR_MAP[t.id]) {
    const errEl = $(CLEAR_ERR_MAP[t.id]); if (errEl) errEl.textContent = '';
    if (t.id === 'vuser') syncVeilUserUI();
    return;
  }
  if (t.dataset && t.dataset.cd && S && S.ep && !bedProblem(S.bed)) {
    if (t.tagName === 'TEXTAREA') fitDailyBox(t);
    const curEditId = $('#cform')?.dataset?.ceditId || '';
    const ok = saveCourseDraft(S.ep, { day:$('#cday')?.value || '', ampm:$('#campm')?.value || '', events:$('#cevents')?.value || '', plan:$('#cplan')?.value || '', editId:curEditId, isNew:curEditId ? 0 : 1 });
    if ($('#cerr')) $('#cerr').textContent = ok ? '' : 'Browser storage is full — this draft could not be saved locally.';
    return;
  }
  if (t.matches && (t.matches('#dnform textarea[data-dnk]') || t.id === 'dndate' || t.id === 'dntime')) {
    if (t.tagName === 'TEXTAREA') fitDailyBox(t);
    if (t.id === 'dndate') t.classList.toggle('dn-req-miss', !isDailyDateOk(t.value));
    if (t.id === 'dntime') t.classList.toggle('dn-req-miss', !isDailyTimeOk(t.value));
    if (isDemoPack()) return;
    dnDirty = true;
    clearTimeout(window._dnSaveT);
    window._dnSaveT = 0;
    const res = saveDailyFromUI(true);
    if (res && res.err) {
      if ($('#dnerr')) $('#dnerr').textContent = res.err;
      if ($('#dnstatus')) { $('#dnstatus').classList.add('dn-unsaved'); $('#dnstatus').textContent = 'NOT SAVED — see error'; }
      document.querySelectorAll('.dn-inline-err').forEach(x => x.remove());
      if (t.tagName === 'TEXTAREA') t.insertAdjacentHTML('afterend', `<div class="dn-inline-err" role="alert">Not saved: ${esc(res.err)}</div>`);
    } else if (t.value && t.value.length >= DAILY_MAX_FIELD && $('#dnerr')) {
      $('#dnerr').textContent = `Section reached the ${DAILY_MAX_FIELD.toLocaleString()}-character limit.`;
    }
  }
});
document.addEventListener('change', ev => {
  const t = ev.target;
  if (t && (t.id === 'dndate' || t.id === 'dntime') && !isDemoPack()) {
    if (t.id === 'dndate') t.classList.toggle('dn-req-miss', !isDailyDateOk(t.value));
    if (t.id === 'dntime') t.classList.toggle('dn-req-miss', !isDailyTimeOk(t.value));
    dnDirty = true;
    const res = saveDailyFromUI(true);
    if (res && res.err) {
      if ($('#dnerr')) $('#dnerr').textContent = res.err;
      if ($('#dnstatus')) { $('#dnstatus').classList.add('dn-unsaved'); $('#dnstatus').textContent = 'NOT SAVED — see error'; }
    } else if (t.id === 'dndate' && tab === 'notes') {
      renderMain();
    }
  }
});
addEventListener('resize', () => { if ($('#dnform') || $('#cform')) fitDailyBoxes(); }, { passive: true });
document.addEventListener('keydown', ev => {
  if (ev.key === 'Enter' && ev.target && ENTER_BTN_MAP[ev.target.id]) { ev.preventDefault(); $(ENTER_BTN_MAP[ev.target.id])?.click(); }
});
document.addEventListener('click', async ev => {
  const b = ev.target.closest('button'); if (!b) return; const d = b.dataset;
  const setBusy = (btn, txt) => { if (!btn) return () => {}; const orig = btn.textContent; btn.disabled = true; btn.setAttribute('aria-busy', 'true'); btn.textContent = txt; return () => { btn.disabled = false; btn.removeAttribute('aria-busy'); btn.textContent = orig; }; };
  if (b.id === 'secbtn') { openSecurityDrawer(); return; }
  if (b.id === 'aboutbtn' || b.id === 'demoabout' || b.id === 'studiobadge') { openAboutModal(); return; }
  if (b.id === 'aboutclose') { $('#aboutdlg')?.close(); return; }
  if (b.id === 'locknow') { await lockScreen(); return; }
  if (b.id === 'secclose') { closeSecDlg(); return; }
  if (b.id === 'sechide') { closeSecDlg(); await lockScreen(); return; }
  if (b.id === 'seccal') { closeSecDlg(); prev = { t:'cal' }; render(); return; }
  if (b.id === 'secRecov') { closeSecDlg(); prev = { t:'recovery' }; render(); return; }
  if (b.id === 'secLogPrint' || b.id === 'eodLogPrint') {
    if (!isVaultLead()) return;
    closeSecDlg(); prev = { t:'accesslog' }; render(); return;
  }
  if (b.id === 'secLogClear') {
    const bx = $('#secLogClearBox'); if (bx) { bx.hidden = !bx.hidden; if (!bx.hidden) $('#secLogClearIn')?.focus(); }
    return;
  }
  if (b.id === 'secLogClearNo') { const bx = $('#secLogClearBox'); if (bx) bx.hidden = true; return; }
  if (b.id === 'secLogClearGo') {
    if (($('#secLogClearIn')?.value || '').trim() !== 'CLEAR') { if ($('#secLogClearErr')) $('#secLogClearErr').textContent = 'Type CLEAR in capitals.'; return; }
    const err = clearAuditLog();
    if (err) { if ($('#secLogClearErr')) $('#secLogClearErr').textContent = err; return; }
    openSecurityDrawer('#secLogPrint'); return;
  }
  if (b.id === 'venable') {
    if (vaultAdminBusy) return;
    vaultAdminBusy = true;
    const doneBusy = setBusy(b, 'Encrypting…');
    try {
      const role = (document.querySelector('input[name="vrole"]:checked') || {}).value || 'MD/APP';
      const err = await enableLocalVault($('#vnew')?.value || '', {
        initials: $('#vinit')?.value || '',
        role,
        confirmPin: $('#vnew2')?.value || '',
        idleMin: $('#vidle0')?.value || 3
      });
      if (err) { if ($('#vmsg')) $('#vmsg').textContent = err; return; }
      openSecurityDrawer('#vidle');
    } finally { doneBusy(); vaultAdminBusy = false; }
    return;
  }
  if (b.id === 'vaddgo') {
    if (vaultAdminBusy) return;
    vaultAdminBusy = true;
    const doneBusy = setBusy(b, 'Generating…');
    try {
      const role = (document.querySelector('input[name="vaddrole"]:checked') || {}).value || 'MD/APP';
      const res = await addVaultUser($('#vaddinit')?.value || '', role, !!$('#vaddlead')?.checked);
      if (res.err) { if ($('#vaddmsg')) $('#vaddmsg').textContent = res.err; return; }
      pendingStarterNote = starterNoteHtml(res.init, res.code, false);
      openSecurityDrawer('#vaddinit');
    } finally { doneBusy(); vaultAdminBusy = false; }
    return;
  }
  if (d.vreset) {
    if (vaultAdminBusy) return;
    if (!confirm(`Reset passphrase for ${d.vreset}? You will get a new one-time 8-character starter code to give them.`)) return;
    vaultAdminBusy = true;
    const doneBusy = setBusy(b, 'Resetting…');
    try {
      const res = await resetVaultUser(d.vreset);
      if (res.err) { alert(res.err); return; }
      pendingStarterNote = starterNoteHtml(res.init, res.code, true);
      openSecurityDrawer('#secclose');
    } finally { doneBusy(); vaultAdminBusy = false; }
    return;
  }
  if (d.vrm) {
    if (vaultAdminBusy) return;
    if (!confirm(`Remove ${d.vrm}? They will no longer be able to sign on here. Their past entries stay in the Access Log.`)) return;
    const err = removeVaultUser(d.vrm);
    if (err) { alert(err); return; }
    pendingStarterNote = '';
    openSecurityDrawer('#secclose'); return;
  }
  if (b.id === 'vdisable') {
    if (vaultAdminBusy) return;
    if (confirm('Disable HIPAA / Vault Mode? Local clinical data will remain unencrypted in browser storage and idle auto-lock will stop.')) {
      vaultAdminBusy = true;
      try {
        const err = await disableLocalVault();
        if (err) { alert(err); return; }
        openSecurityDrawer('#vinit');
      } finally { vaultAdminBusy = false; }
    }
    return;
  }
  if (b.id === 'secclear') {
    if (!isVaultLead()) return;
    const errEl = $('#eodErr');
    if (!$('#eodRecon')?.checked || !$('#eodFiles')?.checked) {
      if (errEl) errEl.textContent = 'Tick both required confirmation boxes above before erasing.';
      return;
    }
    if (($('#eodErase')?.value || '').trim() !== 'ERASE') {
      if (errEl) errEl.textContent = 'Type ERASE in capitals to confirm permanent wipe.';
      $('#eodErase')?.focus();
      return;
    }
    const cf = !!$('#clrfav')?.checked;
    const inv = deviceInventoryCounts();
    const who = activeVaultUser ? activeVaultUser.i : (me() || '');
    const role = activeVaultUser ? activeVaultUser.r : currentRole();
    const wasPrinted = isAuditFreshPrinted();
    closeSecDlg();
    const report = await clearLocalAppData({ keepAppCache: true, clearFavorites: cf, resumeHere: true });
    resetInMemoryAfterWipe();
    Object.assign(report, { by: who, role, reconciled: true, auditPrinted: wasPrinted, inventory: inv });
    showLocalBar();
    prev = { t:'clrreport', report }; renderStory(); render(); return;
  }
  if (b.id === 'vresume') { hideVeil(); return; }
  if (b.id === 'vunlock') {
    if (vaultUnlockBusy) return;
    vaultUnlockBusy = true;
    if ($('#verr')) $('#verr').textContent = '';
    const doneBusy = setBusy(b, 'Unlocking…');
    try {
      const err = await unlockLocalVault($('#vpin')?.value || '', {
        initials: $('#vuser')?.value || '',
        newPin: $('#vnewp')?.value || '',
        newPin2: $('#vnewp2')?.value || ''
      });
      if (err) { if ($('#verr')) $('#verr').textContent = err; return; }
      hideVeil();
    } finally { doneBusy(); vaultUnlockBusy = false; }
    return;
  }
  if (b.id === 'vclear') {
    const bx = $('#vclearbox'); if (bx) { bx.hidden = !bx.hidden; if (!bx.hidden) $('#vclearin')?.focus(); }
    return;
  }
  if (b.id === 'vclearno') { const bx = $('#vclearbox'); if (bx) bx.hidden = true; return; }
  if (b.id === 'vcleargo') {
    if (($('#vclearin')?.value || '').trim() !== 'ERASE') { if ($('#vclearerr')) $('#vclearerr').textContent = 'Type ERASE in capitals.'; return; }
    const report = await clearLocalAppData({ keepAppCache: true, clearFavorites: false, resumeHere: true });
    resetInMemoryAfterWipe();
    Object.assign(report, { by: 'Unauthenticated (Emergency wipe)', role: '', reconciled: false, auditPrinted: false });
    hideVeil(); prev = { t:'clrreport', report }; render(); return;
  }
  if (b.id === 'rolebtn') {
    if (vaultEnabled() && vaultIsV2()) return;
    const next = currentRole() === 'RN' ? 'MD/APP' : 'RN';
    if (next === 'RN' && !storeOK && hasContent(S) && !confirm('This browser is not saving. The orders on screen will be LOST if you leave this bed. Leave anyway?')) return;
    if (typeof confirmLeaveLabs === 'function' && !confirmLeaveLabs('')) return;
    if (typeof flushDailyNote === 'function' && !flushDailyNote(true)) return;
    if (next === 'RN') {
      if (picks.size && !dropTicks()) return;
      save(); putBack(); startNew();
      allBeds = true; adding = false; moveTo = null; tab = 'beds'; prev = null;
    } else if (!loc() && !noBed()) {
      tab = 'beds';
    }
    setRoleLocal(next);
    renderStory(); render(); return;
  }
  if (d.favOrd) { ev.stopPropagation(); toggleFav('orders', d.favOrd); renderMain(); return; }
  if (d.favSet) { ev.stopPropagation(); toggleFav('sets', d.favSet); renderMain(); return; }
  if (d.campm) {
    if (isDemoPack()) return;
    const ap = normAmPm(d.campm); if (!ap) return;
    if ($('#campm')) $('#campm').value = ap;
    document.querySelectorAll('#campmseg [data-campm]').forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.campm === ap)));
    const curEditId = $('#cform')?.dataset?.ceditId || '';
    if (S && S.ep && !bedProblem(S.bed)) saveCourseDraft(S.ep, { day:$('#cday')?.value || '', ampm:ap, events:$('#cevents')?.value || '', plan:$('#cplan')?.value || '', editId:curEditId, isNew:curEditId ? 0 : 1 });
    return;
  }
  if (b.id === 'cadd') {
    const activeEditId = $('#cform')?.dataset?.ceditId || '';
    const res = addCourseEntry(S.ep, S.bed, { day:$('#cday')?.value, ampm:$('#campm')?.value, events:$('#cevents')?.value, plan:$('#cplan')?.value }, activeEditId);
    if (res.err) { if ($('#cerr')) $('#cerr').textContent = res.err; return; }
    msg = res.mode === 'updated' ? 'Hospital Course entry updated.' : res.mode === 'addended' ? `Hospital Course entry addended (${courseStamp(res.entry)}).` : 'Hospital Course entry saved.';
    renderBedBar(); renderMain(); return;
  }
  if (d.cedit) {
    if (isDemoPack()) return;
    if (d.cedit === ($('#cform')?.dataset?.ceditId || '')) return;
    if (courseFormDirty() && !confirm('Discard unsaved Course edits and open that entry?')) return;
    courseEditEp = S.ep; courseEditId = d.cedit; courseNewMode = false;
    saveCourseDraft(S.ep, { day:'', ampm:'', events:'', plan:'' });
    renderMain(); $('#cevents')?.focus(); return;
  }
  if (b.id === 'cnewday') {
    if (isDemoPack()) return;
    if (courseFormDirty() && !confirm('Discard unsaved Course edits and start a new entry?')) return;
    courseEditEp = S.ep; courseEditId = ''; courseNewMode = true;
    saveCourseDraft(S.ep, { day:'', ampm:'', events:'', plan:'' });
    renderMain(); $('#cday')?.focus(); $('#cday')?.select(); return;
  }
  if (b.id === 'ccanceledit') {
    if (courseFormDirty() && !confirm('Discard unsaved Course edits?')) return;
    courseEditEp = S.ep; courseEditId = ''; courseNewMode = false;
    saveCourseDraft(S.ep, { day:'', ampm:'', events:'', plan:'' });
    renderMain(); return;
  }
  if (b.id === 'cprint') { if (bedQuestion()) return alert(bedQuestion()); prev = { t:'course', bed:S.bed, ep:S.ep }; render(); return; }
  if (b.id === 'cdocx-dc' || b.id === 'cdocx-tx') {
    if (bedQuestion()) return alert(bedQuestion());
    const kind = b.id === 'cdocx-tx' ? 'transfer' : 'discharge';
    const bytes = buildCourseDocx(kind, S.bed, S.ep, courseOf(S.ep));
    saveFile(bytes, `Bed-${(S.bed || 'unknown').replace(/[^\w-]+/g, '')}-${kind}-summary.docx`, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    return;
  }
  if (b.id === 'cqr') {
    if (bedQuestion()) return alert(bedQuestion());
    const br = bedRec(S.bed);
    await sendExtraQR(`Share Hospital Course: Bed ${S.bed}`, { course: courseOf(S.ep), beds: br ? [br] : [] });
    return;
  }
  if (b.id === 'listqr' || b.id === 'syncallqr') {
    if (typeof launchListQR === 'function') await launchListQR();
    return;
  }
  if (b.id === 'roundsheet') { prev = { t:'rounding' }; render(); return; }
  if (b.id === 'recovsheet') { prev = { t:'recovery' }; render(); return; }
  if (b.id === 'calsheet') { prev = { t:'cal' }; render(); return; }
  if (d.rntick) {
    const [pid, k] = d.rntick.split('|'), p = stored(pid); if (!p) return;
    const st = nurseRec(pid, p), curF = st.fields && st.fields[k];
    let priorRevVc = null;
    if (st.staleRev) { try { const rawPrev = JSON.parse(localStorage.getItem(NURSE_ST + pid) || 'null'); if (rawPrev && rawPrev.fields) priorRevVc = unionFieldsVc(rawPrev.fields); } catch {} }
    const nextFields = { ...(st.fields || {}), [k]: { v: !(curF && curF.v), t: clock(), by: me() || 'RN', vc: bumpVc(curF ? curF.vc : priorRevVc) } };
    saveNurseRec({ pid, ep:p.ep, bed:p.bed, rev:inked(p), ...(hasVc(p.vc) ? { pvc:p.vc } : {}), fields:nextFields });
    renderMain(); return;
  }
  if (b.id === 'rnprint') { prev = { t:'rnhandoff' }; render(); return; }
  if (d.recon) {
    const p = stored(d.recon); if (!p) return;
    const err = checkReconSafety(p);
    if (err) { if (err !== 'CANCELLED') alert(err); return; }
    prev = { t:'recon', id:p.id, snap: snapKey(p) }; render(); return;
  }
  if (d.reprint1) {
    const [pid, sh] = d.reprint1.split('|'), p = stored(pid);
    if (!p || !(p.printed && p.printed.some(x => x.c === inked(p)))) return alert('Print the full packet first before reprinting a single jammed sheet.');
    prev = { t:'onlysheet', pid, sheet: +sh, snap: snapKey(p), rev: inked(p), parentPrev: prev }; render(); return;
  }
  if (b.id === 'txpause' && tx) { tx.paused = !tx.paused; b.textContent = tx.paused ? 'Resume' : 'Pause'; tx.draw(); tx.run(); return; }
  if (b.id === 'txprev' && tx) { tx.paused = true; if ($('#txpause')) $('#txpause').textContent = 'Resume'; clearInterval(tx.timer); tx.i = (tx.i - 1 + tx.fr.length) % tx.fr.length; tx.draw(); return; }
  if (b.id === 'txnext' && tx) { tx.paused = true; if ($('#txpause')) $('#txpause').textContent = 'Resume'; clearInterval(tx.timer); tx.i = (tx.i + 1) % tx.fr.length; tx.draw(); return; }
  if (b.id === 'txdense' && tx) { tx.low = !tx.low; b.textContent = tx.low ? 'Standard density' : 'Larger blocks'; tx.rebuild(); return; }
  if (b.id === 'txfull' && tx) { tx.full = !tx.full; $('#txbox')?.classList.toggle('txfull', tx.full); b.textContent = tx.full ? 'Exit full screen' : 'Full screen'; return; }
  if (d.dntype) {
    const nextType = d.dntype === 'hp' ? 'hp' : 'prog';
    const isDemo = typeof PACK_CONFIG !== 'undefined' && !!PACK_CONFIG.demo;
    if (isDemo) {
      const cur = dailyNoteOf(S.ep);
      try { localStorage.setItem(DNOTE + S.ep, JSON.stringify({ ...cur, type: nextType })); } catch {}
      renderMain(); return;
    }
    const saved = saveDailyFromUI(true);
    if (saved.err) { if ($('#dnerr')) $('#dnerr').textContent = saved.err; return; }
    const rec = { ...saved.rec, type: nextType };
    if (!saveDailyNote(S.ep, rec)) { if ($('#dnerr')) $('#dnerr').textContent = 'Browser storage is full or locked. Could not switch note type.'; return; }
    renderMain(); return;
  }
  if (b.id === 'dnnow') {
    if (isDemoPack()) return;
    if ($('#dndate')) { $('#dndate').value = dailyTodayStr(); $('#dndate').classList.remove('dn-req-miss'); }
    if ($('#dntime')) { $('#dntime').value = dailyNowTimeStr(); $('#dntime').classList.remove('dn-req-miss'); }
    dnDirty = true;
    const res = saveDailyFromUI(true);
    if (res && res.err && $('#dnerr')) $('#dnerr').textContent = res.err;
    else if (tab === 'notes') renderMain();
    return;
  }
  if (b.id === 'dnsave') {
    const res = saveDailyFromUI(false);
    if ($('#dnerr')) $('#dnerr').textContent = res.err || '';
    return;
  }
  if (b.id === 'dnprint') {
    const isDemo = typeof PACK_CONFIG !== 'undefined' && !!PACK_CONFIG.demo;
    const rec = isDemo ? dailyNoteOf(S.ep) : (() => { const r = saveDailyFromUI(false); if (r.err) { if ($('#dnerr')) $('#dnerr').textContent = r.err; return null; } return r.rec; })();
    if (!rec) return;
    const dtErr = requireDailyDateTime(rec, 'printing');
    if (dtErr) { if ($('#dnerr')) $('#dnerr').textContent = dtErr; return; }
    const schema = DAILY_SCHEMAS[rec.type] || DAILY_SCHEMAS.prog;
    const autoData = schema.keys.includes('data') && typeof collect24hLabs === 'function' ? collect24hLabs(S.ep, rec.date) : null;
    const hasAutoLabs = !!(autoData && !autoData.skippedDate);
    if (!hasAutoLabs && !schema.keys.some(k => String((rec.f && rec.f[k]) || '').trim())) { if ($('#dnerr')) $('#dnerr').textContent = 'Enter at least one section in this note type before printing.'; return; }
    prev = { t:'dnote', bed:S.bed, ep:S.ep, noteType:rec.type }; render(); return;
  }
  if (b.id === 'dndocx') {
    const isDemo = typeof PACK_CONFIG !== 'undefined' && !!PACK_CONFIG.demo;
    const rec = isDemo ? dailyNoteOf(S.ep) : (() => { const r = saveDailyFromUI(false); if (r.err) { if ($('#dnerr')) $('#dnerr').textContent = r.err; return null; } return r.rec; })();
    if (!rec) return;
    const dtErr = requireDailyDateTime(rec, 'downloading Word (.docx)');
    if (dtErr) { if ($('#dnerr')) $('#dnerr').textContent = dtErr; return; }
    const bytes = buildDailyNoteDocx(S.bed, S.ep, rec);
    saveFile(bytes, `Bed-${S.bed || 'chart'}-${rec.type === 'hp' ? 'HP' : 'Progress-Note'}-${rec.date || dailyTodayStr()}.docx`, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    return;
  }
  if (b.id === 'dnqr') {
    const isDemo = typeof PACK_CONFIG !== 'undefined' && !!PACK_CONFIG.demo;
    const rec = isDemo ? dailyNoteOf(S.ep) : (() => { const r = saveDailyFromUI(false); if (r.err) { if ($('#dnerr')) $('#dnerr').textContent = r.err; return null; } return r.rec; })();
    if (!rec) return;
    if (!dailyFilledCount(rec)) { if ($('#dnerr')) $('#dnerr').textContent = 'Enter at least one section before sending via QR.'; return; }
    const bRec = bedRec(S.bed) || { bed:S.bed, ep:S.ep, wt:S.wt, ht:S.ht, sex:S.sex, all:S.all, renal:S.renal, upd:clock() };
    await sendExtraQR(`Bed ${S.bed} Daily Note (${rec.type === 'hp' ? 'Admission H&P' : 'Daily Progress Note'})`, { beds: [bRec], dnotes: [rec] });
    return;
  }
  if (b.id === 'dnrx') {
    if (typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.demo) { alert('QR Receive is disabled in Educational Demo mode.'); return; }
    if (!flushDailyNote(true)) return;
    receiveScreen(); return;
  }
  if (b.id === 'dnstarter') {
    if (typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.demo) return;
    const saved = saveDailyFromUI(true);
    if (saved.err) { if ($('#dnerr')) $('#dnerr').textContent = saved.err; return; }
    const rec = saved.rec, schema = DAILY_SCHEMAS[rec.type] || DAILY_SCHEMAS.prog;
    const targets = schema.keys.filter(k => DAILY_FIELDS[k].starter);
    const emptyTargets = targets.filter(k => !String(rec.f[k] || '').trim());
    const nonEmpty = targets.filter(k => String(rec.f[k] || '').trim());
    let overwrite = false;
    if (!emptyTargets.length && nonEmpty.length) {
      if (!confirm(`All starter sections already have text (${nonEmpty.map(k => DAILY_FIELDS[k].l).join(', ')}).\n\nOK: Replace those sections with blank starter prompts.\nCancel: Change nothing.`)) return;
      overwrite = true;
    }
    let changed = 0;
    targets.forEach(k => { if (overwrite || !String(rec.f[k] || '').trim()) { rec.f[k] = DAILY_FIELDS[k].starter; changed++; } });
    if (changed) {
      if (!saveDailyNote(S.ep, rec)) { if ($('#dnerr')) $('#dnerr').textContent = 'Browser storage is full or locked. Could not insert prompts.'; return; }
      renderMain();
      if (!overwrite && nonEmpty.length && $('#dnstatus')) $('#dnstatus').textContent = 'Inserted prompts into empty sections (existing text kept)';
    }
    return;
  }
  if (b.id === 'dnpullc') {
    if (typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.demo) return;
    const entries = courseOf(S.ep);
    if (!entries.length) { if ($('#dnerr')) $('#dnerr').textContent = 'No Hospital Course entries saved for this bed yet.'; return; }
    const saved = saveDailyFromUI(true);
    if (saved.err) { if ($('#dnerr')) $('#dnerr').textContent = saved.err; return; }
    const rec = saved.rec;
    const targetKey = rec.type === 'hp' ? 'hpi' : 'subj';
    const summary = entries.map(e => {
      const evTxt = courseEventText(e), l1 = `${courseStamp(e)}${evTxt ? ' ' + evTxt : ''}`;
      return e.plan ? `${l1}\nPlan/to-do: ${e.plan}` : l1;
    }).join('\n');
    const existing = String(rec.f[targetKey] || '').trim();
    const sep = '\n\n--- From Hospital Course ---\n';
    let combined = summary, clipped = false;
    if (existing) {
      if (!confirm(`"${DAILY_FIELDS[targetKey].l}" already has text.\n\nOK: Append Hospital Course below your existing text (nothing overwritten).\nCancel: Do nothing.`)) return;
      const budget = DAILY_MAX_FIELD - existing.length - sep.length;
      if (budget < 40) {
        if ($('#dnerr')) $('#dnerr').textContent = 'This section is already near the 12,000-character limit. Existing text was kept untouched; print Hospital Course separately.';
        return;
      }
      let addTxt = summary;
      if (addTxt.length > budget) {
        const keepMark = '...[older course days omitted to fit 12,000-char limit]...\n';
        addTxt = keepMark + addTxt.slice(-Math.max(1, budget - keepMark.length));
        clipped = true;
      }
      combined = existing + sep + addTxt;
    } else if (combined.length > DAILY_MAX_FIELD) {
      const keepMark = '...[older course days omitted to fit 12,000-char limit]...\n';
      combined = keepMark + combined.slice(-(DAILY_MAX_FIELD - keepMark.length));
      clipped = true;
    }
    rec.f[targetKey] = combined;
    if (!saveDailyNote(S.ep, rec)) { if ($('#dnerr')) $('#dnerr').textContent = 'Browser storage is full or locked. Could not pull Hospital Course.'; return; }
    renderMain();
    if (clipped && $('#dnerr')) $('#dnerr').textContent = 'Hospital Course exceeded remaining character limit — your existing text and the most recent course entries were kept.';
    return;
  }
  if (b.id === 'dnclear') {
    if (typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.demo) return;
    const frm = $('#dnform');
    if (frm && frm.dataset.dnep === S.ep) {
      const storedNow = dailyNoteOf(S.ep), formUpd = Number(frm.dataset.dnupd || 0);
      if (storedNow.upd && storedNow.upd > formUpd) {
        if ($('#dnerr')) $('#dnerr').textContent = 'This Daily Note was updated in another tab — reopen before clearing so newer text is not lost.';
        return;
      }
    }
    const rec = collectDailyForm(S.ep);
    if (!rec || !dailyFilledCount(rec)) return;
    if (!confirm(`Clear ALL saved Daily Note sections for Bed ${S.bed}? This cannot be undone.`)) return;
    if (!saveDailyNote(S.ep, { ...rec, date: dailyTodayStr(), time: '', f:{} })) { if ($('#dnerr')) $('#dnerr').textContent = 'Browser storage is full or locked. Could not clear note.'; return; }
    if (typeof auditLog === 'function') auditLog('Cleared Daily Note', S.bed);
    renderMain(); return;
  }
  if (d.dncopy) {
    const rec = dailyNoteOf(S.ep), txt = String((rec.f && rec.f[d.dncopy]) || '');
    if (txt) {
      let copied = false;
      try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(txt); copied = true; } } catch {}
      if (!copied) {
        try { const ta = document.createElement('textarea'); ta.value = txt; ta.style.cssText = 'position:fixed;left:-9999px'; document.body.append(ta); ta.select(); copied = document.execCommand('copy'); ta.remove(); } catch {}
      }
      b.textContent = copied ? 'Copied' : 'Select text'; setTimeout(() => { if (b) b.textContent = 'Copy'; }, 1400);
    }
    return;
  }
});
document.addEventListener('change', ev => {
  if (ev.target.id === 'reconopt') {
    if (ev.target.checked && !confirm('Enable opt-in Per-Packet Reconciliation Checklist?\n\nOnly enable this after written approval from nursing and pharmacy leadership.')) { ev.target.checked = false; return; }
    setReconEnabled(ev.target.checked); render();
  } else if (ev.target.id === 'vidle') {
    const err = setVaultIdleMin(ev.target.value);
    if (err) { alert(err); openSecurityDrawer('#vidle'); }
    else { idleSavedMsg = `Saved (${ev.target.value} min).`; openSecurityDrawer('#vidle'); }
  }
});
}
