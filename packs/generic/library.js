// SYNTHETIC EDUCATIONAL EXAMPLE LIBRARY — FICTIONAL PLACEHOLDERS ONLY — NOT FOR CLINICAL USE.
// Every hospital MUST author, verify, and obtain Pharmacy & Therapeutics + Medical Staff approval
// for its own formulary, concentrations, titration bounds, and order sets before any bedside use.
const LIB = [];
const med = (n, b, c, o) => LIB.push({ kind:'med', n, b, c, ...o });
const drip = (n, b, c, o) => LIB.push({ kind:'drip', n, b, c, ...o });
const ord = (n, c, fields, o = {}) => LIB.push({ kind:'other', n, c, fields, ...o });

const SRC = 'EXAMPLE ONLY — replace with local pharmacy-approved formulary';

// Fictional Example Infusions (illustrative placeholders only)
drip('Example Vasopressor A infusion', '', 'Example Infusions (Placeholder)', {
  cn:['Institution standard bag concentration (replace)'],
  st:['0.05 units/kg/min (example)'],
  ti:['Titrate per local ICU protocol'],
  g:['MAP >= 65 mmHg (example goal)'],
  mx:['Per local ICU maximum'],
  ha:1, s:SRC
});
drip('Example Sedative B infusion', '', 'Example Infusions (Placeholder)', {
  cn:['Institution standard bag concentration (replace)'],
  st:['10 units/kg/min (example)'],
  ti:['Titrate per local ICU sedation protocol'],
  g:['Target sedation score per local policy'],
  mx:['Per local ICU maximum'],
  ha:1, s:SRC
});
drip('Example Glycemic Infusion C', '', 'Example Infusions (Placeholder)', {
  cn:['Institution standard bag concentration (replace)'],
  st:['Per local glycemic protocol'],
  ti:['Per local glycemic titration table'],
  g:['Local target blood glucose range'],
  mx:['Per local ICU policy'],
  ha:1, s:SRC
});

// Fictional Example Scheduled & PRN Medications (illustrative placeholders only)
med('Example Analgesic A', '', 'Example Medications (Placeholder)', {
  d:['1 unit (example)','2 units (example)'], r:['PO','IV'], f:['q6h PRN','q8h'], p:['Pain or fever (example)'], s:SRC
});
med('Example Antibiotic A', '', 'Example Antibiotics (Placeholder)', {
  d:['1 dose (example)','2 doses (example)'], r:['IV'], f:['q24h','Once STAT'], s:SRC
});
med('Example Weight-Based Antibiotic B', '', 'Example Antibiotics (Placeholder)', {
  d:['@15 mg/kg|r250|m2000','1000 mg (example)'], r:['IV'], f:['Once STAT'], ha:1, s:SRC
});
med('Example Loop Diuretic A', '', 'Example Fluids & Diuretics (Placeholder)', {
  d:['1 dose (example)','2 doses (example)'], r:['IV','PO'], f:['Once','q12h'], s:SRC
});
med('Example Crystalloid Bolus', '', 'Example Fluids & Diuretics (Placeholder)', {
  d:['500 mL (example)','1000 mL (example)'], r:['IV'], f:['Once over 30 min','Once over 60 min'], s:SRC
});
med('Example VTE Prophylaxis Agent', '', 'Example Prophylaxis (Placeholder)', {
  d:['Standard unit dose (example)'], r:['SubQ'], f:['q8h','q12h'], ha:1, s:SRC
});
med('Example Acid Suppressant', '', 'Example Prophylaxis (Placeholder)', {
  d:['Standard unit dose (example)'], r:['IV','PO'], f:['q24h'], s:SRC
});
med('Example Antiemetic', '', 'Example Medications (Placeholder)', {
  d:['Standard unit dose (example)'], r:['IV','PO'], f:['q6h PRN'], p:['Nausea (example)'], s:SRC
});
med('Example Electrolyte Replacement', '', 'Example Electrolytes (Placeholder)', {
  d:['Standard protocol packet (example)'], r:['PO','IV per local rate protocol'], f:['Once'], ha:1, s:SRC
});
med('Other medication (write in)', '', 'Free-text orders', {
  d:[], r:['IV','PO','SubQ','IM','Inhaled','Enteral tube'], f:['Once','q6h','q8h','q12h','q24h','PRN'], s:'Clinician write-in — verify with pharmacy'
});

