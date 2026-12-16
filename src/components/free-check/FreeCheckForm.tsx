"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { FreeCheckResponse } from "@/app/api/free-check/route";
import { freeCheck as copy } from "@/content/free-check";
import { campaignPage } from "@/lib/campaign";
import type { FreeCheckSource } from "@/lib/free-check-server";

export const FREE_CHECK_CLOSED_KEY = "wf-free-check-closed-v1";

/** After closing or sending, the pop-up is not shown again in this browser. */
export const rememberFreeCheck = () => {
  try {
    window.localStorage.setItem(FREE_CHECK_CLOSED_KEY, "1");
  } catch {
    // Storage blocked: nothing to remember.
  }
};

/** The one free-check form, used by the pop-up and by the ad landing pages. */
export function FreeCheckForm({ source, focusOnShow = false }: { source: FreeCheckSource; focusOnShow?: boolean }) {
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<FreeCheckResponse | null>(null);
  const firstField = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (focusOnShow) firstField.current?.focus();
  }, [focusOnShow]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    const form = new FormData(event.currentTarget);
    setSending(true);
    setResult(null);
    try {
      const res = await fetch("/api/free-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.get("name"),
          email: form.get("email"),
          website: form.get("website"),
          marketing: form.get("marketing") === "on",
          hpField: form.get("hpField"),
          source,
          sourcePage: campaignPage(),
        }),
      });
      const data = (await res.json()) as FreeCheckResponse;
      if (data.ok) rememberFreeCheck();
      setResult(data);
    } catch {
      setResult({ ok: false, code: "uncertain" });
    } finally {
      setSending(false);
    }
  }

  const errors = result && !result.ok ? result.fieldErrors : undefined;
  const failure =
    result && !result.ok && !(errors && Object.keys(errors).length)
      ? result.code === "rate_limited"
        ? copy.rateLimited
        : result.code === "uncertain"
          ? copy.uncertain
          : copy.failed
      : null;

  const button =
    "inline-flex min-h-11 w-full items-center justify-center rounded-full bg-orange px-5 py-2.5 text-sm font-bold text-navy-deep transition-colors duration-150 hover:bg-orange-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange disabled:opacity-60";

  const field = (name: "name" | "email" | "website", label: string, type: string, autoComplete: string, max: number) => (
    <div>
      <label htmlFor={`free-check-${name}`} className="block text-sm font-semibold">
        {label}
      </label>
      <input
        id={`free-check-${name}`}
        ref={name === "name" ? firstField : undefined}
        name={name}
        type={type}
        autoComplete={autoComplete}
        maxLength={max}
        required
        aria-invalid={errors?.[name] ? true : undefined}
        aria-describedby={errors?.[name] ? `free-check-${name}-error` : undefined}
        className="mt-1 min-h-11 w-full rounded-lg border border-white/25 bg-white px-3 text-base text-ink focus-visible:outline-2 focus-visible:outline-orange"
      />
      {errors?.[name] && (
        <p id={`free-check-${name}-error`} className="mt-1 text-sm text-orange">
          {errors[name]}
        </p>
      )}
    </div>
  );

  if (result?.ok) {
    return (
      <div role="status" className="mt-3 space-y-2 text-sm">
        <p>{copy.success}</p>
        {result.tips === "confirm" && <p>{copy.confirmEmail}</p>}
        {result.tips === "failed" && <p>{copy.tipsFailed}</p>}
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="mt-3 space-y-3">
      {field("name", copy.nameLabel, "text", "name", 120)}
      {field("email", copy.emailLabel, "email", "email", 254)}
      {field("website", copy.websiteLabel, "text", "url", 200)}
      <input type="text" name="hpField" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
      <label className="flex min-h-11 items-start gap-3 text-sm text-white/80">
        <input type="checkbox" name="marketing" className="mt-1 h-5 w-5 shrink-0 accent-orange" />
        <span>{copy.marketingLabel}</span>
      </label>
      <p className="text-xs text-white/60">
        {copy.privacyNote}{" "}
        <Link href="/privacy#free-check" className="underline underline-offset-4">
          Privacy Policy
        </Link>
      </p>
      {failure && (
        <p role="alert" className="text-sm text-orange">
          {failure}
        </p>
      )}
      <button type="submit" className={button} disabled={sending}>
        {sending ? copy.sending : copy.submit}
      </button>
    </form>
  );
}
