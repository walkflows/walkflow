# Brevo emails for the free-check tips list (DRAFTS, not switched on)

Two emails for people who ticked "Also send me website and marketing tips" on the free-check pop-up and confirmed by email
(Brevo list 5). Nobody else is on that list, so nobody else gets them.

Files: `welcome.html`, `follow-up.html` (inline-styled, 600px wide, works on a phone; colours #0A0A0A, #FF991C, #FFFFFF, #F5F5F5, text #141414).
Brevo fills in `{{ contact.FIRSTNAME | default: "there" }}` and `{{ unsubscribe }}` when it sends.

## 1. Welcome email (sent straight after they confirm)
Subject: Welcome to WALKFLOW tips
Preview line: Practical website and follow-up ideas, a few at a time.

## 2. Follow-up email (3 days after the welcome)
Subject: What happens after someone contacts you?
Preview line: Three questions about what happens after an enquiry.
Button: "Book a discovery call" -> the Google booking page already used on the site.

(Full wording is in the two HTML files.)

## Setting up in Brevo (manual, in the Brevo screens)
1. Campaigns / Templates: create two templates, paste each HTML file, sender WALKFLOW <hello@walkflow.tech>, reply-to hello@walkflow.tech.
2. Automations: new workflow, trigger "Contact added to a list" = list 5. Step 1 send the welcome template, wait 3 days, step 2 send the follow-up template. Leave it paused until approved.
3. Test: use "Send a test" to a TEST address only. Do not start the automation until approved.

## Things to know
- The pop-up stores whatever was typed in the name box as FIRSTNAME (for example "Sam Tester"), so the greeting can read "Hi Sam Tester,".
  Fix, if wanted: send only the first word of the name to Brevo (a one-line change in `src/lib/free-check-server.ts`).
- Brevo adds the legal footer with the sender's postal address from the account settings. Check that address is filled in there.
- No prices, no results claimed, no testimonials.
