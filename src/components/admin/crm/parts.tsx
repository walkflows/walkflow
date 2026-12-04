import Link from "next/link";
import type { ReactNode } from "react";
import { addActivity, addNote } from "@/app/admin/(dashboard)/crm-actions";
import { ActionForm, Field } from "@/components/admin/crm/ActionForm";
import { adminCard } from "@/components/admin/styles";
import { day, dayAndTime } from "@/lib/crm/format";
import type { Activity, Note, Stage } from "@/lib/crm/types";
import { cx } from "@/lib/utils";

export function Card({ title, aside, children, className }: { title?: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx(adminCard, "min-w-0 p-5", className)}>
      {(title || aside) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          {title && <h2 className="text-base font-bold text-ink">{title}</h2>}
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

export function Problem({ problem }: { problem: "setup" | "load" }) {
  return (
    <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
      {problem === "setup"
        ? "The CRM is not set up yet. Run supabase/migrations/0009_crm_foundations.sql and then 0010_crm_leads_clients.sql in the Supabase SQL Editor, then refresh."
        : "The CRM could not be loaded. Please refresh."}
    </p>
  );
}

export function Empty({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  return (
    <section className={cx(adminCard, "px-6 py-12 text-center")}>
      <h2 className="text-lg font-bold text-ink">{title}</h2>
      <p className="mx-auto mt-2 max-w-sm text-sm text-muted">{text}</p>
      {children && <div className="mt-5 flex justify-center">{children}</div>}
    </section>
  );
}

const tones = { open: "bg-orange/15 text-orange-dark", won: "bg-green-100 text-green-900", lost: "bg-surface text-muted ring-1 ring-border" };

export function Badge({ children, tone = "open" }: { children: ReactNode; tone?: Stage["outcome"] }) {
  return <span className={cx("inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold", tones[tone])}>{children}</span>;
}

export function Tabs({ label, tabs }: { label: string; tabs: { href: string; label: string; current: boolean; count?: number }[] }) {
  return (
    <nav aria-label={label} className="mb-5 flex flex-wrap gap-2">
      {tabs.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={t.current ? "page" : undefined}
          className={cx("inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition-colors", t.current ? "border-navy-deep bg-navy-deep text-white" : "border-border bg-white text-ink hover:bg-surface")}
        >
          {t.label}
          {t.count ? <span className="rounded-full bg-orange px-1.5 text-[0.7rem] font-bold leading-5 text-navy-deep">{t.count}</span> : null}
        </Link>
      ))}
    </nav>
  );
}

/** Label and value pairs; empty values are left out. */
export function Details({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {items
        .filter(([, value]) => value !== null && value !== undefined && value !== "")
        .map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</dt>
            <dd className="mt-0.5 break-words text-sm text-ink">{value}</dd>
          </div>
        ))}
    </dl>
  );
}

export function Notes({ clientId, leadId, notes }: { clientId: string; leadId: string | null; notes: Note[] }) {
  return (
    <Card title="Private notes">
      <ActionForm action={addNote.bind(null, clientId, leadId)} submitLabel="Add note" tone="dark" resetOnSuccess className="grid gap-3">
        <Field name="body" label="New note" rows={3} maxLength={8000} help="Only you see notes." required />
      </ActionForm>
      {notes.length > 0 && (
        <ul className="mt-5 space-y-3">
          {notes.map((n) => (
            <li key={n.id} className="rounded-xl border-l-4 border-orange bg-surface p-3.5">
              <p className="whitespace-pre-line break-words text-sm text-ink">{n.body}</p>
              <p className="mt-1.5 text-xs text-muted">{dayAndTime(n.created_at)}</p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

const kindName: Record<string, string> = { call: "Call", chat: "Chat", email: "Email", stage_change: "Stage", meeting: "Meeting", system: "System", other: "Other" };

export function Timeline({ clientId, leadId, activities }: { clientId: string; leadId: string | null; activities: Activity[] }) {
  return (
    <Card title="Timeline">
      <ActionForm action={addActivity.bind(null, clientId, leadId)} submitLabel="Add to timeline" tone="dark" resetOnSuccess className="grid gap-3 sm:grid-cols-2">
        <Field name="kind" label="Type" options={["call", "chat", "email", "other"].map((k) => ({ value: k, label: kindName[k] }))} />
        <Field name="on" label="Date" type="date" help="Leave empty for now." />
        <Field name="summary" label="What happened" rows={2} maxLength={2000} required wide />
      </ActionForm>
      {activities.length > 0 && (
        <ol className="mt-5 space-y-4 border-l-2 border-border pl-4">
          {activities.map((a) => (
            <li key={a.id}>
              <p className="text-xs font-semibold text-muted">
                {kindName[a.kind] ?? a.kind} · {a.kind === "stage_change" || a.kind === "system" ? dayAndTime(a.occurred_at) : day(a.occurred_at)}
              </p>
              <p className="mt-0.5 whitespace-pre-line break-words text-sm text-ink">{a.summary}</p>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
