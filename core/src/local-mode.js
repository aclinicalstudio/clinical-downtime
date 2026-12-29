// Local-Only mode stub: ZERO cloud-sync or /api/* network code is compiled into default Local-Only builds.
const SYNC = false, VERSION = '';
let outdated = false, keys = null, syncing = null, syncAbort = null, syncMsg = '', signedOut = false, lastSync = 0, syncTimer = 0, swapped = false, stopped = false, localBanner = '';
const bedIds = new Map();
function markTeamDelete() {}
function clearTeamDelete() {}
function markTeamDeleteBed() {}
function clearTeamDeleteBed() {}
function syncSoon() {}
async function syncNow() { return true; }
function showSync() {}
function refresh() {}
async function logout() {}
async function signIn() {}
function startSync() {
  registerOfflineSW();
  const isStation = !!document.querySelector('meta[name="icu-station"]');
  const hadTeam = !!(localStorage.getItem(STORE_PFX + 'team') || localStorage.getItem(META) || localStorage.getItem(STORE_PFX + 'in'));
  if (!isStation) { try { localStorage.setItem(STORE_PFX + 'local', '1'); } catch {} }
  if (hadTeam && !isStation) {
    ['team','in','meta','new','out'].forEach(k => localStorage.removeItem(STORE_PFX + k));
    delKeys().forEach(k => localStorage.removeItem(k));
    // Tag carried-over records as localOnly so re-enabling Team-Sync later never silently uploads them into another team
    packets().forEach(p => { if (!p.localOnly) try { localStorage.setItem(KEY + p.id, JSON.stringify({ ...p, localOnly:true })); } catch {} });
    beds().forEach(b => { if (!b.localOnly) try { localStorage.setItem(bedKey(b.bed), JSON.stringify({ ...b, localOnly:true })); } catch {} });
    idb(s => s.delete('keys')).catch(() => {});
    if (packets().some(hasContent) || beds().length) localBanner = 'Switched to Local-Only mode. Previously synced copies on this device are no longer shared with the server. Print what you need, or press "Security".';
  }
  if (!isStation) {
    showLocalBar();
    addEventListener('storage', e => { if (e.key === WIPE && e.newValue !== wipeGen) { stopped = true; location.reload(); } });
  }
}
function showLocalBar() {
  if (document.querySelector('meta[name="icu-station"]')) return;
  const role = typeof currentRole === 'function' ? currentRole() : 'MD/APP';
  const vOn = typeof vaultEnabled === 'function' && vaultEnabled();
  const vu = typeof vaultActiveUser === 'function' ? vaultActiveUser() : null;
  const lockedBadge = vOn ? (vu ? ` · Vault (${esc(vu.i)})` : ' · Vault') : '';
  const roleBtn = vOn && vu
    ? `<button id="rolebtn" type="button" class="rolepill" disabled aria-label="Signed-in role: ${esc(vu.r)} (locked to account ${esc(vu.i)})" title="Role is set by your signed-in account (${esc(vu.i)})">${esc(vu.r)}</button>`
    : `<button id="rolebtn" type="button" title="Switch Provider / Nurse view">${esc(role)}</button>`;
  const lockBtn = vOn ? `<button id="locknow" type="button" aria-label="Lock screen or switch user" title="Lock screen or switch user">Lock / Switch</button>` : '';
  const crest = `<svg class="acwmk" viewBox="0 0 512 512" width="14" height="14" aria-hidden="true"><rect width="512" height="512" rx="64" fill="#f8faf9"/><rect width="512" height="44" fill="#1f4d3b"/><rect y="468" width="512" height="44" fill="#1f4d3b"/><rect x="220" y="132" width="72" height="248" rx="12" fill="#1f4d3b"/><rect x="132" y="220" width="248" height="72" rx="12" fill="#1f4d3b"/></svg>`;
  const helpCur = typeof shownTab === 'function' && shownTab() === 'help' && !prev;
  if ($('#lbar')) $('#lbar').innerHTML = `<span class="pill">LOCAL v${APP_VERSION}${lockedBadge}</span>${roleBtn}${lockBtn}<button id="secbtn" type="button">Security</button><button id="helpbtn" type="button" data-tab="help" aria-current="${helpCur}">Read first</button><button id="aboutbtn" type="button" title="About Clinical Downtime, GNU AGPLv3 license &amp; A Clinical Workspace">${crest}About</button><button id="clearlocal" type="button" hidden>Clear device</button>`;
  const snapWarn = typeof vaultSnapWarning === 'function' ? vaultSnapWarning() : '';
  const banner = [snapWarn, localBanner].filter(Boolean).join(' ');
  if ($('#sync')) $('#sync').innerHTML = banner ? `<span class="warn">${esc(banner)}</span>` : '';
}
