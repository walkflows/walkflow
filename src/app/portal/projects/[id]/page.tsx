import Link from "next/link";
import { notFound } from "next/navigation";
import { ApprovePhase } from "@/components/portal/ApprovePhase";
import { site } from "@/content/site";
import { Icon, PortalCard, PortalShell, Pill, ProgressRing } from "@/components/portal/parts";
import { isUuid } from "@/lib/blog/validate";
import { day, money, plainDay } from "@/lib/crm/format";
import { requirePortal } from "@/lib/portal/auth";
import { orderName } from "@/lib/crm/order";
import { phaseHelp, phaseLabel, projectLabel, stepProgress, type PortalProject } from "@/lib/portal/types";

export const dynamic = "force-dynamic";

function dueText(due: string, on: string | null): string {
  if (due === "acceptance") return "Due when you accept";
  if (due === "halfway") return "Due halfway through";
  if (due === "delivery") return "Due on delivery";
  return on ? `Due ${plainDay(on)}` : "Due on a set date";
}

const DONE = new Set(["delivered", "approved"]);
const NOW = new Set(["proposal", "review", "building"]);

/** The payment plan wording of one offer, followed by the standard terms that were sent with it. */
async function offerTerms(db: Awaited<ReturnType<typeof requirePortal>>["db"], phases: PortalProject["phases"]) {
  const found = await Promise.all(
    phases.map(async (ph) => {
      const offer = ph.proposal as ({ id: string; terms?: string | null } | null);
      if (!offer) return null;
      const extra = (await db.rpc("portal_document_text", { p_doc: offer.id })).data as { standard_terms: string | null } | null;
      return [offer.id, [offer.terms, extra?.standard_terms].filter(Boolean).join("\n\n")] as const;
    }),
  );
  return new Map(found.filter((entry) => entry !== null));
}

