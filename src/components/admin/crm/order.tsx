"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { invoiceMilestone, payMilestone, planOrder, sendOffer, workMilestone, type OfferResult } from "@/app/admin/(dashboard)/crm-actions";
import { adminBtn } from "@/components/admin/styles";
import { money, plainDay } from "@/lib/crm/format";
import { ORDER_STAGES, milestoneAction, orderHelp, orderState, planProblem, presetRows, rowsFromPayments, type MilestoneDue, type PlanKey, type PlanRow } from "@/lib/crm/order";
import type { DocumentRow, Payment, Phase, Step } from "@/lib/crm/types";
import { cx } from "@/lib/utils";

const input = "mt-1 w-full rounded-xl border border-border bg-white px-3 py-2.5 text-base text-ink focus:border-orange focus:outline-none focus:ring-2 focus:ring-orange/30";
const dueOptions: { value: MilestoneDue; label: string }[] = [
  { value: "acceptance", label: "When the client accepts" },
  { value: "halfway", label: "Halfway" },
  { value: "delivery", label: "On delivery" },
  { value: "date", label: "On a date" },
];
const methods = [["bank_transfer", "Bank transfer"], ["wise", "Wise"], ["payoneer", "Payoneer"], ["upwork", "Upwork"], ["other", "Other"]] as const;
const planNames: Record<PlanKey, string> = { full: "Pay in full", "2": "2 payments", "3": "3 payments", custom: "Custom milestones" };

