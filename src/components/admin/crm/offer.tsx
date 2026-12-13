"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { createContract, prepareOffer, sendOffer, sendPhaseInvoice, setPhase, startPhaseWork, type OfferResult } from "@/app/admin/(dashboard)/crm-actions";
import { adminBtn } from "@/components/admin/styles";
import { money } from "@/lib/crm/format";
import { OFFER_HELP, OFFER_STAGES, offerState } from "@/lib/crm/offer";
import type { DocumentRow, Payment, Phase, Step } from "@/lib/crm/types";
import { cx } from "@/lib/utils";

const input = "mt-1 w-full rounded-xl border border-border bg-white px-3 py-2.5 text-base text-ink focus:border-orange focus:outline-none focus:ring-2 focus:ring-orange/30";

/** The plain-English guide for one phase: where it is, what happens next, and the one button to press. */
export function PhaseOffer({ phase, steps, payments, documents, currencies }: { phase: Phase; steps: Step[]; payments: Payment[]; documents: DocumentRow[]; currencies: string[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<OfferResult | null>(null);
  const [skip, setSkip] = useState(false);
  const [email, setEmail] = useState(true);
  const [asking, setAsking] = useState<string | null>(null);
  const state = offerState(phase, steps, payments, documents, skip);
  const [wizard, setWizard] = useState<1 | 2 | 3 | 4>(state.draftProposal ? 2 : 1);
  const [form, setForm] = useState({
    scope: phase.scope ?? "",
    price: phase.price_amount !== null ? String(phase.price_amount) : "",
    currency: phase.currency ?? currencies[0] ?? "",
    deposit: String(phase.deposit_percent),
    valid: "",
  });

  /** One click at a time. A second click is ignored while the first is running, and nothing is shown as done until the server says so. */
  function run(work: () => Promise<OfferResult | { ok: true } | { ok: false; error: string }>, then?: () => void) {
    if (pending) return;
    setResult(null);
    setAsking(null);
    startTransition(async () => {
      try {
        const out = await work();
        if (out.ok) {
          const message = "message" in out ? out.message : "Done.";
          setResult({ ok: true, message });
          then?.();
          const href = "href" in out ? out.href : undefined;
          if (href) router.push(href);
          else router.refresh();
        } else setResult({ ok: false, error: out.error });
      } catch {
        setResult({ ok: false, error: "The connection was interrupted. Refresh the page to see whether it was saved." });
      }
    });
  }

  const prepare = () => {
    const data = new FormData();
    data.set("scope", form.scope);
    data.set("price_amount", form.price);
    data.set("currency", form.currency);
    data.set("deposit_percent", form.deposit);
    data.set("valid_until", form.valid);
    run(() => prepareOffer(phase.id, data), () => setWizard(2));
  };

  const big = (label: string, onClick: () => void, tone: "primary" | "dark" = "primary") => (
    <button type="button" onClick={onClick} disabled={pending} className={cx(adminBtn[tone], "min-h-12 px-5")}>
      {pending ? "Working…" : label}
    </button>
  );
  const confirmRow = (key: string, label: string, question: string, go: () => void, extra?: ReactNode) =>
    asking === key ? (
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm font-medium text-ink">{question}</span>
        <button type="button" onClick={go} disabled={pending} className={adminBtn.dark}>{pending ? "Sending…" : "Yes, send"}</button>
        <button type="button" onClick={() => setAsking(null)} className={adminBtn.outline}>No</button>
      </div>
    ) : (
      <div className="flex flex-wrap items-center gap-4">
        {big(label, () => setAsking(key))}
        {extra}
      </div>
    );
  const emailBox = (
    <label className="flex min-h-10 items-center gap-2.5 text-sm font-medium text-ink">
      <input type="checkbox" checked={email} onChange={(e) => setEmail(e.target.checked)} className="h-5 w-5 accent-[#A85700]" />
      Also email the client (a short note with a link to the portal)
    </label>
  );

  const price = Number(form.price);
  const depositAmount = Number.isFinite(price) ? Math.round(price * Number(form.deposit)) / 100 : 0;
  const steps4 = ["1 Scope and price", "2 Proposal", "3 Preview", "4 Send"] as const;
  const a = state.action;

  return (
    <section aria-label={`${phase.name}: offer guide`} className="grid gap-4 rounded-2xl border border-border bg-surface p-4">
      <ol className="flex flex-wrap gap-1.5" aria-label="Phase status">
        {OFFER_STAGES.map((name, i) => (
          <li
            key={name}
            aria-current={i === state.stage ? "step" : undefined}
            className={cx(
              "rounded-full px-3 py-1.5 text-xs",
              i === state.stage ? "bg-navy-deep font-bold text-white" : i < state.stage ? "bg-emerald-100 font-semibold text-emerald-900" : "bg-white text-muted ring-1 ring-border",
            )}
          >
            {i < state.stage ? "✓ " : ""}
            {name}
          </li>
        ))}
      </ol>

      <div className="rounded-xl border border-orange/40 bg-orange/10 px-4 py-3">
        <p className="text-xs font-bold uppercase tracking-wide text-orange-dark">What happens next</p>
        <p className="mt-0.5 text-sm text-ink">{OFFER_HELP[a]}</p>
      </div>

      {a === "prepare" && (
        <div className="grid gap-4 rounded-xl border border-border bg-white p-4">
          <div className="flex flex-wrap gap-2">
            {steps4.map((label, i) => (
              <button
                key={label}
                type="button"
                onClick={() => setWizard((i + 1) as 1 | 2 | 3 | 4)}
                aria-current={wizard === i + 1 ? "step" : undefined}
                className={cx("min-h-10 rounded-lg px-3 text-sm", wizard === i + 1 ? "bg-navy-deep font-bold text-white" : "border border-border bg-white text-ink")}
              >
                {label}
              </button>
            ))}
          </div>

          {wizard === 1 && (
            <div className="grid gap-3 sm:grid-cols-2">
              <h3 className="col-span-full text-base font-semibold text-ink">Step 1 of 4: scope, price and deposit</h3>
              <label className="col-span-full block text-sm font-semibold text-ink">
                What the client gets
                <textarea className={input} rows={4} maxLength={5000} value={form.scope} onChange={(e) => setForm({ ...form, scope: e.target.value })} />
              </label>
              <label className="block text-sm font-semibold text-ink">
                Phase price
                <input className={input} inputMode="decimal" maxLength={13} value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
              </label>
              <label className="block text-sm font-semibold text-ink">
                Currency
                <select className={input} value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
                  {[...new Set([phase.currency, ...currencies].filter((c): c is string => !!c))].map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label className="block text-sm font-semibold text-ink">
                Deposit (percent, 0 to 100)
                <input className={input} inputMode="numeric" maxLength={3} value={form.deposit} onChange={(e) => setForm({ ...form, deposit: e.target.value })} />
              </label>
              <label className="block text-sm font-semibold text-ink">
                Offer valid until <span className="font-normal text-muted">(optional, default 30 days)</span>
                <input className={input} type="date" value={form.valid} onChange={(e) => setForm({ ...form, valid: e.target.value })} />
              </label>
              <p className="col-span-full text-xs text-muted">Nothing is sent yet. This only fills in the proposal.</p>
              <div className="col-span-full">{big("Create the proposal →", prepare)}</div>
            </div>
          )}

          {wizard === 2 && (
            <div className="grid gap-3">
              <h3 className="text-base font-semibold text-ink">Step 2 of 4: the proposal</h3>
              {state.draftProposal ? (
                <>
                  <p className="rounded-xl border border-dashed border-border bg-surface p-3 text-sm text-ink">
                    <strong>{state.draftProposal.number}</strong> (draft) · {money(state.draftProposal.total, state.draftProposal.currency)}. Written for you from step 1.
                    The client cannot see it yet.
                  </p>
                  <p className="text-xs text-muted">
                    Want different wording? <Link href={`/admin/money/documents/${state.draftProposal.id}`} className="font-semibold underline">Open the proposal</Link>, change it and come back.
                  </p>
                  <div>{big("Looks right → preview", () => setWizard(3))}</div>
                </>
              ) : (
                <p className="text-sm text-muted">No proposal yet. Go back to step 1 and press “Create the proposal”.</p>
              )}
            </div>
          )}

          {wizard === 3 && (
            <div className="grid gap-3">
              <h3 className="text-base font-semibold text-ink">Step 3 of 4: preview</h3>
              <div className="overflow-hidden rounded-xl border-2 border-navy-deep">
                <p className="bg-navy-deep px-3 py-2 text-xs text-white">Preview only: this is roughly what the client will see</p>
                <div className="grid gap-1.5 p-4">
                  <p className="text-xs font-bold uppercase tracking-wide text-orange-dark">{phase.name} · needs your approval</p>
                  <p className="text-lg font-bold text-ink">{state.draftProposal ? money(state.draftProposal.total, state.draftProposal.currency) : "No proposal yet"}</p>
                  <p className="whitespace-pre-line break-words text-sm text-ink">{phase.scope ?? form.scope}</p>
                  {phase.deposit_percent > 0 && state.draftProposal && (
                    <p className="text-sm text-muted">
                      A deposit of {phase.deposit_percent}% ({money(Math.round(state.draftProposal.total * phase.deposit_percent) / 100, state.draftProposal.currency)}) follows after approval.
                    </p>
                  )}
                  <span className="mt-1 inline-block w-fit rounded-lg bg-navy-deep px-4 py-2 text-sm font-bold text-white">Review and approve</span>
                </div>
              </div>
              <div>{big("All good → go to Send", () => setWizard(4))}</div>
            </div>
          )}

          {wizard === 4 && (
            <div className="grid gap-3">
              <h3 className="text-base font-semibold text-ink">Step 4 of 4: send</h3>
              <p className="text-sm text-ink">One click does all of this for you:</p>
              <ul className="list-disc space-y-0.5 pl-5 text-sm text-ink">
                <li>shares the project with the client (if it was private)</li>
                <li>shares this phase</li>
                <li>marks the proposal as sent and shows it in their portal</li>
                <li>emails them a short note, if the box below is ticked</li>
              </ul>
              {emailBox}
              {state.draftProposal ? (
                confirmRow("offer", "Send offer to client", "Send the offer to the client now?", () => run(() => sendOffer(phase.id, email)))
              ) : (
                <p className="text-sm text-red-700">Create the proposal first (step 1).</p>
              )}
            </div>
          )}
        </div>
      )}

      {a === "contract" && (
        <div className="grid gap-2 rounded-xl border border-border bg-white p-4">
          <h3 className="text-base font-semibold text-ink">The client approved. Next: contract</h3>
          <p className="text-sm text-muted">The contract is filled in from this phase and recorded as sent. The client portal does not show contracts, so you print or send it from its page, then mark it signed.</p>
          <div className="flex flex-wrap items-center gap-4">
            {big("Create contract", () => run(() => createContract(phase.id)))}
            <button type="button" onClick={() => setSkip(true)} className="text-sm font-semibold text-orange-dark underline">No contract for this phase</button>
          </div>
        </div>
      )}

      {a === "deposit_invoice" && (
        <div className="grid gap-3 rounded-xl border border-border bg-white p-4">
          <h3 className="text-base font-semibold text-ink">Next: deposit invoice</h3>
          {state.contract && state.contract.status !== "signed" && (
            <p className="text-sm text-muted">
              Contract {state.contract.number} is {state.contract.status}. <Link href={`/admin/money/documents/${state.contract.id}`} className="font-semibold underline">Open it</Link> to mark it signed when it comes back.
            </p>
          )}
          <p className="text-sm text-muted">Filled in from the phase: {phase.deposit_percent}% of {phase.price_amount !== null ? money(phase.price_amount, phase.currency) : "the price"}. Nothing to type.</p>
          {emailBox}
          {confirmRow("deposit", "Send deposit invoice", "Send the deposit invoice now?", () => run(() => sendPhaseInvoice(phase.id, "deposit", email)))}
        </div>
      )}

      {a === "start" && <div className="rounded-xl border border-border bg-white p-4">{big("Start work", () => run(() => startPhaseWork(phase.id)))}</div>}

      {a === "deliver" && (
        <div className="rounded-xl border border-border bg-white p-4">
          {confirmRow("deliver", "Mark delivered", "Mark this phase as delivered?", () => run(() => setPhase(phase.id, "delivered")))}
        </div>
      )}

      {a === "final_invoice" && (
        <div className="grid gap-3 rounded-xl border border-border bg-white p-4">
          <h3 className="text-base font-semibold text-ink">Delivered. Next: final invoice</h3>
          <p className="text-sm text-muted">Filled in as the price minus the deposit. Nothing to type.</p>
          {emailBox}
          {confirmRow("final", "Send final invoice", "Send the final invoice now?", () => run(() => sendPhaseInvoice(phase.id, "final", email)))}
        </div>
      )}

      <div aria-live="polite" role="status">
        {result?.ok && <p className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-900">{result.message}</p>}
        {result && !result.ok && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-medium text-red-800">{result.error}</p>}
      </div>
    </section>
  );
}
