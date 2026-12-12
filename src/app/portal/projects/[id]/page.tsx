import Link from "next/link";
import { notFound } from "next/navigation";
import { PortalCard, PortalShell, Pill } from "@/components/portal/parts";
import { isUuid } from "@/lib/blog/validate";
import { day, money, plainDay } from "@/lib/crm/format";
import { requirePortal } from "@/lib/portal/auth";
import { phaseLabel, projectLabel, stepProgress, type PortalProject } from "@/lib/portal/types";

export const dynamic = "force-dynamic";

export default async function PortalProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { me, db } = await requirePortal();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  // The database refuses anything that is not this client's own, shared project; that is a plain "not found" here.
  const result = await db.rpc("portal_project", { p_project: id });
  if (result.error || !result.data) notFound();
  const { project, phases, steps } = result.data as PortalProject;
  const progress = stepProgress(steps);

  return (
    <PortalShell me={me}>
      <Link href="/portal" className="inline-flex min-h-11 items-center text-sm font-semibold text-orange-dark underline underline-offset-2">
        ← Back to your portal
      </Link>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl text-ink sm:text-3xl">{project.name}</h1>
        <Pill tone={project.status === "completed" ? "good" : "neutral"}>{projectLabel(project.status)}</Pill>
      </div>
      {project.due_on && <p className="mt-1 text-sm text-muted">Target date: {plainDay(project.due_on)}</p>}

      <div className="mt-6 grid items-start gap-5 lg:grid-cols-[1.4fr_1fr]">
        <div className="grid min-w-0 gap-5">
          {phases.length === 0 ? (
            <PortalCard title="Phases">
              <p className="text-sm text-muted">The phases of your project will appear here once Joshua shares them.</p>
            </PortalCard>
          ) : (
            phases.map((ph) => (
              <PortalCard key={ph.id} title={`Phase ${ph.number}: ${ph.name}`}>
                <p className="flex flex-wrap items-center gap-2">
                  <Pill tone={ph.status === "delivered" || ph.status === "approved" ? "good" : ph.status === "proposal" || ph.status === "review" ? "attention" : "neutral"}>{phaseLabel(ph.status)}</Pill>
                </p>
                {ph.scope && <p className="mt-3 whitespace-pre-line text-sm text-ink">{ph.scope}</p>}
                {ph.price_amount != null && ph.currency && (
                  <p className="mt-3 text-sm text-ink">
                    <strong>{money(ph.price_amount, ph.currency)}</strong>
                    {ph.deposit_percent > 0 && <span className="text-muted"> · {ph.deposit_percent}% deposit</span>}
                  </p>
                )}
                {ph.proposal && (
                  <details className="mt-3 rounded-xl border border-border p-3">
                    <summary className="cursor-pointer text-sm font-semibold text-ink">
                      Proposal {ph.proposal.number} · {money(ph.proposal.total, ph.proposal.currency)}
                    </summary>
                    <ul className="mt-3 grid gap-2 text-sm text-ink">
                      {ph.proposal.lines.map((l, i) => (
                        <li key={i} className="flex justify-between gap-4">
                          <span>
                            {l.description}
                            {l.quantity !== 1 && <span className="text-muted"> × {l.quantity}</span>}
                          </span>
                          <span className="flex-none">{money(l.quantity * l.unit_price, ph.proposal?.currency ?? ph.currency ?? "")}</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                {ph.approval ? (
                  <p className="mt-3 text-sm text-ink">
                    Approved by {ph.approval.approved_by} on {day(ph.approval.approved_at)}.
                  </p>
                ) : ph.status === "proposal" ? (
                  <p className="mt-3 text-sm text-ink">This phase is waiting for your approval. Approving online is coming soon; for now Joshua will go through it with you by email or on a call.</p>
                ) : null}
              </PortalCard>
            ))
          )}
        </div>

        <PortalCard title="Progress">
          {progress === null ? (
            <p className="text-sm text-muted">The task list will appear here once Joshua shares it.</p>
          ) : (
            <>
              <p className="text-sm text-ink">
                <strong>{progress}%</strong> of the shared steps are done.
              </p>
              <div role="progressbar" aria-label="Project progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} className="mt-2 h-2.5 overflow-hidden rounded-full bg-surface">
                <div className="h-full rounded-full bg-orange" style={{ width: `${progress}%` }} />
              </div>
              <ul className="mt-4 grid gap-2 text-sm text-ink">
                {steps.map((s, i) => (
                  <li key={i} className="flex gap-2">
                    <span aria-hidden="true" className={s.done ? "text-green-700" : "text-muted"}>
                      {s.done ? "✓" : "○"}
                    </span>
                    <span>
                      <span className="sr-only">{s.done ? "Done: " : "To do: "}</span>
                      <span className={s.done ? "text-muted line-through" : ""}>{s.title}</span>
                      {!s.done && s.due_on && <span className="text-muted"> · by {plainDay(s.due_on)}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </PortalCard>
      </div>
    </PortalShell>
  );
}
