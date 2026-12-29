/* Interactive Educational Demo Controller:
 * - Isolated exclusively to PACK_CONFIG.storagePrefix ("cddemo") — NEVER touches any other pack's browser storage
 * - Preserves WIPE key on seed so Clear Browser App Data followed by reload never leaves the tab stuck in wiped()
 * - Seeds 4 permanently fictional ICU beds (ICU-1 .. ICU-4) with clean sample packets, labs, Daily Note & Hospital Course
 * - Enforces strict read-only clinical locks (no custom beds, no Move/New Patient, no free-text typing in ANY order field,
 *   no note narrative, no custom Hospital Course, no QR Receive, isolated ICUDEMO1 QR wire magic)
 * - Drives the 6-step Interactive Hands-On Walkthrough state machine (goDemoStep) cleanly across dialogs, previews & roles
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
    pill: '1. MD/APP: Orders (ICU-1)',
    prompt: "MD/APP POV: Weight, allergies, and renal function stay pinned on screen — review ICU-1's structured sepsis orders or tap Order sets."
  },
  {
    n: 2,
    pill: '2. Print & Cover Sheet',
    prompt: 'Review, print, and sign structured paper forms with Stay Code and page numbering so a missing page is easy to spot.'
  },
  {
    n: 3,
    pill: '3. RN View & Critical Labs (ICU-2)',
    prompt: "RN POV: Nurse View clears order-writing clutter — inspect ICU-2's DKA labs flagged past threshold in red."
  },
  {
    n: 4,
    pill: '4. Daily Note (APSO \u2194 H&P)',
    prompt: "MD/APP POV: Tap 'Admission H&P' above to flip note templates — shared fields stay put and extras slide safely to the bottom tray."
  },
  {
    n: 5,
    pill: '5. Optical QR Sync (Zero Wi-Fi)',
    prompt: 'Zero Wi-Fi, zero cloud: beam structured orders, labs, course & notes optically to a hospital-managed print laptop (shield screen from bystanders).'
  },
  {
    n: 6,
    pill: '6. Hospital Course & End of Downtime',
    prompt: 'Track Hospital Course day-by-day, export an offline Word .docx, or open Security \u2192 End of Downtime for guided browser clearing.'
  }
];
const DEMO_INTRO_PROMPT = 'Pick any step above — or press Next \u2192 — to try the 6-step downtime workflow on 4 fictional ICU beds.';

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
        { entryId:'demo-c1', ep:'demo-ep-icu1-sepsis', bed:'ICU-1', day:'HD 1', t: now - 26*h, by:'MD1', role:'MD/APP', events:'Admitted to ICU (fictional case) with fever and hypotension during EHR outage.', progress:'#Shock: started fluid bolus, example antibiotic, and example vasopressor.', plan:'Trend serum lactate q2h; follow blood cultures.' },
        { entryId:'demo-c2', ep:'demo-ep-icu1-sepsis', bed:'ICU-1', day:'HD 2', t: now - 3*h, by:'MD1', role:'MD/APP', events:'Hemodynamics stabilizing on low-dose example vasopressor; 1/2 blood cultures prelim GPC.', progress:'#Shock: MAP >= 65 mmHg; lactate trending down.', plan:'Continue example antimicrobial coverage pending final ID/sensitivities; reassess renal function tomorrow.' }
      ]
    },
    'demo-ep-icu2-dka': {
      ep:'demo-ep-icu2-dka', localOnly:true,
      entries:[
        { entryId:'demo-c3', ep:'demo-ep-icu2-dka', bed:'ICU-2', day:'HD 1', t: now - 1*h, by:'RN1', role:'RN', events:'Example glycemic infusion, IV fluids, and potassium protocol running; hourly bedside glucose checks logged on paper.', progress:'#Glycemic: glucose 486 -> 214 and HCO3 11 -> 18 on repeat BMP; add dextrose-containing fluids per local DKA protocol.', plan:'Continue q1h glucose checks, q4h electrolytes, and transition after documented DKA resolution per local protocol.' }
      ]
    }
  };
  Object.entries(courses).forEach(([ep, row]) => localStorage.setItem(pfx + 'course:' + ep, JSON.stringify(row)));
  const demoDailyNote = {
    ep:'demo-ep-icu1-sepsis', bed:'ICU-1', type:'prog', date: new Date(now).toLocaleDateString('en-CA'),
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
      '#rxgo', '#rxlist', '#cday', '#cevents', '#cprog', '#cplan', '#cadd', '#cnewday', '[data-cedit]',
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

let demoStep = 0, demoStepSeq = 0, demoCollapsed = false;

function syncDemoBannerHeight() {
  const b = $('#demobanner');
  if (b) document.documentElement.style.setProperty('--demo-bh', b.offsetHeight + 'px');
}

function updateDemoTourUI() {
  const bar = $('#demotour'); if (!bar) return;
  bar.classList.toggle('is-collapsed', demoCollapsed);
  const body = $('#demotourbody');
  if (body) body.hidden = demoCollapsed;
  const toggle = $('#demotoggle');
  if (toggle) {
    toggle.textContent = demoCollapsed ? 'Show walkthrough' : 'Hide guide';
    toggle.setAttribute('aria-expanded', String(!demoCollapsed));
  }
  const ind = $('#demostepind');
  if (ind) ind.textContent = demoStep ? `Step ${demoStep} of ${DEMO_STEPS.length}` : `${DEMO_STEPS.length}-step guide`;
  const prevBtn = $('#demoprev'), nextBtn = $('#demonext');
  if (prevBtn) prevBtn.disabled = demoStep <= 1;
  if (nextBtn) nextBtn.disabled = demoStep >= DEMO_STEPS.length;
  bar.querySelectorAll('[data-tour]').forEach(btn => {
    const active = Number(btn.dataset.tour) === demoStep;
    btn.classList.toggle('active', active);
    if (active) btn.setAttribute('aria-current', 'step');
    else btn.removeAttribute('aria-current');
  });
  const promptEl = $('#demoprompt');
  if (promptEl) {
    const info = DEMO_STEPS.find(s => s.n === demoStep);
    promptEl.textContent = info ? info.prompt : DEMO_INTRO_PROMPT;
    const endActs = $('#demoendacts');
    if (endActs) endActs.hidden = demoStep !== DEMO_STEPS.length;
  }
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

function goDemoStep(n) {
  const step = Number(n);
  if (!(step >= 1 && step <= DEMO_STEPS.length)) return;
  const seq = ++demoStepSeq;
  demoStep = step;
  demoCollapsed = false;
  updateDemoTourUI();

  // 1. Universal clean state reset: close any open dialog, stop QR, exit Print Preview, restore opened outbox packet
  document.querySelectorAll('dialog[open]').forEach(d => { try { d.close(); } catch {} });
  if (typeof stopTransfer === 'function') stopTransfer();
  if (typeof patQrCtx !== 'undefined') patQrCtx = null;
  if (prev) prev = null;
  picks.clear(); setIx = -1; moveTo = null; adding = false; query = cat = setQ = ''; msg = '';
  if (opened) { save(); if (putBack()) startNew(); }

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
  } else if (step === 2) {
    setDemoRole('MD/APP');
    let p1 = packets().find(p => p.id === 'demo-pkt-1') || packets().find(p => p.bed === 'ICU-1' && p.stage === 'outbox') || packets().find(p => p.stage === 'outbox');
    if (p1 && p1.stage === 'draft' && !badOrders(p1) && !strayed(p1) && !idHits(p1).length) {
      p1 = { ...p1, stage: 'outbox' };
      put(p1);
      if (S.id === p1.id) startNew();
    }
    tab = 'outbox';
    if (p1) {
      prev = { t: 'packets', ids: [p1.id], histSig: p1.stage === 'archived' ? histSig([p1]) : '' };
    }
    renderStory();
    render();
    scrollTo(0, 0);
  } else if (step === 3) {
    setDemoRole('RN');
    openDemoBed('ICU-2');
    tab = 'labs';
    renderStory();
    render();
    scrollTo(0, 0);
  } else if (step === 4) {
    setDemoRole('MD/APP');
    openDemoBed('ICU-1');
    tab = 'notes';
    renderStory();
    render();
    scrollTo(0, 0);
  } else if (step === 5) {
    setDemoRole('MD/APP');
    startNew();
    tab = 'beds';
    renderStory();
    render();
    scrollTo(0, 0);
    if (typeof launchPatientQR === 'function') {
      Promise.resolve(launchPatientQR('ICU-1')).then(() => {
        if (seq !== demoStepSeq) {
          if (demoStep !== 5) {
            if (typeof stopTransfer === 'function') stopTransfer();
            if (typeof patQrCtx !== 'undefined') patQrCtx = null;
            // Re-render current active step cleanly so stale async QR DOM never overwrites it
            const curStep = demoStep;
            if (curStep >= 1 && curStep <= DEMO_STEPS.length) goDemoStep(curStep);
          }
          return;
        }
        applyDemoLocks();
        scrollTo(0, 0);
      }).catch(() => {});
    }
  } else if (step === 6) {
    setDemoRole('MD/APP');
    openDemoBed('ICU-1');
    tab = 'course';
    renderStory();
    render();
    scrollTo(0, 0);
  }
  applyDemoLocks();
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
    t.setAttribute('role', 'region');
    t.setAttribute('aria-label', 'Hands-on Walkthrough');
    const stepBtns = DEMO_STEPS.map(s => `<button type="button" data-tour="${s.n}">${esc(s.pill)}</button>`).join('');
    t.innerHTML = `<div class="dt-head">
        <span class="dt-title dt-hide-col"><b>Hands-on Walkthrough</b> <span class="dt-sub">(4 fictional beds)</span></span>
        <span class="dt-ind dt-hide-col" id="demostepind">${DEMO_STEPS.length}-step guide</span>
        <div class="dt-nav">
          <button type="button" class="dt-hide-col" id="demoprev" disabled>&larr; Prev</button>
          <button type="button" class="dt-hide-col" id="demonext">Next &rarr;</button>
          <button type="button" id="demotoggle" aria-expanded="true" aria-controls="demotourbody">Hide guide</button>
          <button type="button" class="reset dt-hide-col" id="demoreset">Reset Demo Beds</button>
        </div>
      </div>
      <div id="demotourbody" class="dt-body">
        <div class="dt-steps">${stepBtns}</div>
        <p id="demoprompt" class="dt-prompt">${esc(DEMO_INTRO_PROMPT)}</p>
        <div id="demoendacts" class="dt-endacts" hidden>
          <button type="button" id="demorestart">Restart walkthrough</button>
          <a href="https://github.com/aclinicalstudio/clinical-downtime" target="_blank" rel="noopener noreferrer">Get open-source code on GitHub &#8599;</a>
        </div>
      </div>`;
    $('#demostudio').after(t);
    t.addEventListener('click', e => {
      const btn = e.target.closest('button');
      if (!btn) return;
      if (btn.id === 'demoreset') { seedDemoData(true); location.reload(); return; }
      if (btn.id === 'demorestart') { goDemoStep(1); return; }
      if (btn.id === 'demotoggle') { demoCollapsed = !demoCollapsed; updateDemoTourUI(); syncDemoBannerHeight(); return; }
      if (btn.id === 'demoprev') { if (demoStep > 1) goDemoStep(demoStep - 1); return; }
      if (btn.id === 'demonext') { goDemoStep(demoStep ? Math.min(DEMO_STEPS.length, demoStep + 1) : 1); return; }
      if (btn.dataset && btn.dataset.tour) goDemoStep(Number(btn.dataset.tour));
    });
    updateDemoTourUI();
  }
  syncDemoBannerHeight();
  if (typeof ResizeObserver === 'function' && $('#demobanner')) {
    new ResizeObserver(syncDemoBannerHeight).observe($('#demobanner'));
  }
  window.addEventListener('resize', syncDemoBannerHeight, { passive: true });
  const mo = new MutationObserver(applyDemoLocks);
  mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] });
  applyDemoLocks();
}
