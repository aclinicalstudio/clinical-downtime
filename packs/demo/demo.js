/* Interactive Educational Demo Controller:
 * - Isolated exclusively to PACK_CONFIG.storagePrefix ("cddemo") — NEVER touches any other pack's browser storage
 * - Preserves WIPE key on seed so Clear Browser App Data followed by reload never leaves the tab stuck in wiped()
 * - Seeds 4 permanently fictional ICU beds (ICU-1 .. ICU-4) with sample packets & Hospital Course entries
 * - Enforces strict read-only clinical locks (no custom beds, no Move/New Patient, no free-text typing in ANY order field,
 *   no note narrative, no custom Hospital Course, no QR Receive, isolated ICUDEMO1 QR wire magic)
 */
const DEMO_WATERMARK = 'EDUCATIONAL DEMO — FAKE PATIENTS — NOT FOR CLINICAL USE';
const DEMO_BEDS = new Set(['ICU-1', 'ICU-2', 'ICU-3', 'ICU-4']);
const DEMO_EPS = new Set(['demo-ep-icu1-sepsis', 'demo-ep-icu2-dka', 'demo-ep-icu3-resp', 'demo-ep-icu4-bleed']);
const DEMO_SEEDED_TEXT = new Set([
  'Fictional septic shock teaching case',
  'Fictional glycemic teaching case',
  'Fictional respiratory teaching case'
]);
const isDemoBedAllowed = b => DEMO_BEDS.has(String(b || '').trim().toUpperCase());
const isDemoEpAllowed = ep => DEMO_EPS.has(String(ep || '').trim());

// Validates that a Demo packet contains ONLY allowlisted bed/ep, ZERO typed note text, and ONLY library choices or seeded values
function isDemoPacketAllowed(p) {
  if (!p || !isDemoBedAllowed(p.bed) || !isDemoEpAllowed(p.ep)) return false;
  if (p.notes && Object.values(p.notes).some(sec => sec && Object.values(sec).some(v => String(v || '').trim()))) return false;
  for (const o of (p.orders || [])) {
    if (!o || /write in/i.test(o.n || '')) return false;
    const e = typeof byName !== 'undefined' ? byName.get(o.n) : null;
    if (!e) return false;
    const allowedMap = new Map();
    if (typeof fields === 'function') {
      for (const [k, , opts] of fields(e)) allowedMap.set(k, new Set((opts || []).map(x => String(x))));
    }
    for (const [k, val] of Object.entries(o.v || {})) {
      const s = String(val ?? '').trim();
      if (!s) continue;
      if (k === 'i') { if (!DEMO_SEEDED_TEXT.has(s)) return false; continue; }
      const allowed = allowedMap.get(k);
      if (!allowed) return false;
      if (!allowed.size) {
        if (!DEMO_SEEDED_TEXT.has(s)) return false;
        continue;
      }
      if (!allowed.has(s)) {
        // Also allow computed weight-based display values matching an @-dose option in the library
        const matchesWeighted = typeof dose === 'function' && [...allowed].some(a => a.startsWith('@') && dose(a) === s);
        if (!matchesWeighted) return false;
      }
    }
  }
  return true;
}

