# Admin dashboard and blog (Phase 1)

Private dashboard at `admin.walkflow.tech/admin` (`localhost:3000/admin` on your PC; only the owner) and a public blog at `/blog`. Built December 2026. Leads, Pipeline and Clients are built (CRM step 2, see `crm-step-2-leads-clients.md`). Projects and Referrals show as "Coming soon"; the client view is not built.

## How it works
- **Login:** Supabase Auth email link ("magic link"). Sign-ups are off in Supabase. Only the address in `ADMIN_EMAIL` is sent a link; any other address gets the same on-screen answer and no email. Limits: 5 tries per visitor and 5 emails in total per 10 minutes.
- **Two locks on every admin action:** the website checks the signed-in email against `ADMIN_EMAIL` on the server (pages, actions and the upload route each check again), and the database only accepts writes and draft reads from that same email (Row Level Security, `is_blog_admin()`; the email is stored in a one-row table that the website's keys cannot read, not in the repository).
- The website reads and writes with the public (anon) key, as the signed-in admin. The one exception is optional: `SUPABASE_SERVICE_ROLE_KEY`, used only to create a client portal sign-in account (`src/lib/supabase/portal-user.ts`).
- **Public blog:** `/blog` and `/blog/[slug]` are cached pages. Publish, edit, unpublish or delete in the dashboard refreshes them at once (no redeploy). Safety net: they also refresh every 5 minutes.
- **Post HTML is cleaned twice** (on save and again before display) with an allow-list: headings, paragraphs, lists, bold/italic, quotes, links (http, https, mailto, same-site) and images hosted only in this project's `blog-images` bucket. Scripts, event handlers, iframes and other images are removed.
- **Images:** uploaded through the website (admin only), checked by real file type (JPEG, PNG, WebP) and size (5 MB), shrunk in the browser to 1600 px wide first.
- `/admin` pages send `noindex` and `no-store`; `robots.txt` disallows `/admin` and `/api/`; the dashboard is not in the sitemap. The public header, footer, chat, pop-up and analytics do not load on `/admin`.

## Files
| What | Where |
|---|---|
| Database setup (run by hand once) | `supabase/migrations/0005_blog_admin.sql` |
| Admin pages | `src/app/admin/` (login, `(dashboard)/blog/...`) |
| Sidebar list (add Phase 2 sections here) | `src/content/admin-nav.ts` |
| Public blog pages | `src/app/blog/` |
| Fixed blog wording (DRAFT, needs sign-off) | `src/content/blog.ts` |
| Session refresh + admin redirect | `src/proxy.ts` |
| Admin check | `src/lib/admin/auth.ts` |
| HTML cleaner | `src/lib/blog/sanitize.ts` |
| Tests | `node scripts/test-blog.mjs` |

## Settings
| Name | Where | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `build.env` **and** `production/web.env` | Project address, `https://<ref>.supabase.co`. Needed at build time because it goes into the Content-Security-Policy. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `build.env` **and** `production/web.env` | Public key. |
| `ADMIN_EMAIL` | `production/web.env` only | The one allowed address. |
| `NEXT_PUBLIC_SITE_URL` | `production/web.env` | `https://walkflow.tech`. |
| `ADMIN_SITE_URL` | `production/web.env` only | `https://admin.walkflow.tech`. Used for the sign-in link and redirects. Leave empty on your PC. |
| `SUPABASE_SERVICE_ROLE_KEY` | VPS `web.env` only (optional) | Creates portal sign-in accounts. |

`build.sh` was changed to pass the two `NEXT_PUBLIC_SUPABASE_*` values from `build.env` into the build. The copy of `build.sh` on the VPS (`/opt/walkflow-web/build.sh`) must be replaced with the new `deploy/vps/build.sh` before the next release.

## Before it works live
Follow `docs/step-0-release-plan.md` (deploy key, DNS for `admin.walkflow.tech`, settings, Supabase redirect URLs, staging, Caddy, release).
The database file `0005_blog_admin.sql` stores the admin email, so the database itself only accepts writes from that address.

## Login cookie
Set only on the dashboard's address (no `Domain`), `HttpOnly`, `Secure` on the live site, `SameSite=Lax`, 7 days from its last renewal;
signing out removes it (`src/lib/supabase/cookie-options.ts`).

## Verified on localhost (2 December 2026, against the real "WALKFLOW WEBSITE" Supabase project)
Sign-in (one-time token link), dashboard shell, categories list, writing and saving a draft (hidden from the public), cover image upload to the bucket (converted to WebP, shown, allowed by the CSP), publish rules (refuses without a cover-image description), publish (post page, blog list, home page "Latest from our blog", About link, sitemap all refreshed at once, with structured data, canonical and social image), unpublish (everything hidden at once), delete, test image removed, sign out, signed-out access refused (redirect, upload API 401). Also: type check, lint, production build, HTML cleaner tests, layout at 320, 390, 1280 and 1440 px.

## Checked by the owner
- Sign-in through the real email (Brevo) works (December 2026).

## Not verified yet
- Category rename/add/delete buttons and the image button inside the editor (the cover upload path was tested; the in-post image button uses the same upload route).
- Everything on the live VPS (nothing has been deployed).

## Database files, in order
1. `supabase/migrations/0005_blog_admin.sql` (tables, row-level security, admin email lock; edit the marked email line before running).
2. `supabase/migrations/0006_blog_grants.sql` (table access for the API roles; newer Supabase projects need it).

## Likes and comments (added 2 December 2026)
- Database file: `supabase/migrations/0007_blog_engagement.sql` (run after 0005 and 0006). Visitors only use four small database functions; only the admin email can read emails, approve, reply to and delete comments.
- Likes: one per browser (random id in an httpOnly cookie, only its hash is stored). Comments: name, email (never shown), text; honeypot, rate limit (3 per 10 minutes per visitor), text cleaned on the server, always held for approval. Approved comments and the reply show on the post at once.
- Admin: `/admin/comments` (Waiting / Approved / All) with a badge in the sidebar.
- Telegram alert: `N8N_COMMENT_WEBHOOK_URL` and `N8N_COMMENT_SECRET` (optional). Import file and steps: `docs/n8n/`.
- Verified on localhost with the real project: like (once per browser, a second browser counts separately), bad-email and empty-field errors, honeypot saves nothing, HTML in a comment is stripped, a comment stays hidden until approved, reply and approve show on the post at once, the 4th comment in 10 minutes is refused, delete, visitors cannot read or delete the tables, test post removed with its likes and comments.
- Telegram alert: tested and working (owner, 3 December 2026; see `docs/n8n/README-blog-comment-alert.md`).

## Author and related service (added 3 December 2026)
- Author bio, photo and profile links: `src/content/author.ts` (LinkedIn and GitHub only). Used by the author box under every post, `/author/joshua-ayomide` and the Article schema.
- Related service per post: chosen in the editor; needs `supabase/migrations/0008_blog_related_service.sql` (run by the owner, 3 December 2026). Tested on localhost with a temporary post (choose, change, clear, delete).
- Comments: one dark card with the like button; newest 3 comments with "Show more"; the form opens from "Leave a comment".

