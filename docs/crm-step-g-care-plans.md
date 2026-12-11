# CRM step G: care plans

Approved 11 Dec 2026. Database file: `supabase/migrations/0028_crm_care_plans.sql`.

## What it does
- **Care plan record** for a client (optionally linked to the project it looks after): what it covers, price, currency,
  one-off or monthly, start date, end/renewal date, status (active, paused, ended), notes.
- **Payments:** starting a plan adds its first payment (type "Care plan", due on the start date). For a **monthly** plan the
  next month's payment is added **only when the previous one is recorded as paid** (owner decision). Dates follow the start
  day (31 Jan, 28 Feb, 31 Mar). Nothing is added past the end date, or while the plan is paused or ended.
  Care payments belong to the client, not to a project phase, so phase totals stay about the build.
- **Project page, Care card:** shows the free support period and the project's plans; "Start a paid care plan" is
  pre-filled to start the day after the free support ends. Starting one ticks "Offer care plan", and the "Care period ends"
  reminder stops.
- **Client page, Care plans card** (and "Change in the care plan" links from care payments in Money).
- **Money, Care plans tab:** monthly care income per currency, plans ending in the next 30 days, all plans.
- **Today:** "Care plan ends" from 14 days before the end/renewal date. Care payments use the normal payment reminders.
- **Ambassador free month** (5+ successful referrals): "Use Ambassador free month" on an active monthly plan moves the
  waiting payment one month later. Once per client; the date shows on the plan and on Referrals.
- Pause (no new months), Restart (next payment from today on), End (end date today; waiting payments due after today are
  removed), Change (a new price also applies to the waiting payment unless it is on an invoice), Delete (only with
  nothing paid or invoiced).

## Tests run (11 Dec 2026)
- Practice database (PGlite, real 0009–0028 files): 49 new checks; earlier steps' checks re-run with 0028 loaded:
  0023 (63), 0024 (39), 0025 (31), 0026 (24), 0027 (18), all pass.
- `node scripts/test-crm.mjs` (6 new care plan form checks), type check, lint, `next build --webpack`, and the server
  checks (test-security 25, test-enquiry 26, test-free-check 17, test-blog, test-selfhost 13) in a clean copy with no
  live settings: all pass.
- Not viewed in a browser: the admin needs the live database. The owner checks the screens after release.

## Release order
1. Owner runs `0028_crm_care_plans.sql` in the Supabase SQL Editor **first**.
   Expected last row: `care_tables 1, care_functions 7, open_to_public 0, care_payments_allowed true`.
2. Then push, open the PR, merge (the new screens need the new table; the old screens work with it).
3. `node scripts/check-crm-outsider.mjs` → **115** checks pass.
4. Owner checks: a project's Care card, a client's Care plans card, Money › Care plans. Try one plan on a test client:
   start it, record its payment as paid, see next month appear; then delete or end it.

## Rollback
The screens can go back by reverting the PR. The table and column can stay (nothing old reads them). To remove the
"care" payment type, first delete any care payments.
