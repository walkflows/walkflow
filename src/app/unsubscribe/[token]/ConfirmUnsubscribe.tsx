"use client";

import { useActionState } from "react";
import { confirmUnsubscribe, type UnsubscribeOutcome } from "./actions";

const words: Record<Exclude<UnsubscribeOutcome, "idle">, { title: string; text: string }> = {
  done: { title: "You’re unsubscribed.", text: "We won’t send you any more follow-up emails." },
  invalid: { title: "This link isn’t working.", text: "It may be incomplete. If you would like us to stop following up, just reply to the email and we will stop." },
  error: { title: "Something went wrong.", text: "We could not record your request just now. Please try again in a few minutes, or reply to the email and we will stop." },
};

export function ConfirmUnsubscribe({ token, validLink }: { token: string; validLink: boolean }) {
  const [outcome, action, pending] = useActionState(confirmUnsubscribe, validLink ? "idle" : "invalid");
  if (outcome !== "idle") {
    const { title, text } = words[outcome];
    return (
      <div role={outcome === "done" ? "status" : "alert"}>
        <h1 className="font-heading text-2xl text-ink sm:text-3xl">{title}</h1>
        <p className="mt-4 text-lg leading-relaxed text-ink">{text}</p>
        {outcome === "error" && (
          <form action={action} className="mt-6">
            <input type="hidden" name="token" value={token} />
            <button type="submit" disabled={pending} className="rounded-lg bg-orange px-6 py-3 font-bold text-navy-deep hover:bg-orange-hover disabled:opacity-60">
              Try again
            </button>
          </form>
        )}
      </div>
    );
  }
  return (
    <form action={action}>
      <h1 className="font-heading text-2xl text-ink sm:text-3xl">Do you want to stop follow-up emails from WALKFLOW?</h1>
      <input type="hidden" name="token" value={token} />
      <button type="submit" disabled={pending} className="mt-6 rounded-lg bg-orange px-6 py-3 text-base font-bold text-navy-deep hover:bg-orange-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-60">
        {pending ? "Please wait…" : "Confirm unsubscribe"}
      </button>
    </form>
  );
}