// Example Nursing, Respiratory, Labs & Imaging Orders
ord('Vital signs monitoring', 'Nursing & monitoring', [
  ['Frequency', ['q1h','q2h','q4h']],
  ['Notify parameters', ['Per unit standard','Custom in instructions']]
]);
ord('Intake and output', 'Nursing & monitoring', [
  ['Frequency', ['q1h','q4h','Per shift']]
]);
ord('Point-of-care blood glucose', 'Nursing & monitoring', [
  ['Frequency', ['q1h','q4h','AC and HS']]
]);
ord('Supplemental oxygen', 'Respiratory', [
  ['Device', ['Nasal cannula','High-flow nasal cannula','Non-rebreather']],
  ['Target SpO2', ['92-96%','88-92%']]
]);
ord('Mechanical ventilation', 'Respiratory', [
  ['Mode', ['Volume control','Pressure control','Pressure support']],
  ['Settings', ['Specify tidal volume/rate/PEEP/FiO2 in instructions']]
]);
ord('Basic metabolic panel', 'Labs (Example)', [
  ['Timing', ['STAT','Routine','AM daily']]
]);
ord('Complete blood count', 'Labs (Example)', [
  ['Timing', ['STAT','Routine','AM daily']]
]);
ord('Serum lactate', 'Labs (Example)', [
  ['Timing', ['STAT','Repeat in 2 hours','Repeat in 4 hours']]
]);
ord('Blood cultures x2', 'Labs (Example)', [
  ['Timing', ['STAT before antibiotics','Routine']]
]);
ord('Arterial blood gas', 'Labs (Example)', [
  ['Timing', ['STAT','30 min post vent change']]
]);
ord('Portable chest radiograph', 'Imaging (Example)', [
  ['Indication', ['Line/tube position','Hypoxemia','Routine']]
]);
ord('12-lead ECG', 'Imaging (Example)', [
  ['Timing', ['STAT','Routine']]
]);
ord('Other order (write in)', 'Free-text orders', [
  ['Category', ['Nursing','Respiratory','Lab','Imaging','Diet','Consult']],
  ['Timing', ['STAT','Routine']]
]);

const SETS = [
  ['Example ICU Admission Bundle', [
    ['Monitoring & Nursing', ['Vital signs monitoring', 'Intake and output', 'Point-of-care blood glucose']],
    ['Initial Labs & Diagnostics', ['Basic metabolic panel', 'Complete blood count', 'Portable chest radiograph', '12-lead ECG']],
    ['Example Prophylaxis', ['Example VTE Prophylaxis Agent', 'Example Acid Suppressant']]
  ]],
  ['Example Sepsis Evaluation Bundle', [
    ['Initial Labs & Cultures', [['Serum lactate', { Timing:'STAT' }], ['Blood cultures x2', { Timing:'STAT before antibiotics' }], 'Basic metabolic panel', 'Complete blood count']],
    ['Example Initial Therapy', ['Example Crystalloid Bolus', 'Example Antibiotic A', 'Example Weight-Based Antibiotic B', 'Example Vasopressor A infusion']]
  ]],
  ['Example Respiratory Support Bundle', [
    ['Respiratory & Monitoring', ['Supplemental oxygen', 'Mechanical ventilation', 'Arterial blood gas', 'Portable chest radiograph']]
  ]]
];

const PRETICK = {
  'Example ICU Admission Bundle': ['Vital signs monitoring', 'Intake and output'],
  'Example Sepsis Evaluation Bundle': ['Serum lactate', 'Blood cultures x2']
};

const CONFLICTS = [
  ['Example duplicate class check', { 'Example Antibiotic A':1, 'Example Weight-Based Antibiotic B':1 }]
];

const NOTE_GROUPS = [['Clinical Notes (Example)', 3]];
const NOTES = [
  ['ICU Daily Progress Note (Example)', [
    ['Interval Events', 4],
    ['Objective / Vitals / Labs', 4, 'Temp / HR / BP / SpO2:\nVent / O2:\nKey labs:'],
    ['Assessment & Plan by System', 10]
  ]],
  ['ICU Admission Note (Example)', [
    ['Reason for Admission', 3],
    ['History of Present Illness', 6],
    ['Physical Exam & Data', 5],
    ['Initial Assessment & Plan', 8]
  ]],
  ['Blank Progress Note', [
    ['', 22]
  ]]
];

if (typeof module !== 'undefined') module.exports = { LIB, SETS, PRETICK, NOTES, NOTE_GROUPS, CONFLICTS };
