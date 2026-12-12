import Link from "next/link";
import type { ReactNode } from "react";
import { BrandMark } from "@/components/admin/BrandMark";
import { portalSignOut } from "@/app/portal/login/actions";
import type { PortalMe } from "@/lib/portal/types";

/** Page frame for every signed-in portal page: brand, who is signed in, and a visible sign-out. */
export function PortalShell({ me, children }: { me: PortalMe; children: ReactNode }) {
  return (
    <div className="min-h-screen">
      <a href="#portal-main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-ink">
        Skip to content
      </a>
      <header className="border-b border-border bg-white">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-5 py-3">
          <Link href="/portal" className="flex items-center gap-3 font-heading text-lg font-bold text-ink">
            <BrandMark className="h-9 w-9" />
            <span>
              <span className="text-orange-dark">WALK</span>FLOW
            </span>
          </Link>
          <div className="flex items-center gap-3">
            <p className="hidden max-w-[16rem] truncate text-sm text-muted sm:block" title={me.email}>
              {me.client_name}
            </p>
            <form action={portalSignOut}>
              <button type="submit" className="inline-flex min-h-11 items-center rounded-full border border-border px-4 text-sm font-semibold text-ink transition-colors hover:bg-surface">
                Sign out
              </button>
            </form>
          </div>
        </div>
      </header>
      <main id="portal-main" className="mx-auto w-full max-w-5xl px-5 py-8 sm:py-10">
        {children}
      </main>
      <footer className="mx-auto w-full max-w-5xl px-5 pb-10 text-sm text-muted">
        Questions about your project? Reply to any email from WALKFLOW, or ask on our next call.
      </footer>
    </div>
  );
}

export function PortalCard({ title, children, className = "" }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-[var(--radius-md)] border border-border bg-white p-5 shadow-[var(--shadow-soft)] sm:p-6 ${className}`}>
      <h2 className="font-heading text-base font-semibold text-ink">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** A status pill. Wording carries the meaning; colour is only a hint. */
export function Pill({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "good" | "attention" }) {
  const tones = {
    neutral: "bg-surface text-ink border-border",
    good: "bg-green-50 text-green-900 border-green-200",
    attention: "bg-orange/15 text-ink border-orange/40",
  };
  return <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${tones[tone]}`}>{children}</span>;
}