function seedDemoData(force = false) {
  const pfx = (typeof STORE_PFX === 'string' && STORE_PFX) ? STORE_PFX : 'cddemo';
  const marker = pfx + '_seeded_v4';
  const wipeKey = pfx + 'wipe';
  const hasBeds = Object.keys(localStorage).some(k => k.startsWith(pfx + 'bed:'));
  if (localStorage.getItem(marker) && hasBeds && !force) return;
  // ONLY clear keys under THIS demo's isolated storagePrefix — NEVER touch icudt*, cddt*, or wipeKey!
  Object.keys(localStorage).filter(k => (typeof isOwnStoreKey === 'function' ? isOwnStoreKey(k) : k.startsWith(pfx)) && k !== wipeKey).forEach(k => localStorage.removeItem(k));
  const now = Date.now(), h = 3600e3;
  const fakeBeds = [
    { bed:'ICU-1', ep:'demo-ep-icu1-sepsis', wt:'82', ht:'176', sex:'M', all:'Example Allergy A (fictional)', renal:'Cr 1.9 (fictional)', upd: now - 2*h, factAt:{ wt:now - 2*h, ht:now - 2*h, sex:now - 2*h, all:now - 2*h, renal:now - 2*h }, localOnly:true },
    { bed:'ICU-2', ep:'demo-ep-icu2-dka',    wt:'68', ht:'165', sex:'F', all:'NKDA (fictional)', renal:'Cr 1.1 (fictional)', upd: now - 4*h, factAt:{ wt:now - 4*h, ht:now - 4*h, sex:now - 4*h, all:now - 4*h, renal:now - 4*h }, localOnly:true },
    { bed:'ICU-3', ep:'demo-ep-icu3-resp',   wt:'94', ht:'180', sex:'M', all:'Example Allergy B (fictional)', renal:'Cr 0.9 (fictional)', upd: now - 3*h, factAt:{ wt:now - 3*h, ht:now - 3*h, sex:now - 3*h, all:now - 3*h, renal:now - 3*h }, localOnly:true },
    { bed:'ICU-4', ep:'demo-ep-icu4-bleed',  wt:'74', ht:'170', sex:'F', all:'', renal:'Cr 1.4 (fictional)', upd: now - 1*h, factAt:{ wt:now - 1*h, ht:now - 1*h, sex:now - 1*h, all:0, renal:now - 1*h }, localOnly:true }
  ];
  fakeBeds.forEach(b => localStorage.setItem(pfx + 'bed:' + b.bed.toLowerCase(), JSON.stringify(b)));

  const mkOrder = (id, n, v) => ({ id, n, v });
  const p1 = {
    id:'demo-pkt-1', code:'DM1', ep:'demo-ep-icu1-sepsis', bed:'ICU-1', wt:'82', ht:'176', sex:'M',
    all:'Example Allergy A (fictional)', renal:'Cr 1.9 (fictional)', by:'DEMO', stage:'outbox',
    made: now - 45*60e3, mod: now - 30*60e3, printed:[], localOnly:true, notes:{},
    orders:[
      mkOrder(1, 'Example Vasopressor A infusion', { conc:'Institution standard bag concentration (replace)', st:'0.05 units/kg/min (example)', ti:'Titrate per local ICU protocol', g:'MAP >= 65 mmHg (example goal)', mx:'Per local ICU maximum', pri:'STAT', i:'Fictional septic shock teaching case' }),
      mkOrder(2, 'Example Antibiotic A', { d:'1 dose (example)', r:'IV', f:'q24h', pri:'STAT', i:'' }),
      mkOrder(3, 'Serum lactate', { Timing:'Repeat in 2 hours', pri:'STAT', i:'' }),
      mkOrder(4, 'Vital signs monitoring', { Frequency:'q1h', 'Notify parameters':'Per unit standard', pri:'Routine', i:'' })
    ]
  };
  const p2 = {
    id:'demo-pkt-2', code:'DM2', ep:'demo-ep-icu2-dka', bed:'ICU-2', wt:'68', ht:'165', sex:'F',
    all:'NKDA (fictional)', renal:'Cr 1.1 (fictional)', by:'DEMO', stage:'outbox',
    made: now - 70*60e3, mod: now - 55*60e3, printed:[], localOnly:true, notes:{},
    orders:[
      mkOrder(10, 'Example Glycemic Infusion C', { conc:'Institution standard bag concentration (replace)', st:'Per local glycemic protocol', ti:'Per local glycemic titration table', g:'Local target blood glucose range', mx:'Per local ICU policy', pri:'STAT', i:'Fictional glycemic teaching case' }),
      mkOrder(11, 'Basic metabolic panel', { Timing:'STAT', pri:'STAT', i:'' }),
      mkOrder(12, 'Point-of-care blood glucose', { Frequency:'q1h', pri:'STAT', i:'' })
    ]
  };
  const p3 = {
    id:'demo-pkt-3', code:'DM3', ep:'demo-ep-icu3-resp', bed:'ICU-3', wt:'94', ht:'180', sex:'M',
    all:'Example Allergy B (fictional)', renal:'Cr 0.9 (fictional)', by:'DEMO', stage:'draft',
    made: now - 20*60e3, mod: now - 15*60e3, printed:[], localOnly:true, notes:{},
    orders:[
      mkOrder(20, 'Mechanical ventilation', { Mode:'Volume control', Settings:'Specify tidal volume/rate/PEEP/FiO2 in instructions', pri:'STAT', i:'Fictional respiratory teaching case' }),
      mkOrder(21, 'Arterial blood gas', { Timing:'30 min post vent change', pri:'STAT', i:'' })
    ]
  };
  [p1, p2, p3].forEach(p => localStorage.setItem(pfx + ':' + p.id, JSON.stringify(p)));

  const courses = {
    'demo-ep-icu1-sepsis': {
      ep:'demo-ep-icu1-sepsis', localOnly:true,
      entries:[
        { entryId:'demo-c1', ep:'demo-ep-icu1-sepsis', bed:'ICU-1', day:'HD 1', t: now - 26*h, by:'MD1', role:'MD/APP', events:'Admitted to ICU (fictional case) with fever and hypotension during EHR outage.', progress:'#Shock: started fluid bolus and example vasopressor.', plan:'Trend serum lactate q2h; review blood cultures.' },
        { entryId:'demo-c2', ep:'demo-ep-icu1-sepsis', bed:'ICU-1', day:'HD 2', t: now - 3*h, by:'MD1', role:'MD/APP', events:'Hemodynamics stabilizing on low-dose example vasopressor.', progress:'#Shock: MAP >= 65 mmHg; lactate trending down.', plan:'Continue example therapy; reassess renal function tomorrow.' }
      ]
    },
    'demo-ep-icu2-dka': {
      ep:'demo-ep-icu2-dka', localOnly:true,
      entries:[
        { entryId:'demo-c3', ep:'demo-ep-icu2-dka', bed:'ICU-2', day:'HD 1', t: now - 5*h, by:'RN1', role:'RN', events:'Example glycemic infusion running; hourly bedside glucose checks logged on paper.', progress:'#Glycemic: anion gap narrowing on repeat BMP.', plan:'Continue q1h glucose checks and electrolyte monitoring.' }
      ]
    }
  };
  Object.entries(courses).forEach(([ep, row]) => localStorage.setItem(pfx + 'course:' + ep, JSON.stringify(row)));
  const demoDailyNote = {
    ep:'demo-ep-icu1-sepsis', bed:'ICU-1', type:'prog', date: new Date(now).toLocaleDateString('en-CA'),
    upd: now - 40*60e3, by:'MD1', localOnly:true,
    f:{
      hd:'HD 2 / ICU Day 2',
      assess:'Fictional septic shock teaching case, improving hemodynamics on low-dose example vasopressor.',
      plan:'CV: Wean example vasopressor to MAP >= 65 mmHg.\nID: Continue example broad-spectrum therapy; follow blood cultures.\nRenal: Trend Cr (1.9 fictional) and hourly UOP.',
      subj:'Overnight stable on low-dose infusion; afebrile, alert and following commands.',
      vitals:'T 37.1 C · HR 88 · MAP 68 · SpO2 97% on 2L NC · 24h I/O +450 mL',
      exam:'General: Resting comfortably. Neuro: Alert, RASS 0. CV: Regular, warm extremities. Resp: Clear bilaterally.',
      data:'Lactate 3.1 -> 1.8 (fictional). Cr 1.9. WBC 14.2 -> 11.6.',
      checklist:'VTE: active · Stress ulcer: active · Lines: right IJ central line (day 2)',
      code:'Full code; family updated on rounds (fictional).',
      cc:'Hypotension and fever (fictional H&P section — shown in bottom tray when in Progress Note mode)',
      pmh:'Hypertension, well-controlled type 2 diabetes (fictional H&P section)'
    }
  };
  localStorage.setItem(pfx + 'dnote:demo-ep-icu1-sepsis', JSON.stringify(demoDailyNote));
  const t1 = Math.floor((now - 8*h) / 60e3) * 60e3, t2 = Math.floor((now - 2*h) / 60e3) * 60e3;
  const mkLab = (id, ep, bed, colT, k, lbl, u, kind, v, flag, by, role, note = '') => ({ entryId:id, ep, bed, colT, k, lbl, u, kind, v, flag, note, t:colT, upd:colT, by, role });
  const demoLabs = {
    'demo-ep-icu1-sepsis': { ep:'demo-ep-icu1-sepsis', localOnly:true, entries:[
      mkLab('demolab01', 'demo-ep-icu1-sepsis', 'ICU-1', t1, 'wbc', 'WBC', 'K/uL', 'num', '14.2', 'H', 'MD1', 'MD/APP'),
      mkLab('demolab02', 'demo-ep-icu1-sepsis', 'ICU-1', t1, 'cr', 'Cr', 'mg/dL', 'num', '2.1', 'H', 'MD1', 'MD/APP'),
      mkLab('demolab03', 'demo-ep-icu1-sepsis', 'ICU-1', t1, 'lact', 'Lactate', 'mmol/L', 'num', '3.1', 'H', 'RN1', 'RN'),
      mkLab('demolab04', 'demo-ep-icu1-sepsis', 'ICU-1', t1, 'bldcx', 'Blood Cultures', '', 'cat', 'Pending', '', 'RN1', 'RN', '2/2 sets drawn'),
      mkLab('demolab05', 'demo-ep-icu1-sepsis', 'ICU-1', t2, 'wbc', 'WBC', 'K/uL', 'num', '11.6', 'H', 'MD1', 'MD/APP'),
      mkLab('demolab06', 'demo-ep-icu1-sepsis', 'ICU-1', t2, 'cr', 'Cr', 'mg/dL', 'num', '1.9', 'H', 'MD1', 'MD/APP'),
      mkLab('demolab07', 'demo-ep-icu1-sepsis', 'ICU-1', t2, 'k', 'K', 'mEq/L', 'num', '4.1', '', 'RN1', 'RN'),
      mkLab('demolab08', 'demo-ep-icu1-sepsis', 'ICU-1', t2, 'lact', 'Lactate', 'mmol/L', 'num', '1.8', '', 'RN1', 'RN'),
      mkLab('demolab09', 'demo-ep-icu1-sepsis', 'ICU-1', t2, 'bldcx', 'Blood Cultures', '', 'cat', 'GPC', 'H', 'RN1', 'RN', '1/2 bottles prelim')
    ]},
    'demo-ep-icu2-dka': { ep:'demo-ep-icu2-dka', localOnly:true, entries:[
      mkLab('demolab10', 'demo-ep-icu2-dka', 'ICU-2', t1, 'glu', 'Glucose', 'mg/dL', 'num', '486', 'C', 'RN1', 'RN'),
      mkLab('demolab11', 'demo-ep-icu2-dka', 'ICU-2', t1, 'k', 'K', 'mEq/L', 'num', '5.4', 'H', 'RN1', 'RN'),
      mkLab('demolab12', 'demo-ep-icu2-dka', 'ICU-2', t1, 'hco3', 'HCO3', 'mEq/L', 'num', '11', 'C', 'MD1', 'MD/APP'),
      mkLab('demolab13', 'demo-ep-icu2-dka', 'ICU-2', t1, 'ph', 'pH', '', 'num', '7.18', 'C', 'MD1', 'MD/APP'),
      mkLab('demolab14', 'demo-ep-icu2-dka', 'ICU-2', t2, 'glu', 'Glucose', 'mg/dL', 'num', '214', 'H', 'RN1', 'RN'),
      mkLab('demolab15', 'demo-ep-icu2-dka', 'ICU-2', t2, 'k', 'K', 'mEq/L', 'num', '4.1', '', 'RN1', 'RN'),
      mkLab('demolab16', 'demo-ep-icu2-dka', 'ICU-2', t2, 'hco3', 'HCO3', 'mEq/L', 'num', '18', 'L', 'MD1', 'MD/APP'),
      mkLab('demolab17', 'demo-ep-icu2-dka', 'ICU-2', t2, 'ph', 'pH', '', 'num', '7.31', 'L', 'MD1', 'MD/APP')
    ]}
  };
  Object.entries(demoLabs).forEach(([ep, row]) => localStorage.setItem(pfx + 'labs:' + ep, JSON.stringify(row)));
  localStorage.setItem(marker, '1');
}

