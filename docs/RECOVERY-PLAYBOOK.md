# EHR Recovery & Reconciliation Playbook

Transitioning back from paper downtime to the primary Electronic Health Record (EHR) is one of the highest-risk phases of any outage. Unreconciled orders can lead to duplicate dosing, missed discontinuations, or unfollowed pending labs.

## Core Safety Rules
1. **The signed physical paper chart is the sole source of truth.** Never auto-import or re-enter orders solely from an app history screen.
2. **Reconcile every bed using a blank checklist.** Print the built-in **EMR Recovery & Reconciliation Worksheet** (all clinical fields intentionally blank by design) for every occupied ICU bed.
3. **Verify five domains at the bedside before activating EHR orders:**
   - **Active Signed Therapies:** Confirm scheduled medications, anticoagulants, antibiotics, and electrolytes directly against the signed paper chart.
   - **Running Infusions & Last Administered Doses:** Cross-check physical infusion pumps and the official paper MAR timestamps to prevent double-dosing during cutover.
   - **Discontinued / Held Therapies:** Explicitly verify stopped orders are **not** re-entered into the primary EHR.
   - **Pending Labs, Cultures, Imaging & Consults:** Reconcile all outstanding specimens, critical values, and unresulted studies.
   - **Hospital Course & Paper Filing:** Scan all signed paper orders/notes into the EHR; export the chronological Daily Hospital Course `.docx` to assist with transfer/discharge documentation (clinician-reviewed before signing).
4. **Triple sign-off:** Record the cutover timestamp and MD/APP, RN, and Pharmacy reconciliation initials on each bed's recovery worksheet.
5. **Post-cutover cleanup:** Once paper charts are archived and EHR cutover is verified, use **Security → End of Downtime: Reconcile & Wipe** on shared workstations, manually delete any downloaded `.docx` or `.txt` files, and shred working rounding/handoff sheets per hospital policy.
