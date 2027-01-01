# Clinical Downtime — Design Case Report

*By a working doctor · [A Clinical Workspace](https://aclinicaltool.com) & [AClinical Studio](https://aclinicalstudio.com) · GNU AGPLv3*

> **Plain-English disclaimer:** This is a **free, open-source technical demo and starting point** for hospital IT, informatics, and frontline teams — **not** a turnkey HIPAA product, production EHR, or medical device. No real patient events, no specific hospital, no operational secrets.

---

## 1. Why Paper Downtime Falls Apart After Shift One

Every hospital prepares heroically for a two-hour scheduled EHR upgrade. Almost nobody prepares for several hours, or days(!) of a cyberattack.

Once a real outage stretches past a single shift, five things predictably catch fire:

1. **3 AM handwriting becomes accidental encryption.** Copying weight-based drips, titration bounds, and allergies by hand onto blank sheets multiplies transcription errors — and forces pharmacy and nursing to hold your orders up to the light like the Rosetta Stone.
2. **Pages vanish without a trace.** Print a five-page order packet, let page 2 jam in the tray, and nobody downstream knows a sheet is missing — until an antibiotic or infusion simply never starts.
3. **"Revised" sheets quietly double-dose patients.** Printing a new order sheet without an explicit signed discontinue order leaves both sheets active in the physical binder.
4. **Zero network means zero teamwork.** During a cyber incident, hospital Wi-Fi and LANs are offline or untrusted. Typing orders on a bedside device does no good if you can't safely move structured text to the USB-cabled printer station.
5. **Cutover amnesia.** After five days of loose paper, writing a transfer summary — or re-entering active orders when the EHR comes back — turns into an archaeological dig.

---

## 2. The HIPAA Trap: Why "Just Leave Names Out" Fails

The first instinct of every DIY downtime tool is: *"We won't enter names or MRNs, so it's de-identified!"* That breaks two rules at once:

- **It is still ePHI.** Under HIPAA Safe Harbor (**45 CFR §164.514(b)(2)**), stripping names and MRNs is not enough when exact treatment or lab dates remain — and a specific bed number plus clinical context still identifies a patient to anyone on the unit.
- **Room-only charting violates two-identifier safety.** Joint Commission **NPSG.01.01.01** (National Performance Goals) explicitly forbids using room or bed number as a patient identifier.

### The Honest Fix
1. **Call it ePHI and authorize it openly.** HIPAA's Privacy Rule (**45 CFR §164.506**) allows identifiable ePHI for direct treatment, and the Security Rule (**45 CFR §164.308(a)(7)(ii)(C)**) already requires every hospital to keep an **Emergency Mode Operation Plan**.
2. **Eliminate third-party cloud storage.** Clinical Downtime is one self-contained HTML file with a hash-locked Content Security Policy (`connect-src 'none'`), zero `/api/` endpoints, zero analytics, and zero cloud sync. Hospital IT can inspect, harden, and run it on managed, full-disk-encrypted hardware without shipping ePHI to our servers or signing a cloud BAA with us (**45 CFR §160.103**).
3. **Draw the responsibility line in thick ink.** Software is not governance. Hospital IT, Pharmacy, Nursing, and Privacy still own endpoint encryption, formulary validation, policy, and reconciliation. Browser storage is unencrypted at rest unless opt-in **Security → HIPAA / Vault Mode** is turned on (individual sign-on, 600k-iteration PBKDF2 + AES-GCM encryption, 3-minute idle auto-lock, printable Access Log, and guided **End-of-Downtime Wipe** — helpful guardrails, never a substitute for OS full-disk encryption).

---

## 3. What We Refused to Build (The Safety Part)

Good clinical software is defined as much by what it refuses to automate as by what it generates:

- **No fake automated MAR.** A browser app will never know about handwritten bedside orders, consultant sheets, or verbal emergency meds. Pretending to build a complete 24-hour MAR guarantees omissions and double doses. **The signed physical paper chart stays the sole legal record and MAR.**
- **No blind multi-page printing.** Every 2+ page packet prepends an unnumbered **Cover Manifest** (`SHEET 1/3`, `SHEET 2/3`, `SHEET 3/3`, Stay Code, version) plus single-sheet jam reprint so page 2 never disappears or duplicates.
- **No silent "replacements."** Reprinting a modified packet stamps an explicit warning: prior signed sheets may already have been acted on, and dropping a line does **not** discontinue it without a signed discontinue order.
- **Blank-by-design EMR Recovery Sheets.** Auto-filling a cutover checklist from local browser state invites stale re-entry. The Recovery Worksheet prints intentionally blank clinical boxes that force bedside verification against real pumps and the paper MAR.
- **No security theater.** The End-of-Downtime Clearing Report verifies `0` browser keys remaining — and then bluntly lists what a browser *cannot* wipe (OS swap files, printer spoolers, downloaded `.docx`/`.txt` files, and physical paper).

---

## 4. Architecture on a Napkin

| Bedside problem | What we built | Why it works off-network |
|---|---|---|
| **Zero install / zero trust** | One self-contained HTML file (`dist/generic/index.html`, Letter & A4) | Opens in any modern browser; verifiable via SHA-256 against `hash.json`. |
| **No cloud, no Wi-Fi** | Hash-locked CSP (`default-src 'none'`, `connect-src 'none'`) | Zero external requests; nothing phones home. |
| **Phone-to-printer handoff** | Optical `ICUDT1` camera QR sync (`qrcode-generator` + `jsQR`) | Basically a Game Boy link cable minus the cable — moves orders, labs, notes, and course optically with fail-closed bed-merge guards. |
| **Multi-day continuity** | Append-only **Hospital Course** + **Daily Note** (1-click APSO ↔ H&P flip + auto 24h fishbone labs + `.docx` export) | Switching templates never deletes text (extra fields tuck into a non-printed bottom tray); Word export makes EHR cutover painless. |
| **Hospital customization** | Separated `core/` vs. `packs/generic/` + offline `form-mapper.html` | Unapproved builds stay stamped `DRAFT — DO NOT USE FOR PATIENT CARE` until local Pharmacy & Medical Staff load and approve their own formulary. |
| **Staying free forever** | **GNU AGPLv3** + Trademark [NOTICE](https://github.com/aclinicalstudio/clinical-downtime/blob/main/NOTICE) | Hospitals can fork and customize freely; nobody can lock it behind a closed-source paywall. |

---

## 5. Try It or Fork It

- **Watch it in action (2 min):** [3 AM Paper Binder vs. Clinical Downtime race](https://youtu.be/qn39rb4h2-c) · [Full YouTube walkthrough playlist](https://www.youtube.com/playlist?list=PLHx_gL9xiM0o)
- **Live Educational Demo (4 fictional demo beds, zero login):** [downtime-demo.aclinicaltool.com](https://downtime-demo.aclinicaltool.com)
- **Source & Offline Kit (GNU AGPLv3):** [github.com/aclinicalstudio/clinical-downtime](https://github.com/aclinicalstudio/clinical-downtime)
- **Built by a working doctor** at [A Clinical Workspace](https://aclinicaltool.com) & [AClinical Studio](https://aclinicalstudio.com).
