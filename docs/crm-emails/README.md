# Branded HTML for two CRM emails (DRAFT, not switched on)

Covers the **enquiry confirmation** and the **proposal follow-up**. The review request, the enquiry follow-up and the notes to yourself stay plain text.

- `enquiry-confirmation.html` / `proposal-follow-up.html`: what the new emails look like (sample greeting `{FirstName}`; the CRM fills in the real first name when it sends, or "there").
- `*.txt`: the plain-text version of the same email. The wording is the same in both; the HTML is built from the text, so they cannot drift apart.
- `n8n-build-messages.js`: new code for the n8n node "Build Messages" (not applied).
- Database: `supabase/migrations/0042_crm_branded_emails.sql` (not run).

## Look
Black header with the logo and an orange line, white card, light grey page, orange button with black text, black footer with "Take the steps. Build the flow."

## Footer link
The footer's "Stop follow-up emails" is a mail link to hello@walkflow.tech. When the client sends it, the CRM's reply detection stops that lead's follow-ups, as it does for any reply from them. It is not a one-click Brevo unsubscribe.

## To switch on (in this order, each step safe on its own)
1. Run 0042 in the Supabase SQL Editor. Expect `html_function 1, open_to_public 0`. Emails stay plain text until step 2, because n8n ignores the new "html" field.
2. In n8n, open "WALKFLOW CRM — Automation", open the node "Build Messages", replace its code with `n8n-build-messages.js`, save and publish.
3. Test: set Settings > Automation to test mode (it goes to the test address) and send an enquiry as TEST.
