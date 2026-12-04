# CRM step 6 (Money records)

Status: built and tested on the PC. **Not released and not run on the live database** until the owner says so.

The CRM does **not** collect, hold or move money, and sends nothing to a client. Clients pay as they do today; you record it.

## What you get
| Screen | Use |
|---|---|
| Money (menu) | Due, overdue and received per currency; lists of due payments, received payments and documents |
| Project > Money | Deposit and final payment from the price, extra payments, proposals, contracts, invoices, your costs, what is left over |
| Client > Money | The same per client, plus referral credit |
| Document | Draft with lines and your own text, "Mark as sent", accept / decline / signed / void, new version |
| View and save as PDF | A clean page; use the browser's "Save as PDF" and send it yourself |

## Rules
- Deposit 50%, the rest on the project deadline. Invoices are due in 7 days.
- A sent document is locked. A change is a new version; the old one becomes void.
- Sending an invoice adds its amount to money due. If the project already lists that deposit or final payment, it is used, not added twice.
- An invoice turns "Paid" when the payments recorded against it cover the total.
- Payments appear on Today 3 days before they are due, and come back every 3 days while overdue. The Telegram summary names the client but **no amount**.
- Referral credit is only a note of discount earned and used.
- A project or client with money records cannot be deleted. Archive it.
- Currencies are never converted or added together.

## Not included
- Taking payments, bank connections, emailing documents, stored PDF files (save the PDF yourself and add its Drive link to the project), tax calculations, and any legal wording.

## To switch it on
1. Release the website.
2. Supabase, project "WALKFLOW WEBSITE", SQL Editor: run `supabase/migrations/0016_crm_money.sql`. Expected: **30** and **0**.
3. On the PC: `node scripts/check-crm-outsider.mjs`. Expected: all 67 outsider checks pass.

## Tested
Throwaway in-memory Postgres: 59 behaviour checks (access, payment plan, document locking and versions, invoice paid status, costs, credit, reminders, no amount in Telegram, delete protection).
