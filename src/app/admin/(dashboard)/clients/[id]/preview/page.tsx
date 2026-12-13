import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminPage } from "@/components/admin/AdminPage";
import { Card, Problem } from "@/components/admin/crm/parts";
import { adminBtn } from "@/components/admin/styles";
import { requireAdmin } from "@/lib/admin/auth";
import { isUuid } from "@/lib/blog/validate";
import { getPortalPreview } from "@/lib/crm/data";
import { day, money, plainDay } from "@/lib/crm/format";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

const label = (s: string) => s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

/** Owner only: exactly what this client's portal returns (built by the same database rules the client's own sign-in uses). */
export default async function PortalPreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const result = await getPortalPreview(admin, id);
  if (result.problem) {
    return (
      <AdminPage title="Preview as client">
        <Problem problem={result.problem} />
      </AdminPage>
    );
  }
  if (!result.data) notFound();
  const { home, projects, invoices, files, meetings, care, review, referrals } = result.data;

  return (
    <AdminPage
      title={`Preview: what ${home.client_name} sees`}
      description="Read only. This is built by the same rules the client's own sign-in uses, so nothing private can appear here."
      actions={
        <Link href={`/admin/clients/${id}`} className={adminBtn.outline}>
          Back to client
        </Link>
      }
    >
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <div className="grid min-w-0 gap-5">
          <Card title="What's next">
            {home.next_action ? (
              <p className="text-sm text-ink">
                Approve {home.next_action.phase_name} of {home.next_action.project_name}.
              </p>
            ) : (
              <p className="text-sm text-muted">Nothing needs the client right now.</p>
            )}
            {home.next_meeting && (
              <p className="mt-2 text-sm text-ink">
                Next {home.next_meeting.mode}: {label(home.next_meeting.kind)}, {day(home.next_meeting.starts_at)}
                {home.next_meeting.meet_link ? " (join link shown)" : ""}.
              </p>
            )}
            {home.invoices_due > 0 && <p className="mt-2 text-sm text-ink">{home.invoices_due} invoice{home.invoices_due === 1 ? "" : "s"} waiting for payment.</p>}
          </Card>
          <Card title="Latest updates">
            {home.updates.length === 0 ? (
              <p className="text-sm text-muted">No updates shared.</p>
            ) : (
              <ul className="divide-y divide-border">
                {home.updates.map((u, i) => (
                  <li key={i} className="py-2 text-sm text-ink first:pt-0">
                    {u.summary} <span className="text-muted">· {day(u.occurred_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Invoices">
            {invoices.length === 0 ? (
              <p className="text-sm text-muted">No invoices shared.</p>
            ) : (
              <ul className="divide-y divide-border">
                {invoices.map((i) => (
                  <li key={i.id} className="py-2 text-sm text-ink first:pt-0">
                    {i.number}: {i.title} · {money(i.total, i.currency)} · {i.paid_on ? `paid ${plainDay(i.paid_on)}` : i.due_on ? `due ${plainDay(i.due_on)}` : label(i.status)}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Files">
            {files.length === 0 ? <p className="text-sm text-muted">No files shared.</p> : <ul className="grid gap-1.5 text-sm text-ink">{files.map((f, i) => <li key={i}>{f.label}</li>)}</ul>}
          </Card>
          <Card title="Calls">
            {meetings.length === 0 ? (
              <p className="text-sm text-muted">No calls shared.</p>
            ) : (
              <ul className="grid gap-1.5 text-sm text-ink">
                {meetings.map((m, i) => (
                  <li key={i}>
                    {label(m.kind)} ({m.mode}) · {label(m.status)} · {day(m.starts_at)}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <div className="grid min-w-0 gap-5">
          <Card title="Care plan">
            {care.length === 0 ? (
              <p className="text-sm text-muted">No active or paused care plan, so the client sees an &quot;ask about a care plan&quot; button.</p>
            ) : (
              <ul className="grid gap-2 text-sm text-ink">
                {care.map((c, i) => (
                  <li key={i}>
                    {c.covers} · {label(c.status)} · {money(c.price, c.currency)}
                    {c.billing === "monthly" ? " a month" : " one-off"}
                    {c.next_payment?.due_on ? ` · next payment ${plainDay(c.next_payment.due_on)}` : ""}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Review request">
            {review.length === 0 ? (
              <p className="text-sm text-muted">No review card (a review has not been asked for on a shared project, or it was declined).</p>
            ) : (
              <ul className="grid gap-1 text-sm text-ink">
                {review.map((r, i) => (
                  <li key={i}>
                    {r.project_name}: {r.result === "received" ? "thank-you shown" : "Leave a review card shown"} (asked {plainDay(r.asked_on)})
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Referrals">
            <p className="text-sm text-ink">
              {referrals.successful} referred client{referrals.successful === 1 ? "" : "s"}, {referrals.pending} on the way · level {referrals.tier ?? "none yet"} · credit{" "}
              {referrals.balances.length === 0 ? "none" : referrals.balances.map((b) => money(b.amount, b.currency)).join(", ")}
            </p>
          </Card>
          {projects.length === 0 && (
            <Card title="Projects">
              <p className="text-sm text-muted">No project is shared yet, so the client sees no project.</p>
            </Card>
          )}
          {projects.map((p) => (
            <Card key={p.project.id} title={`Project: ${p.project.name}`}>
              <p className="mb-3 text-sm text-muted">{[label(p.project.status), p.project.due_on ? `deadline ${plainDay(p.project.due_on)}` : null].filter(Boolean).join(" · ")}</p>
              {p.phases.map((ph) => (
                <div key={ph.id} className="mb-3 rounded-xl border border-border p-3">
                  <p className="text-sm font-semibold text-ink">
                    Phase {ph.number}: {ph.name} · {label(ph.status)}
                  </p>
                  {ph.scope && <p className="mt-1 whitespace-pre-line text-sm text-muted">{ph.scope}</p>}
                  {ph.price_amount != null && <p className="mt-1 text-sm text-ink">{money(ph.price_amount, ph.currency)}, deposit {ph.deposit_percent}%</p>}
                  {ph.proposal && <p className="mt-1 text-sm text-ink">Proposal {ph.proposal.number} ({money(ph.proposal.total, ph.proposal.currency)}) is shown to the client.</p>}
                  {ph.approval && <p className="mt-1 text-sm text-ink">Approved by {ph.approval.approved_by} on {day(ph.approval.approved_at)}.</p>}
                </div>
              ))}
              {p.steps.length > 0 && (
                <ul className="grid gap-1 text-sm text-ink">
                  {p.steps.map((s, i) => (
                    <li key={i}>
                      {s.done ? "Done" : "To do"}: {s.title}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          ))}
        </div>
      </div>
    </AdminPage>
  );
}