/** The order card's guide: where the order is, what happens next, and the one button to press. */
export function OrderPanel({ phase, steps, payments, documents, currencies, today }: { phase: Phase; steps: Step[]; payments: Payment[]; documents: DocumentRow[]; currencies: string[]; today: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<OfferResult | null>(null);
  const [email, setEmail] = useState(true);
  const [asking, setAsking] = useState<string | null>(null);
  const [paying, setPaying] = useState<{ date: string; method: string }>({ date: today, method: "bank_transfer" });
  const state = orderState(phase, steps, payments, documents);

  const [scope, setScope] = useState(phase.scope ?? "");
  const [total, setTotal] = useState(phase.price_amount !== null ? String(phase.price_amount) : "");
  const [currency, setCurrency] = useState(phase.currency ?? currencies[0] ?? "");
  const hasPlan = state.milestones.length > 0;
  const [planKey, setPlanKey] = useState<PlanKey>(hasPlan ? "custom" : "2");
  const [rows, setRows] = useState<PlanRow[]>(hasPlan ? rowsFromPayments(state.milestones) : presetRows("2", phase.price_amount !== null ? String(phase.price_amount) : ""));

  /** One click at a time; nothing is shown as done until the server says so. */
  function run(work: () => Promise<OfferResult>) {
    if (pending) return;
    setResult(null);
    setAsking(null);
    startTransition(async () => {
      try {
        const out = await work();
        setResult(out);
        if (out.ok) router.refresh();
      } catch {
        setResult({ ok: false, error: "The connection was interrupted. Refresh the page to see whether it was saved." });
      }
    });
  }

  const choosePlan = (key: PlanKey) => { setPlanKey(key); setRows(presetRows(key, total)); };
  const changeTotal = (value: string) => { setTotal(value); if (planKey !== "custom") setRows(presetRows(planKey, value)); };
  const editRow = (i: number, patch: Partial<PlanRow>) => { setPlanKey("custom"); setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r))); };
  const problem = planProblem(total, rows);
  const plan = () => ({ scope, price: total, currency, milestones: rows });
  const ask = (key: string, label: string, question: string, go: () => void) =>
    asking === key ? (
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm font-medium text-ink">{question}</span>
        <button type="button" onClick={go} disabled={pending} className={adminBtn.dark}>{pending ? "Sending…" : "Yes, send"}</button>
        <button type="button" onClick={() => setAsking(null)} className={adminBtn.outline}>No</button>
      </div>
    ) : (
      <button type="button" onClick={() => setAsking(key)} disabled={pending} className={cx(adminBtn.primary, "min-h-12 px-5")}>{label}</button>
    );
  const emailBox = (label: string) => (
    <label className="flex min-h-10 items-center gap-2.5 text-sm font-medium text-ink">
      <input type="checkbox" checked={email} onChange={(e) => setEmail(e.target.checked)} className="h-5 w-5 accent-[#A85700]" />
      {label}
    </label>
  );
  const cur = phase.currency ?? currency;

  return (
    <section aria-label={`${phase.name}: order guide`} className="grid gap-4">
      <ol className="flex flex-wrap gap-1.5" aria-label="Order status">
        {ORDER_STAGES.map((name, i) => (
          <li
            key={name}
            aria-current={i === state.stage ? "step" : undefined}
            className={cx("rounded-full px-3 py-1.5 text-xs", i === state.stage ? "bg-navy-deep font-bold text-white" : i < state.stage ? "bg-emerald-100 font-semibold text-emerald-900" : "bg-white text-muted ring-1 ring-border")}
          >
            {i < state.stage ? "✓ " : ""}
            {name}
          </li>
        ))}
      </ol>

      <div className="rounded-xl border border-orange/40 bg-orange/10 px-4 py-3">
        <p className="text-xs font-bold uppercase tracking-wide text-orange-dark">What happens next</p>
        <p className="mt-0.5 text-sm text-ink">{orderHelp(state)}</p>
      </div>

      {state.next === "plan" && (
        <div className="grid gap-4 rounded-xl border border-border bg-white p-4">
          <label className="block text-sm font-semibold text-ink">
            What is included
            <textarea className={input} rows={4} maxLength={5000} value={scope} onChange={(e) => setScope(e.target.value)} />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-semibold text-ink">
              Total price
              <input className={input} inputMode="decimal" maxLength={13} value={total} onChange={(e) => changeTotal(e.target.value)} />
            </label>
            <label className="block text-sm font-semibold text-ink">
              Currency
              <select className={input} value={currency} onChange={(e) => setCurrency(e.target.value)}>
                {[...new Set([phase.currency, ...currencies].filter((c): c is string => !!c))].map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>
          </div>
          <div>
            <p className="text-sm font-semibold text-ink">Payment plan</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {(["full", "2", "3", "custom"] as PlanKey[]).map((k) => (
                <button key={k} type="button" onClick={() => choosePlan(k)} aria-pressed={planKey === k} className={planKey === k ? adminBtn.dark : adminBtn.outline}>{planNames[k]}</button>
              ))}
            </div>
          </div>
          <ul className="grid gap-3">
            {rows.map((r, i) => (
              <li key={i} className="grid gap-2 rounded-xl border border-border p-3 sm:grid-cols-[1fr_8rem_11rem]">
                <label className="block text-xs font-semibold text-muted">
                  Name
                  <input className={input} maxLength={120} value={r.name} onChange={(e) => editRow(i, { name: e.target.value })} />
                </label>
                <label className="block text-xs font-semibold text-muted">
                  Amount
                  <input className={input} inputMode="decimal" maxLength={13} value={r.amount} onChange={(e) => editRow(i, { amount: e.target.value })} />
                </label>
                <label className="block text-xs font-semibold text-muted">
                  When due
                  <select className={input} value={r.due} onChange={(e) => editRow(i, { due: e.target.value as MilestoneDue })}>
                    {dueOptions.map((o) => (<option key={o.value} value={o.value}>{o.label}</option>))}
                  </select>
                </label>
                {r.due === "date" && (
                  <label className="block text-xs font-semibold text-muted sm:col-span-2">
                    Due date
                    <input className={input} type="date" value={r.due_on} onChange={(e) => editRow(i, { due_on: e.target.value })} />
                  </label>
                )}
                {rows.length > 1 && (
                  <div className="sm:col-span-3">
                    <button type="button" onClick={() => { setPlanKey("custom"); setRows(rows.filter((_, j) => j !== i)); }} className="text-xs font-semibold text-red-700 underline">Remove this payment</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-3">
            {rows.length < 12 && (
              <button type="button" onClick={() => { setPlanKey("custom"); setRows([...rows, { name: `Milestone ${rows.length + 1}`, amount: "", due: "delivery", due_on: "" }]); }} className={adminBtn.outline}>+ Add a payment</button>
            )}
            <p role="status" className={cx("text-sm font-medium", problem ? "text-red-700" : "text-emerald-800")}>{problem ?? "The payments add up to the total."}</p>
          </div>
          {state.stage >= 2 ? (
            <div>
              <button type="button" disabled={pending || !!problem} onClick={() => run(() => planOrder(phase.id, plan()))} className={cx(adminBtn.primary, "min-h-12 px-5")}>Save payment plan</button>
              <p className="mt-2 text-xs text-muted">This order is already agreed, so there is no offer to send. Saving the plan lists its payments as milestones.</p>
            </div>
          ) : (
            <>
          <p className="text-xs text-muted">Nothing reaches the client until you press Send offer. When they press Accept in their portal, that is the agreement.</p>
          {emailBox("Also email the client (a short note with a link to the portal)")}
          <div className="flex flex-wrap items-center gap-3">
            {ask("offer", "Send offer", "Send the offer to the client now?", () =>
              run(async () => {
                const saved = await planOrder(phase.id, plan());
                if (!saved.ok) return saved;
                return sendOffer(phase.id, email);
              }),
            )}
            {asking !== "offer" && (
              <button type="button" disabled={pending || !!problem} onClick={() => run(() => planOrder(phase.id, plan()))} className={adminBtn.outline}>Save as draft</button>
            )}
          </div>
            </>
          )}
        </div>
      )}

      {state.next !== "plan" && state.milestones.length > 0 && (
        <ul className="grid gap-2" aria-label="Milestones">
          {state.milestones.map((m, i) => {
            const action = milestoneAction(m);
            const active = i === state.activeIndex && state.next === "milestone";
            const chip = (k: number, text: string) => (
              <span className={cx("rounded-full px-2.5 py-1 text-xs", m.step > k ? "bg-emerald-100 font-semibold text-emerald-900" : m.step === k ? "bg-navy-deep font-bold text-white" : "bg-white text-muted ring-1 ring-border")}>
                {m.step > k ? "✓ " : ""}
                {text}
              </span>
            );
            return (
              <li key={m.payment.id} className="grid gap-2 rounded-xl border border-border bg-white p-3">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="font-semibold text-ink">{m.name}</p>
                    <p className="text-sm text-muted">
                      {money(m.payment.amount, m.payment.currency)} · due {/^\d{4}-/.test(m.due) ? plainDay(m.due) : m.due}
                    </p>
                  </div>
                  {state.next === "milestone" && (
                    <div className="flex flex-wrap gap-1.5">
                      {chip(0, "Invoice sent")}
                      {chip(1, "Paid")}
                      {chip(2, m.started ? "Work started" : "Work done")}
                    </div>
                  )}
                  <div>
                    {m.step === 3 && <span className="text-sm font-semibold text-emerald-800">Complete</span>}
                    {active && action?.kind === "invoice" && ask(`inv${m.payment.id}`, action.label, "Send this invoice now?", () => run(() => invoiceMilestone(m.payment.id, email)))}
                    {active && action?.kind === "work" && (
                      <button type="button" disabled={pending} onClick={() => run(() => workMilestone(m.payment.id, true))} className={cx(adminBtn.primary, "min-h-12 px-5")}>{action.label}</button>
                    )}
                    {!active && m.step < 3 && state.next === "milestone" && <span className="text-sm text-muted">Waiting for the one before</span>}
                  </div>
                </div>
                {active && action?.kind === "invoice" && emailBox("Also email the client (a short note with a link to the portal)")}
                {active && action?.kind === "paid" && (
                  <div className="flex flex-wrap items-end gap-3">
                    <label className="block text-xs font-semibold text-muted">
                      Date paid
                      <input type="date" className={input} value={paying.date} max={today} onChange={(e) => setPaying({ ...paying, date: e.target.value })} />
                    </label>
                    <label className="block text-xs font-semibold text-muted">
                      How you were paid
                      <select className={input} value={paying.method} onChange={(e) => setPaying({ ...paying, method: e.target.value })}>
                        {methods.map(([v, l]) => (<option key={v} value={v}>{l}</option>))}
                      </select>
                    </label>
                    <button type="button" disabled={pending || !paying.date} onClick={() => run(() => payMilestone(m.payment.id, paying.date, paying.method))} className={cx(adminBtn.primary, "min-h-12 px-5")}>Record payment</button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {state.next === "milestone" && (
        <p className="text-xs text-muted">Total {phase.price_amount !== null ? money(phase.price_amount, cur) : ""}. The invoice for each payment is made and filled in when you press its button.</p>
      )}

      <div aria-live="polite" role="status">
        {result?.ok && <p className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-900">{result.message}</p>}
        {result && !result.ok && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-medium text-red-800">{result.error}</p>}
      </div>
    </section>
  );
}
