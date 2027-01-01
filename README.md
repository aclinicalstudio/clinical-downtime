# Clinical Downtime (Open-Source Kit)

[![License: AGPL v3](https://img.shields.io/badge/License-AGPLv3-blue.svg)](LICENSE)
[![Offline-First](https://img.shields.io/badge/Architecture-Offline--First_%C2%B7_Zero_Cloud-0f766e.svg)](docs/SECURITY-LIMITATIONS.md)
[![Runtime Dependencies](https://img.shields.io/badge/Runtime_Dependencies-Zero-1e6b3a.svg)](docs/REVIEWER-GUIDE.md)
[![Live Demo](https://img.shields.io/badge/Live_Demo-30s_Interactive_Tour-b91c1c.svg)](https://downtime-demo.aclinicaltool.com)
[![Video Walkthroughs](https://img.shields.io/badge/YouTube-Video_Walkthroughs-cc0000.svg)](https://www.youtube.com/playlist?list=PLHx_gL9xiM0o)

**Free & Open Source (GNU AGPLv3)** · Built by **[A Clinical Workspace](https://aclinicaltool.com/?from=clinical-downtime-readme)** & **[AClinical Studio](https://aclinicalstudio.com/?from=clinical-downtime-readme)** · **[Try the Live Educational Demo](https://downtime-demo.aclinicaltool.com)** · **[Watch Video Walkthroughs](https://www.youtube.com/playlist?list=PLHx_gL9xiM0o)**

An offline-capable, single-file browser assistant for hospital EHR downtime workflows: structured paper order printing with packet completeness manifests, optical QR sync between phones, laptops, and nurse devices (zero Wi-Fi or cloud required), lab results flowsheets, templated Daily Notes, landscape Rounding Worksheets, daily Hospital Course diaries with one-click `.docx` export, and guided End-of-Downtime reconciliation & wipe.

> **Start Here — 5-Minute Review Path**
> 1. **Watch it in action (2 minutes):** See the timed **[3 AM Paper Binder vs. Clinical Downtime race](https://youtu.be/qn39rb4h2-c)** and the full **[YouTube walkthrough playlist](https://www.youtube.com/playlist?list=PLHx_gL9xiM0o)**.
> 2. **See it live (30 seconds):** Open the read-only **[Educational Demo](https://downtime-demo.aclinicaltool.com)** and tap **Take 30s Tour** (4 fictional beds, zero real data).
> 3. **Audit the architecture & code:** Follow the **[Reviewer & Security Audit Guide](docs/REVIEWER-GUIDE.md)** for the exact 6-file reading order and zero-network verification commands.
> 4. **Build & verify locally:** Run `npm run build:all && npm run verify` (Node.js 20.15+) to rebuild all 3 single-file HTML bundles and verify SHA-256 CSP integrity.

> **TECHNICAL DEMO & STARTING POINT — NOT A TURNKEY HIPAA-COMPLIANT PRODUCT:** Clinical Downtime is shared publicly as a **functional technical demo and open-source starting point** for local hospital IT, clinical informatics, and frontline teams to build a more efficient downtime procedure and minimize the harm of prolonged EMR downtime. It is **not** a turnkey HIPAA-compliant product, full-featured production downtime system, or validated/cleared medical device. The included `packs/generic/` formulary contains **fictional educational placeholders only** — every adopting hospital must independently author, validate, and obtain Pharmacy & Therapeutics, Medical Staff, Privacy, and IT Security approval before any clinical use.

## Architecture at a Glance

```mermaid
flowchart LR
  subgraph Device["Hospital Browser (Single HTML File · connect-src 'none')"]
    UI["Patient List · Orders · Labs · Course · Daily Note"]
    Store["Local Storage / Optional AES-GCM Vault Lock"]
    UI <--> Store
  end
  Device -- "Optical QR (ICUDT1 compressed JSON, zero Wi-Fi)" --> Peer["Another Phone / Laptop / Nurse Workstation"]
  Device -- "USB Cable (100% scale, one-sided)" --> Paper["Signed Physical Paper Chart (Sole Legal Record)"]
  Device -- "Offline ZIP generator" --> Docx["Word (.docx) Notes & Discharge Summary"]
```

## Key Capabilities

| Area | What It Does |
|---|---|
| **Orders & Print Manifests** | Structured order entry & order sets with dose/unit validation, Cover Manifests, `SHEET X/Y` numbering, single-sheet jam reprint, and `REVISED (CHANGED)` tracking. |
| **Landscape Rounding Worksheet** | Wide 5-column landscape sheet (US Letter & A4) with prominent uppercase bed numbers, allergies/weight, CC/PMH, latest Hospital Course strip, and handwritten rounding space. |
| **Daily Note & Hospital Course** | Auto-saving, auto-expanding **Daily Progress Note (APSO)** ↔ **Admission H&P** over one shared store (with 24h fishbone labs, mandatory Note Date/Time, critical-care attestation, and non-printed reference tray), plus consolidated `Date + AM/PM` Hospital Course and offline `.docx` export. |
| **Lab Results Flowsheet** | Shared MD/APP & RN flowsheet with panel shortcuts, categorical chips, L/H/CRIT flagging, soft-delete tombstones, and printable reference sheet. |
| **Universal Optical QR Sync** | Single top-right **Receive QR** button routes scanned beds, orders, labs, course, notes, and RN ticks automatically; Same-Patient QR Merge defaults fail-closed to **Hold** with side-by-side comparison. |
| **Local Security & Wipe** | Optional **Security → HIPAA / Vault Mode** (individual sign-on, PBKDF2 + AES-GCM wrapping, 8-char 24h starter codes, 3-min idle auto-lock, encrypted printable Access Log) plus guided **End of Downtime: Reconcile & Wipe** with Clearing Report. |

## What This Tool Is — and Is Not
- **IS:** A local-only functional technical demo and open-source starting point for paper-order formatting, printing, packet-completeness, and downtime documentation workflows. The signed physical paper chart remains the sole official legal record and Medication Administration Record (MAR).
- **IS NOT:** A turnkey HIPAA-compliant app, shadow EHR, automated MAR, validated/cleared medical device, antivirus suite, or substitute for institutional pharmacy, nursing, IT security, or privacy governance.

## Approaching HIPAA (Why "No Names" Is Not Enough)
- **Treat real clinical entries as ePHI:** Omitting names and MRNs does **not** make a live charting tool HIPAA de-identified — exact treatment/lab dates, ICU bed numbers, and identifiable clinical context fail HIPAA Safe Harbor (45 CFR §164.514(b)(2)) under both date-removal and actual-knowledge rules, and relying strictly on room/bed numbers clashes with Joint Commission two-identifier rules (NPSG.01.01.01).
- **Authorize it openly as an ePHI downtime tool:** Under the HIPAA Privacy Rule (45 CFR §164.506), clinicians are permitted to use identifiable ePHI for direct patient treatment, and the Security Rule (§164.308(a)(7)) already requires hospitals to maintain an **Emergency Mode Operation Plan** for EHR outages.
- **Zero-BAA local-only starting point:** Because this kit runs 100% locally in the browser with zero cloud sync (`connect-src 'none'`), local hospital IT can review, harden, and host the single file on hospital-managed, encrypted devices with **no external vendor BAA required** (45 CFR §160.103).
- **Shared responsibility:** Hospital IT & Privacy own the risk analysis, full-disk-encrypted managed hardware, formulary validation, policy, and chart reconciliation.

## Quickstart (Node.js 20.15+)
```bash
npm run build:all
npm run verify
```
Each output ships with a `hash.json` recording both `htmlSha256` and inline `scriptSha256`:
- `dist/generic/index.html` — Standalone Local-Only US Letter build (hash-locked CSP, `connect-src 'none'`)
- `dist/generic-a4/index.html` — Standalone Local-Only A4 build (native A4 print & `.docx` layout)
- `dist/demo/index.html` — Educational Demo build (4 fixed fictional beds, permanent screen/print/`.docx` watermarks)

## Repository Map

| Path | Purpose |
|---|---|
| `core/src/` | Pack-agnostic browser engine (orders, printing, QR transfer, labs, Daily Note, Course, Vault Lock). |
| `core/build.mjs`, `core/notes-docx.mjs` | Zero-dependency single-file bundler (inline CSP hash) and offline `.docx` ZIP generator. |
| `packs/generic/` | Fictional placeholder formulary (`library.js`), search synonyms, clean Letter & A4 forms, and neutral teal theme. |
| `packs/demo/` | Read-only Educational Demo overlay (isolated `cddemo` storage, `ICUDEMO1` QR magic, 5-beat tour, print watermarks). |
| `tools/` | Offline `form-mapper.html` zone editor (orders & progress notes) and `normalize-scan.mjs` scan validator. |
| `demo-worker/` | Isolated static-only Cloudflare Worker for hosting the Educational Demo with zero database/API bindings. |
| `docs/` | Reviewer & Security Audit Guide, Customization Guide, Security Limitations, and EHR Recovery Playbook. |
| `tests/verify-public.mjs` | Automated CSP hash, zero-network, A4, license, and Demo-safety verification suite. |
| `dist/` | Prebuilt standalone HTML bundles + `hash.json` integrity manifests. |

## License & Brand Policy
- **Code — GNU AGPLv3 ([LICENSE](LICENSE)):** Clinical Downtime is **100% open source**, Copyright © 2026 **AClinical Studio / A Clinical Workspace**, and every hospital, IT team, and clinician is encouraged to fork and adapt it for their own use.
- **Why GNU AGPLv3 instead of MIT?** We chose AGPLv3 solely to prevent any entity from taking this code, closing it off, and monetizing it as a proprietary product. Under AGPLv3, any modified version that is distributed or hosted over a network must remain open source under the same license with full source code available—keeping this tool free and available to all. *(Internal hospital customization and local offline use require no external sharing.)*
- **Brand & Trademarks ([NOTICE](NOTICE)):** GNU AGPLv3 licenses the code, not the brand. **A Clinical Workspace**, **AClinical Studio**, `aclinicaltool.com`, `aclinicalstudio.com`, and associated logos are reserved. Modified forks and hospital deployments must use their own name/branding (so customized clinical content is never mistaken for an official release) while optionally crediting *"Based on Clinical Downtime by A Clinical Workspace / AClinical Studio."*

## Documentation
- **[Design Case Report](docs/DESIGN-CASE-REPORT.md)** — Why paper downtime breaks down, the HIPAA trap, safety refusals, and architecture on a napkin
- **[Reviewer & Security Audit Guide](docs/REVIEWER-GUIDE.md)** — 5-minute code tour & zero-network verification commands
- [How to Customize for Your Hospital](docs/HOW-TO-CUSTOMIZE.md)
- [Security & Data Handling Limitations](docs/SECURITY-LIMITATIONS.md)
- [EHR Recovery Playbook](docs/RECOVERY-PLAYBOOK.md)
- [Notice & Trademark Policy](NOTICE)
- [Third-Party Notices](THIRD-PARTY-NOTICES.md)

## More Free Tools from A Clinical Workspace & AClinical Studio
Clinical Downtime is built by a working physician who publishes free, ad-free clinical utilities and off-duty medical apps:
- **[A Clinical Workspace (aclinicaltool.com)](https://aclinicaltool.com/?from=clinical-downtime-readme)** — Free, ad-free bedside clinical tools, supply cart finders, and quick references built for real shifts.
- **[AClinical Studio (aclinicalstudio.com)](https://aclinicalstudio.com/?from=clinical-downtime-readme)** — Off-duty medical arcade games and break-time apps.
- **[Optional Support on Patreon](https://www.patreon.com/aclinicalstudio)** — All tools and games remain free and ad-free.
