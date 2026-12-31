// Phone-to-laptop transfer with no network: a looping series of QR codes read by the laptop webcam, or a small file.
// Wire text per QR: ICUDT1.<id>.<index>.<count>.<crc32>.<chunk of base64url>.<filler>.
// The filler changes on every pass, so a pattern the camera misreads once looks different the next time. Payload: deflated JSON { v:1, packets:[...] }.
const MAGIC = (typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.demo) ? 'ICUDEMO1' : 'ICUDT1', CHUNK = 220, LOW_CHUNK = 160, MAX_FRAMES = 80, MAX_BODY = 24000, MAX_RAW = 262144, MAX_PACKETS = 50, MAX_ORDERS = 120;
let tx = null, rx = null, rxLibWarn = null, rxExtra = null, rxAcceptFailed = 0;
const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
async function pipeLimit(bytes, stream, max) {
  const rd = new Blob([bytes]).stream().pipeThrough(stream).getReader(), chunks = []; let total = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; total += value.byteLength; if (max && total > max) { await rd.cancel(); throw new Error('Transfer is too large'); } chunks.push(value); }
  const out = new Uint8Array(total); let at = 0; for (const c of chunks) { out.set(c, at); at += c.byteLength; } return out;
}
async function encodePackets(list, extra = null) { // first character says whether the rest is deflated
  if (list.length > MAX_PACKETS) throw new Error(`Too many packets in one transfer (max ${MAX_PACKETS})`);
  if (list.some(p => (p.orders || []).length > MAX_ORDERS)) throw new Error(`Too many orders in one packet (max ${MAX_ORDERS})`);
  const payload = { v:1, lib: typeof LIB_HASH === 'string' ? LIB_HASH : '', packets: list.map(({ stage, done, sent, disposition, sentCode, notes, localOnly, rx: _rx, rxAt: _rxAt, ...p }) => p) };
  if (extra && Array.isArray(extra.course) && extra.course.length) {
    const sorted = extra.course.map(cleanCourseEntry).filter(Boolean).sort((a, b) => a.t - b.t);
    if (sorted.length) payload.course = sorted.slice(-60);
  }
  if (extra && Array.isArray(extra.nurse) && extra.nurse.length) payload.nurse = extra.nurse.map(cleanNurseRec).filter(Boolean).slice(-80);
  if (extra && Array.isArray(extra.beds) && extra.beds.length) payload.beds = extra.beds.map(cleanBedSummary).filter(Boolean).slice(0, 40);
  if (extra && Array.isArray(extra.dnotes) && extra.dnotes.length) payload.dnotes = extra.dnotes.map(cleanDailyNote).filter(Boolean).slice(0, 12);
  if (extra && Array.isArray(extra.labs) && extra.labs.length && typeof cleanLabEntry === 'function') {
    const sortedL = extra.labs.map(cleanLabEntry).filter(Boolean).sort((a, b) => (Math.max(a.upd || 0, a.colT || 0) - Math.max(b.upd || 0, b.colT || 0)));
    if (sortedL.length) payload.labs = sortedL.slice(-300);
  }
  if (extra && Array.isArray(extra.printed) && extra.printed.length) {
    const cleanP = extra.printed.map(cleanPrintedReceipt).filter(Boolean).sort((a, b) => (b.done || 0) - (a.done || 0)).slice(0, 80);
    if (cleanP.length) payload.printed = cleanP;
  }
  const raw = new TextEncoder().encode(JSON.stringify(payload));
  if (raw.byteLength > MAX_RAW) throw new Error('Transfer is too large to send at once');
  const body = typeof CompressionStream === 'function' ? 'z' + b64(await pipe(raw, new CompressionStream('deflate-raw'))) : 'u' + b64(raw);
  if (body.length > MAX_BODY || Math.ceil(body.length / CHUNK) > MAX_FRAMES) throw new Error('Transfer is too large for one QR loop');
  return body;
}
const stripXmlCtrl = s => String(s ?? '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\uFFFE\uFFFF]/g, '');
function cleanCourseEntry(e) {
  if (!e || typeof e !== 'object') return null;
  const s = (v, n) => typeof v === 'string' ? stripXmlCtrl(v).slice(0, n) : '';
  if (!/^[a-z0-9]{8,24}$/.test(e.entryId) || !/^[a-z0-9]{8,24}$/.test(e.ep)) return null;
  const t = Number.isFinite(e.t) && e.t > 0 && e.t <= TS_MAX ? e.t : clock();
  const upd = Number.isFinite(e.upd) && e.upd > 0 && e.upd <= TS_MAX ? e.upd : 0;
  const edBy = /^[A-Z]{2,4}$/.test(e.edBy) ? e.edBy : '';
  const ampm = e.ampm === 'AM' || e.ampm === 'PM' ? e.ampm : '';
  const slotT = Number.isFinite(e.slotT) && e.slotT > 0 && e.slotT <= TS_MAX ? e.slotT : 0;
  const vc = cleanVc(e.vc);
  const out = { entryId:e.entryId, ep:e.ep, bed:s(e.bed, 10), day:s(e.day, 20), ...(ampm ? { ampm } : {}), ...(slotT ? { slotT } : {}), ...(e.conflict ? { conflict: 1 } : {}), t, ...(upd ? { upd } : {}), ...(edBy ? { edBy } : {}), ...(vc ? { vc } : {}), by: /^[A-Z]{2,4}$/.test(e.by) ? e.by : '', role: e.role === 'RN' ? 'RN' : 'MD/APP', events:s(e.events, 1500), ...(e.progress ? { progress:s(e.progress, 1200) } : {}), plan:s(e.plan, 1000) };
  if (!out.events && !out.progress && !out.plan) return null;
  const probe = { bed:out.bed, wt:'', ht:'', all:'', renal:'', orders:[{ n:'', v:{ a:out.events, b:out.progress, c:out.plan, d:out.day } }], notes:{} };
  if (typeof idHits === 'function' && idHits(probe).length) return null; // drop identifier-flagged course entries (including day)
  return out;
}
const NURSE_FIELDS = ['signedInHand', 'onMar', 'labSent', 'resultBack', 'critTold'];
function cleanNurseRec(r) {
  if (!r || typeof r !== 'object' || !/^[a-z0-9]{8,24}$/.test(r.pid) || !/^[a-z0-9]{8,24}$/.test(r.ep) || !/^[0-9a-f]{8}$/.test(r.rev)) return null;
  const fields = {};
  if (r.fields && typeof r.fields === 'object') {
    for (const k of NURSE_FIELDS) {
      const f = r.fields[k];
      if (f && typeof f === 'object' && typeof f.v === 'boolean' && Number.isFinite(f.t) && f.t > 0) {
        const vc = cleanVc(f.vc);
        fields[k] = { v:f.v, t:f.t <= TS_MAX ? f.t : clock(), by:/^[A-Z]{2,4}$/.test(f.by) ? f.by : '', ...(vc ? { vc } : {}) };
      }
    }
  }
  if (!Object.keys(fields).length) return null;
  const pvc = cleanVc(r.pvc);
  return { pid:r.pid, ep:r.ep, bed:typeof r.bed === 'string' ? r.bed.slice(0, 10) : '', rev:r.rev, ...(pvc ? { pvc } : {}), fields };
}
function cleanBedSummary(b) {
  if (!b || typeof b !== 'object' || typeof b.bed !== 'string' || bedProblem(b.bed) || !/^[a-z0-9]{8,24}$/.test(b.ep)) return null;
  const s = (v, n) => typeof v === 'string' ? stripXmlCtrl(v).slice(0, n) : '';
  const rec = { bed:s(b.bed, 10), ep:b.ep, wt:s(b.wt, 8), ht:s(b.ht, 8), sex:['M','F'].includes(b.sex) ? b.sex : '', all:s(b.all, 300), renal:s(b.renal, 100), upd:Number.isFinite(b.upd) && b.upd > 0 && b.upd <= TS_MAX ? b.upd : clock() };
  if (b.factAt && typeof b.factAt === 'object') {
    const fa = {}; for (const k of ['wt','all','renal']) fa[k] = Number.isFinite(b.factAt[k]) && b.factAt[k] > 0 && b.factAt[k] <= TS_MAX ? b.factAt[k] : 0;
    rec.factAt = fa;
  }
  if (typeof idHits === 'function' && idHits({ ...rec, orders:[], notes:{} }).length) return null;
  return rec;
}
function cleanDailyNote(d) {
  if (!d || typeof d !== 'object' || !/^[a-z0-9_-]{6,32}$/i.test(d.ep) || typeof d.bed !== 'string' || bedProblem(d.bed)) return null;
  const s = (v, n) => typeof v === 'string' ? stripXmlCtrl(v).slice(0, n) : '';
  const ALLOWED_F = ['hd','assess','plan','subj','vitals','exam','data','checklist','code','cctime','cc','hpi','pmh','meds','allergies','sh','ros'];
  const f = {};
  if (d.f && typeof d.f === 'object') {
    for (const k of ALLOWED_F) { const val = s(d.f[k], 12000); if (val) f[k] = val; }
  }
  if (!Object.keys(f).length) return null;
  const rawDate = s(d.date, 16);
  const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : '';
  const rawTime = s(d.time, 8);
  const timeOk = /^([01]\d|2[0-3]):[0-5]\d$/.test(rawTime) ? rawTime : '';
  const byClean = s(d.by, 10).replace(/[^A-Za-z0-9/_ -]/g, '');
  const noteObj = { ep:d.ep, bed:s(d.bed, 10), type: d.type === 'hp' ? 'hp' : 'prog', date:dateOk, ...(timeOk ? { time:timeOk } : {}), upd:Number.isFinite(d.upd) && d.upd > 0 && d.upd <= TS_MAX ? d.upd : clock(), by:byClean, f };
  if (typeof idHits === 'function' && idHits({ bed:noteObj.bed, wt:'', ht:'', all:'', renal:'', orders:[], notes:{ dnote: { ...f, _by: byClean } } }).length) return null;
  return noteObj;
}
function cleanPrintedReceipt(r) {
  if (!r || typeof r !== 'object' || !/^[a-z0-9]{8,24}$/.test(r.id) || !/^[a-z0-9]{8,24}$/.test(r.ep) || !/^[0-9a-f]{8}$/.test(r.sig) || !/^[0-9a-f]{8}$/.test(r.f)) return null;
  if (!Number.isFinite(r.done) || r.done <= 0 || r.done > TS_MAX) return null;
  const vc = cleanVc(r.vc);
  return { id:r.id, ep:r.ep, sig:r.sig, f:r.f, done:r.done, ...(vc ? { vc } : {}) };
}
async function decodePackets(body) {
  if (typeof body !== 'string' || body.length < 2 || body.length > MAX_BODY || !'zu'.includes(body[0])) throw new Error('Transfer is too large or not readable');
  let raw = unb64(body.slice(1));
  if (body[0] === 'z') raw = await pipeLimit(raw, new DecompressionStream('deflate-raw'), MAX_RAW);
  else if (raw.byteLength > MAX_RAW) throw new Error('Transfer is too large');
  const o = JSON.parse(new TextDecoder().decode(raw));
  if (!o || o.v !== 1 || !Array.isArray(o.packets)) throw new Error('not a packet list');
  if (o.packets.length > MAX_PACKETS) throw new Error(`Too many packets in one transfer (max ${MAX_PACKETS})`);
  const seenIds = new Set();
  for (const p of o.packets) { if (!p || typeof p.id !== 'string' || seenIds.has(p.id)) throw new Error('Duplicate or invalid packet ID in transfer'); seenIds.add(p.id); }
  rxLibWarn = (typeof o.lib === 'string' && o.lib && typeof LIB_HASH === 'string' && o.lib !== LIB_HASH) ? { got: o.lib, mine: LIB_HASH } : null;
  const isStn = !!document.querySelector('meta[name="icu-station"]');
  const course = Array.isArray(o.course) ? o.course.slice(-60).map(cleanCourseEntry).filter(Boolean) : [];
  const nurse = !isStn && Array.isArray(o.nurse) ? o.nurse.slice(-80).map(cleanNurseRec).filter(Boolean) : [];
  const bedsIn = Array.isArray(o.beds) ? o.beds.slice(0, 40).map(cleanBedSummary).filter(Boolean) : [];
  const dnotes = !isStn && Array.isArray(o.dnotes) ? o.dnotes.slice(0, 12).map(cleanDailyNote).filter(Boolean) : [];
  const labs = Array.isArray(o.labs) && typeof cleanLabEntry === 'function' ? o.labs.slice(-300).map(cleanLabEntry).filter(Boolean) : [];
  const printed = Array.isArray(o.printed) ? o.printed.slice(-80).map(cleanPrintedReceipt).filter(Boolean) : [];
  rxExtra = (course.length || nurse.length || bedsIn.length || dnotes.length || labs.length || printed.length) ? { course, nurse, beds:bedsIn, dnotes, labs, printed } : null;
  return o.packets.map(p => cleanPacket(p));
}
function frames(body, chunk = CHUNK) {
  const id = newCode(), n = Math.ceil(body.length / chunk), crc = crc32(body);
  return Array.from({ length:n }, (_, i) => [MAGIC, id, i, n, crc, body.slice(i * chunk, (i + 1) * chunk)].join('.'));
}
const cleanMarks = a => (Array.isArray(a) ? a : []).filter(x => x && Number.isFinite(x.t)).slice(-20).map(x => ({ t:x.t, by:String(x.by || '').slice(0, 6), d:String(x.d || '').slice(0, 24), ...(/^[0-9a-f]{8}$/.test(x.c) ? { c:x.c } : {}), ...(typeof x.ok === 'boolean' ? { ok:x.ok } : {}) }));
function cleanPacket(p, maxOrders = MAX_ORDERS) { // rebuild from known fields only; anything unknown is refused, never guessed
  const str = (x, n) => { if (typeof x !== 'string') return ''; if (x.length > n) throw new Error('text too long'); return x; }, // refuse, never cut
     t = x => Number.isFinite(x) && x > 0 && x <= TS_MAX ? x : clock();
  if (!p || !/^[a-z0-9]{8,24}$/.test(p.id) || !/^[A-Z0-9]{3}$/.test(p.code)) throw new Error('bad packet');
  const vc = cleanVc(p.vc);
  const o = { ...fresh(), id:p.id, code:p.code, ep: /^[a-z0-9]{8,24}$/.test(p.ep) ? p.ep : p.id, made:t(p.made), bed:str(p.bed, 10), wt:str(p.wt, 8), ht:str(p.ht, 8), by: /^[A-Z]{2,4}$/.test(p.by) ? p.by : '', sex: ['M','F'].includes(p.sex) ? p.sex : '', all:str(p.all, 300), renal:str(p.renal, 100), printed:cleanMarks(p.printed), edDev:str(p.edDev, 24), ...(vc ? { vc } : {}), orders:[], notes:{} };
  if (typeof p.revises === 'string' && /^[A-Z0-9]{3}$/.test(p.revises)) o.revises = p.revises;
  const rawOrders = Array.isArray(p.orders) ? p.orders : []; if (rawOrders.length > maxOrders) throw new Error(`Too many orders in one packet (max ${maxOrders})`);
  for (const x of rawOrders) {
    const e = byName.get(x && x.n); if (!e) throw new Error(`This device does not know the order "${String(x && x.n).slice(0, 60)}". Update both devices to the same version`);
    const base = make(e), v = {}; if (Object.keys(x.v || {}).some(k => !(k in base.v) && x.v[k])) throw new Error(`This page is too old to read all of the order "${x.n}". Reload it, or update both devices`); // never drop a detail silently
    for (const k in base.v) v[k] = str((x.v || {})[k], 2000);
    if (!PRI.includes(v.pri)) throw new Error('bad priority');
    const top = Math.max(0, ...o.orders.map(q => q.id)); // ids stay unique, or Remove would take out two orders
    o.orders.push({ ...base, id: Number.isSafeInteger(x.id) && !o.orders.some(q => q.id === x.id) ? x.id : top + 1, v });
  }
  // notes are never accepted: they stay on each person's own computer
  return o;
}
/* ---- receiving ---- */
function collect(r, text) { // returns true when a complete, checksum-verified transfer is in hand
  if (typeof text !== 'string' || text.length > MAX_BODY + 64) return false;
  const m = new RegExp('^' + MAGIC + '\\.([A-Z0-9]{3})\\.(\\d{1,4})\\.(\\d{1,4})\\.([0-9a-f]{8})\\.([\\w-]+)(?:\\.\\d*)?$').exec(text); if (!m) return false;
  const [, id, i, n, crc, part] = m; if (+n < 1 || +n > MAX_FRAMES || +i >= +n || (+n > 1 ? part.length > 512 : part.length > MAX_BODY)) return false;
  const nextKey = id + crc + n;
  if (r.key !== nextKey) {
    if (r.key && r.parts && r.parts.size > 0) { // avoid two phones in camera view thrashing/corrupting each other
      if (r.otherKey !== nextKey) { r.otherKey = nextKey; r.otherSeen = 0; r.otherFrames = new Set(); }
      if (+n === 1) r.otherSeen++; else r.otherFrames.add(+i);
      if ((+n === 1 ? r.otherSeen : r.otherFrames.size) < (+n === 1 ? 3 : Math.min(3, +n))) return false;
    }
    r.key = nextKey; r.id = id; r.n = +n; r.parts = new Map(); r.otherKey = ''; r.otherSeen = 0; r.otherFrames = null;
  } else { r.otherKey = ''; r.otherSeen = 0; r.otherFrames = null; }
  r.parts.set(+i, part); if (r.parts.size < r.n) return false;
  const body = Array.from({ length:r.n }, (_, k) => r.parts.get(k)).join('');
  if (body.length > MAX_BODY || crc32(body) !== crc) { r.key = ''; r.parts = new Map(); return false; }
  r.body = body; return true;
}
const ordersSig = p => crc32(JSON.stringify(p.orders.map(o => [o.n, Object.entries(o.v).sort()])));
function badOrders(p) { const mine = S; S = p; try { return p.orders.some(o => problems(o).length); } finally { S = mine; } } // doses are judged by the packet's own weight
const packetRel = (inc, loc) => (inc && loc && hasVc(inc.vc) && hasVc(loc.vc)) ? cmpVc(inc.vc, loc.vc) : '';
const editedHere = (old, p) => { const rel = packetRel(p, old); return rel ? rel === 'concurrent' : !!old.edDev && old.edDev !== p.edDev && core(old) !== core(p); }; // causal concurrency via version vector when present; device fallback for legacy packets
function dupRevision(old, p) { // detect an already-imported or already-printed revision copy so rescanning never duplicates or re-offers printed orders
  const sameEp = old && old.ep === p.ep, rev = sameEp ? (old.revises || old.code) : '';
  return packets().find(x => x.id !== (old && old.id) && !wasHandedOff(x) && x.ep === p.ep && ordersSig(x) === ordersSig(p) && sameFacts(x, p) && (sameEp ? x.revises === rev : x.sentCode === p.code)) || null;
}
function plan(p) { // what accepting this packet would do
  const old = packets().find(x => x.id === p.id), sameClin = old && old.ep === p.ep && ordersSig(old) === ordersSig(p) && sameFacts(old, p);
  const rel = packetRel(p, old);
  // Already printed on this device with exact same orders AND patient facts (weight/allergies/kidneys): never resurrect as active even if stay merged
  if (old && old.stage === 'archived' && wasPrinted(old) && ordersSig(old) === ordersSig(p) && sameFacts(old, p) && (old.ep === p.ep || (rel ? rel !== 'after' : p.made <= old.made + 1000))) return 'done';
  if (old && old.ep !== p.ep) { const d = dupRevision(old, p); return d ? (d.stage === 'archived' ? 'done' : 'same') : 'differs'; }
  if (old && old.stage !== 'archived') {
    if (rel === 'before' || (rel === 'eq' && sameClin)) return 'same';
    if (rel === 'eq') { const d = dupRevision(old, p); return d ? (d.stage === 'archived' ? 'done' : 'same') : 'differs'; }
    if (!rel && p.made <= old.made) { if (sameClin) return 'same'; const d = dupRevision(old, p); return d ? (d.stage === 'archived' ? 'done' : 'same') : 'differs'; }
  }
  const cur = bedRec(p.bed);
  if ((!old || old.stage !== 'archived') && cur && cur.ep !== p.ep) return 'ask';
  if (!old) { if (cur && cur.ep === p.ep && !sameFacts(cur, p)) return 'facts'; return bedProblem(p.bed) || badOrders(p) || idHits(p).length || !hasContent(p) ? 'draft' : 'new'; }
  if (old.stage === 'archived') {
    if (wasHandedOff(old)) return sameClin ? (cur && cur.ep !== p.ep ? 'ask' : cur && cur.ep === p.ep && !sameFacts(cur, p) ? 'facts' : 'returned') : rel === 'before' ? 'done' : ((d => d ? (d.stage === 'archived' ? 'done' : 'same') : 'differs')(dupRevision(old, p)));
    if (sameClin || rel === 'before') return 'done';
    const d = dupRevision(old, p); return d ? (d.stage === 'archived' ? 'done' : 'same') : 'differs';
  }
  if (cur && cur.ep === p.ep && !sameFacts(cur, p) && !editedHere(old, p)) return 'facts';
  return editedHere(old, p) ? 'both' : 'replace';
}
const PLAN = { ask:'This bed has a different patient saved here. Goes to Not finished: open it and say who is in the bed', new:'New', draft:'Needs detail, goes to Not finished', done:'Already printed here, skipped', same:'Already here, skipped', returned:'Previously handed off from this device; returning to outbox to print', replace:'Newer version, replaces the one here', both:'Also changed here or by a teammate. That version is kept under Not finished: compare the two before printing', differs:'Differs from an earlier or printed copy here. Kept separately under Not finished: compare with the existing copy before printing', facts:'Saved weight, allergies or kidney details differ here. Goes to Not finished: open it to confirm which details are right' };
function accept(list) {
  let n = 0; rxAcceptFailed = 0; const libMismatch = !!rxLibWarn;
  list.forEach(p => { const a = plan(p); if (a === 'done' || a === 'same') return;
    const old = stored(p.id), cur = bedRec(p.bed), factsClash = !!(cur && cur.ep === p.ep && !sameFacts(cur, p));
    if (a === 'differs' || (a === 'ask' && old && old.ep !== p.ep)) { // never overwrite an existing differing, archived, or different-patient packet
      if (dupRevision(old, p)) return;
      const sameEp = old && old.ep === p.ep, rev = sameEp ? (old.revises || old.code) : '';
      const copy = { ...p, id:newId(), sentCode:p.code, code:newCode(), ...(sameEp ? { revises:rev, printed:marks(old.printed || [], p.printed) } : {}), stage:'draft', rxAt:clock() };
      if (put(copy)) n++; else rxAcceptFailed++;
      return;
    }
    if (old) {
      p.printed = marks(old.printed || [], p.printed); // a print made here stays on record
      if (p.code !== old.code) p.sentCode = p.code;
      p.code = old.code; // keep existing packet code when updating in place
    }
    if (old && a !== 'returned' && editedHere(old, p)) { const mine = { ...old, id:newId(), code:newCode(), stage:'draft' }; if (!put(mine)) { rxAcceptFailed++; return; } }
    if (packets().some(x => x.id !== p.id && x.code === p.code)) { p.sentCode = p.code; p.code = newCode(); }
    if (a === 'returned' || (a === 'ask' && old && wasHandedOff(old))) { delete p.disposition; delete p.done; p.sent = false; }
    const hold = libMismatch || a === 'ask' || a === 'facts' || factsClash || idHits(p).length > 0;
    const ready = !hold && !bedProblem(p.bed) && hasContent(p) && !badOrders(p);
    p.stage = ready ? 'outbox' : 'draft'; p.rxAt = clock(); if (put(p)) { n++; if (ready) rememberBed(p, false, true); if (S.id === p.id) S = fresh(); } else rxAcceptFailed++; });
  if (!rxAcceptFailed) rxLibWarn = null;
  return n;
}
/* ---- screens ---- */
function stopTransfer() {
  if (tx) { clearInterval(tx.timer); if (tx.lock) tx.lock.release().catch(() => {}); tx = null; }
  if (rx) { rx.on = false; rx.camActive = false; if (rx.stream) rx.stream.getTracks().forEach(t => t.stop()); rx = null; }
}
function drawQR(cv, text) {
  const q = qrcode(0, 'M'); q.addData(text, 'Byte'); q.make();
  const n = q.getModuleCount(), px = Math.max(4, Math.floor(900 / (n + 8))), c = cv.getContext('2d'); cv.width = cv.height = (n + 8) * px;
  c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height); c.fillStyle = '#000';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) c.fillRect((x + 4) * px, (y + 4) * px, px, px);
}
async function sendScreen(ids, meta) {
  stopTransfer();
  const rawList = ids.map(stored).filter(Boolean).sort(byBed);
  if (!rawList.length) return;
  // Same safety checks & protection as a print job: block strayed/identifiers/incomplete/off-paper; confirm duplicate print or duplicate QR
  if (!meta) {
    const blocked = rawList.filter(p => p.stage !== 'outbox' || strayed(p) || idHits(p).length || badOrders(p));
    if (blocked.length) {
      if (!printable(ids, 'sent').length) return render();
      alert(`Cannot send via QR — unfinished or invalid orders in: ${blocked.map(label).join(', ')}. Press Edit, complete and save to outbox first.`);
      return render();
    }
    const tooLongPks = rawList.map(p => [p, typeof offPaperFor === 'function' ? offPaperFor(p) : '']).filter(([, e]) => e);
    if (tooLongPks.length) {
      alert(`Cannot send via QR — ${tooLongPks.map(([p, e]) => `${label(p)}: ${e}`).join('; ')}.`);
      return render();
    }
    const again = rawList.filter(p => p.stage === 'outbox' && p.printed && p.printed.length);
    if (again.length && !confirm(`Already sent to the printer and not marked done: ${again.map(p => `${label(p)} (${p.printed.at(-1).by || 'this device'}, ${ago(p.printed.at(-1).t)})`).join('; ')}. Sending via QR can put the same orders in the chart twice. Send QR anyway?`)) return render();
    const gone = rawList.filter(p => p.stage === 'outbox' && sentAt(p));
    if (gone.length && !confirm(`Already sent via QR: ${gone.map(p => `${label(p)} (${ago(sentAt(p))})`).join('; ')}. Sending again can put the same orders in the chart twice. Send QR anyway?`)) return render();
  }
  const all = rawList.filter(p => !idHits(p).length); if (!all.length) return;
  const allSnaps = (meta && meta.allSnaps) || Object.fromEntries(all.map(p => [p.id, snapKey(p)]));
  const batchNo = (meta && meta.batchNo) || 1;
  // Symmetric sender cap: skip individual oversized packets cleanly instead of aborting the whole send, and split large multi-packet transfers into batches
  const skipped = [...((meta && meta.skipped) || [])], fit = [], oversized = [];
  for (const p of all) {
    if ((p.orders || []).length > MAX_ORDERS) { oversized.push(p); continue; }
    try { await encodePackets([p]); fit.push(p); } catch { oversized.push(p); }
  }
  oversized.forEach(p => skipped.push(`Bed ${p.bed || '?'} (${p.code})`));
  if (!fit.length) { render(); alert(`Too large for QR transfer: ${skipped.join(', ')}. Split into smaller packets or print directly.`); return; }
  const batches = [];
  try { batches.push({ list: fit, body: await encodePackets(fit) }); }
  catch {
    let cur = [], curBody = '';
    for (const p of fit) {
      try { curBody = await encodePackets([...cur, p]); cur.push(p); }
      catch {
        if (cur.length) batches.push({ list: cur, body: curBody });
        cur = [p]; curBody = await encodePackets(cur);
      }
    }
    if (cur.length) batches.push({ list: cur, body: curBody });
  }
  const list = batches[0].list, body = batches[0].body, rest = batches.slice(1).flatMap(b => b.list);
  const totalBatches = (meta && meta.totalBatches) || (batchNo - 1 + batches.length);
  const fr = frames(body);
  const canLow = Math.ceil(body.length / LOW_CHUNK) <= MAX_FRAMES;
  tx = { ids: list.map(p => p.id), rest: rest.map(p => p.id), snap: Object.fromEntries(list.map(p => [p.id, allSnaps[p.id] || snapKey(p)])), allSnaps, batchNo, totalBatches, skipped, body, fr, i:0, ms:350, paused:false, low:false, full:false };
  const skipWarn = oversized.length ? `<p class="warn">Skipped (too large for QR, split or print directly): ${esc(oversized.map(p => `Bed ${p.bed || '?'} (${p.code})`).join(', '))}.</p>` : '';
  const hasRevised = list.some(altered);
  const revWarn = hasRevised ? `<p class="warn"><b>REVISED ORDERS:</b> This revises a previously printed packet. Omitted orders are <b>NOT discontinued</b> — write a separate discontinue order to stop a prior order. Reconcile with the signed chart, notify nursing and pharmacy, and keep prior signed pages per hospital policy.</p>` : '';
  $('#main').innerHTML = `<div id="txbox"><h2>Send QR: ${list.length} packet${list.length > 1 ? 's' : ''}${totalBatches > 1 ? ` (batch ${batchNo} of ${totalBatches}${rest.length ? `, ${rest.length} more after` : ''})` : ''}</h2>${revWarn}${skipWarn}<p>On the receiving device press <b>Receive QR</b> and hold this screen up to its camera. Turn the brightness up.</p>
    <canvas id="qr" class="qr" role="img" aria-label="Transfer code"></canvas><p id="qrn" class="small"></p><p class="small">${list.map(p => `Bed ${esc(p.bed)} / ${esc(p.code)}`).join(', ')}</p>
    <div class="bar"><button class="go" id="txdone">${SYNC ? `Receiver has all ${list.length}` : `Receiver has all ${list.length}: mark handed off`}</button><button id="txpause">Pause</button><button id="txprev">Prev</button><button id="txnext">Next</button><button id="txslow">Slower</button>${canLow ? '<button id="txdense">Larger blocks</button>' : ''}<button id="txfull">Full screen</button><button id="txfile">Save as file instead</button><button id="txstop">Cancel</button></div>
    <p class="small">Anyone who can film this screen can read the orders. Shield it from others. A saved file is not encrypted: delete it after use.</p></div>`;
  const me = tx;
  me.draw = () => { if (!$('#qr') || tx !== me) return stopTransfer(); const arr = me.fr; drawQR($('#qr'), `${arr[me.i]}.${String(Math.random()).slice(2, 4 + (me.pass || 0) % 4 * 6)}`); $('#qrn').textContent = `Code ${me.i + 1} of ${arr.length}${me.paused ? ' (paused)' : ', repeating'}`; };
  const tick = () => { if (!$('#qr') || tx !== me) return stopTransfer(); me.draw(); if (!me.paused) { if (me.i === me.fr.length - 1) me.pass = (me.pass || 0) + 1; me.i = (me.i + 1) % me.fr.length; } };
  me.run = () => { clearInterval(me.timer); if (me.fr.length > 1 && !me.paused) me.timer = setInterval(tick, me.ms); };
  me.rebuild = () => { me.fr = frames(me.body, me.low ? LOW_CHUNK : CHUNK); me.i = 0; me.pass = 0; me.draw(); me.run(); };
  tick(); me.run(); $('#main').scrollIntoView();
  if (typeof auditLog === 'function') auditLog(`Opened Send QR (${list.length} packet${list.length === 1 ? '' : 's'})`, list.length === 1 ? list[0].bed : '');
  try { const l = await navigator.wakeLock.request('screen'); if (tx === me) me.lock = l; else l.release(); } catch {}
}
function missingFramesText(me) {
  if (!me.n) return 'Looking for the code.';
  const miss = []; for (let k = 0; k < me.n; k++) if (!me.parts.has(k)) miss.push('#' + (k + 1));
  return miss.length && miss.length <= 5 ? `Got ${me.parts.size} of ${me.n} codes — waiting for ${miss.join(', ')}.` : `Got ${me.parts.size} of ${me.n} codes. Keep holding still.`;
}
let webCamPick = '';
let rxPrev = null;
async function receiveScreen(keepPrev) {
  if (typeof confirmLeaveLabs === 'function' && !confirmLeaveLabs('')) return;
  if (typeof flushDailyNote === 'function' && !flushDailyNote(true)) return;
  if (!keepPrev) rxPrev = (typeof prev !== 'undefined' && prev) ? prev : null;
  if (typeof prev !== 'undefined' && prev) { prev = null; render(); }
  stopTransfer(); const me = rx = { on:true, camActive:false, parts:new Map(), key:'', got:0, since:Date.now() };
  $('#main').innerHTML = `<h2>Receive QR</h2><p>On the sending device press <b>Send QR</b>, turn brightness up, and hold the QR inside the yellow frame.</p><div class="camw"><video id="cam" class="cam" playsinline muted></video><i></i></div><p id="rxn" aria-live="polite">Starting camera.</p><p id="rxt" class="warn" hidden></p>
    <div class="bar"><button id="rxcam" hidden>Use the other camera</button><label class="btn" tabindex="0">Open a file instead<input type="file" id="rxfile" accept=".txt,text/plain" class="sr-only"></label><button id="rxstop">Cancel</button></div>`;
  const live = () => rx === me && me.on, say = t => { if (live() && $('#rxn')) $('#rxn').textContent = t; }, v = $('#cam');
  const listCams = async () => { const all = (await navigator.mediaDevices.enumerateDevices().catch(() => [])).filter(d => d.kind === 'videoinput' && d.deviceId); if (live() && $('#rxcam')) { $('#rxcam').hidden = all.length < 2; me.all = all.map(d => d.deviceId); } };
  const startCam = async id => {
    const turn = me.turn = (me.turn || 0) + 1; if (me.stream) { me.stream.getTracks().forEach(t => t.stop()); me.stream = null; }
    let s; try { s = await navigator.mediaDevices.getUserMedia({ audio:false, video:{ width:{ ideal:1280 }, height:{ ideal:720 }, ...(id ? { deviceId:{ exact:id } } : { facingMode:'environment' }) } }); }
    catch (e) { me.camActive = false; if (id && live() && turn === me.turn && !/NotAllowed/.test(e && e.name)) { webCamPick = ''; return startCam(''); } return say(e && e.name === 'NotAllowedError' ? 'The camera is blocked. Allow it for this page in the browser, or open a file instead.' : 'No camera is available here. Open a file instead.'); }
    if (!live() || turn !== me.turn) return s.getTracks().forEach(t => t.stop());
    me.stream = s; me.camActive = true; const set = s.getVideoTracks()[0].getSettings(); me.id = set.deviceId; v.classList.toggle('flip', set.facingMode !== 'environment'); v.srcObject = s; await v.play().catch(() => {}); me.since = Date.now(); say('Looking for the code.'); await listCams();
  };
  if ($('#rxcam')) $('#rxcam').onclick = () => { if (!me.all || me.all.length < 2) return; const next = me.all[(me.all.indexOf(me.id) + 1) % me.all.length]; webCamPick = next; say('Changing camera.'); startCam(next); };
  await startCam(webCamPick); if (!live() || !me.stream) return;
  const cv = document.createElement('canvas'), c = cv.getContext('2d', { willReadFrequently:true });
  const look = async () => {
    if (!live()) return; if (!$('#cam')) return stopTransfer();
    if (v.videoWidth && me.stream) { const k = Math.min(1, [960, 1280, 720][me.spin = ((me.spin || 0) + 1) % 3] / v.videoWidth); cv.width = v.videoWidth * k; cv.height = v.videoHeight * k; c.drawImage(v, 0, 0, cv.width, cv.height);
      const d = c.getImageData(0, 0, cv.width, cv.height), hit = jsQR(d.data, cv.width, cv.height, { inversionAttempts:'dontInvert' });
      if (hit) { if (collect(me, hit.data)) return received(me.body); if (me.n) { if (me.parts.size !== me.got) { me.got = me.parts.size; me.since = Date.now(); } say(missingFramesText(me)); } }
      const tip = $('#rxt'), stuck = Date.now() - me.since > 12e3; if (tip && tip.hidden === stuck) { tip.hidden = !stuck; tip.textContent = me.got ? 'Missing a frame? Tilt the screen slightly to remove glare, or tap "Pause" / "Next" on the sender.' : 'No code seen yet. Move the phone closer or further, tilt slightly to reduce glare, and raise screen brightness.'; } }
    setTimeout(look, 30);
  }; look();
}
async function received(body) {
  stopTransfer(); const m = $('#main'); let list;
  try { list = await decodePackets(body); } catch (e) { rxLibWarn = null; rxExtra = null; m.innerHTML = `<h2>Could not read the transfer</h2><p class="err">${esc(e.message)}</p><div class="bar"><button id="rxagain">Try again</button><button id="rxstop">Back</button></div>`; return; }
  incoming = list;
  renderReceivedView(list);
}
function renderReceivedView(list) {
  const m = $('#main');
  const libBanner = rxLibWarn ? `<p class="warn"><b>Medication list version differs between devices</b> (sender ${esc(rxLibWarn.got)}, this device ${esc(rxLibWarn.mine)}). Packets will be held under Not finished so you can check every line before printing.</p>` : '';
  const extraBits = [];
  if (rxExtra && rxExtra.beds && rxExtra.beds.length) extraBits.push(`${rxExtra.beds.length} bed${rxExtra.beds.length === 1 ? '' : 's'} (${rxExtra.beds.map(b => 'Bed ' + b.bed).slice(0, 12).join(', ')}${rxExtra.beds.length > 12 ? ', ...' : ''})`);
  if (rxExtra && rxExtra.labs && rxExtra.labs.length) { const liveL = rxExtra.labs.filter(x => !x.del).length; extraBits.push(`${liveL || rxExtra.labs.length} lab result${(liveL || rxExtra.labs.length) === 1 ? '' : 's'}`); }
  if (rxExtra && rxExtra.course && rxExtra.course.length) extraBits.push(`${rxExtra.course.length} Hospital Course entr${rxExtra.course.length === 1 ? 'y' : 'ies'}`);
  if (rxExtra && rxExtra.dnotes && rxExtra.dnotes.length) extraBits.push(`${rxExtra.dnotes.length} Daily Note${rxExtra.dnotes.length === 1 ? '' : 's'} (${rxExtra.dnotes.map(d => `Bed ${d.bed} ${d.type === 'hp' ? 'H&P' : 'APSO'}`).join(', ')})`);
  if (rxExtra && rxExtra.nurse && rxExtra.nurse.length) extraBits.push(`${rxExtra.nurse.length} nursing follow-up status update${rxExtra.nurse.length === 1 ? '' : 's'}`);
  if (rxExtra && rxExtra.printed && rxExtra.printed.length) {
    const matchN = rxExtra.printed.filter(r => {
      const locP = stored(r.id);
      if (!locP || wasPrinted(locP) || ordersSig(locP) !== r.sig || crc32(facts(locP)) !== r.f) return false;
      const rel = hasVc(locP.vc) && hasVc(r.vc) ? cmpVc(r.vc, locP.vc) : '';
      return rel ? (rel === 'eq' || rel === 'after') : (locP.made || 0) <= r.done;
    }).length;
    if (matchN) extraBits.push(`${matchN} printed-order confirmation${matchN === 1 ? '' : 's'}`);
  }
  const conflicts = typeof rxBedConflicts === 'function' ? rxBedConflicts(list, rxExtra) : [];
  const sameStayDiffs = typeof rxSameStayFactDiffs === 'function' ? rxSameStayFactDiffs(rxExtra) : [];
  const noteOverlaps = typeof rxDailyNoteOverlaps === 'function' ? rxDailyNoteOverlaps(rxExtra) : [];
  const cmpHtml = (a, b) => [
    ['wt', a.wt ? `${a.wt} kg` : 'no weight', b.wt ? `${b.wt} kg` : 'no weight'],
    ['all', a.all ? `allergies: ${a.all}` : 'allergies not entered', b.all ? `allergies: ${b.all}` : 'allergies not entered'],
    ['renal', a.renal ? `kidneys: ${a.renal}` : '', b.renal ? `kidneys: ${b.renal}` : ''],
    ['ht', a.ht ? `${a.ht} cm` : '', b.ht ? `${b.ht} cm` : ''],
    ['sex', a.sex ? (a.sex === 'M' ? 'male' : 'female') : '', b.sex ? (b.sex === 'M' ? 'male' : 'female') : '']
  ].filter(([, x, y]) => x || y).map(([, x, y]) => x !== y ? `<mark>${esc(x || 'blank')}</mark>` : esc(x)).join('; ');
  const sameStayHtml = sameStayDiffs.length ? `<div class="rxconfs" id="rxfconfs">${sameStayDiffs.map((c, idx) => `<div class="rxconf rxfconf" data-rxfconf="${esc(c.key)}">
      <div class="rxconf-h"><b>Bed ${esc(c.bed)} (same Stay ${esc(stayCode(c.local.ep))}) has different weight, allergies, or kidney details</b></div>
      <div class="rxconf-cmp">
        <div><span class="small">This device</span><b>${cmpHtml(c.local, c.incoming)}</b></div>
        <div><span class="small">Incoming QR</span><b>${cmpHtml(c.incoming, c.local)}</b></div>
      </div>
      <div class="rxconf-opts" role="radiogroup" aria-label="Bed ${esc(c.bed)} details choice">
        <label><input type="radio" name="rxf_${idx}" value="keep-local" checked><span><b>Keep this device's details</b></span></label>
        ${c.canUseIncoming ? `<label><input type="radio" name="rxf_${idx}" value="use-incoming"><span><b>Update Bed ${esc(c.bed)} to incoming details</b></span></label>` : ''}
      </div>
    </div>`).join('')}</div>` : '';
  const noteConfHtml = noteOverlaps.length ? `<div class="rxconfs" id="rxnconfs">${noteOverlaps.map((c, idx) => `<div class="rxconf rxnconf" data-rxnconf="${esc(c.key)}">
      <div class="rxconf-h"><b>Bed ${esc(c.bed)} already has a saved Daily Note on this device</b> — choose how to handle incoming ${c.incoming.type === 'hp' ? 'Admission H&P' : 'Daily Progress Note (APSO)'}</div>
      <div class="rxconf-cmp">
        <div><span class="small">This device (${c.local.type === 'hp' ? 'Admission H&P' : 'Daily Progress Note'}${c.local.upd ? ` · ${esc(ago(c.local.upd))}` : ''})</span><b>${c.localCount} filled section${c.localCount === 1 ? '' : 's'}</b></div>
        <div><span class="small">Incoming QR (${c.incoming.type === 'hp' ? 'Admission H&P' : 'Daily Progress Note'}${c.incoming.upd ? ` · ${esc(ago(c.incoming.upd))}` : ''})</span><b>${c.inCount} filled section${c.inCount === 1 ? '' : 's'}</b></div>
      </div>
      <div class="rxconf-opts" role="radiogroup" aria-label="Bed ${esc(c.bed)} Daily Note overwrite choice">
        <label><input type="radio" name="rxn_${idx}" value="keep" checked><span><b>Keep this device's Daily Note</b> — do not overwrite anything in this tab</span></label>
        <label><input type="radio" name="rxn_${idx}" value="fill"><span><b>Fill blank sections only</b> — keep all text typed here and local date; copy incoming text only into empty sections</span></label>
        <label><input type="radio" name="rxn_${idx}" value="replace"><span><b>Overwrite with incoming Daily Note</b> — replace overlapping sections with incoming text</span></label>
      </div>
    </div>`).join('')}</div>` : '';
  const conflictHtml = conflicts.length ? `<div class="rxconfs" id="rxconfs">${conflicts.map((c, idx) => {
    const bits = [];
    if (c.pkCount) bits.push(`${c.pkCount} order packet${c.pkCount === 1 ? '' : 's'}`);
    if (c.labCount) bits.push(`${c.labCount} lab result${c.labCount === 1 ? '' : 's'}`);
    if (c.cCount) bits.push(`${c.cCount} Hospital Course entr${c.cCount === 1 ? 'y' : 'ies'}`);
    const incSummary = bits.length ? ` (${bits.join(', ')})` : '';
    return `<div class="rxconf" data-rxconf="${esc(c.key)}" data-inep="${esc(c.inEp)}">
      <div class="rxconf-h"><b>Bed ${esc(c.bed)} exists on both devices with different Stay Codes</b>${esc(incSummary)}</div>
      <div class="rxconf-cmp">
        <div><span class="small">This device (Stay ${esc(stayCode(c.local.ep))})</span><b>${cmpHtml(c.local, c.incoming)}</b></div>
        <div><span class="small">Incoming QR (Stay ${esc(stayCode(c.inEp))})</span><b>${cmpHtml(c.incoming, c.local)}</b></div>
      </div>
      <div class="rxconf-opts" role="radiogroup" aria-label="Bed ${esc(c.bed)} sync choice">
        <label><input type="radio" name="rxm_${idx}" value="hold" checked><span><b>Keep separate / Hold</b> — ${c.wasLeft ? 'this incoming patient previously left this station; use Unit board Rejoin if they returned (labs &amp; diary entries held)' : 'treat as different patient or decide later (incoming orders stay in Not finished; labs, diary &amp; note held)'}</span></label>
        ${c.wasLeft ? '' : `<label><input type="radio" name="rxm_${idx}" value="merge-local"><span><b>Same patient — merge into Bed ${esc(c.bed)}</b> (keep this device's details; combine orders, labs &amp; Hospital Course)</span></label>`}
        ${c.canUseIncoming ? `<label><input type="radio" name="rxm_${idx}" value="merge-incoming"><span><b>Same patient — merge into Bed ${esc(c.bed)} &amp; use incoming details</b> (${esc(facts(c.incoming))})</span></label>` : ''}
      </div>
    </div>`;
  }).join('')}</div>` : '';
  const extraBanner = extraBits.length ? `<div class="item"><b>${list.length ? 'Also included:' : 'Included in handoff:'}</b> ${esc(extraBits.join(' · '))}</div>` : '';
  const heading = !list.length && extraBits.length ? 'Received service patient list / updates' : `Received ${list.length} packet${list.length === 1 ? '' : 's'}`;
  m.innerHTML = `<h2>${heading}</h2>${libBanner}<p>Check that the count and beds match the sending device.</p>${conflictHtml}${sameStayHtml}${noteConfHtml}${list.map(p => { const clash = packets().some(x => x.id !== p.id && x.code === p.code); const names = (p.orders || []).slice(0, 4).map(o => o.n).join(', ') + ((p.orders || []).length > 4 ? `, +${p.orders.length - 4} more` : ''); return `<div class="item" data-rxpkt-ep="${esc(p.ep)}"><b>Bed ${esc(p.bed || '?')}</b> ${esc(p.code)}${clash ? ' <span class="small">(code already in use here — will keep sender code for reference)</span>' : ''}: ${esc(contents(p))}${names ? ` — <span class="small">${esc(names)}</span>` : ''}<br><span class="small rxpkt-plan" data-orig-plan="${esc(PLAN[plan(p)])}">${esc(PLAN[plan(p)])}</span>${savedElsewhere(p) ? `<p class="warn">This patient is saved in bed ${esc(savedElsewhere(p).bed)} here. These orders will not print until you open them and say which bed is right.</p>` : underOther(p) ? `<p class="warn">${underOther(p).stage === 'archived' ? `It was printed here as <b>bed ${esc(underOther(p).bed)}</b>. If the patient is in bed ${esc(p.bed)} now, correct the printed page by hand` : `It is already here under <b>bed ${esc(underOther(p).bed)}</b> and stays there`}. If bed ${esc(p.bed)} is right, ${canMove ? 'use "Move or edit bed"' : 'change the bed number'} here too.</p>` : ''}</div>`; }).join('')}${extraBanner}<div class="bar"><button class="go" id="rxok">Accept into this device</button><button id="rxstop">Discard</button></div>`;
  m.querySelectorAll('.rxconf[data-inep] input[type="radio"]').forEach(r => r.addEventListener('change', () => {
    const box = r.closest('.rxconf'), inEp = box && box.dataset.inep;
    if (!inEp) return;
    m.querySelectorAll(`.item[data-rxpkt-ep="${CSS.escape(inEp)}"] .rxpkt-plan`).forEach(sp => {
      sp.textContent = r.value === 'hold' ? sp.dataset.origPlan : 'Will merge into this device\'s Bed stay on Accept';
    });
  }));
}
const underOther = p => { const old = ['same','done'].includes(plan(p)) && stored(p.id); return old && bedKey(old.bed) !== bedKey(p.bed) ? old : null; }; // skipped, but the two do not agree about the bed: never say nothing
const savedElsewhere = p => !['done','same'].includes(plan(p)) && beds().find(b => b.ep === p.ep && bedKey(b.bed) !== bedKey(p.bed));
let incoming = [];
