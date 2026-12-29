# Reviewer & Security Audit Guide

This guide is for hospital IT security officers, clinical informaticists, pharmacists, and clinicians reviewing Clinical Downtime in 5–10 minutes.

## 1. Where to Start (6-File Reading Order)

The entire runtime engine lives in plain, unminified JavaScript under `core/src/` with zero npm runtime dependencies (only two bundled offline QR libraries in `core/vendor/`, documented in [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md)):

| Order | File | What to Inspect |
|---|---|---|
| 1 | `core/build.mjs` | How the single-file HTML bundle is assembled and how the SHA-256 Content Security Policy (`connect-src 'none'`) is computed. |
| 2 | `core/src/local-mode.js` | Confirms Local-Only mode (`SYNC = false`, zero network endpoints) and top-banner controls. |
| 3 | `core/src/app.js` | Order entry, dose/unit/max checks (`problems()`), form pagination, outbox/archive workflow, universal top-right Receive QR, and cross-bed routing safety. |
| 4 | `core/src/v2.js` | HIPAA / Vault Mode (PBKDF2 600k + AES-GCM DEK wrapping, idle lock, encrypted Access Log, End-of-Downtime wipe), Daily Note, Hospital Course, landscape Rounding Worksheet, and Same-Patient QR Merge. |
| 5 | `core/src/transfer.js` & `core/src/labs.js` | Offline optical QR compression/chunking/validation (`ICUDT1`) and Lab Results flowsheet with soft-delete tombstones. |
| 6 | `packs/generic/library.js` & `packs/generic/pack.json` | Clean separation between the pack-agnostic engine and your hospital's clinical formulary (fictional placeholders only in the public pack). |

## 2. Verify Zero Network & Reproducible CSP Integrity (2 Minutes)

Run the built-in verifier (Node.js 20.15+, zero external packages required):

```bash
npm run build:all
npm run verify
```

To independently audit a built file (for example `dist/generic/index.html`):
1. **Check the embedded CSP meta tag:** confirms `default-src 'none'`, `connect-src 'none'`, `form-action 'none'`, `base-uri 'none'`, and a locked `script-src 'sha256-...'` matching `dist/generic/hash.json`.
2. **Verify file hash externally:**
   - macOS / Linux: `shasum -a 256 dist/generic/index.html`
   - Windows PowerShell: `Get-FileHash -Algorithm SHA256 dist/generic/index.html`
   Compare against `htmlSha256` in `dist/generic/hash.json`.
3. **Inspect offline runtime behavior:** open `dist/generic/index.html` directly in a browser with DevTools → Network tab open (or with Wi-Fi disabled) and confirm zero network requests occur across order entry, QR generation, printing, and `.docx` export.

## 3. Clinical Safety Checkpoints to Inspect

- **Formulary isolation:** `packs/generic/pack.json` ships with `"reviewed": ""`, keeping the **DRAFT — DO NOT USE FOR PATIENT CARE** banner active until a hospital completes P&T review.
- **No silent overwriting across devices:**
  - Same-bed Stay-Code collisions in `transfer.js` / `v2.js` default fail-closed to **Keep separate / Hold** with side-by-side demographics.
  - Existing Daily Notes default to **Keep** on QR receive (never silently overwritten).
  - Universal top-right **Receive QR** checks whether imported labs/notes match the open stay (`onlyCurrentEp`) so cross-bed imports never display under the wrong patient's chart, and switches Outbox to All beds when importing orders for another bed.
- **Print & orientation safety:**
  - Multi-page packets prepend an unnumbered Cover Manifest and stamp `SHEET X/Y`.
  - Any edit after printing changes the packet checksum and prints `REVISED (CHANGED)` rather than `REPRINT`.
  - Landscape Rounding Worksheet (`.pg.land` + dynamic `#dynpage`) resets to portrait whenever leaving preview.
- **Demo isolation:** `packs/demo/` uses separate storage prefix `cddemo`, separate QR magic `ICUDEMO1`, disables Receive QR and free-text editing, and stamps synchronous CSS + `.docx` watermarks so demo data can never mix with clinical data.

## 4. Next Steps for Hospital Adoption

See [How to Customize for Your Hospital](HOW-TO-CUSTOMIZE.md), [Security & Data Handling Limitations](SECURITY-LIMITATIONS.md), and [EHR Recovery Playbook](RECOVERY-PLAYBOOK.md).
