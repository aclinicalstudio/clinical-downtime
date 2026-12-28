# Security & Data Handling Limitations

This document states plainly what Clinical Downtime can and cannot protect. Do not represent browser software as an antivirus suite, certified data diode, or substitute for institutional cybersecurity governance.

## Architecture Guarantees (Local-Only Build)
- **Zero network transmission:** Standalone builds omit all server-sync and login code and enforce a hash-based Content Security Policy with `connect-src 'none'` and `default-src 'none'`.
- **Isolated storage & QR prefix per pack:** Each pack defines its own `storagePrefix` (`cddt` vs `cddemo`), and the Educational Demo uses a separate QR protocol prefix (`ICUDEMO1`) so demo data can never collide with or import into a clinical hospital build.
- **Structured QR transfer:** Optical QR handoff transfers compressed JSON order/diary payloads only — no executable scripts, attachments, or files. Anyone who can photograph or film a displayed QR code can read its contents; shield screens from bystanders.
- **Identifier-pattern screening:** Built-in checks flag common patterns (names, MRNs, dates of birth, phone numbers) to remind clinicians to enter **bed numbers only** and apply physical patient stickers on paper. Pattern screening cannot guarantee HIPAA de-identification.

## Optional HIPAA / Vault Mode (Individual Sign-On, Encryption, Idle Lock & Access Log)
- **Individual Sign-On:** Users sign on with initials (2–4 letters), role (`MD/APP` or `RN`), and a personal 6+ character passphrase (rate-limited after 5 wrong attempts). On shared devices, a Lead can add teammates via one-time 8-character alphanumeric starter codes (expiring after 24 hours) so each clinician sets their own passphrase to unwrap the shared 256-bit `AES-GCM` vault key (`PBKDF2` 600,000 iterations), with role and Lead status authenticated inside the encrypted wrapper.
- **Short Idle Auto-Lock:** Defaults to 3 minutes of inactivity (configurable 2 / 3 / 5 / 10 minutes; extended 4× while an active QR transfer camera loop is running). Auto-lock and manual lock flush drafts, encrypt the snapshot, strip plaintext keys from `localStorage`, clear rendered clinical DOM, and zero the key in memory.
- **Printable Access Log:** Records sign-ons, failed tries, manual/auto-locks, prints (including browser Ctrl+P), Word `.docx` and QR `.txt` exports, QR transfers, bed moves/removals, archive wipes, and user management; stored encrypted inside the vault when locked and printable from Security.
- **Limitation:** Browser-level locking does **not** replace OS full-disk encryption (BitLocker / FileVault / LUKS), managed hospital endpoints, or malware defense on a compromised OS. Plaintext working copies live in browser storage while unlocked, so an abrupt OS crash or power loss before lock can leave readable keys on disk until the next sign-on unless the OS drive itself is encrypted. Also note that unclaimed starter codes remain valid until used or 24 hours elapse.

## Guided End-of-Downtime Reconciliation & Wipe
- Shows a live inventory of beds, drafts, unprinted packets, archived packets, labs, Hospital Course entries, Daily Notes, and Access Log entries remaining on the device, with 1-click printing of the **EMR Recovery & Reconciliation Worksheet** and **Access Log**.
- Requires explicit reconciliation & file-cleanup attestations plus typing `ERASE`, erases this pack's browser storage keys, vault metadata, access log, and IndexedDB key store, increments a cross-tab wipe epoch, and opens a printable **End-of-Downtime Clearing & Reconciliation Report**.
- **Remnants it CANNOT erase:** OS swap/hibernation files, printer spooler/internal printer memory, previously downloaded `.docx` or `.txt` files (including consumer OneDrive/iCloud sync folders), browser cache on other profiles, screenshots, or physical paper printouts.

## Recommended Endpoint Hygiene During a Cyber Incident
1. Use dedicated, full-disk-encrypted laptops kept **off** hospital Wi-Fi/LAN during an active network compromise.
2. Run a clean, extension-free browser profile.
3. Connect printers strictly via **USB cable** with offline drivers, spare toner, and spare paper.
4. If an endpoint is suspected of compromise, **do not wipe it** — disconnect it and preserve it for institutional incident-response forensics.
