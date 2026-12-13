/**
 * Orders and milestones. An "order" is a project phase and a "milestone" is one of its payments (supabase/migrations/0035).
 * Everything here is worked out from records that already exist; nothing extra is stored for the status.
 */
import type { DocumentRow, Payment, Phase, Step } from "./types";

export const ORDER_STAGES = ["Draft", "Offer sent", "Accepted", "In progress", "Delivered", "Paid"] as const;
export type MilestoneDue = "acceptance" | "halfway" | "delivery" | "date";
export type PlanKey = "full" | "2" | "3" | "custom";
export type PlanRow = { name: string; amount: string; due: MilestoneDue; due_on: string };

/** "Phase 2" is shown as "Order 2". A name you typed yourself is left alone. */
export const orderName = (phase: Pick<Phase, "name" | "number">): string => phase.name.replace(/^Phase (\d+)$/, "Order $1");

export const DUE_LABEL: Record<MilestoneDue, string> = { acceptance: "when the client accepts", halfway: "halfway", delivery: "on delivery", date: "on a date" };

const kindRank = { deposit: 0, extra: 1, other: 2, final: 3, care: 9 } as const;
const kindName = { deposit: "First payment", final: "Final payment", extra: "Extra payment", other: "Payment", care: "Care plan payment" } as const;

export type Milestone = {
  payment: Payment;
  name: string;
  due: string;
  /** 0 = no invoice yet, 1 = invoice sent, 2 = paid, 3 = work done. */
  step: 0 | 1 | 2 | 3;
  /** The first milestone is due on acceptance, so its last step reads "Work started". */
  started: boolean;
};

export type OrderNext = "plan" | "wait_offer" | "milestone" | "none" | "closed";
export type OrderState = { stage: number; milestones: Milestone[]; activeIndex: number; next: OrderNext; draftProposal: DocumentRow | null };

const sortKey = (p: Payment) => [p.milestone_pos ?? 99, kindRank[p.kind] ?? 5];
export function orderState(
  phase: Pick<Phase, "status" | "deposit_percent">,
  steps: Pick<Step, "step_key" | "done_at">[],
  payments: Payment[],
  documents: Pick<DocumentRow, "kind" | "status" | "id" | "number" | "created_at" | "total" | "currency">[],
): OrderState {
  const done = (k: string) => steps.some((s) => s.step_key === k && s.done_at !== null);
  const live = documents.filter((d) => d.status !== "void");
  const draftProposal = ([...live].filter((d) => d.kind === "proposal" && d.status === "draft").sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null) as DocumentRow | null;
  const offerSent = done("proposal_sent") || live.some((d) => d.kind === "proposal" && (d.status === "sent" || d.status === "accepted"));
  const accepted = done("accepted");

  const rows = payments.filter((p) => p.kind !== "care" && p.phase_id !== null).sort((a, b) => {
    const [ap, ak] = sortKey(a), [bp, bk] = sortKey(b);
    return ap - bp || ak - bk || (a.created_at ?? "").localeCompare(b.created_at ?? "");
  });
  const milestones: Milestone[] = rows.map((p, i) => {
    const first = p.milestone_due ? p.milestone_due === "acceptance" : p.kind === "deposit";
    const due = p.milestone_due
      ? p.milestone_due === "date" && p.due_on ? p.due_on : DUE_LABEL[p.milestone_due as MilestoneDue] ?? ""
      : p.kind === "deposit" ? DUE_LABEL.acceptance : p.kind === "final" ? DUE_LABEL.delivery : p.due_on ?? "";
    const step = p.work_done_at ? 3 : p.paid_on ? 2 : p.document_id ? 1 : 0;
    return { payment: p, name: p.milestone_name ?? (rows.length === 1 && p.kind !== "deposit" ? "Full payment" : kindName[p.kind]), due, step: step as 0 | 1 | 2 | 3, started: first && i === 0 };
  });

  let stage = 0;
  if (offerSent) stage = 1;
  if (accepted) {
    stage = 2;
    const all = milestones.length > 0;
    if (milestones.some((m) => m.step >= 2)) stage = 3;
    if (all && (milestones.every((m) => m.step === 3) || phase.status === "delivered")) stage = 4;
    if (all && milestones.every((m) => m.payment.paid_on) && (milestones.every((m) => m.step === 3) || phase.status === "delivered")) stage = 5;
  }

  const activeIndex = milestones.findIndex((m) => m.step < 3);
  let next: OrderNext;
  if (phase.status === "cancelled") next = "closed";
  else if (!offerSent && !accepted) next = "plan";
  else if (!accepted) next = "wait_offer";
  else if (milestones.length === 0) next = "plan";
  else next = activeIndex >= 0 ? "milestone" : "none";
  return { stage, milestones, activeIndex, next, draftProposal };
}

