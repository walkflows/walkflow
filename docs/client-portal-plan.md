# Client portal — plan (APPROVED 11 Dec 2026; P1 built 12 Dec 2026, not yet live)

Written and approved 11 Dec 2026. Build order: care plans (step G) first, then this portal (P1–P7), then search (step H). Mockup with fake data: https://claude.ai/artifact/BvCP7nESz78YF2Y1Nc84tc (desktop + mobile, press Play).

## Address and sign-in
- **portal.walkflow.tech** (recommended, matches admin.walkflow.tech). Same Next.js app and server; the proxy sends that host to `/portal/*` only.
- Sign-in by **email magic link** (Supabase `signInWithOtp`, `shouldCreateUser: false`). Only people Joshua invited can get a link. Same "same answer for every address" + rate limits as the admin login.
- Portal and admin cookies are kept apart (host-only cookies), so a client session never reaches the admin, and the admin's owner check stays as it is.
- Portal pages: `noindex`, no analytics, not in the sitemap.

## What the client sees
Home ("What's next" + project, money, next call, latest updates) · Project (phases, progress bars, shared steps, approve a phase) · Invoices (paid/due, PDF) · Files (shared links + handover docs) · Calls (next call, booking link, past calls) · Care & referrals (care plan, review request, referral link and credit).

## Never shown
Internal notes, project costs, margins, payment fees and method details, lead source, pipeline stage, reminders, alerts, automation, emails log, other clients. The portal never reads those tables at all.

## Client journey
1. Joshua converts the lead to a client (button), then clicks **Invite to portal** on the contact.
2. Client gets an email "Your WALKFLOW project portal", opens portal.walkflow.tech, enters the email, clicks the sign-in link.
3. Home shows one clear "What's next" (e.g. "Approve Phase 1").
4. Client reads the shared proposal and clicks **Approve phase** then **Yes, I approve**. Recorded with name + time + the price/scope they saw. Joshua gets a Telegram alert and a Today item; he shares the deposit invoice.
5. Client pays by transfer; Joshua marks it paid; portal shows Paid.
6. During the build Joshua ticks shared steps, posts short updates and shares files. Progress bars move.
7. Calls: next call with Join link; booking link for more (booked only when the calendar invite arrives).
8. Review phase: preview link; feedback by email or call (no chat in v1).
9. Handover: handover docs shared, final invoice; free support period starts.
10. A few days after handover the **Leave a review** card appears (uses the existing `ask_review` step).
11. Care plan card shows the plan, renewal and next payment (needs step G).
12. Referral card: personal link, credit available, referred/pending counts.
13. After the project the portal stays readable; Joshua can switch access off any time.

## Database and security
Rule: **clients never read `crm_` tables directly.** Tables stay owner-only. The portal calls a small set of `security definer` functions that look up "which client is this login" and return only allowed columns for that client.

