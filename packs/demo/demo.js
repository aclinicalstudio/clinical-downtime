/* Interactive Educational Demo Controller:
 * - Isolated exclusively to PACK_CONFIG.storagePrefix ("cddemo") — NEVER touches any other pack's browser storage
 * - Preserves WIPE key on seed so Clear Browser App Data followed by reload never leaves the tab stuck in wiped()
 * - Seeds 4 permanently fictional ICU beds (ICU-1 .. ICU-4) with clean sample packets, labs, Daily Note & Hospital Course
 * - Enforces strict read-only clinical locks (no custom beds, no Move/New Patient, no free-text typing in ANY order field,
 *   no note narrative, no custom Hospital Course, no QR Receive, isolated ICUDEMO1 QR wire magic)
 * - Decluttered single-bar demo chrome + 5-beat anchored interactive spotlight / coach-mark tour
 */
const DEMO_WATERMARK = 'EDUCATIONAL DEMO — FAKE PATIENTS — NOT FOR CLINICAL USE';
const DEMO_BEDS = new Set(['ICU-1', 'ICU-2', 'ICU-3', 'ICU-4']);
const DEMO_EPS = new Set(['demo-ep-icu1-sepsis', 'demo-ep-icu2-dka', 'demo-ep-icu3-resp', 'demo-ep-icu4-bleed']);
const DEMO_SEEDED_TEXT = new Set([
  'Fictional septic shock teaching case',
  'Fictional glycemic teaching case',
  'Fictional respiratory teaching case',
  'Verify weight and allergies on wristband; fictional teaching example — replace with local ICU protocol before clinical use.',
  'Confirm line patency and infusion pump guardrails per local hospital downtime policy (fictional teaching example).',
  'Hold and notify provider if hemodynamics or oxygenation change; sign and time physical paper sheet (fictional example).',
  'Draw prior to first antimicrobial dose if feasible without delaying therapy; label tubes at bedside (fictional example).'
]);
const isDemoBedAllowed = b => DEMO_BEDS.has(String(b || '').trim().toUpperCase());
const isDemoEpAllowed = ep => DEMO_EPS.has(String(ep || '').trim());

const DEMO_STEPS = [
  {
    n: 1,
    label: 'Structured Orders',
    title: 'MD/APP POV · Structured Orders',
    desc: "MD/APP POV: tap Order sets or review ICU-1's structured orders.",
    action: 'Try it: tap Order sets or any order inside the highlighted rings.',
    actionMobile: 'Try it: tap Order sets inside the glowing ring.',
    actionDone: 'Order sets open — tick example items or press Next to see Print Preview.',
    preferDesktop: ['left', 'bottom', 'top', 'right'],
    preferMobile: ['bottom', 'top']
  },
  {
    n: 2,
    label: 'Print & Cover Sheet',
    title: 'Print Preview · Cover Manifest',
    desc: 'Review, print & sign — Cover Sheet makes a missing page easy to spot.',
    action: 'Inside the ring: Sheet 1/2 & Sheet 2/2 are listed on the manifest so no page gets lost.',
    preferDesktop: ['right', 'left', 'bottom', 'top'],
    preferMobile: ['bottom', 'top']
  },
  {
    n: 3,
    label: 'RN View & Critical Labs',
    title: 'RN POV · Critical DKA Labs',
    desc: 'RN POV: Nurse View clears order clutter; abnormal DKA labs flag in color.',
    action: 'Notice the highlighted RN-only tabs above (no Orders tab) and red CRIT DKA labs below.',
    preferDesktop: ['left', 'right', 'bottom', 'top'],
    preferMobile: ['top', 'bottom']
  },
  {
    n: 4,
    label: 'Daily Note (APSO ↔ H&P)',
    title: 'Daily Note · APSO ↔ Admission H&P',
    desc: "Tap 'Admission H&P' right here to watch shared fields stay put and extras move to the bottom tray.",
    action: 'Try it: tap Admission H&P inside the glowing ring.',
    actionDone: 'Switched to Admission H&P — tap either button inside the ring to flip back anytime.',
    preferDesktop: ['bottom', 'left', 'right', 'top'],
    preferMobile: ['bottom', 'top']
  },
  {
    n: 5,
    label: 'Optical QR Sync',
    title: 'Optical QR Sync · Zero Wi-Fi',
    desc: 'Zero Wi-Fi, zero cloud: toggle what to share and beam optically to a hospital-managed print laptop.',
    action: 'Try it: toggle any chip inside the ring to update the live optical QR payload.',
    preferDesktop: ['right', 'left', 'bottom', 'top'],
    preferMobile: ['bottom', 'top']
  }
];

const DEMO_BED_FACTS = {
  'ICU-1': { ep:'demo-ep-icu1-sepsis', wt:'82', ht:'176', sex:'M', all:'Example Allergy A (fictional)', renal:'Cr 1.9 (fictional)' },
  'ICU-2': { ep:'demo-ep-icu2-dka',    wt:'68', ht:'165', sex:'F', all:'NKDA (fictional)', renal:'Cr 1.1 (fictional)' },
  'ICU-3': { ep:'demo-ep-icu3-resp',   wt:'94', ht:'180', sex:'M', all:'Example Allergy B (fictional)', renal:'Cr 0.9 (fictional)' },
  'ICU-4': { ep:'demo-ep-icu4-bleed',  wt:'74', ht:'170', sex:'F', all:'', renal:'Cr 1.4 (fictional)' }
};