export function milestoneAction(m: Milestone): { label: string; kind: "invoice" | "paid" | "work" } | null {
  if (m.step === 0) return { label: "Send invoice", kind: "invoice" };
  if (m.step === 1) return { label: "Record payment", kind: "paid" };
  if (m.step === 2) return { label: m.started ? "Mark work started" : "Mark work done", kind: "work" };
  return null;
}

export function orderHelp(state: OrderState): string {
  switch (state.next) {
    case "plan": return "Say what is included, the total and how it is paid. Then press Send offer. The client accepts it in their portal, and that is the agreement.";
    case "wait_offer": return "The offer is in the client's portal. When they accept it you get a Telegram alert and this card moves on by itself.";
    case "closed": return "This order is cancelled. Reopen it under Advanced to continue.";
    case "none": return "Everything for this order is done and paid.";
    case "milestone": {
      const m = state.milestones[state.activeIndex];
      const a = milestoneAction(m);
      if (!a) return "";
      if (a.kind === "invoice") return `Next: send the invoice for "${m.name}". It is filled in for you.`;
      if (a.kind === "paid") return `Next: when the money for "${m.name}" arrives, record the payment.`;
      return `Next: ${m.started ? "mark the work started" : "mark the work done"} for "${m.name}".`;
    }
  }
}

// ---- payment plan presets (amounts in cents so nothing drifts) ----
const cents = (s: string): number | null => (/^\d+(\.\d{1,2})?$/.test(s.trim()) ? Math.round(Number(s) * 100) : null);
export const fmtAmount = (c: number): string => (c % 100 === 0 ? String(c / 100) : (c / 100).toFixed(2));

export function presetRows(key: PlanKey, total: string): PlanRow[] {
  const t = cents(total);
  const split = (parts: [string, number, MilestoneDue][]): PlanRow[] => {
    let left = t ?? 0;
    return parts.map(([name, pct, due], i) => {
      const c = i === parts.length - 1 ? left : Math.round(((t ?? 0) * pct) / 100);
      left -= c;
      return { name, amount: t === null ? "" : fmtAmount(c), due, due_on: "" };
    });
  };
  if (key === "full") return split([["Full payment", 100, "acceptance"]]);
  if (key === "2") return split([["First payment (to start)", 50, "acceptance"], ["Final payment (on delivery)", 50, "delivery"]]);
  if (key === "3") return split([["First payment (to start)", 40, "acceptance"], ["Middle payment (halfway)", 30, "halfway"], ["Final payment (on delivery)", 30, "delivery"]]);
  return split([["Milestone 1", 34, "acceptance"], ["Milestone 2", 33, "halfway"], ["Milestone 3", 33, "delivery"]]);
}

/** null = fine, otherwise the plain-English reason the plan cannot be sent yet. */
export function planProblem(total: string, rows: PlanRow[]): string | null {
  const t = cents(total);
  if (t === null || t <= 0) return "Enter the total price.";
  if (rows.length < 1 || rows.length > 12) return "A plan has between 1 and 12 payments.";
  let sum = 0;
  for (const [i, r] of rows.entries()) {
    const c = cents(r.amount);
    if (!r.name.trim()) return `Payment ${i + 1}: give it a name.`;
    if (c === null || c <= 0) return `Payment ${i + 1}: enter an amount.`;
    if (r.due === "date" && !r.due_on) return `Payment ${i + 1}: choose the due date.`;
    sum += c;
  }
  return sum === t ? null : `The payments add up to ${fmtAmount(sum)} but the total is ${fmtAmount(t)}.`;
}

export const rowsFromPayments = (ms: Milestone[]): PlanRow[] =>
  ms.map((m) => ({ name: m.name, amount: fmtAmount(Math.round(Number(m.payment.amount) * 100)), due: (m.payment.milestone_due as MilestoneDue | null) ?? (m.payment.kind === "deposit" ? "acceptance" : "delivery"), due_on: m.payment.milestone_due === "date" ? m.payment.due_on ?? "" : "" }));
