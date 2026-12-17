import Link from "next/link";
import type { ReactNode } from "react";
import { addActivity, addNote, completeMeeting, type CrmResult } from "@/app/admin/(dashboard)/crm-actions";
import { ActionButton, ActionForm, Field } from "@/components/admin/crm/ActionForm";
import { SelectList } from "@/components/admin/crm/remove";
import { adminCard } from "@/components/admin/styles";
import { day, dayAndTime } from "@/lib/crm/format";
import type { Activity, Meeting, Note, Stage } from "@/lib/crm/types";
import { cx } from "@/lib/utils";

export function Card({ title, aside, children, className, id }: { title?: string; aside?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={cx(adminCard, "min-w-0 scroll-mt-24 p-5", className)}>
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
        ? "This part of the CRM is not set up yet. Run the CRM database files in supabase/migrations (0009 onwards, in order) in the Supabase SQL Editor, then refresh."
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

/** A person or business shown by its first letter. */
export function Avatar({ name }: { name: string }) {
  return (
    <span aria-hidden="true" className="grid h-10 w-10 flex-none place-items-center rounded-full bg-orange/15 text-sm font-semibold uppercase text-orange-dark">
      {name.trim().charAt(0) || "?"}
    </span>
  );
}

export function Badge({ children, tone = "open" }: { children: ReactNode; tone?: Stage["outcome"] }) {
  return <span className={cx("inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold", tones[tone])}>{children}</span>;
}

export function Tabs({ label, tabs }: { label: string; tabs: { href: string; label: string; current: boolean; count?: number }[] }) {
  return (
    <nav aria-label={label} className="mb-5 flex flex-wrap gap-1 border-b border-border">
      {tabs.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={t.current ? "page" : undefined}
          className={cx("-mb-px inline-flex min-h-10 items-center gap-2 border-b-2 px-3 text-sm font-semibold transition-colors", t.current ? "border-orange text-ink" : "border-transparent text-muted hover:text-ink")}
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
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="mt-0.5 break-words text-sm text-ink">{value}</dd>
          </div>
        ))}
    </dl>
  );
}

export function Notes({ clientId, leadId, notes, action }: { clientId: string; leadId: string | null; notes: Note[]; action?: (form: FormData) => Promise<CrmResult> }) {
  return (
    <Card title="Private notes">
      <ActionForm action={action ?? addNote.bind(null, clientId, leadId)} submitLabel="Add note" tone="dark" resetOnSuccess className="grid gap-3">
        <Field name="body" label="New note" rows={3} maxLength={8000} help="Only you see notes." required />
      </ActionForm>
      {notes.length > 0 && (
        <div className="mt-5">
          <SelectList
            kind="note"
            className="space-y-3"
            items={notes.map((n) => ({
              id: n.id,
              name: n.body.slice(0, 60),
              content: (
                <div className="rounded-xl border-l-4 border-orange bg-surface p-3.5">
                  <p className="whitespace-pre-line break-words text-sm text-ink">{n.body}</p>
                  <p className="mt-1.5 text-xs text-muted">{dayAndTime(n.created_at)}</p>
                </div>
              ),
            }))}
          />
        </div>
      )}
    </Card>
  );
}

const kindName: Record<string, string> = { call: "Call", chat: "Chat", email: "Email", stage_change: "Stage", meeting: "Meeting", system: "System", other: "Other" };

/** `readOnly`: only the history, without the form that adds to it. */
export function Timeline({ clientId, leadId, activities, readOnly }: { clientId: string; leadId: string | null; activities: Activity[]; readOnly?: boolean }) {
  return (
    <Card title="Timeline">
      {!readOnly && (
      <ActionForm action={addActivity.bind(null, clientId, leadId)} submitLabel="Add to timeline" tone="dark" resetOnSuccess className="grid gap-3 sm:grid-cols-2">
        <Field name="kind" label="Type" options={["call", "chat", "email", "other"].map((k) => ({ value: k, label: kindName[k] }))} />
        <Field name="on" label="Date" type="date" help="Leave empty for now." />
        <Field name="summary" label="What happened" rows={2} maxLength={2000} required wide />
      </ActionForm>
      )}
      {activities.length > 0 && (
        <div className="mt-5">
          <SelectList
            kind="update"
            className="space-y-4 border-l-2 border-border pl-4"
            items={activities.map((a) => ({
              id: a.id,
              name: a.summary.slice(0, 60),
              // Lines the system writes (stages, money, meetings) are the history and stay.
              actions: ["call", "chat", "email", "other"].includes(a.kind) ? ["delete"] : [],
              content: (
                <>
                  <p className="text-xs font-semibold text-muted">
                    {kindName[a.kind] ?? a.kind} · {a.kind === "stage_change" || a.kind === "system" ? dayAndTime(a.occurred_at) : day(a.occurred_at)}
                  </p>
                  <p className="mt-0.5 whitespace-pre-line break-words text-sm text-ink">{a.summary}</p>
                </>
              ),
            }))}
          />
        </div>
      )}
    </Card>
  );
}

const meetingStatus = { scheduled: "Scheduled", rescheduled: "Moved", cancelled: "Cancelled", completed: "Held" };

export function MeetingList({ meetings, empty }: { meetings: Meeting[]; empty: string }) {
  if (meetings.length === 0) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <SelectList
      kind="meeting"
      className="divide-y divide-border"
      items={meetings.map((m) => ({
        id: m.id,
        name: `${m.starts_at ? dayAndTime(m.starts_at) : "Meeting with no time"}${m.client_name ? `, ${m.client_name}` : ""}`,
        content: (
          <div className="flex flex-wrap items-center justify-between gap-3 py-3">
          <div className="min-w-0">
            <p className="break-words text-sm font-semibold text-ink">
              {m.starts_at ? dayAndTime(m.starts_at) : "No time set"}
              {m.client_name && m.client_id ? (
                <>
                  {" · "}
                  <Link href={`/admin/clients/${m.client_id}`} className="underline underline-offset-2">
                    {m.client_name}
                  </Link>
                </>
              ) : null}
            </p>
            <p className="mt-1 flex flex-wrap gap-x-3 text-sm text-muted">
              <span>{meetingStatus[m.status]}</span>
              {m.meet_link && m.status !== "cancelled" && (
                <a href={m.meet_link} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
                  Meet link
                </a>
              )}
              {m.lead_id && (
                <Link href={`/admin/leads/${m.lead_id}`} className="underline underline-offset-2">
                  Lead
                </Link>
              )}
            </p>
          </div>
          {m.status !== "cancelled" && <ActionButton action={completeMeeting.bind(null, m.id, m.status !== "completed")} label={m.status === "completed" ? "Not held" : "Mark as held"} />}
          </div>
        ),
      }))}
    />
  );
}
