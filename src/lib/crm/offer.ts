/** Where a phase is in the offer flow, worked out from what is already recorded. Nothing extra is stored. */
import type { DocumentRow, Payment, Phase, Step } from "./types";

export const OFFER_STAGES = ["Draft", "Offer sent", "Approved", "Deposit paid", "In progress", "Delivered", "Paid"] as const;

export type OfferAction =
  | "prepare" // step 1-4 guide
  | "wait_approval"
  | "contract"
  | "deposit_invoice"
  | "wait_deposit"
  | "start"
  | "deliver"
  | "final_invoice"
  | "wait_final"
  | "done"
  | "closed";

export type OfferState = { stage: number; action: OfferAction; draftProposal: DocumentRow | null; contract: DocumentRow | null };

export function offerState(
  phase: Pick<Phase, "status" | "deposit_percent" | "price_amount">,
  steps: Pick<Step, "step_key" | "done_at">[],
  payments: Pick<Payment, "kind" | "document_id">[],
  documents: Pick<DocumentRow, "kind" | "status" | "id" | "number" | "created_at">[],
  skipContract = false,
): OfferState {
  const done = (k: string) => steps.some((s) => s.step_key === k && s.done_at !== null);
  const live = documents.filter((d) => d.status !== "void");
  const newest = (kind: string, ok: (s: string) => boolean) =>
    ([...live].filter((d) => d.kind === kind && ok(d.status)).sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null) as DocumentRow | null;
  const draftProposal = newest("proposal", (s) => s === "draft");
  const contract = newest("contract", () => true);
  const proposalSent = live.some((d) => d.kind === "proposal" && (d.status === "sent" || d.status === "accepted"));
  const delivered = phase.status === "delivered";

  let stage = 0;
  if (done("proposal_sent") || proposalSent) stage = 1;
  if (done("accepted")) stage = 2;
  if (done("deposit")) stage = 3;
  if (done("build")) stage = 4;
  if (delivered) stage = 5;
  if (done("final_payment") && (delivered || phase.deposit_percent < 100)) stage = 6;

  const invoiced = (kind: "deposit" | "final") => payments.some((p) => p.kind === kind && p.document_id !== null);
  let action: OfferAction;
  if (phase.status === "cancelled") action = "closed";
  else if (stage === 0) action = "prepare";
  else if (stage === 1) action = "wait_approval";
  else if (stage === 2) action = !contract && !skipContract ? "contract" : invoiced("deposit") ? "wait_deposit" : "deposit_invoice";
  else if (stage === 3) action = "start";
  else if (stage === 4) action = "deliver";
  else if (stage === 5) action = phase.deposit_percent === 100 || invoiced("final") ? (invoiced("final") ? "wait_final" : "done") : "final_invoice";
  else action = "done";
  return { stage, action, draftProposal, contract };
}

export const OFFER_HELP: Record<OfferAction, string> = {
  prepare: "Four short steps. Nothing reaches the client until you press Send in step 4.",
  wait_approval: "The offer is in the client's portal. When they approve it you get a Telegram alert and this screen moves on by itself.",
  contract: "The client said yes. Make the contract so the agreement is in writing. It is filled in from this phase.",
  deposit_invoice: "Ask for the deposit so the work can start. The invoice is filled in from the phase price.",
  wait_deposit: "The deposit invoice is out. When the money arrives, record it under Payments below. The next step then appears.",
  start: "The deposit is in. Mark the work as started.",
  deliver: "Work is under way. Mark it delivered when the client has it.",
  final_invoice: "The work is delivered. Send the final invoice for what is left after the deposit.",
  wait_final: "The final invoice is out. When the money arrives, record it under Payments below.",
  done: "Everything for this phase is finished and paid.",
  closed: "This phase is cancelled. Reopen it under Change this phase to continue.",
};