// Validates that a Demo packet contains ONLY allowlisted bed/ep/demographics, ZERO typed note text, and ONLY library choices or seeded values
function isDemoPacketAllowed(p) {
  if (!p || !isDemoBedAllowed(p.bed) || !isDemoEpAllowed(p.ep)) return false;
  const fixed = DEMO_BED_FACTS[String(p.bed).trim().toUpperCase()];
  if (!fixed || p.ep !== fixed.ep) return false;
  if (p.wt !== undefined && String(p.wt) !== fixed.wt) return false;
  if (p.ht !== undefined && String(p.ht) !== fixed.ht) return false;
  if (p.sex !== undefined && String(p.sex) !== fixed.sex) return false;
  if (p.all !== undefined && String(p.all) !== fixed.all) return false;
  if (p.renal !== undefined && String(p.renal) !== fixed.renal) return false;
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
  const pfx = (typeof STORE_PFX === 'string' && STORE_PFX) ? STORE_PFX : '';
  if (typeof PACK_CONFIG === 'undefined' || !PACK_CONFIG.demo || pfx !== 'cddemo') return;
  const marker = pfx + '_seeded_v6';
  const wipeKey = pfx + 'wipe';
  const hasBeds = Object.keys(localStorage).some(k => k.startsWith(pfx + 'bed:'));
  if (localStorage.getItem(marker) && hasBeds && !force) return;
  // ONLY clear keys under THIS demo's isolated storagePrefix ("cddemo") — NEVER touch icudt*, cddt*, or wipeKey!
  Object.keys(localStorage).filter(k => k.startsWith('cddemo') && k !== wipeKey).forEach(k => localStorage.removeItem(k));
  const now = Date.now(), h = 3600e3;
  const fakeBeds = [
    { bed:'ICU-1', ep:'demo-ep-icu1-sepsis', wt:'82', ht:'176', sex:'M', all:'Example Allergy A (fictional)', renal:'Cr 1.9 (fictional)', upd: now - 2*h, factAt:{ wt:now - 2*h, ht:now - 2*h, sex:now - 2*h, all:now - 2*h, renal:now - 2*h }, localOnly:true },
    { bed:'ICU-2', ep:'demo-ep-icu2-dka',    wt:'68', ht:'165', sex:'F', all:'NKDA (fictional)', renal:'Cr 1.1 (fictional)', upd: now - 4*h, factAt:{ wt:now - 4*h, ht:now - 4*h, sex:now - 4*h, all:now - 4*h, renal:now - 4*h }, localOnly:true },
    { bed:'ICU-3', ep:'demo-ep-icu3-resp',   wt:'94', ht:'180', sex:'M', all:'Example Allergy B (fictional)', renal:'Cr 0.9 (fictional)', upd: now - 3*h, factAt:{ wt:now - 3*h, ht:now - 3*h, sex:now - 3*h, all:now - 3*h, renal:now - 3*h }, localOnly:true },
    { bed:'ICU-4', ep:'demo-ep-icu4-bleed',  wt:'74', ht:'170', sex:'F', all:'', renal:'Cr 1.4 (fictional)', upd: now - 1*h, factAt:{ wt:now - 1*h, ht:now - 1*h, sex:now - 1*h, all:0, renal:now - 1*h }, localOnly:true }
  ];
  fakeBeds.forEach(b => localStorage.setItem(pfx + 'bed:' + b.bed.toLowerCase(), JSON.stringify(b)));

  const mkOrder = (id, n, v) => ({ id, n, v });
  // Structured 2-sheet fictional sepsis admission packet for ICU-1 (awake RASS 0 on 2L NC; no sedative; backdated to HD 1)
  const p1 = {
    id:'demo-pkt-1', code:'DM1', ep:'demo-ep-icu1-sepsis', bed:'ICU-1', wt:'82', ht:'176', sex:'M',
    all:'Example Allergy A (fictional)', renal:'Cr 1.9 (fictional)', by:'DEMO', stage:'outbox',
    made: now - 25*h, mod: now - 24*h, printed:[], localOnly:true, notes:{},
    orders:[
      mkOrder(1, 'Example Vasopressor A infusion', { conc:'Institution standard bag concentration (replace)', st:'0.05 units/kg/min (example)', ti:'Titrate per local ICU protocol', g:'MAP >= 65 mmHg (example goal)', mx:'Per local ICU maximum', pri:'STAT', i:'Verify weight and allergies on wristband; fictional teaching example — replace with local ICU protocol before clinical use.' }),
      mkOrder(2, 'Example Weight-Based Antibiotic B', { d:'@15 mg/kg|r250|m2000', r:'IV', f:'Once STAT', pri:'STAT', i:'Verify weight and allergies on wristband; fictional teaching example — replace with local ICU protocol before clinical use.' }),
      mkOrder(3, 'Example Crystalloid Bolus', { d:'1000 mL (example)', r:'IV', f:'Once over 30 min', pri:'STAT', i:'Hold and notify provider if hemodynamics or oxygenation change; sign and time physical paper sheet (fictional example).' }),
      mkOrder(4, 'Example Analgesic A', { d:'1 unit (example)', r:'IV', f:'q6h PRN', prn:'Pain or fever (example)', pri:'Routine', i:'Verify weight and allergies on wristband; fictional teaching example — replace with local ICU protocol before clinical use.' }),
      mkOrder(5, 'Blood cultures x2', { Timing:'STAT before antibiotics', pri:'STAT', i:'Draw prior to first antimicrobial dose if feasible without delaying therapy; label tubes at bedside (fictional example).' }),
      mkOrder(6, 'Serum lactate', { Timing:'Repeat in 2 hours', pri:'STAT', i:'Verify weight and allergies on wristband; fictional teaching example — replace with local ICU protocol before clinical use.' }),
      mkOrder(7, 'Basic metabolic panel', { Timing:'STAT', pri:'STAT', i:'Confirm line patency and infusion pump guardrails per local hospital downtime policy (fictional teaching example).' }),
      mkOrder(8, 'Complete blood count', { Timing:'STAT', pri:'STAT', i:'Verify weight and allergies on wristband; fictional teaching example — replace with local ICU protocol before clinical use.' }),
      mkOrder(9, 'Arterial blood gas', { Timing:'STAT', pri:'STAT', i:'Hold and notify provider if hemodynamics or oxygenation change; sign and time physical paper sheet (fictional example).' }),
      mkOrder(10, 'Portable chest radiograph', { Indication:'Line/tube position', pri:'STAT', i:'Confirm line patency and infusion pump guardrails per local hospital downtime policy (fictional teaching example).' }),
      mkOrder(11, '12-lead ECG', { Timing:'STAT', pri:'STAT', i:'Hold and notify provider if hemodynamics or oxygenation change; sign and time physical paper sheet (fictional example).' }),
      mkOrder(12, 'Supplemental oxygen', { Device:'Nasal cannula', 'Target SpO2':'92-96%', pri:'STAT', i:'Hold and notify provider if hemodynamics or oxygenation change; sign and time physical paper sheet (fictional example).' }),
      mkOrder(13, 'Vital signs monitoring', { Frequency:'q1h', 'Notify parameters':'Per unit standard', pri:'Routine', i:'Confirm line patency and infusion pump guardrails per local hospital downtime policy (fictional teaching example).' }),
      mkOrder(14, 'Intake and output', { Frequency:'q1h', pri:'Routine', i:'Hold and notify provider if hemodynamics or oxygenation change; sign and time physical paper sheet (fictional example).' }),
      mkOrder(15, 'Point-of-care blood glucose', { Frequency:'q4h', pri:'Routine', i:'Verify weight and allergies on wristband; fictional teaching example — replace with local ICU protocol before clinical use.' })
    ]
  };
  const p2 = {
    id:'demo-pkt-2', code:'DM2', ep:'demo-ep-icu2-dka', bed:'ICU-2', wt:'68', ht:'165', sex:'F',
    all:'NKDA (fictional)', renal:'Cr 1.1 (fictional)', by:'DEMO', stage:'outbox',
    made: now - 7*h, mod: now - 6*h, printed:[], localOnly:true, notes:{},
    orders:[
      mkOrder(10, 'Example Glycemic Infusion C', { conc:'Institution standard bag concentration (replace)', st:'Per local glycemic protocol', ti:'Per local glycemic titration table', g:'Local target blood glucose range', mx:'Per local ICU policy', pri:'STAT', i:'Fictional glycemic teaching case' }),
      mkOrder(11, 'Example Crystalloid Bolus', { d:'1000 mL (example)', r:'IV', f:'Once over 60 min', pri:'STAT', i:'Fictional glycemic teaching case' }),
      mkOrder(12, 'Basic metabolic panel', { Timing:'STAT', pri:'STAT', i:'Fictional glycemic teaching case' }),
      mkOrder(13, 'Point-of-care blood glucose', { Frequency:'q1h', pri:'STAT', i:'' }),
      mkOrder(14, 'Intake and output', { Frequency:'q1h', pri:'Routine', i:'' })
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
        { entryId:'demo-c1', ep:'demo-ep-icu1-sepsis', bed:'ICU-1', day:'HD 1', ampm:'PM', t: now - 26*h, by:'MD1', role:'MD/APP', events:'Admitted to ICU (fictional case) with fever and hypotension during EHR outage; started fluid bolus, example antibiotic, and example vasopressor.', plan:'Trend serum lactate q2h; follow blood cultures.' },
        { entryId:'demo-c2', ep:'demo-ep-icu1-sepsis', bed:'ICU-1', day:'HD 2', ampm:'AM', t: now - 3*h, by:'MD1', role:'MD/APP', events:'Hemodynamics stabilizing on low-dose example vasopressor (MAP >= 65, lactate trending down); 1/2 blood cultures prelim GPC.', plan:'Continue example antimicrobial coverage pending final ID/sensitivities; reassess renal function tomorrow.' }
      ]
    },
    'demo-ep-icu2-dka': {
      ep:'demo-ep-icu2-dka', localOnly:true,
      entries:[
        { entryId:'demo-c3', ep:'demo-ep-icu2-dka', bed:'ICU-2', day:'HD 1', ampm:'AM', t: now - 1*h, by:'RN1', role:'RN', events:'Example glycemic infusion, IV fluids, and potassium protocol running; glucose 486 -> 214 and HCO3 11 -> 18 on repeat BMP.', plan:'Continue q1h glucose checks, q4h electrolytes, and transition after documented DKA resolution per local protocol.' }
      ]
    }
  };
  Object.entries(courses).forEach(([ep, row]) => localStorage.setItem(pfx + 'course:' + ep, JSON.stringify(row)));
  const demoDailyNote = {
    ep:'demo-ep-icu1-sepsis', bed:'ICU-1', type:'prog', date: new Date(now).toLocaleDateString('en-CA'), time: '08:15',
    upd: now - 40*60e3, by:'MD1', localOnly:true,
    f:{
      hd:'HD 2 / ICU Day 2',
      assess:'Fictional septic shock teaching case with prelim GPC bacteremia, improving hemodynamics on low-dose example vasopressor.',
      plan:'CV: Wean example vasopressor to MAP >= 65 mmHg.\nID: Prelim 1/2 blood culture bottles GPC — continue example broad-spectrum coverage pending final sensitivities.\nRenal: Trend Cr (1.9 fictional) and hourly UOP.',
      subj:'Overnight stable on low-dose infusion; afebrile, alert and following commands.',
      vitals:'T 37.1 C · HR 88 · MAP 68 · SpO2 97% on 2L NC · 24h I/O +450 mL',
      exam:'General: Resting comfortably. Neuro: Alert, RASS 0. CV: Regular, warm extremities. Resp: Clear bilaterally.',
      data:'Lactate 3.1 -> 1.8 (fictional). Cr 1.9. WBC 14.2 -> 11.6. Blood cultures: 1/2 bottles prelim GPC (CRIT).',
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
      mkLab('demolab09', 'demo-ep-icu1-sepsis', 'ICU-1', t2, 'bldcx', 'Blood Cultures', '', 'cat', 'GPC', 'C', 'RN1', 'RN', '1/2 bottles prelim')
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
      '#rxgo', '#rxlist', '#cday', '[data-campm]', '#cevents', '#cplan', '#cadd', '#cnewday', '[data-cedit]',
      '#dnform textarea', '#dndate', '#dntime', '#dnnow', '#dnsave', '#dnstarter', '#dnpullc', '#dnclear', '#dnrx',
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

let demoStep = 0, demoStepSeq = 0, demoTourOpen = false, demoSpotRaf = 0;

function syncDemoBannerHeight() {
  const b = $('#demobanner');
  if (b) document.documentElement.style.setProperty('--demo-bh', b.offsetHeight + 'px');
  if (demoTourOpen) scheduleDemoSpotlight();
}

function setDemoRole(want) {
  const r = want === 'RN' ? 'RN' : 'MD/APP';
  if (typeof setRoleLocal === 'function') setRoleLocal(r);
  else try { localStorage.setItem(ROLE_KEY, r); } catch {}
  if (r === 'RN') allBeds = true;
}

function openDemoBed(bedName) {
  const r = bedRec(bedName);
  if (!r) return null;
  startSame(r);
  allBeds = false;
  storyOpen = false;
  return r;
}

function ensureDemoPkt1Outbox() {
  let p1 = packets().find(p => p.id === 'demo-pkt-1') || packets().find(p => p.bed === 'ICU-1' && p.stage === 'outbox') || packets().find(p => p.stage === 'outbox');
  if (p1 && p1.stage === 'draft' && !badOrders(p1) && !strayed(p1) && !idHits(p1).length) {
    p1 = { ...p1, stage: 'outbox' };
    put(p1);
    if (S.id === p1.id) startNew();
  }
  return p1;
}

function demoPopoverShow(card) {
  if (!card) return;
  card.hidden = false;
  if (typeof card.showPopover === 'function') {
    try { if (!card.matches(':popover-open')) card.showPopover(); } catch {}
  }
}

function demoPopoverHide(card) {
  if (!card) return;
  if (typeof card.hidePopover === 'function') {
    try { if (card.matches(':popover-open')) card.hidePopover(); } catch {}
  }
  card.hidden = true;
}

function updateDemoTourButton() {
  const btn = $('#demotourbtn');
  if (!btn) return;
  btn.setAttribute('aria-expanded', String(demoTourOpen));
  btn.classList.toggle('is-active', demoTourOpen);
  btn.textContent = demoTourOpen && demoStep ? `Tour ${demoStep}/${DEMO_STEPS.length}` : 'Take 30s Tour';
}

function updateDemoCardContent() {
  const card = $('#demospot');
  if (!card || !demoStep) return;
  const info = DEMO_STEPS.find(s => s.n === demoStep);
  if (!info) return;
  const ind = $('#demospot-ind');
  if (ind) ind.textContent = `Step ${info.n} of ${DEMO_STEPS.length}`;
  const title = $('#demospot-title');
  if (title) title.textContent = info.title;
  const desc = $('#demospot-desc');
  if (desc) desc.textContent = info.desc;

  // Dynamic interactive feedback when user tries the highlighted control
  const vw = document.documentElement.clientWidth;
  let actTxt = (vw <= 1050 && info.actionMobile) ? info.actionMobile : info.action;
  let actDone = false;
  if (demoStep === 1 && tab === 'sets') {
    actTxt = info.actionDone;
    actDone = true;
  } else if (demoStep === 4 && document.querySelector('#main [data-dntype="hp"][aria-pressed="true"]')) {
    actTxt = info.actionDone;
    actDone = true;
  }
  const act = $('#demospot-act');
  if (act) {
    act.textContent = actTxt;
    act.classList.toggle('is-done', actDone);
  }

  const prevBtn = $('#demospot-prev');
  const nextBtn = $('#demospot-next');
  const doneBtn = $('#demospot-done');
  const ghLink = $('#demospot-gh');
  const isLast = demoStep >= DEMO_STEPS.length;
  if (prevBtn) prevBtn.disabled = demoStep <= 1;
  if (nextBtn) nextBtn.hidden = isLast;
  if (doneBtn) {
    doneBtn.classList.toggle('ds-primary', isLast);
    doneBtn.textContent = 'Done';
  }
  if (ghLink) ghLink.hidden = !isLast;

  card.querySelectorAll('[data-tour]').forEach(btn => {
    const active = Number(btn.dataset.tour) === demoStep;
    btn.classList.toggle('active', active);
    if (active) btn.setAttribute('aria-current', 'step');
    else btn.removeAttribute('aria-current');
  });
  updateDemoTourButton();
}

function unionRects(nodes) {
  let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity, found = false;
  for (const elNode of nodes) {
    if (!elNode || elNode.hidden) continue;
    const rect = elNode.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;
    if (rect.left < l) l = rect.left;
    if (rect.top < t) t = rect.top;
    if (rect.right > r) r = rect.right;
    if (rect.bottom > b) b = rect.bottom;
    found = true;
  }
  return found ? { left: l, top: t, right: r, bottom: b, width: r - l, height: b - t } : null;
}

function getDemoTargetNodes(step) {
  const vw = document.documentElement.clientWidth;
  if (step === 1) {
    if (vw > 1050) {
      const cart = $('#cart');
      if (cart && !cart.hidden && cart.getBoundingClientRect().width > 0) return [cart];
    }
    const setsBtn = document.querySelector('#acts button[data-tab="sets"]');
    if (setsBtn && setsBtn.getBoundingClientRect().width > 0) return [setsBtn];
    const cart = $('#cart');
    return cart && !cart.hidden ? [cart] : [$('#acts')].filter(Boolean);
  }
  if (step === 2) {
    const hd = document.querySelector('#print .pg.cover .covhd');
    const tbl = document.querySelector('#print .pg.cover .rtbl');
    if (hd && tbl) return [hd, tbl];
    const cov = document.querySelector('#print .pg.cover') || document.querySelector('#print .pg');
    return cov ? [cov] : [];
  }
  if (step === 3) {
    const crits = [...document.querySelectorAll('#main .labcell.f-c')];
    if (crits.length) return crits;
    const wrap = document.querySelector('#main .labwrap');
    return wrap ? [wrap] : [];
  }
  if (step === 4) {
    // Before tap: ring the exact 'Admission H&P' button; once switched to H&P, ring the full toggle pair so user can flip back & forth
    const hpActive = document.querySelector('#main [data-dntype="hp"][aria-pressed="true"]');
    const seg = document.querySelector('#main .dn-seg');
    if (hpActive && seg) return [seg];
    const hp = document.querySelector('#main [data-dntype="hp"]');
    if (hp) return [hp];
    return seg ? [seg] : [];
  }
  if (step === 5) {
    const bar = $('#pqrbar'), qr = $('#qr');
    const list = [bar, qr].filter(Boolean);
    if (list.length) return list;
    const box = $('#txbox');
    return box ? [box] : [];
  }
  return [];
}

function getDemoSecondaryNodes(step) {
  const vw = document.documentElement.clientWidth;
  if (step === 1 && vw > 1050) {
    // Highlight the 'Order sets' tab alongside #cart so both prompted targets are bright and interactive
    const setsBtn = document.querySelector('#acts button[data-tab="sets"]');
    if (setsBtn && setsBtn.getBoundingClientRect().width > 0) return [setsBtn];
  }
  if (step === 3) {
    // Highlight the RN-only #acts sub-tab bar alongside the red CRIT DKA lab cells
    const acts = $('#acts');
    if (acts && !acts.hidden && acts.getBoundingClientRect().width > 0) return [acts];
  }
  return [];
}

function getDemoStickyTop() {
  const bh = $('#demobanner')?.offsetHeight || 0;
  // In Print Preview (#print is a sibling after #app), #wsp scrolls out with #app so only #demobanner stays fixed
  if (typeof prev !== 'undefined' && prev) return bh;
  const wsp = $('#wsp');
  const wh = (wsp && !wsp.hidden && getComputedStyle(wsp).display !== 'none') ? wsp.offsetHeight : 0;
  return bh + wh;
}

function scrollDemoTargetIntoView(step) {
  const vw = document.documentElement.clientWidth;
  // Beat 1 is already cleanly visible at scrollY = 0 on both desktop (#cart) and mobile (#acts Order sets)
  if (step === 1) {
    window.scrollTo({ top: 0, behavior: 'auto' });
    return;
  }
  const nodes = getDemoTargetNodes(step);
  if (!nodes.length) return;
  if (step === 3 && typeof nodes[0].scrollIntoView === 'function') {
    try { nodes[0].scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch {}
  }
  const raw = unionRects(nodes);
  if (!raw) return;
  const vh = document.documentElement.clientHeight;
  const stickyTop = getDemoStickyTop();
  const minVisibleTop = stickyTop + 10;
  const reserveBottom = vw <= 680 ? 225 : 24;
  if (raw.top < minVisibleTop || raw.bottom > vh - reserveBottom) {
    let targetTop = Math.max(0, window.scrollY + raw.top - minVisibleTop - (vw <= 680 ? 4 : 12));
    if (step === 5) {
      const h2 = $('#txbox h2');
      if (h2) {
        const h2DocTop = window.scrollY + h2.getBoundingClientRect().top;
        targetTop = Math.min(targetTop, Math.max(0, h2DocTop - minVisibleTop));
      }
    }
    window.scrollTo({ top: targetTop, behavior: 'auto' });
  }
}

function buildMultiCutoutPath(vw, vh, boxes, rad) {
  const parts = [`M0,0 H${vw} V${vh} H0 Z`];
  for (const b of boxes) {
    if (!b || b.w <= 0 || b.h <= 0) continue;
    const r = Math.max(0, Math.min(rad, b.w / 2, b.h / 2));
    parts.push(`M${b.l + r},${b.t} H${b.l + b.w - r} A${r},${r} 0 0 1 ${b.l + b.w},${b.t + r} V${b.t + b.h - r} A${r},${r} 0 0 1 ${b.l + b.w - r},${b.t + b.h} H${b.l + r} A${r},${r} 0 0 1 ${b.l},${b.t + b.h - r} V${b.t + r} A${r},${r} 0 0 1 ${b.l + r},${b.t} Z`);
  }
  return parts.join(' ');
}

function clampCutout(raw, pad, vw, vh) {
  const l = Math.max(4, Math.min(vw - 24, raw.left - pad));
  const t = Math.max(4, Math.min(vh - 24, raw.top - pad));
  const r = Math.max(l + 20, Math.min(vw - 4, raw.right + pad));
  const b = Math.max(t + 20, Math.min(vh - 4, raw.bottom + pad));
  return { l, t, r, b, w: r - l, h: b - t };
}

function positionDemoSpotlight() {
  demoSpotRaf = 0;
  const overlay = $('#demospot-overlay');
  const card = $('#demospot');
  if (!overlay || !card) return;
  if (!demoTourOpen || !demoStep) {
    overlay.hidden = true;
    demoPopoverHide(card);
    return;
  }

  // If Security or About modal opened, dismiss tour cleanly; if order editor (#dlg) opened, pause overlay until it closes
  const openDlgs = [...document.querySelectorAll('dialog[open]')];
  if (openDlgs.some(d => d.id === 'secdlg' || d.id === 'aboutdlg')) {
    endDemoTour(false);
    return;
  }
  if (openDlgs.length) {
    overlay.hidden = true;
    demoPopoverHide(card);
    return;
  }

  updateDemoCardContent();

  const vw = document.documentElement.clientWidth;
  const vh = document.documentElement.clientHeight;
  const M = 10;
  const PAD = 6;
  const GAP = 14;
  const bh = $('#demobanner')?.offsetHeight || 34;

  const nodes = getDemoTargetNodes(demoStep);
  const raw = unionRects(nodes);
  const secRaw = unionRects(getDemoSecondaryNodes(demoStep));

  const shade = $('#demospot-shade');
  const ring = $('#demospot-ring');
  const ring2 = $('#demospot-ring2');
  const arrow = $('#demospot-arrow');
  const svg = $('#demospot-scrim');
  if (svg) svg.setAttribute('viewBox', `0 0 ${vw} ${vh}`);

  overlay.hidden = false;
  demoPopoverShow(card);

  // Measure card AFTER showing so dimensions are exact
  const cw = Math.min(card.offsetWidth || 328, vw - M * 2);
  const ch = card.offsetHeight || 180;

  if (!raw) {
    if (shade) shade.setAttribute('d', buildMultiCutoutPath(vw, vh, [], 0));
    if (ring) ring.hidden = true;
    if (ring2) ring2.hidden = true;
    card.dataset.side = 'none';
    card.style.left = Math.round(Math.max(M, (vw - cw) / 2)) + 'px';
    card.style.top = Math.round(Math.max(M, vh - ch - M)) + 'px';
    return;
  }

  const cut = clampCutout(raw, PAD, vw, vh);
  const secCut = secRaw ? clampCutout(secRaw, 4, vw, vh) : null;
  const holes = secCut ? [cut, secCut] : [cut];

  if (shade) shade.setAttribute('d', buildMultiCutoutPath(vw, vh, holes, 10));
  if (ring) {
    ring.hidden = false;
    ring.style.left = Math.round(cut.l) + 'px';
    ring.style.top = Math.round(cut.t) + 'px';
    ring.style.width = Math.round(cut.w) + 'px';
    ring.style.height = Math.round(cut.h) + 'px';
  }
  if (ring2) {
    if (secCut) {
      ring2.hidden = false;
      ring2.style.left = Math.round(secCut.l) + 'px';
      ring2.style.top = Math.round(secCut.t) + 'px';
      ring2.style.width = Math.round(secCut.w) + 'px';
      ring2.style.height = Math.round(secCut.h) + 'px';
    } else {
      ring2.hidden = true;
    }
  }

  const info = DEMO_STEPS.find(s => s.n === demoStep);
  const order = vw <= 680 ? (info?.preferMobile || ['bottom', 'top']) : (info?.preferDesktop || ['right', 'left', 'bottom', 'top']);
  const minTop = Math.min((secCut && secCut.b < cut.t ? secCut.b + 8 : bh + 6), Math.max(M, vh - ch - M));

  const space = {
    bottom: vh - (cut.b + GAP) - M,
    top: (cut.t - GAP) - minTop,
    right: vw - (cut.r + GAP) - M,
    left: (cut.l - GAP) - M
  };

  let chosen = 'none';
  for (const side of order) {
    if ((side === 'bottom' || side === 'top') && space[side] >= ch) { chosen = side; break; }
    if ((side === 'left' || side === 'right') && space[side] >= cw && vh - minTop - M >= ch) { chosen = side; break; }
  }
  if (chosen === 'none') {
    for (const side of ['bottom', 'top', 'right', 'left']) {
      if ((side === 'bottom' || side === 'top') && space[side] >= ch) { chosen = side; break; }
      if ((side === 'left' || side === 'right') && space[side] >= cw && vh - minTop - M >= ch) { chosen = side; break; }
    }
  }

  const cx = cut.l + cut.w / 2;
  const cy = cut.t + cut.h / 2;
  let left = (vw - cw) / 2;
  let top = vh - ch - M;

  if (chosen === 'bottom') {
    left = cx - cw / 2;
    top = cut.b + GAP;
  } else if (chosen === 'top') {
    left = cx - cw / 2;
    top = cut.t - GAP - ch;
  } else if (chosen === 'right') {
    left = cut.r + GAP;
    top = cy - ch / 2;
  } else if (chosen === 'left') {
    left = cut.l - GAP - cw;
    top = cy - ch / 2;
  } else {
    const distToBottom = vh - cut.b;
    const distToTop = cut.t - minTop;
    left = (vw - cw) / 2;
    top = distToBottom >= distToTop ? vh - ch - M : minTop;
  }

  // Hard viewport clamp: zero off-screen overflow guaranteed on every viewport
  left = Math.round(Math.max(M, Math.min(left, vw - cw - M)));
  top = Math.round(Math.max(minTop, Math.min(top, vh - ch - M)));

  card.dataset.side = chosen;
  card.style.left = left + 'px';
  card.style.top = top + 'px';

  if (arrow) {
    if (chosen === 'bottom' || chosen === 'top') {
      const ax = Math.round(Math.max(18, Math.min(cw - 18, cx - left)));
      arrow.style.left = ax + 'px';
      arrow.style.top = '';
    } else if (chosen === 'left' || chosen === 'right') {
      const ay = Math.round(Math.max(18, Math.min(ch - 18, cy - top)));
      arrow.style.top = ay + 'px';
      arrow.style.left = '';
    }
  }
}

function scheduleDemoSpotlight() {
  if (!demoTourOpen || demoSpotRaf) return;
  if (typeof requestAnimationFrame === 'function') {
    demoSpotRaf = requestAnimationFrame(positionDemoSpotlight);
  } else {
    positionDemoSpotlight();
  }
}

function endDemoTour(restoreFocus = false) {
  demoTourOpen = false;
  demoStepSeq++;
  if (demoSpotRaf && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(demoSpotRaf);
    demoSpotRaf = 0;
  }
  const overlay = $('#demospot-overlay');
  if (overlay) overlay.hidden = true;
  demoPopoverHide($('#demospot'));
  updateDemoTourButton();
  if (restoreFocus) $('#demotourbtn')?.focus();
}

function goDemoStep(n, opts = {}) {
  const step = Number(n);
  if (!(step >= 1 && step <= DEMO_STEPS.length)) return;
  const seq = ++demoStepSeq;
  demoStep = step;
  demoTourOpen = true;

  // 1. Universal clean state reset: close any open dialog, stop QR, exit Print Preview, restore opened outbox packet
  document.querySelectorAll('dialog[open]').forEach(d => { try { d.close(); } catch {} });
  if (typeof stopTransfer === 'function') stopTransfer();
  if (typeof patQrCtx !== 'undefined') patQrCtx = null;
  if (prev) prev = null;
  picks.clear(); setIx = -1; moveTo = null; adding = false; query = cat = setQ = ''; msg = '';
  if (opened) { save(); if (putBack()) startNew(); }

  const finishBeat = () => {
    applyDemoLocks();
    scrollDemoTargetIntoView(step);
    positionDemoSpotlight();
    if (opts.focusCard) {
      const focusTarget = step >= DEMO_STEPS.length ? $('#demospot-done') : $('#demospot-next');
      focusTarget?.focus({ preventScroll: true });
    }
  };

  // 2. Execute the deterministic target beat
  if (step === 1) {
    setDemoRole('MD/APP');
    const p1 = packets().find(p => p.id === 'demo-pkt-1') || packets().find(p => p.bed === 'ICU-1' && p.stage === 'outbox');
    if (p1 && (p1.stage === 'outbox' || p1.stage === 'draft')) {
      const wait = p1.stage === 'outbox';
      allBeds = false; storyOpen = false;
      S = { ...p1, stage: 'draft' };
      put(S);
      setOpened(wait ? { id: p1.id, c: crc32(core(p1)) } : (opened && opened.id === p1.id ? opened : null));
      tab = 'orders';
      renderStory();
      render();
    } else {
      openDemoBed('ICU-1');
      tab = 'orders';
      render();
    }
    scrollTo(0, 0);
    finishBeat();
  } else if (step === 2) {
    setDemoRole('MD/APP');
    const p1 = ensureDemoPkt1Outbox();
    tab = 'outbox';
    if (p1) {
      prev = { t: 'packets', ids: [p1.id], histSig: p1.stage === 'archived' ? histSig([p1]) : '' };
    }
    renderStory();
    render();
    scrollTo(0, 0);
    finishBeat();
  } else if (step === 3) {
    setDemoRole('RN');
    openDemoBed('ICU-2');
    tab = 'labs';
    renderStory();
    render();
    scrollTo(0, 0);
    finishBeat();
  } else if (step === 4) {
    setDemoRole('MD/APP');
    // Start Beat 4 on Progress Note (APSO) so 'Admission H&P' is ready for the user to tap live
    try {
      const dnKey = (typeof DNOTE === 'string' ? DNOTE : 'cddemodnote:') + 'demo-ep-icu1-sepsis';
      const curDn = JSON.parse(localStorage.getItem(dnKey) || 'null');
      if (curDn && curDn.type !== 'prog') {
        localStorage.setItem(dnKey, JSON.stringify({ ...curDn, type: 'prog' }));
      }
    } catch {}
    openDemoBed('ICU-1');
    tab = 'notes';
    renderStory();
    render();
    scrollTo(0, 0);
    finishBeat();
  } else if (step === 5) {
    setDemoRole('MD/APP');
    ensureDemoPkt1Outbox();
    startNew();
    tab = 'beds';
    renderStory();
    render();
    scrollTo(0, 0);
    applyDemoLocks();
    positionDemoSpotlight();
    if (typeof launchPatientQR === 'function') {
      Promise.resolve(launchPatientQR('ICU-1')).then(() => {
        if (seq !== demoStepSeq || !demoTourOpen || demoStep !== 5) {
          if (demoStep !== 5 || !demoTourOpen) {
            if (typeof stopTransfer === 'function') stopTransfer();
            if (typeof patQrCtx !== 'undefined') patQrCtx = null;
            if (demoTourOpen && demoStep >= 1 && demoStep <= DEMO_STEPS.length) goDemoStep(demoStep);
          }
          return;
        }
        scrollTo(0, 0);
        finishBeat();
      }).catch(() => {});
    }
  }
}

function initDemoChrome() {
  document.body.classList.add('demo-mode');
  if (!$('#demobanner')) {
    const b = document.createElement('div');
    b.id = 'demobanner';
    b.setAttribute('role', 'region');
    b.setAttribute('aria-label', 'Educational Demo Controls');
    b.innerHTML = `<span class="db-msg"><span class="db-dot" aria-hidden="true"></span><span>${esc(DEMO_WATERMARK)}</span></span>
      <span class="db-acts">
        <button type="button" id="demotourbtn" aria-expanded="false" aria-controls="demospot">Take 30s Tour</button>
        <button type="button" id="demoreset">Reset Demo</button>
      </span>`;
    document.body.prepend(b);
    b.addEventListener('click', e => {
      const btn = e.target.closest('button');
      if (!btn) return;
      if (btn.id === 'demoreset') { seedDemoData(true); location.reload(); return; }
      if (btn.id === 'demotourbtn') {
        if (demoTourOpen) endDemoTour(false);
        else goDemoStep(1, { focusCard: true });
      }
    });
  }

  if (!$('#demospot-overlay')) {
    const ov = document.createElement('div');
    ov.id = 'demospot-overlay';
    ov.hidden = true;
    ov.setAttribute('aria-hidden', 'true');
    ov.innerHTML = `<svg id="demospot-scrim" width="100%" height="100%" preserveAspectRatio="none"><path id="demospot-shade" fill-rule="evenodd"></path></svg><div id="demospot-ring"></div><div id="demospot-ring2" hidden></div>`;
    document.body.append(ov);
  }

  if (!$('#demospot')) {
    const card = document.createElement('aside');
    card.id = 'demospot';
    card.setAttribute('popover', 'manual');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'false');
    card.setAttribute('aria-labelledby', 'demospot-title');
    card.setAttribute('aria-describedby', 'demospot-desc');
    card.hidden = true;
    const dots = DEMO_STEPS.map(s => `<button type="button" class="ds-dot" data-tour="${s.n}" aria-label="Step ${s.n} of ${DEMO_STEPS.length}: ${esc(s.label)}" title="${esc(s.label)}">${s.n}</button>`).join('');
    card.innerHTML = `<div class="ds-arrow" id="demospot-arrow" aria-hidden="true"></div>
      <div class="ds-top">
        <span class="ds-step" id="demospot-ind">Step 1 of ${DEMO_STEPS.length}</span>
        <div class="ds-dots" role="group" aria-label="Tour steps">${dots}</div>
        <button type="button" class="ds-x" id="demospot-close" aria-label="Close tour" title="Close tour (Esc)">&times;</button>
      </div>
      <h3 class="ds-title" id="demospot-title"></h3>
      <p class="ds-desc" id="demospot-desc"></p>
      <p class="ds-act" id="demospot-act"></p>
      <div class="ds-foot">
        <button type="button" id="demospot-prev">&larr; Back</button>
        <a id="demospot-gh" href="https://github.com/aclinicalstudio/clinical-downtime" target="_blank" rel="noopener noreferrer" hidden>GitHub &#8599;</a>
        <button type="button" class="ds-next" id="demospot-next">Next &rarr;</button>
        <button type="button" class="ds-done" id="demospot-done">Done</button>
      </div>`;
    document.body.append(card);
    card.addEventListener('click', e => {
      const btn = e.target.closest('button');
      if (!btn) return;
      if (btn.id === 'demospot-close' || btn.id === 'demospot-done') { endDemoTour(true); return; }
      if (btn.id === 'demospot-prev') { if (demoStep > 1) goDemoStep(demoStep - 1, { focusCard: true }); return; }
      if (btn.id === 'demospot-next') { if (demoStep < DEMO_STEPS.length) goDemoStep(demoStep + 1, { focusCard: true }); return; }
      if (btn.dataset && btn.dataset.tour) goDemoStep(Number(btn.dataset.tour), { focusCard: true });
    });
  }

  window.addEventListener('keydown', e => {
    if (e.key === 'Escape' && demoTourOpen && !document.querySelector('dialog[open]')) {
      e.preventDefault();
      endDemoTour(true);
    }
  });
  window.addEventListener('scroll', scheduleDemoSpotlight, { passive: true });
  window.addEventListener('resize', syncDemoBannerHeight, { passive: true });

  syncDemoBannerHeight();
  if (typeof ResizeObserver === 'function' && $('#demobanner')) {
    new ResizeObserver(syncDemoBannerHeight).observe($('#demobanner'));
  }

  const mo = new MutationObserver(() => {
    applyDemoLocks();
    if (demoTourOpen) scheduleDemoSpotlight();
  });
  mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'open', 'aria-pressed', 'hidden'] });
  applyDemoLocks();
  updateDemoTourButton();
}
