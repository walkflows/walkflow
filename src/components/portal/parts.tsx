import Link from "next/link";
import type { ReactNode } from "react";
import { BrandMark } from "@/components/admin/BrandMark";
import { portalSignOut } from "@/app/portal/login/actions";
import type { PortalMe } from "@/lib/portal/types";

/** Page frame for every signed-in portal page: brand, who is signed in, and a visible sign-out. */
export type PortalSection = "home" | "invoices" | "files" | "calls" | "care";
const SECTIONS: { key: PortalSection; label: string; href: string }[] = [
  { key: "home", label: "Home", href: "/portal" },
  { key: "invoices", label: "Invoices", href: "/portal/invoices" },
  { key: "files", label: "Files", href: "/portal/files" },
  { key: "calls", label: "Calls", href: "/portal/calls" },
  { key: "care", label: "Care & referrals", href: "/portal/care" },
];

export function PortalShell({ me, active, children }: { me: PortalMe; active?: PortalSection; children: ReactNode }) {
  return (
    <div className="min-h-screen">
      <a href="#portal-main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-ink">
        Skip to content
      </a>
      <header className="border-b border-border bg-white print:hidden">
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
        <nav aria-label="Portal sections" className="mx-auto w-full max-w-5xl overflow-x-auto px-5">
          <ul className="flex gap-1">
            {SECTIONS.map((x) => (
              <li key={x.key}>
                <Link
                  href={x.href}
                  aria-current={active === x.key ? "page" : undefined}
                  className={`inline-flex min-h-11 items-center border-b-2 px-3 text-sm font-semibold transition-colors ${active === x.key ? "border-orange-dark text-ink" : "border-transparent text-muted hover:text-ink"}`}
                >
                  {x.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <main id="portal-main" className="mx-auto w-full max-w-5xl px-5 py-8 sm:py-10">
        {children}
      </main>
      <footer className="mx-auto w-full max-w-5xl px-5 pb-10 text-sm text-muted print:hidden">
        Questions about your project? Reply to any email from WALKFLOW, or ask on our next call.
      </footer>
    </div>
  );
}

export type IconName = "next" | "calendar" | "updates" | "folder" | "invoice" | "check" | "spark";
const ICON_PATHS: Record<IconName, ReactNode> = {
  next: <path d="M5 12h14m-6-6 6 6-6 6" />,
  calendar: <path d="M7 3v3m10-3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z" />,
  updates: <path d="M4 5h16v11H9l-5 4V5Z" />,
  folder: <path d="M3 7a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7Z" />,
  invoice: <path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Zm3 5h6m-6 4h6" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  spark: <path d="M12 3v4m0 10v4M3 12h4m10 0h4m-3.5-6.5-2.8 2.8m-5.4 5.4-2.8 2.8m0-11 2.8 2.8m5.4 5.4 2.8 2.8" />,
};
/** Decorative icon: the words next to it carry the meaning. */
export function Icon({ name, className = "h-5 w-5" }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" className={className}>
      {ICON_PATHS[name]}
    </svg>
  );
}

export function PortalCard({ title, icon, children, className = "" }: { title: string; icon?: IconName; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-[var(--radius-xl)] border border-border bg-white p-5 shadow-[var(--shadow-soft)] sm:p-6 ${className}`}>
      <h2 className="flex items-center gap-2.5 text-lg text-ink">
        {icon && (
          <span className="flex h-8 w-8 flex-none items-center justify-center rounded-full bg-orange/15 text-orange-dark">
            <Icon name={icon} className="h-4.5 w-4.5" />
          </span>
        )}
        {title}
      </h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** A small headline number with a plain label, for the row at the top of the home page. */
export function Tile({ icon, label, value, note, href }: { icon: IconName; label: string; value: string; note?: string; href?: string }) {
  const box = "block rounded-xl bg-white/10 p-4 ring-1 ring-white/15";
  const body = (
    <>
      <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-white/70">
        <Icon name={icon} className="h-4 w-4" />
        {label}
      </p>
      <p className="mt-1.5 text-lg font-semibold text-white">{value}</p>
      {note && <p className="mt-0.5 text-xs text-white/70">{note}</p>}
    </>
  );
  return href ? (
    <Link href={href} className={`${box} transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange`}>
      {body}
    </Link>
  ) : (
    <div className={box}>{body}</div>
  );
}

/** Round progress meter. The number in the middle and the aria label say the same thing as the arc. */
export function ProgressRing({ percent, label }: { percent: number; label: string }) {
  const r = 42;
  const c = 2 * Math.PI * r;
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="relative h-28 w-28 flex-none">
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="50" cy="50" r={r} fill="none" strokeWidth="9" className="stroke-white/20" />
        <circle cx="50" cy="50" r={r} fill="none" strokeWidth="9" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c - (c * percent) / 100} className="stroke-orange" />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-2xl font-semibold text-white">{percent}%</span>
    </div>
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
