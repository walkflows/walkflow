# CRM step 3: automatic intake

Status: **working against the real database and n8n, 4 December 2026 (test copy published). Nothing committed or released; the live workflow and live website are unchanged.**

## What it does
- `supabase/migrations/0011_crm_intake.sql`: one function, `crm_intake`, that n8n calls with the public key plus a secret (`x-crm-key` header). Only a fingerprint of the secret is stored. The secret can add leads and bookings and cannot read anything.
- A new n8n workflow, "WALKFLOW CRM — Intake (test copy)", built from the owner's export. Test addresses `walkflow-business/crm-test/enquiry` and `.../crm-test/free-check`, plus a calendar read every 5 minutes. No emails, no Sheet writes. It is kept outside this public repository, in the n8n backup folder.
- The live workflow "WALKFLOW BUSINESS — Enquiry, Booking & Follow-up Manager" is not changed.

## Rules
- The same submission creates one lead. A known email is attached to the existing contact and flagged; nothing is overwritten.
- A booking links to that person's only open lead. With several open leads it is not guessed: they are flagged. With none, a new lead is created.
- Rejected data is recorded in `crm_intake_log`.

## Tested
- Temporary database: 36 database checks and 13 workflow logic checks passed.
- Real Supabase: 51 outsider checks passed.
- Real n8n (owner): test booking created, moved and cancelled; website form from localhost.
- Real n8n (sent from the PC): one TEST free check saved, and the repeat was reported as a duplicate.

Import note: the two test webhooks must use the "Header Auth account" credential, the three "Save To CRM" boxes "WALKFLOW CRM key". After import they were mixed up once and had to be corrected.

## Still to do before the switch
- The website must also send free checks to n8n (not built).
- A screen for failed arrivals (crm_intake_log).
- Clear TEST records, with the owner's approval.
