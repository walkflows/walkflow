"use client";

import { useState } from "react";

/** A ready-to-send recommendation. The client can read it, copy it, or open it in their email app and change it first. */
export function CopyMessage({ message, mailtoHref }: { message: string; mailtoHref: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      setState("copied");
    } catch {
      setState("failed");
    }
  }
  return (
    <div className="mt-3">
      <p className="whitespace-pre-line rounded-xl bg-surface p-4 text-sm text-ink">{message}</p>
      <p className="mt-3 flex flex-wrap items-center gap-3">
        <button type="button" onClick={copy} className="inline-flex min-h-11 items-center rounded-full bg-orange px-5 text-sm font-semibold text-ink transition-colors hover:bg-orange-hover">
          Copy message
        </button>
        <a href={mailtoHref} className="inline-flex min-h-11 items-center rounded-full border border-border bg-white px-5 text-sm font-semibold text-ink transition-colors hover:bg-surface">
          Open in my email
        </a>
        <span role="status" className="text-sm text-muted">
          {state === "copied" ? "Copied." : state === "failed" ? "Could not copy. Please select the text and copy it." : ""}
        </span>
      </p>
    </div>
  );
}
