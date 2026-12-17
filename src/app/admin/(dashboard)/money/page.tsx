import Link from "next/link";
import { AdminPage } from "@/components/admin/AdminPage";
import { CarePlanList, CareSummary } from "@/components/admin/crm/care";
import { DocumentList, NewDocumentLinks, PaymentList } from "@/components/admin/crm/money";
import { SelectList } from "@/components/admin/crm/remove";
import { Card, Empty, Problem, Tabs } from "@/components/admin/crm/parts";
import { adminBtn, adminCard } from "@/components/admin/styles";
import { requireAdmin } from "@/lib/admin/auth";
import { getArchived, getCare, getLists, getMoney, param } from "@/lib/crm/data";
import { day, money } from "@/lib/crm/format";
import { cx } from "@/lib/utils";

export const dynamic = "force-dynamic";

const views = [
  { id: "due", label: "Money due" },
  { id: "paid", label: "Received" },
  { id: "documents", label: "Documents" },
  { id: "care", label: "Care plans" },
  { id: "archived", label: "Archived" },
] as const;

export default async function MoneyPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin();
  const asked = param((await searchParams).show);
  const show = views.find((v) => v.id === asked)?.id ?? "due";
  const [lists, result, care, archive] = await Promise.all([getLists(admin), getMoney(admin), getCare(admin), show === "archived" ? getArchived(admin) : null]);
  const problem = result.problem ?? lists.problem ?? care.problem;
  const description = "A record of what clients owe you and what you have received. It does not collect money.";

  if (problem || !result.data || !lists.data || !care.data) {
    return (
      <AdminPage title="Money" description={description}>
        <Problem problem={problem ?? "load"} />
      </AdminPage>
    );
  }
  const { today, totals, due, paid, documents } = result.data;
  const overdue = due.filter((p) => p.due_on !== null && p.due_on < today).length;

  return (
    <AdminPage title="Money" description={description} actions={<NewDocumentLinks />}>
      {totals.length > 0 && (
        <ul className="mb-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {totals.map((t) => (
            <li key={t.currency} className={cx(adminCard, "p-5", t.overdue > 0 && "border-l-4 border-l-red-600")}>
              <h2 className="text-sm text-muted">{t.currency}</h2>
              <p className="mt-1 break-words text-2xl font-semibold tabular-nums text-ink">{money(t.due, t.currency)}</p>
              <p className="text-sm text-muted">
                due{t.overdue > 0 ? <span className="font-semibold text-red-700">, {money(t.overdue, t.currency)} overdue</span> : null}
              </p>
              <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t border-border pt-3 text-sm">
                <dt className="text-muted">Received this month</dt>
                <dd className="text-right tabular-nums text-ink">{money(t.paid_month, t.currency)}</dd>
                <dt className="text-muted">Received this year</dt>
                <dd className="text-right tabular-nums text-ink">{money(t.paid_year, t.currency)}</dd>
                <dt className="text-muted">Fees this year</dt>
                <dd className="text-right tabular-nums text-ink">{money(t.fees_year, t.currency)}</dd>
              </dl>
            </li>
          ))}
        </ul>
      )}
      <Tabs
        label="Money views"
        tabs={views.map((v) => ({
          href: v.id === "due" ? "/admin/money" : `/admin/money?show=${v.id}`,
          label: v.label,
          current: show === v.id,
          count: v.id === "due" && overdue ? overdue : v.id === "care" && care.data.ending_soon ? care.data.ending_soon : undefined,
        }))}
      />
      {show === "archived" ? (
        archive?.data ? (
          <div className="grid gap-5">
            <Card title="Voided (not counted in totals)">
              {archive.data.voided.length === 0 ? (
                <p className="text-sm text-muted">Nothing has been voided.</p>
              ) : (
                <SelectList
                  kind="voided"
                  className="divide-y divide-border"
                  rowClassName="items-center"
                  items={archive.data.voided.map((v) => ({
                    id: v.id,
                    name: `${v.label}, ${v.client_name}`,
                    actions: ["restore"],
                    content: (
                      <p className="break-words py-3 text-sm text-ink">
                        <span className="font-semibold">{v.label}</span> · {v.client_name}
                        {v.amount !== null && v.currency ? ` · ${money(v.amount, v.currency)}` : ""}
                        <span className="block text-muted">Voided {day(v.created_at)}</span>
                      </p>
                    ),
                  }))}
                />
              )}
            </Card>
            <Card title="Archived payments (still counted)">
              <PaymentList payments={archive.data.payments} today={today} currencies={lists.data.currencies} links archived empty="No archived payments." />
            </Card>
            <Card title="Archived documents">
              <DocumentList documents={archive.data.documents} showClient archived empty="No archived documents." />
            </Card>
          </div>
        ) : (
          <Problem problem={archive?.problem ?? "load"} />
        )
      ) : show === "care" ? (
        <Card>
          <CareSummary view={care.data} />
          <CarePlanList plans={care.data.plans} today={care.data.today} currencies={lists.data.currencies} showClient showProject empty="No care plans yet. Start one from a project’s Care card or a client’s page." />
        </Card>
      ) : totals.length === 0 && documents.length === 0 ? (
        <Empty title="No money records yet" text="Open a project and press Money to add its deposit and final payment, or create a proposal or invoice.">
          <Link href="/admin/projects" className={adminBtn.primary}>
            Open projects
          </Link>
        </Empty>
      ) : (
        <Card>
          {show === "due" && <PaymentList payments={due} today={today} currencies={lists.data.currencies} links empty="Nothing is waiting to be paid." />}
          {show === "paid" && <PaymentList payments={paid} today={today} currencies={lists.data.currencies} links empty="No payments recorded as received yet." />}
          {show === "documents" && <DocumentList documents={documents} showClient empty="No proposals, contracts or invoices yet." />}
        </Card>
      )}
    </AdminPage>
  );
}
