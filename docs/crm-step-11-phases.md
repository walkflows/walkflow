# CRM step 11: phases, one guided flow

Owner-approved plan (10 Dec 2026). Built and released one step at a time, each after the owner says so.

| Step | What | Status |
|---|---|---|
| A | Database: phases table, Phase 1 for every project, phase link on money and tasks | **Live** 10 Dec 2026 (PR #57; 0022 run: 2 projects, 2 with Phase 1, 0, 0, 0; outsider check 90/90) |
| B | Project page with phase cards, + Add phase, totals, money inside the project | Not started |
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
