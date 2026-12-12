# CRM step 11: phases, one guided flow

Owner-approved plan (10 Dec 2026). Built and released one step at a time, each after the owner says so.

| Step | What | Status |
|---|---|---|
| A | Database: phases table, Phase 1 for every project, phase link on money and tasks | **Live** 10 Dec 2026 (PR #57; 0022 run: 2 projects, 2 with Phase 1, 0, 0, 0; outsider check 90/90) |
| B | Project page with phase cards, + Add phase, totals, money inside the project | **Live** 10 Dec 2026 (PR #58; 0023 run: 0, 2, 2, 0, 0; outsider check 99/99) |
| C | Merge tool (preview, then one all-or-nothing merge; old project hidden, not deleted) | **Live** 10 Dec 2026 (PR #59; 0024 live, outsider check 103/103; owner merged the two projects and checked them) |
| D | Next step button + progress bar; "Convert to client" becomes a button (no longer automatic on Won) | **Live** 10 Dec 2026 (PR #60; 0025 live, outsider check 105/105; owner checked the screens) |
| E | Add client from off-site (lead + client + project + Phase 1 in one form); Today "Your next actions" | **Live** 10 Dec 2026 (PR #61; 0026 live, outsider check 106/106; server release retried after a flaky test; owner checked) |
| F | Tidy-ups: menu groups, prospects tab, referral from lead, add meeting by hand, remove duplicates | **Live** 11 Dec 2026 (PR #62; 0027 live, outsider check 107/107; owner checked the screens) |
| G | Care plans (see docs/crm-step-g-care-plans.md) | **Live** 11 Dec 2026 (PR #63; 0028 live, outsider check 115/115; owner checked the screens) |
| Next | Client portal (docs/client-portal-plan.md), then search (step H) | Approved 11 Dec 2026, in that order |

Owner decisions: deposit 50% / 50% by default, editable per phase from 0% (no deposit) to 100% (all upfront).
"Convert to client" only by the button.

## Step A: what it does

File: `supabase/migrations/0022_crm_phases.sql`

- New table `crm_project_phases`: number, name, scope, status (planned, proposal, approved, building, review,
  delivered, cancelled), price, currency, deposit %, start, deadline, approved date, delivered date.
- Every existing project gets **Phase 1** with its current price, currency and dates. Its status is read from the
  project's checklist (for example deposit ticked = building; completed project = delivered).
- `phase_id` added to proposals/contracts/invoices, payments, tasks and costs. Existing ones are linked to Phase 1.
  A payment can never point at another project's phase (the database refuses it).
- New project = Phase 1 automatically. New money record or task = linked to the project's current phase automatically.
- Until step B: editing a one-phase project's price or dates on today's screen keeps Phase 1 in step.
- Nothing is deleted; no invoice number, amount, date or status changes. Screens look the same.

Tested on a throwaway database with the real files 0009 to 0022: 31 checks (nothing existing changes, every project
gets Phase 1, safe to run twice, new records linked, wrong-phase links refused, delete still works, outsiders and
signed-in non-owners refused). CRM form checks and type check pass.

## Step A: live steps (owner)

1. Release (merge the pull request). The website does not change.
2. Supabase > "WALKFLOW WEBSITE" > SQL Editor: paste all of `0022_crm_phases.sql`, Run.
   Expected last result: `projects` = `projects_with_phase_1`, `money_not_linked` 0, `price_mismatches` 0, `open_to_public` 0.
3. On the PC, in the WALKFLOW folder terminal: `node scripts/check-crm-outsider.mjs` → expect **All 90 outsider checks passed.**

## Step A: undo (only if needed, before step B)

```sql
begin;
drop trigger if exists crm_first_phase on public.crm_projects;
drop trigger if exists crm_sync_single_phase on public.crm_projects;
do $$ declare t text; begin
  foreach t in array array['crm_documents', 'crm_payments', 'crm_tasks', 'crm_project_costs'] loop
    execute format('drop trigger if exists crm_fill_phase on public.%I', t);
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_phase_fk');
    execute format('alter table public.%I drop column if exists phase_id', t);
  end loop;
end $$;
drop table if exists public.crm_project_phases;
drop function if exists public.crm_project_first_phase(), public.crm_project_sync_single_phase(), public.crm_fill_phase(),
  public.crm_add_first_phase(uuid), public.crm_phase_status_from_project(uuid), public.crm_current_phase(uuid);
commit;
```

This removes only what 0022 added. Projects, money, tasks and history are untouched.

## Step B: what it does

Database file: `supabase/migrations/0023_crm_phase_pages.sql` (works with today's screens too, so it is run BEFORE the website release).

- Checklist split. Once per job (stay on the project): discovery, collect access and files, handover, ask for a review,
  care plan, referral. Per phase: proposal sent, client accepts, contract, deposit, build, review, changes, final approval,
  final payment. Existing ticks, notes and dates move into Phase 1 unchanged.
- Each phase's status comes from its own steps (planned, proposal sent, approved, building, client review) until you mark it
  delivered or cancelled. A 0% deposit ticks the deposit step with the note "No deposit for this phase (0%)".
- Price and deadline live on the phases. Project price = total of the phases that are not cancelled; project deadline =
  latest phase deadline. All phases of a project use one currency.
- A proposal, contract or payment ticks the steps of its own phase. An invoice takes the planned deposit/final payment
  of its own phase. A new version of a document stays in its phase. Reminders name the phase.
- New owner-only functions: add, save, deliver/cancel/reopen and remove a phase (newest only, never Phase 1, only while
  empty), plan its payments from its deposit %, add a document or payment to a phase, move a record to another phase,
  and read phases with value, paid and due.

Screens: the project page shows Total value / Paid / Still due, one card per phase (scope, figures, steps, payments,
proposals/contracts/invoices, change, deliver/cancel/reopen/remove), "+ Add phase", "Once per job" steps, review, tasks,
details (no price or deadline any more), your costs, files, meetings, notes and timeline. The old "Project money" page
now opens the project page. "New project" says its price and deadline are Phase 1's.

Tested: 63 checks on a throwaway database built from 0009 to 0023 (plus the 31 step A checks), CRM form checks, type check,
lint and a full production build in a clean copy without live settings. Not yet seen in a browser: the CRM needs the live
database, so the owner looks at it after the live steps.

## Step B: live steps (owner) — in this order

1. Supabase > "WALKFLOW WEBSITE" > SQL Editor: paste all of `0023_crm_phase_pages.sql`, Run.
   Expected: `phase_steps_without_phase` 0, `phases` = `phases_with_steps`, `price_differences` 0, `open_to_public` 0.
   (Today's screens keep working with it; only the project price box on the old page stops changing the price.)
2. Then release the website (merge the pull request).
3. `node scripts/check-crm-outsider.mjs` → expect **All 99 outsider checks passed.**
4. Open both projects and check the phase cards, totals and steps.

## Step C: merge tool

Database file: `supabase/migrations/0024_crm_project_merge.sql`. Running it merges nothing; it only adds the tool.

- Project page > "Merge another project into this one" (only when the client has another project) > choose it >
  "Preview the merge". The preview lists what moves; tick "I have checked…" and press Merge.
- Rules: same client, same currency, neither already merged. One all-or-nothing step.
- Before anything moves, a full copy of both projects' records is saved in `crm_project_merges.backup`.
- The other project's phases become the next phases (its Phase 1 becomes Phase 2, named as you choose), with their steps,
  documents, payments, costs and tasks. Files, notes, timeline, meetings (also those of its lead) and reminders move too.
  Once-per-job ticks are copied where the kept project has none; notes are joined. The kept project takes over its lead,
  handover, care period and review details where it had none.
- The other project is archived and marked "merged into" (its page links to the kept project); it cannot get new phases.
- Sent documents stay locked; only during a merge may they move to the kept project, with nothing else changing.
- No undo button. If ever needed, the backup in `crm_project_merges` allows a manual reversal.

Tested: 39 checks on a throwaway database built from 0009 to 0024 (refusals, preview changes nothing, every record
arrives, invoice numbers/amounts/paid dates/fees/ticks unchanged, totals right, merged project archived and closed,
backup saved, documents locked again afterwards, security), the 63 step B checks with 0024 loaded, CRM form checks,
type check, lint and a clean-copy production build.

## Step C: live steps (owner) — in this order

1. Supabase > SQL Editor: paste all of `0024_crm_project_merge.sql`, Run.
   Expected: `new_columns` 2, `merges_so_far` 0, `phase_links_follow` 5, `open_to_public` 0.
2. Release the website (merge the pull request); `node scripts/check-crm-outsider.mjs` → **All 103 outsider checks passed.**
3. Open the project to KEEP > "Merge another project into this one" > choose the other > Preview > check > Merge.
4. Check the kept project: Phase 1 and Phase 2, totals, payments and invoices in the right phase.

## Step D: next step, progress, Convert to client

Database file: `supabase/migrations/0025_crm_next_step.sql`. No table or data changes; it only replaces and adds functions.

- Project page: a **Next step** card at the top shows the next open step (phase by phase), what to do, a
  "Mark … done" button (`crm_step_tick`: today's date, due date and note kept, same timeline line and handover date as
  ticking it by hand) and, where useful, a link (New proposal / New contract / open the phase / Review card).
  A chat step still needs its note first. A progress bar shows steps done; each phase card has its own.
- Cancelled phases no longer count in the progress or the projects list; the next step skips delivered and cancelled phases.
  The projects list's next step now names its phase.
- **Convert to client is a button only.** Moving a lead to Won, or creating a project, no longer changes the client's status.
  The button (`crm_client_convert`, written to the timeline) appears on the client profile, on a won lead whose client is
  still a prospect, and on a project whose client is still a prospect. A past client gets "Mark as client again".
  Existing clients stay clients; the status field on the client profile still works too.

Tested: 31 checks on a throwaway database built from 0009 to 0025 (no automatic conversion on Won or on a new project,
the button, ticking, chat note rule, handover date, list counts, phase skipping, run twice, strangers and non-owners refused),
plus the step A (31), B (63) and C (39) checks with 0025 loaded, CRM form checks, type check, lint and a clean-copy build.

## Step D: live steps (owner) — in this order

1. Supabase > SQL Editor: paste all of `0025_crm_next_step.sql`, Run.
   Expected: `automatic_conversions` 0, `new_buttons` 2, `open_to_public` 0.
2. Release the website (merge the pull request); `node scripts/check-crm-outsider.mjs` → **All 105 outsider checks passed.**
3. Open a project: check the Next step card and the progress bars.

## Step E: add client from off-site, Today's next actions

Database file: `supabase/migrations/0026_crm_quick_add.sql`. No table or data changes; it only adds `crm_quick_add`.

- **Add client from off-site** (`/admin/quick-add`; buttons on Today and Projects; "New project (agreed off-site)" on a
  client profile). One form, one all-or-nothing step: the lead (marked Won), the client and contact (or the client you
  started from), the project, and Phase 1 with scope, price, deposit % and dates. Choose Prospect (convert later with the
  button) or Client. It reuses the existing add-lead, add-project, phase and convert functions, so their rules still apply:
  a known email is attached to that client and the lead is flagged for checking; the same form sent twice creates
  everything once; 0% deposit ticks the deposit step as "no deposit".
- **Today: "Your next actions"**: the next step of up to 8 projects in progress, overdue first, each with its progress
  bar and a link to the project. Uses the projects list, no database change.

Tested: 24 checks on a throwaway database built from 0009 to 0026 (everything created and linked, Phase 1 values,
prospect vs client, existing client, known email flagged, repeat form, refusals leave nothing behind, strangers and
non-owners refused), CRM form checks, lint, and a type check plus production build of a clean copy.

## Step E: live steps (owner) — in this order

1. Supabase > SQL Editor: paste all of `0026_crm_quick_add.sql`, Run. Expected: `quick_add` 1, `open_to_public` 0.
2. Release the website (merge the pull request); `node scripts/check-crm-outsider.mjs` → **All 106 outsider checks passed.**
3. Today: check "Your next actions" and the "Add client from off-site" button.

## Step F: tidy-ups

Database file: `supabase/migrations/0027_crm_meeting_add.sql`. No table or data changes; it only adds `crm_meeting_add`.

Checked against the screens first. **Already worked, not rebuilt:** recording who referred a lead (the Referral card on
the lead page); a Prospects tab on Clients; the old separate project money page already just opens the project.

Changed:
- **Menu groups:** Work (Today, Leads, Pipeline, Meetings, Clients, Projects, Alerts) / Money (Money, Referrals,
  Reports) / Marketing (Subscribers) / Website (Blog, Comments) / Settings (Automation).
- **Automation split:** Alerts (`/admin/automation`: Needs you, arrivals not saved, is everything running, waiting and
  recently sent emails) and Settings > Automation (`/admin/automation/settings`: switches, settings, what is sent, CSV).
- **Clients** opens on real clients; Prospects, Past, All and Archived are tabs.
- **Repeats removed:** "Ask for a review" is no longer repeated in the once-per-job checklist; the Review card has an
  "I have sent the request" button (same step underneath, so progress and the Next step still count it). Today no longer
  shows the leads-by-stage strip (Pipeline does). Reports no longer lists "Overdue now" (Today does).
- **Add a meeting by hand** on a lead, a client and a project: kind, call or chat, date and time (Lagos), length, link,
  note. A future meeting shows on Today the day before; a past one is saved as done. Saved twice = kept once.

Tested: 18 checks on a throwaway database built from 0009 to 0027, CRM form checks (4 new), and the server's own
release checks on a clean copy (full lint, type check, the 5 test files, production build).

## Step F: live steps (owner) — in this order

1. Supabase > SQL Editor: paste all of `0027_crm_meeting_add.sql`, Run. Expected: `meeting_add` 1, `open_to_public` 0.
2. Release the website (merge the pull request); `node scripts/check-crm-outsider.mjs` → **All 107 outsider checks passed.**
3. Check the menu, Alerts / Settings > Automation, Clients tabs, the Review card, and add a test meeting only if real.
