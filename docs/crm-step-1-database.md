# CRM step 1 (Foundations): database plan

Status: **approved 4 December 2026 (currencies, pipeline and payment rules included). Run on the live database by the owner on 4 December 2026.** Part of the approved CRM plan. Target: the Supabase project "WALKFLOW WEBSITE" only.

## What gets created
23 new tables, all starting with `crm_`, so nothing can clash with the blog. No blog table or data is changed.

| Table | Holds |
|---|---|
| `crm_staff` | Who may use the CRM. You are added as owner automatically from the blog's admin email |
| `crm_currencies` | USD, GBP, EUR, CAD, AUD, NZD, CHF. NGN is refused |
| `crm_lead_sources` | Website form, free check, booking, referral, WhatsApp, Upwork, Fiverr, Meta ads, Google ads, other |
| `crm_pipeline_stages` | New, Contacted, Call booked, Proposal sent, Won, Lost (names and order can change) |
| `crm_clients`, `crm_contacts` | Companies or people, and how to reach them |
| `crm_leads` | Each opportunity: source, the website form answers, consent, stage, value, next action, follow-up controls |
| `crm_projects`, `crm_project_steps` | Projects, care period, journey checklist with call or chat |
| `crm_meetings`, `crm_tasks`, `crm_files` | Calendar and Meet links, deadlines, Drive links |
| `crm_documents`, `crm_document_lines` | Proposals, contracts, invoices with versions |
| `crm_payments`, `crm_project_costs` | Money due and paid, and your costs |
| `crm_internal_notes`, `crm_activities` | Private notes, and the timeline |
| `crm_referrals`, `crm_credits` | Who referred whom, credit earned and used |
| `crm_reminders`, `crm_intake_log`, `crm_settings` | What is due, every incoming lead (including failures), switches and timings |

## Access rules
| Who | Access in step 1 |
|---|---|
| Website visitor (public key) | None. Every request is refused |
| Signed in but not on the staff list | Sees nothing, changes nothing |
| You (owner) | Read and write. The staff and currency lists are read-only through the website |
| Team members, clients, n8n | None yet. Each gets narrow rules in its own later step |

## Rules the database enforces
- The same submission or booking from one source cannot create two leads.
- A repeated email address is allowed on contacts (it gets flagged for you), never silently merged.
- A sent proposal, contract or invoice cannot be edited or deleted. A correction is a new version.
- A client with projects, invoices or payments cannot be deleted.
- A reminder cannot be created twice.
- A step done by chat instead of a call needs a note.
- All sending switches start off, and test mode starts on.

## Changes from the plan
- Tables have the `crm_` prefix.
- Added three small lists: currencies, lead sources and pipeline stages.
- The email queue and problem list (today in the Sheet) are **not** here. They are designed in steps 3 and 5, after your n8n workflows are exported, so they match how those really work.
- The private PDF storage comes with step 6.

## How to run it (only after you approve)
1. Supabase, project "WALKFLOW WEBSITE", SQL Editor: run `supabase/migrations/0009_crm_foundations.sql`. Expected: `23`, `23`, `1`.
2. Same place: run `supabase/checks/0009_crm_access_checks.sql`. Expected: `ALL CRM ACCESS CHECKS PASSED`. It saves nothing.
3. On the PC: `node scripts/check-crm-outsider.mjs`. Run it after step 2's `0010` file too (see `crm-step-2-leads-clients.md`). Expected: all 49 outsider checks pass.

The live website does not use these tables yet, so running this changes nothing visitors see.

## Undo (only while the CRM holds no real data)
Dropping the `crm_` tables and functions removes everything this step added. This deletes CRM data, so it will be a separate,
reviewed file if ever needed.

## Tested
4 December 2026, on a throwaway in-memory Postgres (PGlite 0.6.1) imitating the Supabase roles: both runs give `23 / 23 / 1`, the access checks pass,
they fail when a hole is made on purpose (4 cases), and the file stops without an admin email. Since run on the Supabase project (4 December 2026); all 49 outsider checks passed there.
