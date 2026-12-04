# CRM step 5: reminders

Status: **built and tested on this PC, 4 December 2026. Database file not yet run on Supabase, workflow not yet imported. Not committed or released.**

## What it does
- **Today** (`/admin/today`): overdue items, calls today and tomorrow, items due today, new leads and what is coming up. Each can be marked Done or snoozed (tomorrow, 3 days). It also switches Telegram messages on and off, and warns about automatic arrivals that failed in the last 7 days.
- **Reminders worked out from the records:** new leads; follow-ups due; calls; tasks, steps and project deadlines from 3 days before; care period ending from 3 days before; proposal unanswered after 3 days; ask for a review 3 days after handover.
- **Telegram:** an alert for each lead that arrives by itself (website form, free check, booking) and one summary a day from 08:00 Lagos. Off until switched on. No email or customer message is sent.
- Money reminders come with step 6.

## Database and n8n
- `supabase/migrations/0013_crm_reminders.sql` (after 0011 and 0012). Expected: 5 functions, 1 open to the public key (`crm_alerts`, which needs the n8n secret).
- n8n workflow "WALKFLOW CRM — Reminders", kept outside this repository in the n8n backup folder. It needs the "WALKFLOW CRM key" credential and the "WALKFLOW Telegram Bot" credential.
- n8n workflow "WALKFLOW CRM — Error Alert" (same folder): choose it as the error workflow of each CRM workflow. Sends the same problem at most once an hour.
- A message counts as sent only after n8n reports it, so a failed send is retried. If n8n sends it but cannot report it, it can arrive twice.

## Tested
- Temporary database: 30 behaviour and access checks passed. Workflow code logic passed.
- Type check, lint and a production build of a throwaway copy passed.
- Browser walkthrough with a stand-in sign-in: 10 checks passed, including no sideways scrolling at 320, 390, 768 and 1440.

Not yet tested against the real Supabase project, real n8n or real Telegram.
