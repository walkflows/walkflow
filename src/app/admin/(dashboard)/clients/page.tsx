import Link from "next/link";
import { AdminPage } from "@/components/admin/AdminPage";
import { SelectList } from "@/components/admin/crm/remove";
import { Badge, Empty, Problem, Tabs } from "@/components/admin/crm/parts";
import { adminBtn, adminCard } from "@/components/admin/styles";
import { requireAdmin } from "@/lib/admin/auth";
import { listClients, param } from "@/lib/crm/data";
import { cx } from "@/lib/utils";

export const dynamic = "force-dynamic";

// Step 11F: real clients first (the default view); prospects have their own tab.
const views = [
  { id: "client", label: "Clients" },
  { id: "prospect", label: "Prospects" },
  { id: "past", label: "Past" },
  { id: "active", label: "All" },
  { id: "archived", label: "Archived" },
] as const;
const defaultView = "client";

export default async function ClientsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin();
  const query = await searchParams;
  const show = views.find((v) => v.id === param(query.show))?.id ?? defaultView;
  const search = param(query.q);
  const result = await listClients(admin, show, search);

  return (
    <AdminPage title="Clients" description="Your clients. Prospects (people you have a lead with but no agreed work yet) are under their own tab.">
      {!result.data ? (
        <Problem problem={result.problem} />
      ) : (
        <>
          <Tabs label="Client views" tabs={views.map((v) => ({ href: v.id === defaultView ? "/admin/clients" : `/admin/clients?show=${v.id}`, label: v.label, current: show === v.id }))} />
          <form role="search" action="/admin/clients" className="mb-5 flex flex-wrap items-end gap-2">
            {show !== defaultView && <input type="hidden" name="show" value={show} />}
            <label className="flex min-w-0 flex-1 basis-56 flex-col text-xs font-semibold text-muted">
              Search
              <input type="search" name="q" defaultValue={search} maxLength={100} placeholder="Name, email, number or country" className="mt-1 rounded-xl border border-border bg-white px-3 py-2.5 text-sm text-ink focus:border-orange focus:outline-none focus:ring-2 focus:ring-orange/30" />
            </label>
            <button type="submit" className={adminBtn.dark}>
              Search
            </button>
          </form>
          {result.data.length === 0 ? (
            <Empty title={search || show !== defaultView ? "Nothing matches" : "No clients yet"} text={search || show !== defaultView ? "Try another view or search. Prospects are under their own tab." : "Convert a prospect with the Convert to client button, or add work agreed off-site."}>
              {!search && show === defaultView ? (
                <Link href="/admin/leads/new" className={adminBtn.primary}>
                  Add lead
                </Link>
              ) : null}
            </Empty>
          ) : (
            <SelectList
              kind="client"
              className="grid gap-3 md:grid-cols-2"
              items={result.data.map((c) => ({
                id: c.id,
                name: c.name,
                content: (
                  <Link href={`/admin/clients/${c.id}`} className={cx(adminCard, "block h-full p-4 transition-colors hover:border-orange")}>
                    <div className="flex items-start justify-between gap-2">
                      <p className="min-w-0 break-words font-semibold text-ink">{c.name}</p>
                      <Badge tone={c.status === "client" ? "won" : c.status === "past" ? "lost" : "open"}>{c.status === "client" ? "Client" : c.status === "past" ? "Past" : "Prospect"}</Badge>
                    </div>
                    <p className="mt-1 break-words text-sm text-muted">{[c.contact_name !== c.name ? c.contact_name : null, c.email].filter(Boolean).join(" · ")}</p>
                    <p className="mt-1 text-xs text-muted">{[c.country, `${c.lead_count} ${c.lead_count === 1 ? "lead" : "leads"}`].filter(Boolean).join(" · ")}</p>
                  </Link>
                ),
              }))}
            />
          )}
        </>
      )}
    </AdminPage>
  );
}
