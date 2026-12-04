# CRM step 7 (Referrals and reports)

Status: built and tested on the PC. **Not released and not run on the live database** until the owner says so.

## Referrals
| Screen | Use |
|---|---|
| Referrals (menu) | Referrers with level and available credit, every referral, record a referral, welcome discount |
| Lead page > Referral | Record who sent this lead |

Rules:
- Any client can refer a new business. A business can be recorded as referred only once, and never by itself.
- When the referred client's **deposit** is recorded as paid, the referrer gets **15%** of the referred client's first project price as credit. It is a note of discount, never cash.
- If that first project has no price yet, the credit appears when the price is typed in.
- If the deposit is marked unpaid again, unused credit is taken back. Used credit stays and a note is added to the timeline.
- Levels: Member (1 successful referral), Partner (3: priority booking), Ambassador (5 or more: priority booking and a free care-plan month). Priority booking and the free month are for you to give; the CRM only shows who has earned them.
- Welcome discount for the referred client: **0 (undecided)** until you set it. It is shown on the referred lead; you add it to the invoice yourself.

## Reports
Reports (menu): leads by source with won, lost, open and win rate; money received, fees, costs and what is left, per currency; received by month for 12 months; referrals; and everything overdue now. Periods: this month, last 90 days, this year, all time.

## Not included
The public "WALKFLOW Circle" page and referral form on the website (a separate task), automatic referral invitations, and file export (step 8).

## To switch it on
1. Release the website.
2. Supabase, project "WALKFLOW WEBSITE", SQL Editor: run `supabase/migrations/0017_crm_referrals_reports.sql`. Expected: **16** and **0**.
3. On the PC: `node scripts/check-crm-outsider.mjs`. Expected: all 72 outsider checks pass.

## Tested
Throwaway in-memory Postgres: referral and report behaviour (access, deposit paid and unpaid, used credit, cancel and restore, missing price, levels, deleted leads, report totals), plus the earlier money and delete tests with the new file loaded for referrals.
