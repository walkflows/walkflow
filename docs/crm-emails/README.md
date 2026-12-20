# Branded HTML for two CRM emails (DRAFT, not switched on)

Covers the **enquiry confirmation** and the **proposal follow-up**. The review request, the enquiry follow-up and the notes to yourself stay plain text.

- `enquiry-confirmation.html` / `proposal-follow-up.html`: what the new emails look like (sample greeting `{FirstName}`; the CRM fills in the real first name when it sends, or "there").
- `*.txt`: the plain-text version of the same email. The wording is the same in both; the HTML is built from the text, so they cannot drift apart.
- `n8n-build-messages.js`: new code for the n8n node "Build Messages" (not applied).
- Database: `supabase/migrations/0042_crm_branded_emails.sql` and `0043_crm_unsubscribe.sql` (not run). Website: `src/app/unsubscribe/[token]/page.tsx`.

## Look
Black header with the logo and an orange line, white card, light grey page, orange button with black text, black footer with "Take the steps. Build the flow."

## Footer link: unsubscribe page
The footer's "Stop follow-up emails" opens `https://walkflow.tech/unsubscribe/<64 random characters>`, a private link for that one lead (no name or address in it). Opening it shows the question "Do you want to stop follow-up emails from WALKFLOW?" and changes nothing (so email scanners that open links cannot unsubscribe anyone). Pressing the orange "Confirm unsubscribe" button:
- records the opt-out on the person in the CRM (`crm_clients.email_opt_out_at`) and shows "You're unsubscribed. We won't send you any more follow-up emails.";
- cancels their waiting follow-ups and skips any later ones, on any of their leads (the enquiry confirmation still goes: it answers something they sent);
- adds one line to the lead's timeline. Pressing it twice is harmless; a wrong code does nothing and shows "This link isn't working".
The page has no login, no tracking, no header/footer links, and is kept out of search. It does not remove anyone from the Brevo tips list (separate list, separate consent).
Test mode note: the link in a test email is that lead's real link. Opening it opts that lead out, so only open it on a TEST lead.

## To switch on (in this order, each step safe on its own)
1. Run 0042, then 0043 (`0043_crm_unsubscribe.sql`), in the Supabase SQL Editor. 0042 expects `html_function 1, open_to_public 0`; 0043 expects `leads_without_code 0, opted_out_people 0, unsubscribe_function 1`. The website page must be released too (it ships with the next site release). Emails stay plain text until step 2, because n8n ignores the new "html" field.
2. In n8n, open "WALKFLOW CRM — Automation", open the node "Build Messages", replace its code with `n8n-build-messages.js`, save and publish.
3. Test: set Settings > Automation to test mode (it goes to the test address) and send an enquiry as TEST.
