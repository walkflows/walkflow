"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { FREE_CHECK_CLOSED_KEY, FreeCheckForm, rememberFreeCheck } from "@/components/free-check/FreeCheckForm";
import { freeCheck as copy } from "@/content/free-check";
import { analyticsAllowedOnHost } from "@/lib/analytics/config";
import { getConsent } from "@/lib/analytics/consent";

const SCROLL_SHARE = 0.4;
// Never interrupt the contact form, the demos, the legal page or the ad pages (which have the form built in).
const HIDDEN_ON = ["/contact", "/demos", "/privacy", "/free-check"];

const closedBefore = () => {
  try {
    return window.localStorage.getItem(FREE_CHECK_CLOSED_KEY) === "1";
  } catch {
    return false;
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

  if (!enabled || !reached || closed || !allowedHere) return null;

  const close = () => {
    rememberFreeCheck();
    setClosed(true);
  };

  const button =
    "inline-flex min-h-11 w-full items-center justify-center rounded-full bg-orange px-5 py-2.5 text-sm font-bold text-navy-deep transition-colors duration-150 hover:bg-orange-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange";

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

      {!expanded ? (
        <>
          <p className="mt-2 text-sm text-white/75">{copy.summary}</p>
          <button type="button" className={`mt-4 ${button}`} onClick={() => setExpanded(true)}>
            {copy.open}
          </button>
        </>
      ) : (
        <FreeCheckForm source="popup" focusOnShow />
      )}
    </aside>
  );
}