let demoGuard = false;
function applyDemoLocks() {
  if (demoGuard || typeof PACK_CONFIG === 'undefined' || !PACK_CONFIG.demo) return;
  demoGuard = true;
  try {
    const locSel = $('#loc');
    if (locSel) {
      const addOpt = locSel.querySelector('option[value="+"]');
      if (addOpt) addOpt.remove();
    }
    document.querySelectorAll('[data-loc="+"]').forEach(addBtn => {
      if (!addBtn.disabled) {
        addBtn.disabled = true;
        addBtn.title = 'Demo mode uses 4 fixed fictional beds only';
        if (!addBtn.classList.contains('addtab')) addBtn.textContent = 'Demo: 4 fixed fictional beds';
      }
    });
    const lockSel = [
      '#bed', '#wt', '#ht', '#sex', '#all', '#renal', '#storyok', '#storysave', '#storyedit', '#movebed', '#newin', '#next',
      '#rxgo', '#rxlist', '#cday', '#cevents', '#cprog', '#cplan', '#cadd',
      '#dnform textarea', '#dnsave', '#dnstarter', '#dnpullc', '#dnclear', '#dnrx',
      '#labform input', '#labform select', '#labform button', '#labrx', '#labtoggle',
      '[data-bnew]', '[data-bmove]', '[data-bdel]', '[data-act="del"]',
      '#free button', '[data-open="Other medication (write in)"]', '[data-open="Other order (write in)"]',
      '#dlg [data-type]', '#dlg textarea[data-f]'
    ].join(', ');
    document.querySelectorAll(lockSel).forEach(elNode => {
      if (!elNode.disabled) {
        elNode.disabled = true;
        elNode.title = 'Disabled in Educational Demo mode';
      }
    });
  } finally { demoGuard = false; }
}

