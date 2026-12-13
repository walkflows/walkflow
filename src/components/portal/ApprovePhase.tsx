"use client";

import { useActionState, useState } from "react";
import { approvePhase, type ApproveState } from "@/app/portal/projects/[id]/actions";

const initial: ApproveState = { status: "idle", message: "" };

/**
 * Two deliberate steps so nobody approves by accident: "Approve this phase" opens a summary of exactly what they are agreeing to,
 * then they type their name, tick the box and press "Yes, I approve". The answer is only shown as done after the database confirms it.
 */
export function ApprovePhase({
  projectId,
  phaseId,
  documentId,
  phaseName,
  priceText,
  depositText,
  questionHref,
}: {
  projectId: string;
  phaseId: string;
  documentId: string;
  phaseName: string;
  priceText: string | null;
  depositText: string | null;
  questionHref: string;
}) {
  const [state, action, pending] = useActionState(approvePhase, initial);
  const [open, setOpen] = useState(false);

  if (state.status === "done") {
    return (
      <div role="status" className="mt-4 rounded-xl border border-green-200 bg-green-50 px-4 py-4 text-green-900">
        <p className="font-semibold">{state.already ? "This phase is already approved." : "Thank you. Your approval is recorded."}</p>
        {!state.already && <p className="mt-1 text-sm">Joshua has been told and will be in touch about the next step.</p>}
      </div>
    );
  }

  return (
    <div className="mt-4 rounded-xl border border-orange/40 bg-orange/10 p-4">
      <p className="font-semibold text-ink">Your turn</p>
      <p className="mt-1 text-sm text-ink">Have a look at the proposal above. When you are happy to go ahead, approve this phase. If you have a question first, just ask.</p>
      {!open ? (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-expanded={false}
            className="inline-flex min-h-11 items-center rounded-full bg-orange px-5 text-sm font-semibold text-ink transition-colors hover:bg-orange-hover"
          >
            Approve this phase
          </button>
          <a href={questionHref} className="inline-flex min-h-11 items-center text-sm font-semibold text-orange-dark underline underline-offset-2">
            I have a question first
          </a>
        </div>
      ) : (
        <form action={action} className="mt-4 grid gap-4 rounded-xl bg-white p-4 ring-1 ring-border">
          <input type="hidden" name="project" value={projectId} />
          <input type="hidden" name="phase" value={phaseId} />
          <input type="hidden" name="document" value={documentId} />
          <div>
            <p className="font-semibold text-ink">You are approving: {phaseName}</p>
            {priceText && (
              <p className="mt-1 text-sm text-muted">
                Price {priceText}
                {depositText ? `, ${depositText}` : ""}.
              </p>
            )}
            <p className="mt-1 text-sm text-muted">Approving means you agree to go ahead on the terms in the proposal. Nothing is charged by clicking this; Joshua will send the invoice separately.</p>
          </div>
          <div>
            <label htmlFor={`approve-name-${phaseId}`} className="block text-sm font-semibold text-ink">
              Type your full name to approve
            </label>
            <input
              id={`approve-name-${phaseId}`}
              name="name"
              type="text"
              autoComplete="name"
              required
              minLength={2}
              maxLength={300}
              aria-describedby={state.status === "error" ? `approve-error-${phaseId}` : undefined}
              className="mt-1.5 w-full rounded-lg border border-border bg-white px-4 py-3 text-base text-ink"
            />
          </div>
          <label className="flex items-start gap-3 text-sm text-ink">
            <input type="checkbox" name="agree" value="yes" required className="mt-1 h-5 w-5 flex-none accent-[var(--color-orange-dark)]" />
            <span>I have read the proposal and I am happy for WALKFLOW to go ahead with this phase.</span>
          </label>
          {state.status === "error" && (
            <p id={`approve-error-${phaseId}`} role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              {state.message}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={pending}
              className="inline-flex min-h-11 items-center rounded-full bg-orange px-5 text-sm font-semibold text-ink transition-colors hover:bg-orange-hover disabled:pointer-events-none disabled:opacity-60"
            >
              {pending ? "Recording…" : "Yes, I approve"}
            </button>
            <button type="button" onClick={() => setOpen(false)} disabled={pending} className="inline-flex min-h-11 items-center text-sm font-semibold text-muted underline underline-offset-2">
              Not yet
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
