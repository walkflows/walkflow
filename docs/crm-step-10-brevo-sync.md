# CRM step 10 (Brevo sync)

Status: built and tested on the PC. **Not released and not run on the live database** until the owner says so.
Design and reasons: `crm-step-10-brevo-sync-design.md`.

Direction: Brevo -> n8n -> CRM. The CRM never sends anything to Brevo and never emails anyone because of this.

## What you get
| Where | What |
|---|---|
| Subscribers (menu) | Everyone on your Brevo list: subscribed, unsubscribed, blocked; filters; search; "Open lead" when the email is also a lead; download as spreadsheet |
| Lead page > "Email tips list" | Confirmed (since a date) / Asked, but not confirmed yet / Unsubscribed / Blocked |
| Automation > "Brevo list sync last finished" | Red when more than a day old |
| Today | "Email list sync has stopped" if a working sync has not finished for 24 hours (never shown before the first successful sync) |
| Timeline of a client | A line when their email-list status changes |

Rules: a person who unsubscribes (or leaves the list) has the lead's "Marketing consent" switched off. Someone on the list who is not a lead is stored only here; no client or lead is created for them.

## To switch it on (one step at a time)
1. Release the website.
2. Supabase > **SQL Editor**: run `supabase/migrations/0020_crm_brevo_sync.sql`. Expected: **1, 8, 1**. Then run `0021_crm_brevo_timeline.sql` (puts the "Email tips" lines on the lead page too). Expected: **0, 0**.
3. On the PC: `node scripts/check-crm-outsider.mjs`. Expected: all 88 outsider checks pass.
4. Brevo: Contacts > Lists > note the **ID** of your list. Profile > **SMTP & API > API keys** > create a key named "n8n CRM sync".
5. n8n: Credentials > new **Header Auth**, name `Brevo API`, header name `api-key`, value = the new key.
6. n8n: import `NEW - WALKFLOW CRM Brevo Sync.json` (in the n8n backup folder). Follow the note inside the workflow: list ID in **Start**, then choose the credentials.
7. Click **Run Now**. Open Subscribers. Then publish the workflow.

## Tested
- Throwaway database: 56 checks (door secret, safe repeats, matching leads, unsubscribe, cursor, warning, access, running the file twice).
- The workflow's own code against a fake Brevo of 1,200 contacts in 3 pages plus a real database: 17 checks (paging, shaping, cursor only moves after success).
- NOT tested: the real n8n and the real Brevo (the workflow has never run there).
