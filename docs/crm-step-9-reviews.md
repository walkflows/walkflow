# CRM step 9 (Review requests)

Status: built and tested on the PC (database file on a throwaway in-memory Postgres: 33 behaviour and access checks; form rules: 10 checks).
**Not released and not run on the live database** until the owner says so.

The CRM sends **nothing** to a client. You send the request yourself; the CRM remembers it and reminds you once.

## What already existed (steps 4 and 5)
The project checklist has "Ask for a review", and Today shows "Ask for a review" 3 days after the handover date until that step is ticked.

## What is new
| Where | What |
|---|---|
| Project page > **Review** card | Shows the state in words, lets you record the result, and holds draft wording to copy |
| Ticking "Ask for a review" | Records the day you asked (the first time only) |
| Recording a result | "Review received" (optional date, optional https link to it), "Declined or not given", or back to "Waiting". It also ticks "Ask for a review" if you had not, so that reminder stops |
| Today and the Telegram summary | **One** new reminder, "Review not answered: <project>", 7 days after you asked, until a result is recorded. Done and Snooze work as for other items |
| Project timeline | A line when a result is recorded or reopened |

## Rules
- Archived and cancelled projects give no reminder.
- A link is kept only with a received review, and only if it starts with https://.
- The draft wording is a starting point written for you to edit. It is not approved copy. Fill in the square brackets.
- The review does **not** appear on the public website. Showing a review there is a separate decision that needs the client's permission and your own wording check.

## To switch it on
1. Release the website.
2. Supabase, project "WALKFLOW WEBSITE", SQL Editor: run `supabase/migrations/0019_crm_reviews.sql`. Expected: **4**, **4** and **0**.
3. On the PC: `node scripts/check-crm-outsider.mjs`. Expected: all 82 outsider checks pass (the new one is `crm_review_set`).
