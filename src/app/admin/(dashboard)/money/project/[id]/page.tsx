import Link from "next/link";
import { notFound } from "next/navigation";
import { addCost, planPayments, removeCost } from "@/app/admin/(dashboard)/crm-actions";
import { AdminPage } from "@/components/admin/AdminPage";
import { ActionButton, ActionForm, Field } from "@/components/admin/crm/ActionForm";
import { AddPayment, currencyOptions, DocumentList, NewDocumentLinks, PaymentList } from "@/components/admin/crm/money";
import { Card, Problem } from "@/components/admin/crm/parts";
import { adminBtn, adminCard } from "@/components/admin/styles";
import { requireAdmin } from "@/lib/admin/auth";
import { isUuid } from "@/lib/blog/validate";
import { getLists, getProjectMoney } from "@/lib/crm/data";
import { money, plainDay } from "@/lib/crm/format";
import { cx } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function ProjectMoneyPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [lists, result] = await Promise.all([getLists(admin), getProjectMoney(admin, id)]);
  const problem = result.problem ?? lists.problem;
  if (problem || !lists.data) {
    return (
      <AdminPage title="Project money">
        <Problem problem={problem ?? "load"} />
      </AdminPage>
    );
  }
  if (!result.data) notFound();
  const { today, project, payments, documents, costs, summary } = result.data;
  const { currencies } = lists.data;
  const planned = payments.some((p) => p.kind === "deposit") && payments.some((p) => p.kind === "final");

  return (
    <AdminPage
      title={`Money: ${project.name}`}
      description={[project.client_name, project.price_amount !== null ? `price ${money(project.price_amount, project.currency)}` : "no price set"].join(", ")}
      actions={
        <>
          <Link href="/admin/money" className={adminBtn.outline}>
            All money
          </Link>
          <Link href={`/admin/projects/${project.id}`} className={adminBtn.dark}>
            Open project
          </Link>
        </>
      }
    >
      {summary.length > 0 && (
        <ul className="mb-5 grid gap-3">
          {summary.map((s) => (
            <li key={s.currency}>
              <dl className={cx(adminCard, "grid grid-cols-2 gap-4 p-5 sm:grid-cols-5")}>
                {(
                  [
                    ["Still due", s.due],
                    ["Received", s.received],
                    ["Fees", s.fees],
                    ["Your costs", s.costs],
                    ["Left after fees and costs", s.left_over],
                  ] as const
                ).map(([label, value]) => (
                  <div key={label} className="min-w-0">
                    <dt className="text-xs text-muted">{label}</dt>
                    <dd className="mt-1 break-words text-base font-semibold tabular-nums text-ink">{money(value, s.currency)}</dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
      )}
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <div className="grid min-w-0 gap-5">
          <Card title="Payments">
            <PaymentList payments={payments} today={today} currencies={currencies} empty="No payments listed yet." />
            {!planned && (
              <div className="mt-4 border-t border-border pt-4">
                <ActionButton action={planPayments.bind(null, project.id)} label="Add deposit and final payment from the price" className={adminBtn.primary} />
                <p className="mt-2 text-sm text-muted">Half now, due in 7 days. The rest is due on the project deadline. You can change both afterwards.</p>
              </div>
            )}
            <AddPayment to={{ projectId: project.id }} currencies={currencies} currency={project.currency} />
          </Card>
        </div>
        <div className="grid min-w-0 gap-5">
          <Card title="Proposals, contracts and invoices">
            <DocumentList documents={documents} empty="None for this project yet." />
            <div className="mt-4 border-t border-border pt-4">
              <NewDocumentLinks query={`project=${project.id}`} />
            </div>
          </Card>
          <Card title="Your costs">
            {costs.length > 0 && (
              <ul className="mb-4 divide-y divide-border">
                {costs.map((k) => (
                  <li key={k.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0">
                    <span className="min-w-0">
                      <span className="block break-words text-sm font-semibold text-ink">{k.description}</span>
                      <span className="block text-sm text-muted">{[money(k.amount, k.currency), plainDay(k.spent_on)].filter(Boolean).join(", ")}</span>
                    </span>
                    <ActionButton action={removeCost.bind(null, project.id, k.id)} label="Remove" ariaLabel={`Remove cost ${k.description}`} confirm="Remove this cost?" />
                  </li>
                ))}
              </ul>
            )}
            <ActionForm action={addCost.bind(null, project.id)} submitLabel="Add cost" tone="dark" resetOnSuccess className="grid gap-3 sm:grid-cols-2">
              <Field name="description" label="What it was" required maxLength={300} wide />
              <Field name="amount" label="Amount" required inputMode="decimal" maxLength={13} />
              <Field name="currency" label="Currency" required defaultValue={project.currency} options={currencyOptions(currencies)} />
              <Field name="spent_on" label="Date (optional)" type="date" />
            </ActionForm>
          </Card>
        </div>
      </div>
    </AdminPage>
  );
}
