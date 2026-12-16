import Link from "next/link";
import { Icon, PortalCard, PortalShell, Pill, Tile } from "@/components/portal/parts";
import { dayAndTime, plainDay } from "@/lib/crm/format";
import { requirePortal } from "@/lib/portal/auth";
import { safeLink } from "@/lib/portal/links";
import { projectLabel, type PortalHome } from "@/lib/portal/types";

export const dynamic = "force-dynamic";

const label = (s: string) => s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

export default async function PortalHomePage() {
  const { db, me } = await requirePortal();
  const [homeResult, reviewResult] = await Promise.all([db.rpc("portal_home"), db.rpc("portal_review"), db.rpc("portal_touch")]); // "last seen" is best effort
  const home = homeResult.error ? null : (homeResult.data as PortalHome | null);
  const reviewPending = !reviewResult.error && ((reviewResult.data ?? []) as { result: string | null }[]).some((r) => r.result === null);
  const first = (me.name ?? "").trim().split(/\s+/)[0];
  const active = home?.projects.filter((p) => p.status === "active").length ?? 0;

  return (
    <PortalShell me={me} active="home">
      {!home ? (
        <>
          <h1 className="text-2xl text-ink sm:text-3xl">{first ? `Hello, ${first}` : "Welcome"}</h1>
          <p role="alert" className="mt-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            We could not load your portal just now. Please refresh in a moment. If it keeps happening, contact Joshua.
          </p>
        </>
      ) : (
        <>
          <section className="relative overflow-hidden rounded-[var(--radius-2xl)] bg-ink p-6 text-white sm:p-8">
            <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-orange/30 blur-3xl" />
            <div className="relative">
              <p className="text-sm font-semibold text-orange">{me.client_name}</p>
              <h1 className="mt-1 text-3xl text-white sm:text-4xl">{first ? `Hello, ${first}` : "Welcome"}</h1>
              <p className="mt-2 max-w-xl text-white/80">
                {active > 0 ? `Here is where things stand. ${active === 1 ? "One project is" : `${active} projects are`} in progress.` : "Here is where things stand."}
              </p>
              <div className="mt-6 grid gap-3 sm:grid-cols-3">
                <Tile
                  icon="next"
                  href={home.next_action ? `/portal/projects/${home.next_action.project_id}#phase-${home.next_action.phase_id}` : undefined}
                  label="Needs you"
                  value={home.next_action ? "1 thing to accept" : "Nothing right now"}
                  note={home.next_action ? `${home.next_action.phase_name.replace(/^Phase (\d+)$/, "Order $1")}, ${home.next_action.project_name}` : "We will tell you when that changes."}
                />
                <Tile
                  icon="calendar"
                  href="/portal/calls"
                  label={home.next_meeting?.mode === "chat" ? "Next chat" : "Next call"}
                  value={home.next_meeting ? dayAndTime(home.next_meeting.starts_at) : "None booked yet"}
                  note={home.next_meeting ? `${label(home.next_meeting.kind)} (Lagos time)` : undefined}
                />
                <Tile
                  icon="invoice"
                  href="/portal/invoices"
                  label="Invoices"
                  value={home.invoices_due > 0 ? `${home.invoices_due} waiting` : "All clear"}
                  note={home.invoices_due > 0 ? "Open the invoice to see how to pay." : undefined}
                />
              </div>
            </div>
          </section>

          <div className="mt-6 grid items-start gap-5 lg:grid-cols-[1.2fr_1fr]">
            <div className="grid min-w-0 gap-5">
              <PortalCard title="What's next" icon="next" className="border-l-4 border-l-orange">
                {home.next_action ? (
                  <p className="text-ink">
                    <strong>Your acceptance is needed</strong> on {home.next_action.phase_name.replace(/^Phase (\d+)$/, "Order $1")} of {home.next_action.project_name}. Have a look at the offer and accept it when you are happy to go ahead.
                  </p>
                ) : (
                  <p className="text-muted">You are all caught up. We will let you know here and by email when we need something from you.</p>
                )}
                {home.next_action && (
                  <p className="mt-4">
                    <Link
                      href={`/portal/projects/${home.next_action.project_id}#phase-${home.next_action.phase_id}`}
                      className="inline-flex min-h-11 items-center rounded-full bg-orange px-5 text-sm font-semibold text-ink transition-colors hover:bg-orange-hover"
                    >
                      Review and accept
                    </Link>
                  </p>
                )}
                {reviewPending && (
                  <p className="mt-4 text-ink">
                    We would love a short review of your project.{" "}
                    <Link href="/portal/care#review" className="font-semibold text-orange-dark underline underline-offset-2">
                      Leave a review
                    </Link>
                  </p>
                )}
                {home.next_meeting && safeLink(home.next_meeting.meet_link) && (
                  <p className="mt-4">
                    <a
                      href={safeLink(home.next_meeting.meet_link) ?? undefined}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 items-center rounded-full bg-orange px-5 text-sm font-semibold text-ink transition-colors hover:bg-orange-hover"
                    >
                      Join your {home.next_meeting.mode === "chat" ? "chat" : "call"}
                    </a>
                  </p>
                )}
              </PortalCard>

              <PortalCard title="Latest updates" icon="updates">
                {home.updates.length === 0 ? (
                  <p className="text-muted">No updates yet. When we have news, it will show up here.</p>
                ) : (
                  <ol className="relative ml-2 border-l-2 border-border">
                    {home.updates.map((u, i) => (
                      <li key={i} className="relative pb-5 pl-6 last:pb-0">
                        <span aria-hidden="true" className="absolute -left-[7px] top-1.5 h-3 w-3 rounded-full border-2 border-white bg-orange" />
                        <p className="text-xs font-semibold text-muted">{plainDay(u.occurred_at.slice(0, 10))}</p>
                        <p className="mt-0.5 whitespace-pre-line text-ink">{u.summary}</p>
                      </li>
                    ))}
                  </ol>
                )}
              </PortalCard>
            </div>

            <PortalCard title="Your projects" icon="folder">
              {home.projects.length === 0 ? (
                <p className="text-muted">Your project will appear here once Joshua shares it with you.</p>
              ) : (
                <ul className="grid gap-3">
                  {home.projects.map((p) => (
                    <li key={p.id}>
                      <Link
                        href={`/portal/projects/${p.id}`}
                        className="group block rounded-xl border border-border p-4 transition-colors hover:border-orange-dark hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-dark"
                      >
                        <span className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-ink">{p.name}</span>
                          <Pill tone={p.status === "completed" ? "good" : "neutral"}>{projectLabel(p.status)}</Pill>
                        </span>
                        {p.due_on && <span className="mt-1 block text-xs text-muted">Target date: {plainDay(p.due_on)}</span>}
                        <span className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-orange-dark">
                          See what is done and what is next
                          <Icon name="next" className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </PortalCard>
          </div>
        </>
      )}
    </PortalShell>
  );
}
