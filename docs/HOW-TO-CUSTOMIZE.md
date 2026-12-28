# How to Customize Clinical Downtime for Your Hospital

## 1. Never Deploy the Placeholder Example Formulary
`packs/generic/library.js` contains fictional placeholder entries strictly to demonstrate syntax and workflow. Copy `packs/generic/` to `packs/<your-hospital>/`, pick a unique `storagePrefix` in `pack.json`, and replace every entry with your hospital's **Pharmacy & Therapeutics–approved** downtime formulary.

Keep `"reviewed": ""` in `pack.json` until a designated physician and pharmacist complete a line-by-line review of the built formulary and printed forms. While `reviewed` is empty, the app displays a prominent **DRAFT — DO NOT USE FOR PATIENT CARE** banner.

## 2. Map Your Hospital's Paper Downtime Forms
1. Scan clean blank copies of your hospital's downtime order sheet and progress note as 150–300 DPI PNGs.
2. Open `tools/form-mapper.html` locally in your browser (images never leave your machine).
3. Choose `Order sheet` or `Progress note` and US Letter or A4, drag rectangles over the zones, and save the downloaded JSON inside `packs/<your-hospital>/forms/`.
4. List your exact form filenames under `"forms": { "letter": [...] }` (or `"a4"`) in `pack.json` so the build strictly bundles your forms and fails loudly if any file is missing.
5. Validate scan geometry, transparency, and margins:
   ```bash
   node tools/normalize-scan.mjs packs/<your-hospital>/forms/your-order-sheet.json
   ```
6. For fillable Word `.docx` note templates, supply transparent-background (`tRNS` chunk or RGBA PNG) overlay files so dark-mode Word renders crisp black text.

## 3. Build & Verify External SHA-256 Integrity
```bash
node core/build.mjs --pack packs/<your-hospital> --paper letter --out dist/hospital
```
Compare the resulting `dist/hospital/hash.json` (`htmlSha256`) externally on each offline print workstation before deployment (`Get-FileHash -Algorithm SHA256 dist/hospital/index.html` on Windows or `sha256sum dist/hospital/index.html` on Linux/macOS).

## 4. Calibrate Printers & Run a 12-Scenario Downtime Drill
Before going live, print the built-in **Printer Calibration Test Page** at 100% scale (Actual Size, single-sided) and verify the 1.00 in and 3.00 in boxes with a ruler. Then run a tabletop/bedside drill with fictional patients covering: reused bed, weight change, allergy conflict, handwritten discontinue order, canceled print, printer jam on sheet 2/5, revised print, offline dual edit, Hide/Lock Screen mid-order, End of Downtime: Reconcile & Wipe, calibration sheet, and EHR recovery reconciliation.
