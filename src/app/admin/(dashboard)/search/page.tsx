import Link from "next/link";
import { AdminPage } from "@/components/admin/AdminPage";
import { Card, Empty, Problem } from "@/components/admin/crm/parts";
import { requireAdmin } from "@/lib/admin/auth";
import { param, search } from "@/lib/crm/data";
import type { SearchHit } from "@/lib/crm/types";

export const dynamic = "force-dynamic";

const groups = [
  { key: "clients", title: "Clients", href: (h: SearchHit) => `/admin/clients/${h.id}` },
  { key: "orders", title: "Orders", href: (h: SearchHit) => `/admin/projects/${h.project_id}#phase-${h.id}` },
  { key: "documents", title: "Invoices, proposals and contracts", href: (h: SearchHit) => `/admin/money/documents/${h.id}` },
  { key: "projects", title: "Projects", href: (h: SearchHit) => `/admin/projects/${h.id}` },
  { key: "leads", title: "Leads", href: (h: SearchHit) => `/admin/leads/${h.id}` },
] as const;

export default async function SearchPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin();
  const q = param((await searchParams).q);
  const result = q.length >= 2 ? await search(admin, q) : null;
  const found = result?.data ? groups.filter((g) => result.data[g.key].length > 0) : [];

  return (
    <AdminPage title="Search" narrow description={q.length >= 2 ? `Results for “${q}”. Up to 8 of each kind.` : "Type at least 2 letters."}>
      <div className="grid gap-5">
        {result && !result.data && <Problem problem={result.problem} />}
        {result?.data && found.length === 0 && <Empty title="Nothing found" text="Try part of a name, an email address or an invoice number." />}
        {result?.data &&
          found.map((g) => (
            <Card key={g.key} title={g.title}>
              <ul className="divide-y divide-border">
                {result.data[g.key].map((h) => (
                  <li key={h.id}>
                    <Link href={g.href(h)} className="block py-3 hover:bg-orange/5">
                      <span className="block break-words text-sm font-semibold text-ink">{h.title}</span>
                      <span className="block break-words text-sm text-muted">{h.detail}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
      </div>
    </AdminPage>
  );
}
