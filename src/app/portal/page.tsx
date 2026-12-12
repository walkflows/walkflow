import Link from "next/link";
import { PortalCard, PortalShell, Pill } from "@/components/portal/parts";
import { dayAndTime, plainDay } from "@/lib/crm/format";
import { requirePortal } from "@/lib/portal/auth";
import { projectLabel, type PortalHome } from "@/lib/portal/types";

export const dynamic = "force-dynamic";

const label = (s: string) => s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const safeLink = (url: string | null) => (url && /^https:\/\//i.test(url) ? url : null);

export default async function PortalHomePage() {
  const { db, me } = await requirePortal();
  const [homeResult] = await Promise.all([db.rpc("portal_home"), db.rpc("portal_touch")]); // "last seen" is best effort
  const home = homeResult.error ? null : (homeResult.data as PortalHome | null);
  const first = (me.name ?? "").trim().split(/\s+/)[0];

  return (
    <PortalShell me={me}>
      <h1 className="text-2xl text-ink sm:text-3xl">{first ? `Hello, ${first}` : "Welcome"}</h1>
      <p className="mt-1 text-sm text-muted">{me.client_name}</p>

      {!home ? (
        <p role="alert" className="mt-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          We could not load your portal just now. Please refresh in a moment. If it keeps happening, contact Joshua.
        </p>
      ) : (
        <div className="mt-6 grid items-start gap-5 lg:grid-cols-[1.2fr_1fr]">
          <div className="grid min-w-0 gap-5">
            <PortalCard title="What's next">
              {home.next_action ? (
                <p className="text-sm text-ink">
                  <strong>Your approval is needed:</strong> {home.next_action.phase_name} of {home.next_action.project_name}. Approving online is coming soon. For now, Joshua will go through it with you by email or on a call.
                </p>
              ) : (
                <p className="text-sm text-muted">Nothing needs you right now. We will let you know when it does.</p>
              )}
              {home.next_meeting && (
                <p className="mt-3 text-sm text-ink">
                  <strong>Next {home.next_meeting.mode === "chat" ? "chat" : "call"}:</strong> {label(home.next_meeting.kind)}, {dayAndTime(home.next_meeting.starts_at)} (Lagos time).
                  {safeLink(home.next_meeting.meet_link) && (
                    <>
                      {" "}
                      <a href={safeLink(home.next_meeting.meet_link) ?? undefined} target="_blank" rel="noopener noreferrer" className="font-semibold text-orange-dark underline underline-offset-2">
                        Join link
                      </a>
                    </>
                  )}
                </p>
              )}
              {home.invoices_due > 0 && (
                <p className="mt-3 text-sm text-ink">
                  {home.invoices_due} invoice{home.invoices_due === 1 ? " is" : "s are"} waiting for payment. Please check your email for the details, or contact Joshua.
                </p>
              )}
            </PortalCard>

            <PortalCard title="Latest updates">
              {home.updates.length === 0 ? (
                <p className="text-sm text-muted">No updates yet.</p>
              ) : (
                <ul className="divide-y divide-border">
                  {home.updates.map((u, i) => (
                    <li key={i} className="py-3 text-sm text-ink first:pt-0 last:pb-0">
                      <p className="whitespace-pre-line">{u.summary}</p>
                      <p className="mt-1 text-xs text-muted">{plainDay(u.occurred_at.slice(0, 10))}</p>
                    </li>
                  ))}
                </ul>
              )}
            </PortalCard>
          </div>

          <PortalCard title="Your projects">
            {home.projects.length === 0 ? (
              <p className="text-sm text-muted">Your project will appear here once Joshua shares it with you.</p>
            ) : (
              <ul className="grid gap-3">
                {home.projects.map((p) => (
                  <li key={p.id}>
                    <Link href={`/portal/projects/${p.id}`} className="block rounded-xl border border-border p-4 transition-colors hover:border-orange-dark hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-dark">
                      <span className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-ink">{p.name}</span>
                        <Pill tone={p.status === "completed" ? "good" : "neutral"}>{projectLabel(p.status)}</Pill>
                      </span>
                      {p.due_on && <span className="mt-1 block text-xs text-muted">Target date: {plainDay(p.due_on)}</span>}
                      <span className="mt-2 block text-sm font-semibold text-orange-dark">See progress →</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </PortalCard>
        </div>
      )}
    </PortalShell>
  );
}
