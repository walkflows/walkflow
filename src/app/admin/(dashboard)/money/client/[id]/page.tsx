import Link from "next/link";
import { notFound } from "next/navigation";
import { addCredit, removeCredit } from "@/app/admin/(dashboard)/crm-actions";
import { AdminPage } from "@/components/admin/AdminPage";
import { ActionButton, ActionForm, Field } from "@/components/admin/crm/ActionForm";
import { AddPayment, currencyOptions, DocumentList, NewDocumentLinks, PaymentList } from "@/components/admin/crm/money";
import { Card, Problem } from "@/components/admin/crm/parts";
import { adminBtn } from "@/components/admin/styles";
import { requireAdmin } from "@/lib/admin/auth";
import { isUuid } from "@/lib/blog/validate";
import { getClientMoney, getLists } from "@/lib/crm/data";
import { day, money } from "@/lib/crm/format";

export const dynamic = "force-dynamic";

export default async function ClientMoneyPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [lists, result] = await Promise.all([getLists(admin), getClientMoney(admin, id)]);
  const problem = result.problem ?? lists.problem;
  if (problem || !lists.data) {
    return (
      <AdminPage title="Client money">
        <Problem problem={problem ?? "load"} />
      </AdminPage>
    );
  }
  if (!result.data) notFound();
  const { today, client, payments, documents, credits, balances } = result.data;
  const { currencies } = lists.data;

  return (
    <AdminPage
      title={`Money: ${client.name}`}
      actions={
        <>
          <Link href="/admin/money" className={adminBtn.outline}>
            All money
          </Link>
          <Link href={`/admin/clients/${client.id}`} className={adminBtn.dark}>
            Client profile
          </Link>
        </>
      }
    >
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <div className="grid min-w-0 gap-5">
          <Card title="Payments">
            <PaymentList payments={payments} today={today} currencies={currencies} empty="No payments listed yet." />
            <AddPayment to={{ clientId: client.id }} currencies={currencies} currency={client.currency} />
          </Card>
          <Card title="Proposals, contracts and invoices">
            <DocumentList documents={documents} empty="None for this client yet." />
            <div className="mt-4 border-t border-border pt-4">
              <NewDocumentLinks query={`client=${client.id}`} />
            </div>
          </Card>
        </div>
        <div className="grid min-w-0 gap-5">
          <Card
            title="Referral credit"
            aside={
              <Link href="/admin/referrals" className="text-sm font-semibold text-ink underline underline-offset-2">
                All referrals
              </Link>
            }
          >
            <p className="mb-3 text-sm text-muted">A note of discount this client has earned or used. It is not money held for them. To give the discount, add a minus line to their invoice.</p>
            {balances.length > 0 && (
              <p className="mb-3 text-base font-semibold text-ink">Available: {balances.map((b) => money(b.amount, b.currency)).join(", ")}</p>
            )}
            {credits.length > 0 && (
              <ul className="mb-4 divide-y divide-border">
                {credits.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0">
                    <span className="text-sm text-ink">
                      <span className="font-semibold">{c.entry === "earned" ? "Earned" : "Used"}</span> {money(c.amount, c.currency)} <span className="text-muted">on {day(c.created_at)}</span>
                    </span>
                    <ActionButton action={removeCredit.bind(null, client.id, c.id)} label="Remove" ariaLabel={`Remove credit ${c.entry} ${money(c.amount, c.currency)}`} confirm={c.referral_id ? "Remove this referral credit? The referral will be marked cancelled." : "Remove this credit entry?"} />
                  </li>
                ))}
              </ul>
            )}
            <ActionForm action={addCredit.bind(null, client.id)} submitLabel="Add credit entry" tone="dark" resetOnSuccess className="grid gap-3 sm:grid-cols-3">
              <Field name="entry" label="Type" options={[{ value: "earned", label: "Earned" }, { value: "used", label: "Used" }]} />
              <Field name="amount" label="Amount" required inputMode="decimal" maxLength={13} />
              <Field name="currency" label="Currency" required defaultValue={client.currency} options={currencyOptions(currencies)} />
            </ActionForm>
          </Card>
        </div>
      </div>
    </AdminPage>
  );
}