function initDemoChrome() {
  document.body.classList.add('demo-mode');
  if (!$('#demobanner')) {
    const b = document.createElement('div');
    b.id = 'demobanner';
    b.setAttribute('role', 'alert');
    b.textContent = DEMO_WATERMARK;
    document.body.prepend(b);
  }
  if (!$('#demostudio')) {
    const s = document.createElement('div');
    s.id = 'demostudio';
    s.innerHTML = `<span class="dsbrand"><svg class="dsmark" viewBox="0 0 512 512" width="16" height="16" aria-hidden="true"><rect width="512" height="512" rx="64" fill="#f8faf9"/><rect width="512" height="44" fill="#1f4d3b"/><rect y="468" width="512" height="44" fill="#1f4d3b"/><rect x="220" y="132" width="72" height="248" rx="12" fill="#1f4d3b"/><rect x="132" y="220" width="248" height="72" rx="12" fill="#1f4d3b"/></svg><span><b>Free &amp; Open Source (GNU AGPLv3)</b> by <b>A Clinical Workspace</b> &amp; <b>AClinical Studio</b></span></span>
      <span class="dslinks">
        <a href="https://aclinicaltool.com/?from=downtime-demo" target="_blank" rel="noopener noreferrer">More Clinical Tools &#8599;</a>
        <a href="https://aclinicalstudio.com/?from=downtime-demo" target="_blank" rel="noopener noreferrer">AClinical Studio &#8599;</a>
        <button type="button" id="demoabout">About &amp; License</button>
      </span>`;
    $('#demobanner').after(s);
  }
  if (!$('#demotour')) {
    const t = document.createElement('div');
    t.id = 'demotour';
    t.innerHTML = `<b>Guided Tour (4 fictional ICU beds · Read-only clinical entry):</b>
      <button type="button" data-tour="1">1. Inspect ICU-1 Orders</button>
      <button type="button" data-tour="2">2. Preview Print &amp; Cover Sheet</button>
      <button type="button" data-tour="3">3. Try Nurse View</button>
      <button type="button" data-tour="4">4. Hospital Course &amp; .docx</button>
      <button type="button" class="reset" id="demoreset">Reset Demo Beds</button>`;
    $('#demostudio').after(t);
    t.addEventListener('click', e => {
      const step = e.target.dataset && e.target.dataset.tour;
      if (e.target.id === 'demoreset') { seedDemoData(true); location.reload(); return; }
      if (!step) return;
      if (step === '1') {
        if (currentRole() === 'RN') { const rb = $('#rolebtn'); if (rb) rb.click(); }
        const b = document.querySelector('[data-bstart="ICU-1"], [data-loc$=":icu-1"]');
        if (b) b.click();
        const otab = document.querySelector('[data-tab="orders"]');
        if (otab) otab.click();
      } else if (step === '2') {
        const ot = document.querySelector('[data-tab="outbox"]');
        if (ot) ot.click();
        const pb = document.querySelector('[data-act="print"]');
        if (pb) pb.click();
      } else if (step === '3') {
        if (currentRole() !== 'RN') { const rb = $('#rolebtn'); if (rb) rb.click(); }
        const bt = document.querySelector('[data-tab="beds"]');
        if (bt) bt.click();
      } else if (step === '4') {
        if (currentRole() === 'RN') { const rb = $('#rolebtn'); if (rb) rb.click(); }
        const b = document.querySelector('[data-bstart="ICU-1"], [data-loc$=":icu-1"]');
        if (b) b.click();
        const ct = document.querySelector('[data-tab="course"]');
        if (ct) ct.click();
      }
    });
  }
  const mo = new MutationObserver(applyDemoLocks);
  mo.observe(document.body, { childList: true, subtree: true });
  applyDemoLocks();
}
