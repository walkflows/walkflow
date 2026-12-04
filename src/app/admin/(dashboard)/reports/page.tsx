import Link from "next/link";
import { AdminPage } from "@/components/admin/AdminPage";
import { Card, Problem, Tabs } from "@/components/admin/crm/parts";
import { adminCard } from "@/components/admin/styles";
import { requireAdmin } from "@/lib/admin/auth";
import { getReport, param } from "@/lib/crm/data";
import { dueHref } from "@/lib/crm/due";
import { money, plainDay, today } from "@/lib/crm/format";
import type { Report } from "@/lib/crm/types";
import { cx } from "@/lib/utils";

export const dynamic = "force-dynamic";

const periods = [
  { id: "month", label: "This month" },
  { id: "quarter", label: "Last 90 days" },
  { id: "year", label: "This year" },
  { id: "all", label: "All time" },
] as const;

function start(period: (typeof periods)[number]["id"], now: string): string | null {
  if (period === "month") return `${now.slice(0, 7)}-01`;
  if (period === "year") return `${now.slice(0, 4)}-01-01`;
  if (period === "quarter") return new Date(Date.parse(`${now}T00:00:00Z`) - 89 * 86_400_000).toISOString().slice(0, 10);
  return null;
}

const percent = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : "–");
const monthName = (date: string) => new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));

/** A thin bar for comparing sizes at a glance. The number beside it carries the value, so it is hidden from readers. */
function Bar({ value, max }: { value: number; max: number }) {
  return (
    <span aria-hidden="true" className="mt-1.5 block h-2">
      <span className="block h-2 rounded-r bg-orange-dark" style={{ width: `${max > 0 ? Math.max(1, (value / max) * 100) : 0}%` }} />
    </span>
  );
}

function Sources({ sources }: { sources: Report["sources"] }) {
  const max = Math.max(0, ...sources.map((s) => s.leads));
  const total = sources.reduce((t, s) => ({ leads: t.leads + s.leads, won: t.won + s.won, lost: t.lost + s.lost, open: t.open + s.open }), { leads: 0, won: 0, lost: 0, open: 0 });
  const cell = "py-2.5 pl-2 text-right align-top tabular-nums sm:pl-4";
  const row = (name: string, s: typeof total, bar: boolean) => (
    <tr key={name} className={cx("border-t border-border", !bar && "font-semibold")}>
      <th scope="row" className={cx("w-full py-2.5 text-left align-top", bar ? "font-normal" : "font-semibold")}>
        <span className="break-words">{name}</span>
        {bar && <Bar value={s.leads} max={max} />}
      </th>
      <td className={cell}>{s.leads}</td>
      <td className={cell}>{s.won}</td>
      <td className={cell}>{s.lost}</td>
      <td className={cx(cell, "hidden sm:table-cell")}>{s.open}</td>
      <td className={cell}>{percent(s.won, s.leads)}</td>
    </tr>
  );
  return (
    <Card title="Leads by source">
      {sources.length === 0 ? (
        <p className="text-sm text-muted">No leads arrived in this period.</p>
      ) : (
        <>
          <table className="w-full border-collapse text-sm text-ink">
            <thead>
              <tr className="text-muted">
                <th scope="col" className="pb-2 text-left font-medium">Source</th>
                <th scope="col" className="pb-2 pl-2 text-right font-medium sm:pl-4">Leads</th>
                <th scope="col" className="pb-2 pl-2 text-right font-medium sm:pl-4">Won</th>
                <th scope="col" className="pb-2 pl-2 text-right font-medium sm:pl-4">Lost</th>
                <th scope="col" className="hidden pb-2 pl-4 text-right font-medium sm:table-cell">Open</th>
                <th scope="col" className="pb-2 pl-2 text-right font-medium sm:pl-4">Rate</th>
              </tr>
            </thead>
            <tbody>
              {sources.map((s) => row(s.name, s, true))}
              {sources.length > 1 && row("All sources", total, false)}
            </tbody>
          </table>
          <p className="mt-3 text-xs text-muted">Rate: leads won out of all leads that arrived in the period, including those still open.</p>
        </>
      )}
    </Card>
  );
}

