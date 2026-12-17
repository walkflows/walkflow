import Link from "next/link";
import { AdminPage } from "@/components/admin/AdminPage";
import { SelectList } from "@/components/admin/crm/remove";
import { Avatar, Badge, Empty, Problem, Tabs } from "@/components/admin/crm/parts";
import { adminBtn, adminCard } from "@/components/admin/styles";
import { requireAdmin } from "@/lib/admin/auth";
import { getLists, listLeads, param } from "@/lib/crm/data";
import { day, money } from "@/lib/crm/format";
import { cx } from "@/lib/utils";

export const dynamic = "force-dynamic";

const views = [
  { id: "active", label: "All" },
  { id: "overdue", label: "Overdue follow-up" },
  { id: "review", label: "To check" },
  { id: "archived", label: "Archived" },
] as const;

const select = "min-w-0 rounded-xl border border-border bg-white px-3 py-2.5 text-sm text-ink focus:border-orange focus:outline-none focus:ring-2 focus:ring-orange/30";

export default async function LeadsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin();
  const query = await searchParams;
  const show = views.find((v) => v.id === param(query.show))?.id ?? "active";
  const filter = { show, source: param(query.source), stage: param(query.stage), search: param(query.q) };
  const [lists, result] = await Promise.all([getLists(admin), listLeads(admin, filter)]);
  const add = (
    <Link href="/admin/leads/new" className={adminBtn.primary}>
      Add lead
    </Link>
  );

  if (!lists.data || !result.data) {
    return (
      <AdminPage title="Leads">
        <Problem problem={lists.problem ?? result.problem ?? "load"} />
      </AdminPage>
    );
  }

  const { sources, stages } = lists.data;
  const { leads, counts } = result.data;
  const filtered = Boolean(filter.source || filter.stage || filter.search);
  const now = new Date().toISOString();

  return (
    <AdminPage title="Leads" description="Every enquiry and opportunity, tagged by where it came from.">
      <Tabs
        label="Lead views"
        tabs={views.map((v) => ({ href: v.id === "active" ? "/admin/leads" : `/admin/leads?show=${v.id}`, label: v.label, current: show === v.id, count: v.id === "overdue" || v.id === "review" ? counts[v.id] : undefined }))}
      />

      <form role="search" action="/admin/leads" className="mb-5 flex flex-wrap items-end gap-2">
        {show !== "active" && <input type="hidden" name="show" value={show} />}
        <label className="flex min-w-0 flex-1 basis-48 flex-col text-xs font-semibold text-muted">
          Search
          <input type="search" name="q" defaultValue={filter.search} maxLength={100} placeholder="Name, business, email or words" className={cx(select, "mt-1")} />
        </label>
        <label className="flex flex-col text-xs font-semibold text-muted">
          Source
          <select name="source" defaultValue={filter.source} className={cx(select, "mt-1")}>
            <option value="">All sources</option>
            {sources.map((s) => (
              <option key={s.key} value={s.key}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col text-xs font-semibold text-muted">
          Stage
          <select name="stage" defaultValue={filter.stage} className={cx(select, "mt-1")}>
            <option value="">All stages</option>
            {stages.map((s) => (
              <option key={s.key} value={s.key}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className={adminBtn.dark}>
          Filter
        </button>
        {filtered && (
          <Link href={show === "active" ? "/admin/leads" : `/admin/leads?show=${show}`} className={adminBtn.outline}>
            Clear
          </Link>
        )}
      </form>

      {leads.length === 0 ? (
        <Empty title={filtered || show !== "active" ? "Nothing matches" : "No leads yet"} text={filtered || show !== "active" ? "Try another view or clear the filters." : "Add your first lead by hand. Leads from your automations also appear here."}>
          {!filtered && show === "active" ? add : null}
        </Empty>
      ) : (
        <SelectList
          kind="lead"
          className={cx(adminCard, "divide-y divide-border overflow-hidden")}
          rowClassName="items-center px-2"
          items={leads.map((l) => {
            const stage = stages.find((s) => s.key === l.stage_key);
            const overdue = stage?.outcome === "open" && l.follow_up_at !== null && new Date(l.follow_up_at).toISOString() < now;
            return {
              id: l.id,
              name: l.client_name,
              content: (
                <Link href={`/admin/leads/${l.id}`} className="grid gap-x-5 gap-y-2 p-4 transition-colors hover:bg-orange/5 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto] md:items-center">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar name={l.client_name} />
                    <div className="min-w-0">
                      <p className="break-words font-semibold text-ink">{l.client_name}</p>
                      <p className="break-words text-sm text-muted">{[l.contact_name !== l.client_name ? l.contact_name : null, l.email].filter(Boolean).join(", ")}</p>
                    </div>
                  </div>
                  <div className="min-w-0">
                    {(l.next_action || l.follow_up_at) && (
                      <p className={cx("break-words text-sm", overdue ? "font-semibold text-red-700" : "text-ink")}>
                        {overdue ? "Overdue: " : ""}
                        {[l.next_action, day(l.follow_up_at)].filter(Boolean).join(", ")}
                      </p>
                    )}
                    <p className="break-words text-xs text-muted">
                      <span className="mr-1.5 inline-block rounded-full bg-orange/15 px-2 py-0.5 font-semibold text-ink">
                        {sources.find((s) => s.key === l.source_key)?.name ?? l.source_key}
                        {l.campaign ? `: ${l.campaign}` : ""}
                      </span>
                      {[`received ${day(l.received_at)}`, l.service, money(l.value_amount, l.currency)].filter(Boolean).join(", ")}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 md:justify-end">
                    {l.needs_review && <Badge>To check</Badge>}
                    <Badge tone={stage?.outcome}>{stage?.name ?? l.stage_key}</Badge>
                  </div>
                </Link>
              ),
            };
          })}
        />
      )}
      {leads.length === 300 && <p className="mt-4 text-sm text-muted">Showing the newest 300. Use the filters to find older ones.</p>}
    </AdminPage>
  );
}