New migration (0030 or later, number decided at build time):
- `crm_portal_access` — contact_id, client_id, email, invited_at, last_seen_at, active. One row per invited person.
- `crm_portal_approvals` — phase_id, document_id, contact_id, approved_at, snapshot (price, deposit %, scope as shown). Never edited, never deleted.
- `crm_portal_events` — sign-in, approval, invoice opened (for "last seen" on the client page). No IP, no form text.
- `shared` (default **false**) added where missing: `crm_documents` (proposals/invoices), `crm_project_phases`, `crm_projects`. Already there: steps, meetings, files, activities.
- Referral: `crm_clients.referral_code` (unique) + the contact form records `?ref=` into the lead (needed for the link to earn credit).
- Functions (all check the caller's access row, active, client match): `portal_me`, `portal_home`, `portal_project`, `portal_invoices`, `portal_files`, `portal_meetings`, `portal_care`, `portal_referrals`, `portal_approve_phase`, `portal_touch`.
- Invoice PDFs served through a portal route that checks ownership first, then a short-lived link.

Admin side ("I choose per item what's shared"):
- A **Share with client** switch on each phase, step, file, meeting, update and document; default off.
- **Post update to client** box on the project page.
- **Preview as client** button: shows exactly what that client sees.
- Client page: portal access card (Invite / Resend / Switch off / Last seen).

Checks before release:
- New "client outsider" check: signed in as a test client, every `crm_` and blog-admin table returns 0 rows / is refused; portal functions return only that client's shared data; a second test client sees nothing of the first.
- The existing outsider check (107) still passes.
- Database tests (PGlite) for each function, including "not shared = not visible" and "other client = refused".

Owner set-up steps (when built): DNS record for portal.walkflow.tech, certificate on the server, add the portal address to Supabase Auth redirect URLs, edit the sign-in email wording.

## Build steps (each approved and released on its own)
- **P1** Database: access table, approvals, events, `shared` columns, portal functions + client-outsider check. No screens.
- **P2** Admin: share switches, Invite to portal, Preview as client, Post update.
- **P3** Portal sign-in + Home + Project (read only) on portal.walkflow.tech.
- **P4** Approve a phase (+ Telegram alert, Today item).
- **P5** Invoices + Files + Calls.
- **P6** Care, review and referral cards (care needs step G; referral link needs the referral code).
- **P7** Live test with a test client email, then invite the first real client.

## Owner decisions (11 Dec 2026)
1. Address: **portal.walkflow.tech**.
2. Client feedback: **by email or call first**; comments inside the portal later.
3. Order: **care plans (G) → client portal → search (H)**.

## P1 status (12 Dec 2026)
Built and tested on the PC: `supabase/migrations/0029_crm_portal_foundations.sql`. **Not released: 0029 not run live.**
- New: `crm_portal_access`, `crm_portal_approvals` (frozen, no foreign keys), `crm_portal_events`; `shared` (default off) on projects, phases and documents.
- Client-callable: `portal_me`, `portal_home`, `portal_project`, `portal_invoices`, `portal_files`, `portal_meetings`, `portal_touch`, `portal_approve_phase`. Owner: `crm_portal_access_set` (invite/off), `crm_portal_access_list`.
- Internal `crm_portal_*_work(client)` functions hold the "what may a client see" rules, so P2's "Preview as client" shows exactly the same data.
- Left for later: care/referral functions and the referral code (P6); phase status change, Telegram alert and Today item on approval (P4); invoice-opened event (P5).
- Tests: 56 checks in a throwaway database (two clients cannot see each other; unshared = invisible; approvals cannot be edited or deleted; strangers, the owner login and anon are refused) plus the old care-plan tests re-run with 0029. `scripts/check-crm-outsider.mjs` now also checks the 3 new tables and 10 new functions.

## P2 status (12 Dec 2026)
Built and tested on the PC, **not released; 0030 not run live.** `supabase/migrations/0030_crm_portal_sharing.sql` adds 4 owner-only functions (`crm_portal_items`, `crm_portal_share`, `crm_portal_post_update`, `crm_portal_preview`). Screens: project page "Client portal" card (a Shared/Private switch per phase, document, step, file, meeting and timeline entry, plus "Post an update"); client page "Client portal" card (give access / switch off per contact); `/admin/clients/[id]/preview` ("Preview as client", read only, built by the same functions the client's login uses). "Give portal access" only records access: the sign-in email and the auth user are created in P3.

## P3 status (12 Dec 2026)
Built on branch `crm-portal-p3`, **not released.** No new database file: P3 uses only the P1 functions (`portal_me`, `portal_home`, `portal_project`, `portal_touch`).
- Screens (read only): `/portal/login` (email sign-in link), `/portal` (Home: what's next, latest updates, projects), `/portal/projects/[id]` (phases with scope, price and deposit, proposal lines, approval stamp, progress from shared steps), sign out. Approve, invoices, files and calls are P4 and P5, so Home says approving online is coming soon.
- Sign-in: Supabase email link, sign-ups OFF (`shouldCreateUser: false`). The server never holds the Supabase master key, so **Joshua adds each client's email under Supabase → Authentication → Users → Add user** after clicking "Give portal access". Every well-formed address gets the same on-screen answer. Even a real login is refused unless `portal_me` finds ACTIVE access for that email.
- The login cookie has no Domain, so portal.walkflow.tech and admin.walkflow.tech never share a login. The dashboard still requires the one admin email.
- `src/proxy.ts` now also guards `/portal/*`; the public header, footer, chat and analytics are hidden there; headers: no-store, noindex.
- Server: `deploy/vps/apply-portal-subdomain.sh` (same safety steps as the admin one) and the portal block in `Caddyfile.production.proposed`. Optional setting `PORTAL_SITE_URL` (defaults to https://portal.walkflow.tech in production).
- Owner set-up when released: (1) DNS: add an A record `portal` → the same server address as `walkflow.tech`; (2) run `apply-portal-subdomain.sh` on the VPS; (3) Supabase → Authentication → URL Configuration: add `https://portal.walkflow.tech/portal/auth/callback` to Redirect URLs; (4) add each client under Authentication → Users.

## P4 status (13 Dec 2026)
Built and tested on the PC, **not released; 0031 not run live.** `supabase/migrations/0031_crm_portal_approve.sql` (functions only, no table or data change).
- Client: on a phase that is shared, in "Waiting for your approval" with a sent, shared proposal, the project page shows **Approve this phase**. Step 1 opens a summary (phase, price, deposit); step 2 needs the full name typed, a tick-box, then **Yes, I approve**. Home "What's next" has a **Review and approve** button. There is also an **I have a question first** link (email to the confirmed contact address). Success is shown only after the database confirms; a second click or a retry adds nothing.
- Database, in one step: records the frozen approval (name, time, what the client saw); marks that proposal **accepted** (the existing rules then tick "Client accepts" and move the phase to **Approved**); adds a private timeline note; queues a Telegram alert `alert_approval` (client, phase, project, who approved; no money, no email); refuses an expired proposal, an unshared or other client's phase, and a phase that is not waiting.
- Telegram: `crm_alerts` (the n8n door) now also hands out `alert_approval` messages. **No change to the n8n flow is needed**: it already sends whatever text it is given and calls 'sent'. Messages are held for 2 days and only handed out while Telegram messages are switched on (Today screen).
- Today screen: "Client approved: <client>, phase N · Share the deposit invoice" until a deposit invoice is sent or the deposit is paid (only when the phase has a deposit).
- Heads-up: a project created from a won lead starts with "Client accepts" already ticked, so its Phase 1 skips the "waiting for approval" state. Online approval applies to phases created later (Phase 2+) or any phase where that step is not ticked.
- Tests: `run31` 48 checks in a throwaway database (refusals, tidy name, approved status, accepted proposal, one alert, no repeat on a second click, two clients cannot touch each other, Today item appears and clears, n8n door needs the key and sends each alert once); older suites re-run with 0031. `scripts/check-crm-outsider.mjs` now also checks `crm_due_portal_base` (expect 136 after release).
- **Phase 1 choice (added to 0031, 13 Dec 2026):** the "New project" form and "Add client from off-site" now ask **Phase 1 approval**: *Already agreed* (ticks "Client accepts", as before for a project made from a lead) or *The client approves online* (leaves it unticked; the phase waits until the proposal is sent and the client approves in the portal). Default: Already agreed when made from a lead or off-site; Online when made from a client profile. `crm_project_add` and `crm_quick_add` take an optional `approval` value (nothing given = old behaviour). The lead still moves to Won either way. Tests: run31 now 60 checks.

## P5 status (13 Dec 2026)
Built and tested on the PC, **not released; 0032 not run live.** `supabase/migrations/0032_crm_portal_invoices.sql` (functions only): `portal_invoice(id)` (one invoice with lines, paid so far and balance, only the client's own SHARED sent or paid invoice, never the payment method or fees; records an "invoice opened" event at most once an hour), `crm_portal_invoice_work` (internal), and `crm_portal_access_list` now also returns when each person last opened an invoice (owner only).
- Portal menu: **Home | Invoices | Files | Calls** (header, keyboard friendly, current page marked).
- **/portal/invoices**: a summary ("2 invoices are waiting for payment (USD 500) / You are all paid up"), unpaid first, each with Paid / Waiting for payment / Overdue. **/portal/invoices/[id]**: the invoice with its lines, total, paid so far, still to pay, terms, "How to pay" (payment details come by email; link to ask for them again) and **Print or save as PDF** (browser print; no PDF files are stored, as none were ever made by the CRM).
- **/portal/files**: shared links as cards ("Opens drive.google.com"), https only, new tab.
- **/portal/calls**: coming up (Join button + Add to Google Calendar), past calls, and "Need another call?". Optional setting `PORTAL_BOOKING_URL` (https): when set the button opens that booking page, otherwise it emails. Wording says a time is only confirmed when a calendar invite arrives.
- Home tiles now link to approvals, calls and invoices. Client page "Client portal" card shows "opened an invoice <date>".
- Tests: run32 25 checks (own shared invoice only; draft, unshared, other client's, signed-out and the owner's login refused; no method or fee in the answer; one event per hour; owner preview records nothing; files and calls rules); run28-31 re-run with 0032. `check-crm-outsider.mjs` now also checks `portal_invoice` and `crm_portal_invoice_work` (expect 138 after release).

## P6 status (13 Dec 2026)
Built and tested on the PC, **not released; 0033 not run live.** `supabase/migrations/0033_crm_portal_care_referrals.sql` (functions only): `portal_care`, `portal_review`, `portal_referrals`, `portal_booking` (+ internal `crm_portal_care_work`, `crm_portal_review_work`, `crm_portal_referrals_work`) and `crm_portal_preview` now also carries care, review and referrals ("Preview as client" shows the same cards).
- Portal menu gains **Care & referrals** (`/portal/care`).
- **Care plan:** the client's active or paused plans (what is covered, price and billing, start, renewal or end, next payment; paused says no payment is due). Never your notes. No share switch (a plan only exists once agreed); an ended plan is hidden. No plan: an "Ask about a care plan" button.
- **Review:** appears once "Ask for a review" has been ticked on a SHARED project and the review is not declined: "How did we do?" with **Leave a review**, which opens an email to Joshua with the subject and opening lines filled in (owner decision 13 Dec: no Google Business Profile, as the business is online-only), then a thank-you once received. Home also gets a one-line nudge. **Later, separate step (owner, 13 Dec):** a review form on walkflow.tech that saves reviews to the CRM for approval, then shows approved ones on the website. Also later, after P7: a personal tracked referral link.
- **Referrals:** how many businesses became clients (and how many are on the way), level (Member 1, Partner 3, Ambassador 5) with a progress bar, credit balance, the rules from your settings (credit % of the referred client's first project price, never cash; the welcome discount only if set above 0), and a ready-made message to copy or open in email asking the person to mention the client's name. Never the names of the people they referred.
- **Calls:** "Choose a time" now uses the **booking page link already in your CRM automation settings** (`portal_booking`, https only), so `PORTAL_BOOKING_URL` was removed.
- NOT built (needs an owner decision): a personal tracked referral link. It would need a referral code column, the public contact form capturing `?ref=`, and a change to the live enquiry flow and the n8n workflow.
- Tests: run33 30 checks (own records only; notes and referred names never shown; unshared project hidden; declined review hidden; balance = earned minus used; booking link https only; strangers, the owner login and other clients refused; preview equals the client's own); run28-32 re-run with 0033. `check-crm-outsider.mjs` now also checks the 7 new functions (expect 145 after release).

## Offer flow ("Prepare offer"), built 13 Dec 2026, not yet released
- Each phase now starts with a guide: status strip (Draft, Offer sent, Approved, Deposit paid, In progress, Delivered, Paid), a "What happens next" box, and one button at a time.
- Steps: 1 scope/price/deposit, 2 proposal made, 3 preview, 4 Send (shares project, phase and proposal together; "Also email the client" is ticked by default). Then: Create contract, Deposit invoice, Start work, Mark delivered, Final invoice (price minus deposit). Old buttons are under "Advanced".
- Database: `supabase/migrations/0034_crm_offer_flow.sql` (6 owner-only functions, no table changes). Email: `src/lib/crm/offer-email.ts` (Brevo, same BREVO_API_KEY and BREVO_SENDER_EMAIL as the pop-up; link and project name only).
- Honest limits: the portal has no contract page (the contract is recorded as sent and opened for you to print or send); the preview in step 3 is a simple stand-in because a draft is invisible to the client by design.
- Tests: throwaway-database run (56 checks), `scripts/test-offer-email.mjs`, `scripts/test-offer-state.mjs`.

## Orders and milestones, step 1 (14 Dec 2026, built, not yet released)
- Approved plan (mockup https://claude.ai/artifact/MkGSWHbggoXd41TyzVpTVd): phase = order, payment = milestone; Accept in the portal is the agreement (with an "I agree to the terms" tick, step 2); files "for client" ticked by default (step 4); menu 14 to 8 (steps 5 and 6).
- Step 1: `0035_crm_orders_milestones.sql` (4 optional columns on payments, 3 owner-only functions), `src/lib/crm/order.ts`, `src/components/admin/crm/order.tsx`, project page relabelled and old sections moved under "Advanced". Replaces the 0034 screen (0034 functions stay; `crm_offer_send` is still used to send).
- Tests: `node run35` throwaway database (40 checks), `scripts/test-order-state.mjs` (21), render check of every card state.