function Months({ months }: { months: Report["months"] }) {
  const currencies = [...new Set(months.map((m) => m.currency))];
  return (
    <Card title="Received by month, last 12 months">
      {months.length === 0 ? (
        <p className="text-sm text-muted">No payments have been recorded as received.</p>
      ) : (
        <div className="grid gap-5">
          {currencies.map((c) => {
            const rows = months.filter((m) => m.currency === c);
            const max = Math.max(...rows.map((m) => m.received));
            return (
              <div key={c}>
                {currencies.length > 1 && <h3 className="mb-1 text-sm font-semibold text-ink">{c}</h3>}
                <ul className="divide-y divide-border">
                  {rows.map((m) => (
                    <li key={m.month} className="py-2.5 first:pt-0 last:pb-0">
                      <p className="flex justify-between gap-3 text-sm text-ink">
                        <span>{monthName(m.month)}</span>
                        <span className="tabular-nums">{money(m.received, c)}</span>
                      </p>
                      <Bar value={m.received} max={max} />
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
          <p className="text-xs text-muted">Months with nothing received are not listed.</p>
        </div>
      )}
    </Card>
  );
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin();
  const asked = param((await searchParams).period);
  const period = periods.find((p) => p.id === asked)?.id ?? "year";
  const result = await getReport(admin, start(period, today()));
  const description = "Where your leads come from, what you have received, and what is late.";
  if (!result.data) {
    return (
      <AdminPage title="Reports" description={description}>
        <Problem problem={result.problem} />
      </AdminPage>
    );
  }
  const { sources, money: totals, months, referrals, overdue } = result.data;

  return (
    <AdminPage title="Reports" description={description}>
      <Tabs label="Report period" tabs={periods.map((p) => ({ href: p.id === "year" ? "/admin/reports" : `/admin/reports?period=${p.id}`, label: p.label, current: period === p.id }))} />
      {totals.length > 0 && (
        <ul className="mb-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {totals.map((t) => (
            <li key={t.currency} className={cx(adminCard, "p-5")}>
              <h2 className="text-sm text-muted">Received, {t.currency}</h2>
              <p className="mt-1 break-words text-2xl font-semibold tabular-nums text-ink">{money(t.received, t.currency)}</p>
              <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t border-border pt-3 text-sm">
                <dt className="text-muted">Fees</dt>
                <dd className="text-right tabular-nums text-ink">{money(t.fees, t.currency)}</dd>
                <dt className="text-muted">Your costs</dt>
                <dd className="text-right tabular-nums text-ink">{money(t.costs, t.currency)}</dd>
                <dt className="font-semibold text-ink">Left over</dt>
                <dd className="text-right font-semibold tabular-nums text-ink">{money(t.left_over, t.currency)}</dd>
              </dl>
            </li>
          ))}
        </ul>
      )}
      {totals.length === 0 && <p className={cx(adminCard, "mb-5 px-5 py-3.5 text-sm text-muted")}>No money or costs recorded in this period.</p>}

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <div className="grid min-w-0 gap-5">
          <Sources sources={sources} />
          <Card title="Referrals">
            <p className="text-sm text-ink">
              {referrals.recorded} recorded in this period, {referrals.successful} with a paid deposit.
            </p>
            <Link href="/admin/referrals" className="mt-2 inline-block text-sm font-semibold text-ink underline underline-offset-2">
              Open referrals
            </Link>
          </Card>
        </div>
        <div className="grid min-w-0 gap-5">
          <Card title={`Overdue now (${overdue.length})`} className={overdue.length ? "border-l-4 border-l-red-600" : undefined}>
            {overdue.length === 0 ? (
              <p className="text-sm text-muted">Nothing is overdue.</p>
            ) : (
              <ul className="divide-y divide-border">
                {overdue.map((i) => (
                  <li key={i.key} className="py-3 first:pt-0 last:pb-0">
                    <Link href={dueHref(i)} className="break-words text-sm font-semibold text-ink underline-offset-2 hover:underline">
                      {i.title}
                    </Link>
                    <p className="break-words text-sm text-muted">{[i.detail, plainDay(i.due_on)].filter(Boolean).join(", ")}</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Months months={months} />
        </div>
      </div>
    </AdminPage>
  );
}
