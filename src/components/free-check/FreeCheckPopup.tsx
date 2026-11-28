"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { FreeCheckResponse } from "@/app/api/free-check/route";
import { freeCheck as copy } from "@/content/free-check";
import { analyticsAllowedOnHost } from "@/lib/analytics/config";
import { getConsent } from "@/lib/analytics/consent";

const KEY = "wf-free-check-closed-v1";
const SCROLL_SHARE = 0.4;
// Never interrupt the contact form, the demos or the legal page.
const HIDDEN_ON = ["/contact", "/demos", "/privacy"];

const closedBefore = () => {
  try {
    return window.localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
};
const remember = () => {
  try {
    window.localStorage.setItem(KEY, "1");
  } catch {
    // Storage blocked: it stays closed until the page is reloaded.
  }
};

/**
 * A small, non-blocking card: appears after the visitor has scrolled, opens into a
 * form only on request, and stays away once closed or submitted. Shown only when
 * the server has its email settings.
 */
export function FreeCheckPopup() {
  const pathname = usePathname();
  const [enabled, setEnabled] = useState(false);
  const [reached, setReached] = useState(false);
  const [closed, setClosed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<FreeCheckResponse | null>(null);
  const firstField = useRef<HTMLInputElement>(null);
  const allowedHere = !HIDDEN_ON.some((p) => pathname.startsWith(p));

  useEffect(() => {
    if (closedBefore()) return;
    fetch("/api/free-check")
      .then((r) => r.json())
      .then((d: { enabled?: boolean }) => setEnabled(d.enabled === true))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!enabled || reached || !allowedHere) return;
    const onScroll = () => {
      // Wait until the cookie question has been answered, so two panels never stack.
      if (analyticsAllowedOnHost(window.location.hostname) && getConsent() === "unset") return;
      const room = document.documentElement.scrollHeight - window.innerHeight;
      if (room > 0 && window.scrollY / room >= SCROLL_SHARE) setReached(true);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [enabled, reached, allowedHere]);

  useEffect(() => {
    if (expanded) firstField.current?.focus();
  }, [expanded]);

  if (!enabled || !reached || closed || !allowedHere) return null;

  const close = () => {
    remember();
    setClosed(true);
  };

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
        }),
      });
      const data = (await res.json()) as FreeCheckResponse;
      if (data.ok) remember();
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

  return (
    <aside
      aria-labelledby="free-check-title"
      onKeyDown={(e) => e.key === "Escape" && close()}
      className="fixed inset-x-4 bottom-24 z-50 max-h-[calc(100dvh-7rem)] overflow-y-auto rounded-2xl border border-orange/40 bg-navy-deep p-5 text-white shadow-[var(--shadow-card)] sm:left-auto sm:right-6 sm:w-[23rem]"
    >
      <button
        type="button"
        onClick={close}
        aria-label="Close the free website check offer"
        className="absolute right-2 top-2 flex h-11 w-11 items-center justify-center rounded-full text-2xl leading-none text-white/70 hover:text-white focus-visible:outline-2 focus-visible:outline-orange"
      >
        ×
      </button>
      <p className="text-xs font-bold uppercase tracking-wide text-orange">{copy.eyebrow}</p>
      <h2 id="free-check-title" className="mt-1 pr-10 text-lg leading-snug">
        {copy.heading}
      </h2>

      {result?.ok ? (
        <div role="status" className="mt-3 space-y-2 text-sm">
          <p>{copy.success}</p>
          {result.tips === "confirm" && <p>{copy.confirmEmail}</p>}
          {result.tips === "failed" && <p>{copy.tipsFailed}</p>}
        </div>
      ) : !expanded ? (
        <>
          <p className="mt-2 text-sm text-white/75">{copy.summary}</p>
          <button type="button" className={`mt-4 ${button}`} onClick={() => setExpanded(true)}>
            {copy.open}
          </button>
        </>
      ) : (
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
      )}
    </aside>
  );
}
