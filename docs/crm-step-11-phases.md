# CRM step 11: phases, one guided flow

Owner-approved plan (10 Dec 2026). Built and released one step at a time, each after the owner says so.

| Step | What | Status |
|---|---|---|
| A | Database: phases table, Phase 1 for every project, phase link on money and tasks | **Live** 10 Dec 2026 (PR #57; 0022 run: 2 projects, 2 with Phase 1, 0, 0, 0; outsider check 90/90) |
| B | Project page with phase cards, + Add phase, totals, money inside the project | Built and tested on the PC. **Not released, 0023 not run live.** |
| C | Merge tool (preview, then one all-or-nothing merge; old project hidden, not deleted) | Not started |
| D | Next step button + progress bar; "Convert to client" becomes a button (no longer automatic on Won) | Not started |
| E | Add client from off-site (lead + client + project + Phase 1 in one form); Today "Your next actions" | Not started |
| F | Tidy-ups: menu groups, prospects tab, referral from lead, add meeting by hand, remove duplicates | Not started |
| Later | Care plan record, search | Approved, after F |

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
