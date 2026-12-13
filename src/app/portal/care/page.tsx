import { CopyMessage } from "@/components/portal/CopyMessage";
import { Icon, Pill, PortalCard, PortalShell } from "@/components/portal/parts";
import { site } from "@/content/site";
import { money, plainDay } from "@/lib/crm/format";
import { requirePortal } from "@/lib/portal/auth";
import type { PortalCarePlan, PortalReferrals, PortalReviewItem } from "@/lib/portal/types";

export const dynamic = "force-dynamic";

const mail = (subject: string, body?: string) => `mailto:${site.contact.email}?subject=${encodeURIComponent(subject)}${body ? `&body=${encodeURIComponent(body)}` : ""}`;

export default async function PortalCarePage() {
  const { db, me } = await requirePortal();
  const [careRes, reviewRes, refRes] = await Promise.all([db.rpc("portal_care"), db.rpc("portal_review"), db.rpc("portal_referrals")]);
  const care = careRes.error ? null : ((careRes.data ?? []) as PortalCarePlan[]);
  const reviews = reviewRes.error ? null : ((reviewRes.data ?? []) as PortalReviewItem[]);
  const ref = refRes.error ? null : (refRes.data as PortalReferrals | null);
  const pendingReview = reviews?.find((r) => r.result === null) ?? null;
  const doneReview = reviews?.find((r) => r.result === "received") ?? null;

  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://walkflow.tech").replace(/\/+$/, "");
  const shareMessage = `Hi,\n\nI would recommend WALKFLOW for web design and practical AI automation. Have a look at ${siteUrl} and mention "${me.client_name}" when you get in touch.\n`;

  return (
    <PortalShell me={me} active="care">
      <h1 className="text-2xl text-ink sm:text-3xl">Care &amp; referrals</h1>
      <p className="mt-1 text-sm text-muted">Looking after your project after launch, and a thank-you when you introduce someone.</p>

      <div className="mt-6 grid items-start gap-5 lg:grid-cols-2">
        <div className="grid min-w-0 gap-5">
          <PortalCard title="Your care plan" icon="spark">
            {!care ? (
              <p role="alert" className="text-sm text-red-800">We could not load this just now. Please refresh in a moment.</p>
            ) : care.length === 0 ? (
              <>
                <p className="text-muted">You do not have a care plan with us at the moment. A care plan means we keep looking after your project once it has been delivered. If you would like to talk about one, just ask.</p>
                <p className="mt-4">
                  <a href={mail("Care plan")} className="inline-flex min-h-11 items-center rounded-full border border-border bg-white px-5 text-sm font-semibold text-ink transition-colors hover:bg-surface">
                    Ask about a care plan
                  </a>
                </p>
              </>
            ) : (
              <ul className="grid gap-4">
                {care.map((p, i) => (
                  <li key={i} className="rounded-xl bg-surface p-4">
                    <p className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-ink">{p.covers}</span>
                      <Pill tone={p.status === "active" ? "good" : "neutral"}>{p.status === "active" ? "Active" : "Paused"}</Pill>
                    </p>
                    {p.project_name && <p className="mt-0.5 text-sm text-muted">For {p.project_name}</p>}
                    <dl className="mt-3 grid gap-1 text-sm">
                      <div className="flex justify-between gap-4">
                        <dt className="text-muted">Price</dt>
                        <dd className="text-ink">
                          {money(Number(p.price), p.currency)}
                          {p.billing === "monthly" ? " a month" : ", one-off"}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-4">
                        <dt className="text-muted">Started</dt>
                        <dd className="text-ink">{plainDay(p.starts_on)}</dd>
                      </div>
                      {p.ends_on && (
                        <div className="flex justify-between gap-4">
                          <dt className="text-muted">{p.billing === "monthly" ? "Renews" : "Runs until"}</dt>
                          <dd className="text-ink">{plainDay(p.ends_on)}</dd>
                        </div>
                      )}
                      {p.status === "active" && p.next_payment && (
                        <div className="flex justify-between gap-4">
                          <dt className="text-muted">Next payment</dt>
                          <dd className="text-ink">
                            {money(Number(p.next_payment.amount), p.next_payment.currency)}
                            {p.next_payment.due_on ? `, due ${plainDay(p.next_payment.due_on)}` : ""}
                          </dd>
                        </div>
                      )}
                    </dl>
                    {p.status === "paused" && <p className="mt-3 text-sm text-muted">This plan is paused, so no payments are due right now.</p>}
                  </li>
                ))}
              </ul>
            )}
          </PortalCard>

          {(pendingReview || doneReview) && (
            <div id="review" className="scroll-mt-4">
              <PortalCard title={pendingReview ? "How did we do?" : "Thank you for your review"} icon="updates" className={pendingReview ? "border-l-4 border-l-orange" : ""}>
                {pendingReview ? (
                  <>
                    <p className="text-ink">We would be grateful for a short review of {pendingReview.project_name}. It only takes a couple of minutes.</p>
                    <p className="mt-4">
                      <a
                        href={mail(`My review of ${pendingReview.project_name}`, `Hi Joshua,\n\nHere is my review of ${pendingReview.project_name}:\n\n`)}
                        className="inline-flex min-h-11 items-center rounded-full bg-orange px-5 text-sm font-semibold text-ink transition-colors hover:bg-orange-hover"
                      >
                        Leave a review
                      </a>
                    </p>
                    <p className="mt-2 text-xs text-muted">This opens an email to us, ready for you to write in. We may ask if we can share it on our website.</p>
                  </>
                ) : (
                  <p className="text-ink">Thank you for reviewing {doneReview?.project_name}. It really helps.</p>
                )}
              </PortalCard>
            </div>
          )}
        </div>

        <div id="referrals" className="scroll-mt-4">
          <PortalCard title="Refer a business" icon="next">
            {!ref ? (
              <p role="alert" className="text-sm text-red-800">We could not load this just now. Please refresh in a moment.</p>
            ) : (
              <>
                <p className="text-ink">
                  Know a business that needs a website or help with automation? When they become a client and pay their deposit, you earn <strong>{Number(ref.percent)}%</strong> of their first project price as credit toward your next project.
                  {Number(ref.welcome_percent) > 0 && <> They get {Number(ref.welcome_percent)}% off their first project too.</>} Credit is never paid out as cash.
                </p>

                <div className="mt-4 grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-surface p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted">Referred</p>
                    <p className="mt-1 text-2xl font-semibold text-ink">{Number(ref.successful)}</p>
                    <p className="text-xs text-muted">became clients{Number(ref.pending) > 0 ? `, ${Number(ref.pending)} on the way` : ""}</p>
                  </div>
                  <div className="rounded-xl bg-surface p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted">Your credit</p>
                    {ref.balances.length === 0 ? (
                      <p className="mt-1 text-2xl font-semibold text-ink">None yet</p>
                    ) : (
                      ref.balances.map((b) => (
                        <p key={b.currency} className="mt-1 text-2xl font-semibold text-ink">
                          {money(Number(b.amount), b.currency)}
                        </p>
                      ))
                    )}
                    <p className="text-xs text-muted">for your next project</p>
                  </div>
                </div>

                <div className="mt-4">
                  <p className="flex flex-wrap items-center gap-2 text-sm text-ink">
                    <span className="font-semibold">Your level:</span> {ref.tier ? <Pill tone="good">{ref.tier}</Pill> : <span className="text-muted">Not started yet</span>}
                  </p>
                  {ref.next_tier && (
                    <>
                      <div role="progressbar" aria-label={`Progress to ${ref.next_tier.name}`} aria-valuemin={0} aria-valuemax={ref.next_tier.at} aria-valuenow={Math.min(Number(ref.successful), ref.next_tier.at)} className="mt-2 h-2.5 overflow-hidden rounded-full bg-surface">
                        <div className="h-full rounded-full bg-orange" style={{ width: `${Math.min(100, (Number(ref.successful) / ref.next_tier.at) * 100)}%` }} />
                      </div>
                      <p className="mt-1 text-xs text-muted">
                        {ref.next_tier.at - Number(ref.successful)} more to reach {ref.next_tier.name}. Levels: Member (1), Partner (3), Ambassador (5).
                      </p>
                    </>
                  )}
                </div>

                <h3 className="mt-5 text-sm text-ink">How to refer someone</h3>
                <ol className="mt-2 grid gap-2 text-sm text-ink">
                  <li className="flex gap-2.5">
                    <span aria-hidden="true" className="flex h-6 w-6 flex-none items-center justify-center rounded-full bg-orange/15 text-xs font-semibold text-orange-dark">1</span>
                    Send them the message below (change it however you like).
                  </li>
                  <li className="flex gap-2.5">
                    <span aria-hidden="true" className="flex h-6 w-6 flex-none items-center justify-center rounded-full bg-orange/15 text-xs font-semibold text-orange-dark">2</span>
                    Ask them to mention your name or business when they get in touch, so we can thank you.
                  </li>
                  <li className="flex gap-2.5">
                    <span aria-hidden="true" className="flex h-6 w-6 flex-none items-center justify-center rounded-full bg-orange/15 text-xs font-semibold text-orange-dark">3</span>
                    We will let you know when your credit is added.
                  </li>
                </ol>
                <CopyMessage message={shareMessage} mailtoHref={`mailto:?subject=${encodeURIComponent("A recommendation: WALKFLOW")}&body=${encodeURIComponent(shareMessage)}`} />
                <p className="mt-3 flex items-center gap-2 text-xs text-muted">
                  <Icon name="check" className="h-3.5 w-3.5 flex-none" />
                  We only record a referral once the person tells us who sent them. Referrals are checked by hand.
                </p>
              </>
            )}
          </PortalCard>
        </div>
      </div>
    </PortalShell>
  );
}
