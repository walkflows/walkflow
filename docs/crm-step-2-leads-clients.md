# CRM step 2: leads and clients

Status: **built and tested on this PC, 4 December 2026. Not committed, not released, database file run on Supabase by the owner on 4 December 2026 (49 outsider checks passed); owner trial on localhost passed (add lead, move stage, note, next action, follow-up date).**

## Screens
| Address | What it does |
|---|---|
| `/admin/leads` | Inbox with search, source and stage filters, and views: All, Overdue follow-up, To check, Archived |
| `/admin/leads/new` | Add a lead by hand |
| `/admin/leads/<id>` | Enquiry, stage, next action, follow-up date, value, timeline, private notes, archive |
| `/admin/pipeline` | Cards by stage; move a card; rename or reorder stages |
| `/admin/clients` | Search and filter clients |
| `/admin/clients/<id>` | Contacts, leads, Drive links, details, timeline, notes, archive |

Meetings, projects and money join the client profile in steps 4 and 6. Website leads arrive automatically from step 3.

## Rules
- Nothing is deleted from these screens; leads and clients are archived and can be restored. (A saved Drive **link** can be removed; the file stays.)
- A known email address is attached to the existing contact and flagged "To check".
- Saving the same form twice creates one lead. A failed save leaves nothing half-saved.
- Moving to a "won" stage marks the client as a client. Every stage change is written to the timeline.
- A follow-up date means 09:00 Lagos time. Dates are shown in Lagos time.

## Database file
`supabase/migrations/0010_crm_leads_clients.sql`, run once in the SQL Editor after 0009. It adds 20 functions and one trigger; no table or data changes.
Expected result: `20` functions, `0` open to the public key. The functions run as the signed-in login, so 0009's access rules apply.

## Code
`src/lib/crm/` (types, form rules, reads), `src/app/admin/(dashboard)/crm-actions.ts`, `leads/`, `pipeline/`, `clients/`, `src/components/admin/crm/`.

## Tested
- `node scripts/test-crm.mjs`: form rules.
- Type check, lint, production build.
- `0010` on a throwaway in-memory Postgres (PGlite): 45 behaviour and access checks.
- In a browser, on a clean copy with no live settings, against a stand-in sign-in and that throwaway database: the add, edit, move, archive and
  link flows, and no sideways page scroll at 320, 390, 768 and 1440 px.

## Not verified yet
- Anything against the real Supabase project or the live site (including the real sign-in on these pages).