export default async function PortalProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { me, db } = await requirePortal();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  // The database refuses anything that is not this client's own, shared project; that is a plain "not found" here.
  const result = await db.rpc("portal_project", { p_project: id });
  if (result.error || !result.data) notFound();
  const { project, phases, steps } = result.data as PortalProject;
  const terms = await offerTerms(db, phases);
  const progress = stepProgress(steps);
  const todo = steps.filter((s) => !s.done);
  const finished = steps.filter((s) => s.done);

  return (
    <PortalShell me={me} active="home">
      <Link href="/portal" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-orange-dark underline underline-offset-2">
        <span aria-hidden="true">←</span> Back to your portal
      </Link>

      <section className="relative mt-2 overflow-hidden rounded-[var(--radius-2xl)] bg-ink p-6 text-white sm:p-8">
        <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-orange/30 blur-3xl" />
        <div className="relative flex flex-wrap items-center justify-between gap-6">
          <div className="min-w-0">
            <Pill tone={project.status === "completed" ? "good" : "neutral"}>{projectLabel(project.status)}</Pill>
            <h1 className="mt-3 text-3xl text-white sm:text-4xl">{project.name}</h1>
            {project.due_on && <p className="mt-2 text-white/80">Target date: {plainDay(project.due_on)}</p>}
            {progress !== null && (
              <p className="mt-1 text-white/80">
                {finished.length} of {steps.length} steps done
              </p>
            )}
          </div>
          {progress !== null && <ProgressRing percent={progress} label="Project progress" />}
        </div>
      </section>

      {phases.length > 0 && (
        <nav aria-label="Project orders" className="mt-6">
          <ol className="flex flex-wrap gap-2">
            {phases.map((ph) => {
              const state = DONE.has(ph.status) ? "done" : NOW.has(ph.status) ? "now" : "later";
              return (
                <li key={ph.id}>
                  <a
                    href={`#phase-${ph.id}`}
                    className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors hover:border-orange-dark ${
                      state === "now" ? "border-orange bg-orange/15 text-ink" : state === "done" ? "border-green-200 bg-green-50 text-green-900" : "border-border bg-white text-muted"
                    }`}
                  >
                    {state === "done" ? <Icon name="check" className="h-4 w-4" /> : <span aria-hidden="true">{ph.number}</span>}
                    <span className="sr-only">Order {ph.number}: </span>
                    {orderName(ph)}
                  </a>
                </li>
              );
            })}
          </ol>
        </nav>
      )}

      <div className="mt-6 grid items-start gap-5 lg:grid-cols-[1.4fr_1fr]">
        <div className="grid min-w-0 gap-5">
          {phases.length === 0 ? (
            <PortalCard title="The plan" icon="spark">
              <p className="text-muted">The orders of your project will appear here once Joshua shares them.</p>
            </PortalCard>
          ) : (
            phases.map((ph) => (
              <div key={ph.id} id={`phase-${ph.id}`} className="scroll-mt-4">
                <PortalCard title={/^Phase \d+$/.test(ph.name) ? `Order ${ph.number}` : `Order ${ph.number}: ${ph.name}`} icon={DONE.has(ph.status) ? "check" : "spark"}>
                  <p className="flex flex-wrap items-center gap-2">
                    <Pill tone={ph.status === "delivered" || ph.status === "approved" ? "good" : ph.status === "proposal" || ph.status === "review" ? "attention" : "neutral"}>{phaseLabel(ph.status)}</Pill>
                  </p>
                  {phaseHelp(ph.status) && <p className="mt-2 text-sm text-muted">{phaseHelp(ph.status)}</p>}
                  {ph.scope && <p className="mt-4 whitespace-pre-line text-ink">{ph.scope}</p>}
                  {ph.price_amount != null && ph.currency && (
                    <p className="mt-4 rounded-xl bg-surface px-4 py-3 text-ink">
                      <span className="text-sm text-muted">Price for this order</span>
                      <br />
                      <strong className="text-lg">{money(ph.price_amount, ph.currency)}</strong>
                      {ph.deposit_percent > 0 && <span className="text-muted"> · {ph.deposit_percent}% deposit to start</span>}
                    </p>
                  )}
                  {ph.milestones && ph.milestones.length > 0 && (
                    <div className="mt-4 rounded-xl border border-border p-4">
                      <h3 className="text-sm text-ink">Payment plan</h3>
                      <ul className="mt-2 grid gap-2 text-sm text-ink">
                        {ph.milestones.map((m, i) => (
                          <li key={i} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface px-3 py-2">
                            <span className="min-w-0">
                              <span className="font-semibold">{m.name}</span>
                              <span className="block text-xs text-muted">{dueText(m.due, m.due_on)}</span>
                            </span>
                            <span className="flex flex-none flex-wrap items-center gap-2">
                              <strong>{money(m.amount, m.currency)}</strong>
                              {m.state === "paid" ? (
                                <Pill tone="good">Paid</Pill>
                              ) : m.state === "invoiced" && m.invoice_id ? (
                                <Link href={`/portal/invoices/${m.invoice_id}`} className="inline-flex min-h-11 items-center text-sm font-semibold text-orange-dark underline underline-offset-2">
                                  Invoice ready: open
                                </Link>
                              ) : (
                                <Pill tone="neutral">Not due yet</Pill>
                              )}
                              {m.work === "started" && <Pill tone="neutral">Work started</Pill>}
                              {m.work === "done" && <Pill tone="good">Work done</Pill>}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {ph.proposal && (
                    <details className="mt-3 rounded-xl border border-border p-3">
                      <summary className="cursor-pointer text-sm font-semibold text-ink">
                        See the full offer ({ph.proposal.number}) · {money(ph.proposal.total, ph.proposal.currency)}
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
                      {terms.get(ph.proposal.id) && (
                        <>
                          <h4 className="mt-4 text-sm font-semibold text-ink">Terms</h4>
                          <p className="mt-1 whitespace-pre-line break-words text-sm text-muted">{terms.get(ph.proposal.id)}</p>
                        </>
                      )}
                    </details>
                  )}
                  {ph.approval ? (
                    <p role="status" className="mt-4 flex gap-2.5 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-900">
                      <Icon name="check" className="mt-0.5 h-4 w-4 flex-none" />
                      <span>
                        <strong>Accepted</strong> by {ph.approval.approved_by} on {day(ph.approval.approved_at)}, who agreed to the terms.
                      </span>
                    </p>
                  ) : ph.status === "proposal" && ph.proposal?.status === "sent" ? (
                    <ApprovePhase
                      projectId={project.id}
                      phaseId={ph.id}
                      documentId={ph.proposal.id}
                      terms={terms.get(ph.proposal.id) ?? ""}
                      phaseName={/^Phase \d+$/.test(ph.name) ? `Order ${ph.number}` : `Order ${ph.number}: ${ph.name}`}
                      projectName={project.name}
                      priceText={ph.price_amount != null && ph.currency ? money(ph.price_amount, ph.currency) : null}
                      depositText={ph.deposit_percent > 0 ? `${ph.deposit_percent}% deposit to start` : null}
                      questionHref={`mailto:${site.contact.email}?subject=${encodeURIComponent(`Question about ${project.name}, Order ${ph.number}`)}`}
                    />
                  ) : null}
                </PortalCard>
              </div>
            ))
          )}
        </div>

        <PortalCard title="Checklist" icon="check">
          {progress === null ? (
            <p className="text-muted">The task list will appear here once Joshua shares it.</p>
          ) : (
            <>
              {todo.length > 0 && (
                <>
                  <h3 className="text-sm text-ink">Still to do</h3>
                  <ul className="mt-2 grid gap-2 text-sm text-ink">
                    {todo.map((s, i) => (
                      <li key={i} className="flex gap-2.5 rounded-lg bg-surface px-3 py-2">
                        <span aria-hidden="true" className="mt-0.5 h-4 w-4 flex-none rounded-full border-2 border-orange-dark" />
                        <span>
                          <span className="sr-only">To do: </span>
                          {s.title}
                          {s.due_on && <span className="block text-xs text-muted">By {plainDay(s.due_on)}</span>}
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {finished.length > 0 && (
                <>
                  <h3 className={`text-sm text-ink ${todo.length > 0 ? "mt-5" : ""}`}>Done</h3>
                  <ul className="mt-2 grid gap-2 text-sm">
                    {finished.map((s, i) => (
                      <li key={i} className="flex gap-2.5 px-3 py-1 text-muted">
                        <Icon name="check" className="mt-0.5 h-4 w-4 flex-none text-green-700" />
                        <span>
                          <span className="sr-only">Done: </span>
                          {s.title}
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          )}
        </PortalCard>
      </div>
    </PortalShell>
  );
}
