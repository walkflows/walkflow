import Link from "next/link";
import { setReminder, setTelegram } from "@/app/admin/(dashboard)/crm-actions";
import { AdminPage } from "@/components/admin/AdminPage";
import { ActionButton } from "@/components/admin/crm/ActionForm";
import { Card, Empty, Problem } from "@/components/admin/crm/parts";
import { mailSilent } from "@/components/admin/crm/emails";
import { adminBtn, adminCard } from "@/components/admin/styles";
import { requireAdmin } from "@/lib/admin/auth";
import { getAutomation, getLists, getToday, listLeads } from "@/lib/crm/data";
import { dueHref } from "@/lib/crm/due";
import { dayAndTime, plainDay } from "@/lib/crm/format";
import type { DueItem, LeadRow, Stage } from "@/lib/crm/types";
import { cx } from "@/lib/utils";

export const dynamic = "force-dynamic";

const quiet = "inline-flex min-h-9 items-center rounded-lg px-2.5 text-sm font-medium text-muted transition-colors hover:bg-surface hover:text-ink disabled:opacity-60";

/** Where every lead stands right now. Each part opens that stage's leads. */
function Stages({ stages, leads }: { stages: Stage[]; leads: LeadRow[] }) {
  return (
    <nav aria-label="Leads by stage" className={cx(adminCard, "grid grid-cols-2 gap-px overflow-hidden bg-border sm:grid-cols-3 xl:grid-cols-6")}>
      {stages.map((s) => {
        const count = leads.filter((l) => l.stage_key === s.key).length;
        return (
          <Link key={s.key} href={`/admin/leads?stage=${s.key}`} className="relative bg-white px-4 pb-4 pt-3.5 transition-colors hover:bg-orange/5">
            <span className="block text-sm text-muted">{s.name}</span>
            <span className="mt-1 block text-2xl font-semibold tabular-nums text-ink">{count}</span>
            <span aria-hidden="true" className={cx("absolute inset-x-0 bottom-0 h-1", count === 0 ? "bg-transparent" : s.outcome === "won" ? "bg-green-600" : s.outcome === "lost" ? "bg-border" : "bg-orange")} />
          </Link>
        );
      })}
    </nav>
  );
}

function Items({ title, items, urgent }: { title: string; items: DueItem[]; urgent?: boolean }) {
  if (items.length === 0) return null;
  return (
    <Card title={`${title} (${items.length})`} className={urgent ? "border-l-4 border-l-red-600" : undefined}>
      <ul className="divide-y divide-border">
        {items.map((i) => (
          <li key={i.key} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
            <div className="min-w-0">
              <Link href={dueHref(i)} className="break-words text-sm font-semibold text-ink underline-offset-2 hover:underline">
                {i.title}
              </Link>
              <p className="break-words text-sm text-muted">{[i.detail, plainDay(i.due_on)].filter(Boolean).join(", ")}</p>
            </div>
            <span className="flex flex-wrap items-center gap-1">
              <ActionButton action={setReminder.bind(null, i.key, null)} label="Done" ariaLabel={`Done: ${i.title}`} />
              <ActionButton action={setReminder.bind(null, i.key, 1)} label="Tomorrow" ariaLabel={`Remind me tomorrow: ${i.title}`} className={quiet} />
              <ActionButton action={setReminder.bind(null, i.key, 3)} label="In 3 days" ariaLabel={`Remind me in 3 days: ${i.title}`} className={quiet} />
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export default async function TodayPage() {
  const admin = await requireAdmin();
  const [result, lists, leadResult, automation] = await Promise.all([getToday(admin), getLists(admin), listLeads(admin, { show: "active", source: "", stage: "", search: "" }), getAutomation(admin)]);
  const stages = lists.data && leadResult.data ? <Stages stages={lists.data.stages} leads={leadResult.data.leads} /> : null;
  const add = (
    <Link href="/admin/leads/new" className={adminBtn.primary}>
      Add lead
    </Link>
  );

  if (!result.data) {
    return (
      <AdminPage title="Today" greet actions={add}>
        <div className="grid gap-5">
          {stages}
          <Problem problem={result.problem} />
        </div>
      </AdminPage>
    );
  }
  const { items, today, telegram_on, last_sent_at, failed_arrivals } = result.data;
  const leads = items.filter((i) => i.kind === "lead_new");
  const calls = items.filter((i) => i.kind === "meeting");
  const rest = items.filter((i) => i.kind !== "lead_new" && i.kind !== "meeting");

  return (
    <AdminPage title="Today" greet description={`${plainDay(today)}, Lagos time. Done hides a reminder; it does not change the lead or project.`} actions={add}>
      {failed_arrivals > 0 && (
        <p role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {failed_arrivals} automatic {failed_arrivals === 1 ? "arrival" : "arrivals"} could not be saved in the last 7 days.{" "}
          <Link href="/admin/automation" className="font-semibold underline underline-offset-2">
            See which
          </Link>
        </p>
      )}
      {automation.data && mailSilent(automation.data) && (
        <p role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          Automatic emails are on, but the automation has not asked for any in the last 15 minutes. Check that n8n is running.
        </p>
      )}
      <div className="grid gap-5">
        {stages}
        {items.length === 0 && <Empty title="You are up to date" text="New leads, calls, follow-ups and deadlines will appear here." />}
        <Items title="Overdue" urgent items={rest.filter((i) => i.due_on < today)} />
        <div className="grid items-start gap-5 empty:hidden xl:grid-cols-2">
          <Items title="Calls today and tomorrow" items={calls} />
          <Items title="New leads" items={leads} />
          <Items title="Due today" items={rest.filter((i) => i.due_on === today)} />
          <Items title="Coming up" items={rest.filter((i) => i.due_on > today)} />
        </div>
        <div className={cx(adminCard, "flex flex-wrap items-center justify-between gap-3 px-5 py-3.5")}>
          <p className="text-sm text-ink">
            <span className="font-semibold">Telegram messages {telegram_on ? "are on" : "are off"}.</span>{" "}
            <span className="text-muted">
              {telegram_on ? "An alert for each lead that arrives by itself, and a summary each morning from 8:00." : "Nothing is sent."}
              {last_sent_at ? ` Last sent ${dayAndTime(last_sent_at)}.` : ""}
            </span>
          </p>
          <ActionButton action={setTelegram.bind(null, !telegram_on)} label={telegram_on ? "Switch off" : "Switch on"} ariaLabel={`${telegram_on ? "Switch off" : "Switch on"} Telegram messages`} />
        </div>
      </div>
    </AdminPage>
  );
}
