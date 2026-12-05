# CRM step 8 (Switch-over from the Google Sheet to the dashboard)

Status: built and tested on the PC. The website part is safe to release before the switch. **The switch itself has not happened until every step below is done and tested.**

## What replaces what
| Before (Google Sheet workflow) | After |
|---|---|
| Website enquiry saved to the Sheet | Saved as a lead in the dashboard |
| Confirmation email and note to the owner | Planned by the database, sent by n8n from Gmail |
| Enquiry and proposal follow-ups | Same, with times set on the Automation screen |
| Reply detection stops follow-ups | Same; only sender, subject and time are looked at |
| Calendar bookings, moves and cancellations | Same; an unclear match is flagged and emailed to the owner |
| Email problems fixed in the Sheet | Automation screen > Needs you |
| Free website check (email only) | Still emailed, and also saved as a lead |
| Telegram status commands of the old error workflow | Gone. CRM Error Alert and the morning summary remain |

Leads in the old Sheet are not copied (owner's choice: start fresh). Their waiting follow-ups are dropped.

## New on the dashboard
- **Automation:** email switch, test mode, settings, problems, waiting and recent emails, arrivals that failed, "last ran" times, lead export (CSV).
- **Lead page > Automatic emails:** what is planned and sent, and a pause switch.
- **Today:** email problems appear as items; a warning shows if emails are on but n8n has been silent for 15 minutes.

## Sending rules
- Nothing is sent while the email switch is off. In test mode customer emails go only to the test address.
- Up to 10 emails a minute. An email more than 48 hours late is dropped. Switching on drops anything waiting more than an hour.
- Gmail refuses: retried after 5 and 10 minutes, then it waits for the owner.
- Unclear whether it went: never resent by itself.
- The proposal follow-up goes only to leads from the website, free check or booking page.

## Switching over
Do these in one sitting, in order.

1. **Supabase**, project "WALKFLOW WEBSITE", SQL Editor: run `supabase/migrations/0018_crm_automation.sql`. Expected: `24`, `27`, `2`, `false`, `true`.
2. **Dashboard > Automation:** fill in the booking page link, the booking calendar and the follow-up hours (copy them from the old Sheet's Settings tab), then Save.
3. **n8n:** import `NEW - WALKFLOW CRM Automation.json`. Check no box shows a missing credential (database boxes use "WALKFLOW CRM key"). In the workflow's Settings choose Error workflow = WALKFLOW CRM Error Alert. Save, do not publish yet.
4. **n8n:** unpublish "WALKFLOW BUSINESS — Enquiry, Booking & Follow-up Manager", "WALKFLOW BUSINESS — Error Alerts & Recovery" and "WALKFLOW CRM — Intake (test copy)".
5. **n8n:** publish "WALKFLOW CRM — Automation" straight away. (Between 4 and 5 the website form cannot save.)
6. **Dashboard > Automation:** switch Automatic emails on. Test mode stays on.
7. **Test**, using a second email address that is not the owner's usual one:
   - Send an enquiry on walkflow.tech. Within 2 minutes: a lead in the dashboard, a "[TEST]" confirmation and a "New enquiry" note.
   - From the second address, email hello@walkflow.tech. Within 6 minutes the lead says they emailed and the follow-up shows "Will not be sent".
   - Book a test call with the second address, then cancel it. Within 6 minutes each time, Meetings shows it.
8. All three passed: switch test mode off.

## Going back
Unpublish "WALKFLOW CRM — Automation", then publish the two old BUSINESS workflows again. Switch Automatic emails off on the dashboard. Nothing in the database needs undoing.

## Not included
Automated weekly file export (use Download leads on the Automation screen), copying old Sheet leads, automated WhatsApp, and the client view (after this step). The privacy page still describes the Google Sheet and is updated once the switch has passed.

## Tested
- Throwaway in-memory Postgres: 81 behaviour checks for the new database file; earlier CRM database tests with it loaded.
- The workflow's code boxes run against that database: 52 checks. Gmail, Calendar and n8n themselves are **not** exercised until step 7 above.
- Lint, type check, build, CRM form, security, self-host, enquiry, free check and blog tests; new screens in a browser at 1440, 768, 390 and 320 wide against a stand-in database.
