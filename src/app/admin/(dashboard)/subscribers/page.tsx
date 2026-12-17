import Link from "next/link";
import { AdminPage } from "@/components/admin/AdminPage";
import { SelectList } from "@/components/admin/crm/remove";
import { Avatar, Badge, Card, Empty, Problem, Tabs } from "@/components/admin/crm/parts";
import { adminBtn, adminCard } from "@/components/admin/styles";
import { requireAdmin } from "@/lib/admin/auth";
import { getSubscribers, param } from "@/lib/crm/data";
import { day, dayAndTime, olderThanADay } from "@/lib/crm/format";
import type { SubscriberStatus } from "@/lib/crm/types";
import { cx } from "@/lib/utils";

export const dynamic = "force-dynamic";

const views = [
  { id: "all", label: "All" },
  { id: "subscribed", label: "Subscribed" },
  { id: "unsubscribed", label: "Unsubscribed" },
  { id: "blocked", label: "Blocked" },
  { id: "leads", label: "Also leads" },
  { id: "others", label: "Not leads" },
] as const;

const statusText: Record<SubscriberStatus, string> = { subscribed: "Subscribed", unsubscribed: "Unsubscribed or left the list", blocked: "Blocked by Brevo" };
const input = "min-w-0 rounded-xl border border-border bg-white px-3 py-2.5 text-sm text-ink focus:border-orange focus:outline-none focus:ring-2 focus:ring-orange/30";

export default async function SubscribersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin();
  const query = await searchParams;
  const show = views.find((v) => v.id === param(query.show))?.id ?? "all";
  const search = param(query.q);
  const result = await getSubscribers(admin, show, search);
  const description = "Everyone on your Brevo email list, copied here every 15 minutes. Nothing you do here changes Brevo.";
  if (!result.data) {
    return (
      <AdminPage title="Subscribers" description={description}>
        <Problem problem={result.problem} />
      </AdminPage>
    );
  }
  const { rows, counts, synced } = result.data;
  const late = olderThanADay(synced);
  const href = (v: string) => (v === "all" ? "/admin/subscribers" : `/admin/subscribers?show=${v}`);

  return (
    <AdminPage
      title="Subscribers"
      description={description}
      actions={
        <a href={`/admin/subscribers/export${show === "all" ? "" : `?show=${show}`}`} className={adminBtn.outline}>
          Download as spreadsheet
        </a>
      }
    >
      {!synced ? (
        <p className="mb-5 rounded-xl border border-orange bg-orange/10 px-4 py-3 text-sm font-medium text-ink">The Brevo sync has not finished yet, so this list is empty. Set it up with the steps in docs/crm-step-10-brevo-sync.md.</p>
      ) : (
        <p className={cx("mb-5 text-sm", late ? "font-semibold text-red-700" : "text-muted")}>
          Last synced {dayAndTime(synced)}.{late ? " That is more than a day ago. Check the Brevo Sync workflow in n8n." : ""}
        </p>
      )}
      <Card title="At a glance" className="mb-5">
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {[
            ["Subscribed", counts.subscribed],
            ["Unsubscribed", counts.unsubscribed],
            ["Blocked", counts.blocked],
            ["Also leads", counts.leads],
          ].map(([label, n]) => (
            <div key={label}>
              <dt className="text-xs font-semibold text-muted">{label}</dt>
              <dd className="font-heading text-2xl font-bold text-ink">{n}</dd>
            </div>
          ))}
        </dl>
      </Card>

      <Tabs label="Subscriber views" tabs={views.map((v) => ({ href: href(v.id), label: v.label, current: show === v.id }))} />
      <form role="search" action="/admin/subscribers" className="mb-5 flex flex-wrap items-end gap-2">
        {show !== "all" && <input type="hidden" name="show" value={show} />}
        <label className="flex min-w-0 flex-1 basis-48 flex-col text-xs font-semibold text-muted">
          Search
          <input type="search" name="q" defaultValue={search} maxLength={100} placeholder="Name or email" className={cx(input, "mt-1")} />
        </label>
        <button type="submit" className={adminBtn.dark}>
          Search
        </button>
        {search && (
          <Link href={href(show)} className={adminBtn.outline}>
            Clear
          </Link>
        )}
      </form>

      {rows.length === 0 ? (
        <Empty title={search || show !== "all" ? "Nothing matches" : "No subscribers yet"} text={search || show !== "all" ? "Try another view or clear the search." : "People appear here after they confirm from the email Brevo sends them."} />
      ) : (
        <SelectList
          kind="subscriber"
          className={cx(adminCard, "divide-y divide-border overflow-hidden")}
          rowClassName="items-center px-2"
          items={rows.map((r) => ({
            id: r.id,
            name: r.name || r.email,
            actions: r.id ? ["delete"] : [],
            content: (
              <div className="flex flex-wrap items-center justify-between gap-3 p-2">
              <div className="flex min-w-0 items-center gap-3">
                <Avatar name={r.name || r.email} />
                <div className="min-w-0">
                  <p className="break-words font-semibold text-ink">{r.name || r.email}</p>
                  <p className="break-words text-sm text-muted">{[r.name ? r.email : null, r.joined ? `joined ${day(r.joined)}` : null].filter(Boolean).join(", ")}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={r.status === "subscribed" ? "won" : r.status === "blocked" ? "lost" : "open"}>{statusText[r.status]}</Badge>
                {r.lead_id ? (
                  <Link href={`/admin/leads/${r.lead_id}`} className={adminBtn.outline}>
                    Open lead
                  </Link>
                ) : (
                  <span className="text-xs text-muted">Not a lead</span>
                )}
              </div>
              </div>
            ),
          }))}
        />
      )}
      {rows.length === 500 && <p className="mt-4 text-sm text-muted">Showing the newest 500. Use the search, or download the spreadsheet for everyone.</p>}
    </AdminPage>
  );
}
