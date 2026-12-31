// Shared pure utilities used by both Local-Only and Team-Sync builds. Zero network code.
const APP_VERSION = '2.1';
const STORE_PFX = (typeof PACK_CONFIG !== 'undefined' && PACK_CONFIG.storagePrefix) ? PACK_CONFIG.storagePrefix : 'cddt';
const META = STORE_PFX + 'meta', WIPE = STORE_PFX + 'wipe', DEL = STORE_PFX + 'del:', COURSE = STORE_PFX + 'course:', COURSE_DRAFT = STORE_PFX + 'coursedraft:', DNOTE = STORE_PFX + 'dnote:', LABS = STORE_PFX + 'labs:', NURSE_ST = STORE_PFX + 'nurse:', FAV = STORE_PFX + 'fav', VAULT = STORE_PFX + 'vault', VAULT_DATA = STORE_PFX + 'vault_data', VAULT_DIRTY = STORE_PFX + 'vault_dirty', VAULT_OWNER = STORE_PFX + 'vault_owner', VAULT_STRIPPED = STORE_PFX + 'vault_stripped', VAULT_TRY = STORE_PFX + 'vault_try', VAULT_PENDING_LOG = STORE_PFX + 'vault_plog', AUDIT_LOG = STORE_PFX + 'audit', ME_KEY = STORE_PFX + 'me', ROLE_KEY = STORE_PFX + 'role', RECON_OPT = STORE_PFX + '_recon_optin';
let wipeGen = '0'; try { wipeGen = localStorage.getItem(WIPE) || '0'; } catch {}
const wiped = () => { try { return (localStorage.getItem(WIPE) || '0') !== wipeGen; } catch { return false; } };
function crc32(s) { let c = ~0; for (let i = 0; i < s.length; i++) { c ^= s.charCodeAt(i); for (let k = 0; k < 8; k++) c = c >>> 1 ^ (c & 1 ? 0xEDB88320 : 0); } return (~c >>> 0).toString(16).padStart(8, '0'); }
const enc = new TextEncoder();
const b64 = u => { let s = ''; u.forEach(b => { s += String.fromCharCode(b); }); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const STAY_ALPHA = 'ACDEFHJKMNPRTVWXY347';
function stayCode(ep) {
  if (!ep) return '----';
  const h = parseInt(crc32('stay:' + String(ep)), 16) >>> 0;
  let x = h, out = '';
  for (let i = 0; i < 4; i++) { out += STAY_ALPHA[x % STAY_ALPHA.length]; x = Math.floor(x / STAY_ALPHA.length); }
  return out;
}
const stayCodeOf = ep => stayCode(ep); // immutable per-encounter secondary code; never shifts with local census
const loadMeta = () => { try { const m = JSON.parse(localStorage.getItem(META)); if (m && m.m) return m; } catch {} return { since:0, m:{} }; };
const saveMeta = m => { if (wiped()) return; localStorage.setItem(META, JSON.stringify(m)); };
const delKeys = () => { try { return Object.keys(localStorage).filter(k => k.startsWith(DEL)); } catch { return []; } };
const readDel = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
function idb(fn) { return new Promise((ok, no) => { const r = indexedDB.open(STORE_PFX, 1); r.onupgradeneeded = () => r.result.createObjectStore('k'); r.onerror = () => no(r.error); r.onsuccess = () => { const tx = r.result.transaction('k', 'readwrite'), q = fn(tx.objectStore('k')); let res; q.onsuccess = () => { res = q.result; }; tx.oncomplete = () => { r.result.close(); ok(res); }; tx.onerror = tx.onabort = () => { r.result.close(); no(tx.error || q.error); }; }; }); }
const core = p => JSON.stringify([p.bed, p.wt, p.ht, p.sex, p.all, p.renal, p.orders.map(o => [o.n, Object.entries(o.v).sort()]), NOTES.flatMap(([n, secs]) => secs.map(([l,, st]) => { const t = ((p.notes[n] || {})[l] || '').trim(); return t && t !== (st || '').trim() ? [n, l, t] : null; }).filter(Boolean))]); // opening a note without writing is not an edit
const marks = (a, b) => { const m = new Map(); for (const x of [...a, ...b]) { const k = x.t + x.d, prev = m.get(k); m.set(k, prev && prev.ok !== false && x.ok === false ? prev : x); } return [...m.values()].sort((x, y) => x.t - y.t).slice(-20); };
const device = () => { try { let d = localStorage.getItem(STORE_PFX + 'dev'); if (!d) localStorage.setItem(STORE_PFX + 'dev', d = newId()); return d; } catch { return ''; } };
const SEQ_KEY = META.replace(/meta$/, 'seq');
let _memDev = '', _memSeq = 0;
function devId() {
  const d = device();
  if (d) return d;
  if (!_memDev) _memDev = 'm' + Math.random().toString(36).slice(2, 10);
  return _memDev;
}
function nextSeq(minVal = 0) {
  let cur = _memSeq;
  try { const s = Number(localStorage.getItem(SEQ_KEY) || 0); if (Number.isSafeInteger(s) && s > cur) cur = s; } catch {}
  if (Number.isSafeInteger(minVal) && minVal > cur) cur = minVal;
  const n = cur + 1;
  _memSeq = n;
  try { if (!wiped()) localStorage.setItem(SEQ_KEY, String(n)); } catch {}
  return n;
}
const VC_KEY_RE = /^[a-z0-9_-]{4,24}$/i;
const TS_MAX = 4102444800000; // 2100-01-01 upper display bound (tolerant of multi-day air-gapped clock drift)
const vcKeyOk = k => VC_KEY_RE.test(k) && !(k in Object.prototype) && k !== '__proto__' && k !== 'prototype';
function cleanVc(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const keys = Object.keys(v);
  if (!keys.length || keys.length > 64) return null; // refuse oversized/malformed vectors rather than truncating newest devices
  const out = {};
  let count = 0;
  for (const k of keys) {
    if (!vcKeyOk(k)) continue;
    const n = v[k];
    if (Number.isSafeInteger(n) && n > 0 && n <= 1e12) { out[k] = n; count++; }
  }
  return count ? out : null;
}
const hasVc = v => !!(v && typeof v === 'object' && Object.keys(v).length > 0);
function mergeVc(a, b) {
  const out = {};
  for (const src of [a, b]) {
    if (!src || typeof src !== 'object') continue;
    for (const k of Object.keys(src)) {
      if (!vcKeyOk(k)) continue;
      const n = src[k];
      if (Number.isSafeInteger(n) && n > 0 && (!Object.hasOwn(out, k) || n > out[k])) out[k] = n;
    }
  }
  return out;
}
function bumpVc(a, b) {
  const m = mergeVc(a, b), d = devId();
  m[d] = nextSeq(Object.hasOwn(m, d) ? m[d] : 0);
  return m;
}
function cmpVc(a, b) {
  let gt = false, lt = false;
  const keys = new Set([...(a ? Object.keys(a) : []), ...(b ? Object.keys(b) : [])]);
  for (const k of keys) {
    if (!vcKeyOk(k)) continue;
    const av = a && Object.hasOwn(a, k) ? a[k] : 0, bv = b && Object.hasOwn(b, k) ? b[k] : 0;
    if (av > bv) gt = true;
    else if (av < bv) lt = true;
    if (gt && lt) return 'concurrent';
  }
  return gt ? 'after' : lt ? 'before' : 'eq';
}
const me = () => { try { return (localStorage.getItem(ME_KEY) || '').slice(0, 6); } catch { return ''; } };
const setMe = v => { try { if (v) localStorage.setItem(ME_KEY, String(v).slice(0, 6)); else localStorage.removeItem(ME_KEY); } catch {} };
const isOwnStoreKey = k => new RegExp('^' + STORE_PFX.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(:|bed:|del:|course:|coursedraft:|dnote:|labs:|nurse:|meta$|wipe$|fav$|vault|audit$|me$|role$|_recon_optin$|_seeded_v\\d+$|dev$|seq$|local$|sent$|team$|in$|new$|out$|current$|opened$)').test(k);
async function clearLocalAppData({ keepAppCache = true, clearFavorites = false, resumeHere = false } = {}) {
  // Immediately invalidate, abort network (if sync enabled), and wipe local app keys BEFORE waiting on any lock (structurally incapable of deleting team server records).
  stopped = true; clearTimeout(syncTimer);
  try { if (syncAbort) syncAbort.abort(); } catch {}
  let idbOk = true;
  const sweep = async () => {
    const nextGen = String(Date.now()) + ':' + Math.random().toString(36).slice(2, 6);
    try { localStorage.setItem(WIPE, nextGen); } catch {}
    Object.keys(localStorage).filter(k => isOwnStoreKey(k) && k !== WIPE && (clearFavorites || k !== FAV)).forEach(k => localStorage.removeItem(k));
    Object.keys(sessionStorage).filter(k => isOwnStoreKey(k)).forEach(k => sessionStorage.removeItem(k));
    S = fresh(); storeOK = true; keys = null; _memDev = ''; _memSeq = 0;
    if (typeof clearVaultMemory === 'function') clearVaultMemory();
    try { await idb(s => s.delete('keys')); if (await idb(s => s.get('keys')) !== undefined) idbOk = false; } catch { idbOk = false; }
    if (!keepAppCache) try { for (const k of await caches.keys()) await caches.delete(k); } catch {}
  };
  await sweep();
  try { if (syncing) await Promise.race([syncing.catch(() => {}), new Promise(r => setTimeout(r, 1500))]); } catch {}
  await sweep();
  const remainingLocal = Object.keys(localStorage).filter(k => isOwnStoreKey(k) && k !== WIPE && (clearFavorites || k !== FAV));
  if (resumeHere) {
    try { wipeGen = localStorage.getItem(WIPE) || '0'; } catch {}
    stopped = false;
    if (!SYNC && !document.querySelector('meta[name="icu-station"]')) { try { localStorage.setItem(STORE_PFX + 'local', '1'); } catch {} }
  }
  return { clearedAt: clock(), remainingLocal, idbOk, clearFavorites };
}
function registerOfflineSW() {
  if (!SYNC && !document.querySelector('meta[name="icu-sw"]')) return;
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready).then(async () => {
      if (!SYNC) return; // in Local-Only mode connect-src is 'none'; SW caches '/' on install/navigation
      for (let i = 0; i < 40 && !navigator.serviceWorker.controller; i++) await new Promise(r => setTimeout(r, 250));
      if (!stopped && !await caches.match('/')) await fetch('/');
    }).catch(() => {});
  }
}
