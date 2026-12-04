# CRM step 4: projects and meetings

Status: **built and tested, 4 December 2026. Database file run by the owner on Supabase (53 outsider checks passed); owner tried it on localhost.**

## Screens
- **Projects** (`/admin/projects`): in progress, completed, cancelled, archived; each with its next step and next deadline.
- **New project**: from a lead (the lead moves to Won and "Client accepts" is ticked; one lead makes one project) or from a client profile.
- **Project page**: journey checklist (steps 2 to 16 of the plan), tasks and deadlines, status, price, dates, handover and care period, Drive links, meetings, private notes, timeline.
- **Meetings** (`/admin/meetings`): upcoming, and past or cancelled; mark a call as held.
- The client profile also shows projects and meetings.

## Rules
- A meeting step marked "chat update" needs a short note before it can be ticked.
- Ticking Handover sets the handover date if empty; the care period (1 week, 2 weeks, 1 month) counts from it.
- A task deadline means 17:00 Lagos time.
- No reminders or messages yet (step 5).

## Database
Run `supabase/migrations/0012_crm_projects.sql` after 0010. Expected result: 16 functions, 0 open to the public key. Adds functions only.

## Tested
- Temporary database: 33 behaviour and access checks passed.
- Form checks, type check and lint passed; production build of a throwaway copy passed.
- Browser walkthrough with a stand-in sign-in and temporary database: project flow passed; no sideways scrolling at 320, 390, 768 and 1440.

Checked on the real project by the owner on localhost.
