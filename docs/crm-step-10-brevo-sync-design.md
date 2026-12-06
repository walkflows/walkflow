# CRM step 10 (Brevo sync): DESIGN ONLY, nothing built yet

## Problem
A free-check visitor who ticks "send me tips" becomes a CRM lead with `marketing_consent = true`, but Brevo uses double opt-in:
they are only on the list once they confirm from their inbox. The CRM cannot tell "asked" from "confirmed" or "unsubscribed later".
Anyone already on the Brevo list who is not a lead is invisible to the dashboard.

## Chosen approach: n8n checks Brevo every 15 minutes (polling), CRM only receives
Brevo's API lists a list's contacts with `modifiedSince`, `limit` up to 500 and `offset`, and each contact carries `emailBlacklisted` and
`listUnsubscribed` (developers.brevo.com/reference/get-contacts-from-list). Webhooks exist (`listAddition`, `unsubscribed`, `contactUpdated`,
`contactDeleted`) but their names differ between Brevo's pages and they would need a public inbound address. Polling needs neither.
Nothing is ever sent from the CRM to Brevo.

## Database (0020, to be written)
- `crm_subscribers`: email (unique, lower case), name, status (subscribed / unsubscribed / blocked), joined_on, ended_on, brevo_modified_at, contact_id (set when the email matches a CRM contact). Owner-only access like the other crm_ tables.
- Door `crm_brevo(action, p)` opened by the same n8n secret: `cursor` returns the last sync time; `push` takes up to 500 contacts, upserts them (safe to repeat), then moves the cursor. The cursor moves only after a successful push.
- When an email matches a lead's contact: confirmed -> consent date set from Brevo; unsubscribed or blocked -> `marketing_consent = false`. A timeline line is added on the client.
- `crm_settings` remembers "last ran"; Today warns if the sync has been silent for 24 hours (same idea as the email warning).

## Dashboard
- Lead page: "Email tips: asked, not confirmed yet / confirmed on <date> / unsubscribed".
- New **Subscribers** screen: counts, list, "is a lead" link, CSV export.
- Automation screen: "Brevo sync last ran".

## Setup you do
Brevo: note the list ID; create a separate API key "n8n CRM sync" (SMTP & API > API keys). No webhook needed.
n8n: credential "Brevo API" (Header Auth, header `api-key`); import the workflow I write; set the list ID; publish.

## Testing
Throwaway database for the SQL (as for steps 1-9). Live: subscribe a second TEST address through the pop-up with the tips box ticked,
confirm from the inbox, see it within 15 minutes; unsubscribe and see it change.

## Decisions for the owner
1. Show list members who are not leads on a Subscribers screen (recommended), or only update existing leads.
2. Is the Brevo list used for anything other than the pop-up (imports, other forms)?
