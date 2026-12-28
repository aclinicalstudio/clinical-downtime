# Clinical Downtime (Open-Source Kit)

**Free & Open Source (GNU AGPLv3)** · Built by **[A Clinical Workspace](https://aclinicaltool.com/?from=clinical-downtime-readme)** & **[AClinical Studio](https://aclinicalstudio.com/?from=clinical-downtime-readme)** · **[Try the Live Educational Demo](https://downtime-demo.aclinicaltool.com)**

An offline-capable, single-file browser assistant for hospital EHR downtime workflows: structured paper order printing with packet completeness manifests, optical QR sync between phones, laptops, and nurse devices (zero Wi-Fi or cloud required), lab results flowsheets, templated Daily Notes, daily Hospital Course diaries with one-click `.docx` export, and guided End-of-Downtime reconciliation & wipe.

> **TECHNICAL DEMO & STARTING POINT — NOT A TURNKEY HIPAA-COMPLIANT PRODUCT:** Clinical Downtime is shared publicly as a **functional technical demo and open-source starting point** for local hospital IT, clinical informatics, and frontline teams to build a more efficient downtime procedure and minimize the harm of prolonged EMR downtime. It is **not** a turnkey HIPAA-compliant product, full-featured production downtime system, or validated/cleared medical device. The included `packs/generic/` formulary contains **fictional educational placeholders only** — every adopting hospital must independently author, validate, and obtain Pharmacy & Therapeutics, Medical Staff, Privacy, and IT Security approval before any clinical use.

## What This Tool Is — and Is Not
- **IS:** A local-only functional technical demo and open-source starting point for paper-order formatting, printing, packet-completeness, and downtime documentation workflows. The signed physical paper chart remains the sole official legal record and Medication Administration Record (MAR).
- **IS NOT:** A turnkey HIPAA-compliant app, shadow EHR, automated MAR, validated/cleared medical device, antivirus suite, or substitute for institutional pharmacy, nursing, IT security, or privacy governance.

## Approaching HIPAA (Why "No Names" Is Not Enough)
- **Treat real clinical entries as ePHI:** Omitting names and MRNs does **not** make a live charting tool HIPAA de-identified — exact treatment/lab dates, ICU bed numbers, and identifiable clinical context fail HIPAA Safe Harbor (45 CFR §164.514(b)(2)) under both date-removal and actual-knowledge rules, and relying strictly on room/bed numbers clashes with Joint Commission two-identifier rules (NPSG.01.01.01).
- **Authorize it openly as an ePHI downtime tool:** Under the HIPAA Privacy Rule (45 CFR §164.506), clinicians are permitted to use identifiable ePHI for direct patient treatment, and the Security Rule (§164.308(a)(7)) already requires hospitals to maintain an **Emergency Mode Operation Plan** for EHR outages.
- **Zero-BAA local-only starting point:** Because this kit runs 100% locally in the browser with zero cloud sync (`connect-src 'none'`), local hospital IT can review, harden, and host the single file on hospital-managed, encrypted devices with **no external vendor BAA required** (45 CFR §160.103).
- **Shared responsibility:** Hospital IT & Privacy own the risk analysis, full-disk-encrypted managed hardware, formulary validation, policy, and chart reconciliation. The app provides opt-in local safeguards under **Security → HIPAA / Vault Mode** (individual sign-on with shared-device starter codes, AES-GCM browser encryption, short idle auto-lock, printable Access Log, and guided End-of-Downtime reconciliation & wipe).

## Quickstart (Node.js 20.15+)
```bash
npm run build:all
npm run verify
```
Outputs (each accompanied by a `hash.json` containing both `htmlSha256` and inline `scriptSha256`):
- `dist/generic/index.html` — Standalone Local-Only US Letter build (hash-based CSP, `connect-src 'none'`)
- `dist/generic-a4/index.html` — Standalone Local-Only A4 build (with native A4 print & `.docx` layout)
- `dist/demo/index.html` — Educational Demo build with 4 fixed fictional ICU beds and permanent screen/print/`.docx` watermarks

## Repository Structure
- `core/` — Pack-agnostic Local-Only engine, single-file bundler, and `.docx` generator
- `packs/generic/` — Fictional placeholder example pack, clean Letter & A4 vector-style forms, and neutral clinical theme
- `packs/demo/` — Interactive read-only educational demo overlay (4 fixed fictional beds, isolated `cddemo` storage prefix & `ICUDEMO1` QR prefix, watermarked screen, print & `.docx`)
- `demo-worker/` — Isolated static-only Cloudflare Worker configuration for hosting the educational demo on a dedicated subdomain
- `tools/` — Offline `form-mapper.html` zone editor (orders & progress notes) and `normalize-scan.mjs` scan validator
- `docs/` — Customization guide, security limitations, and EHR recovery playbook
- `tests/` — Structural, CSP, and Demo-safety verification script

## License & Brand Policy
- **Code — GNU AGPLv3 ([LICENSE](LICENSE)):** Clinical Downtime is **100% open source**, Copyright © 2026 **AClinical Studio / A Clinical Workspace**, and every hospital, IT team, and clinician is encouraged to fork and adapt it for their own use.
- **Why GNU AGPLv3 instead of MIT?** We chose AGPLv3 solely to prevent any entity from taking this code, closing it off, and monetizing it as a proprietary product. Under AGPLv3, any modified version that is distributed or hosted over a network must remain open source under the same license with full source code available—keeping this tool free and available to all. *(Internal hospital customization and local offline use require no external sharing.)*
- **Brand & Trademarks ([NOTICE](NOTICE)):** GNU AGPLv3 licenses the code, not the brand. **A Clinical Workspace**, **AClinical Studio**, `aclinicaltool.com`, `aclinicalstudio.com`, and associated logos are reserved. Modified forks and hospital deployments must use their own name/branding (so customized clinical content is never mistaken for an official release) while optionally crediting *"Based on Clinical Downtime by A Clinical Workspace / AClinical Studio."*

## Documentation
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
