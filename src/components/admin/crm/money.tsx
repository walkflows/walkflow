import Link from "next/link";
import { addPayment, addPhasePayment, editPayment, markUnpaid, recordPaid } from "@/app/admin/(dashboard)/crm-actions";
import { ActionButton, ActionForm, Field } from "@/components/admin/crm/ActionForm";
import { Badge } from "@/components/admin/crm/parts";
import { SelectList } from "@/components/admin/crm/remove";
import { adminBtn } from "@/components/admin/styles";
import { money, plainDay } from "@/lib/crm/format";
import type { DocumentKind, DocumentRow, DocumentStatus, Payment, Stage } from "@/lib/crm/types";
import { cx } from "@/lib/utils";

export const kindName: Record<DocumentKind, string> = { proposal: "Proposal", contract: "Contract", invoice: "Invoice" };
export const statusName: Record<DocumentStatus, string> = { draft: "Draft", sent: "Sent", accepted: "Accepted", declined: "Declined", signed: "Signed", paid: "Paid", void: "Void" };
export const statusTone: Record<DocumentStatus, Stage["outcome"]> = { draft: "lost", sent: "open", accepted: "won", declined: "lost", signed: "won", paid: "won", void: "lost" };
export const payKindName: Record<Payment["kind"], string> = { deposit: "Deposit", final: "Final payment", extra: "Extra work", other: "Other", care: "Care plan" };
export const methodName: Record<NonNullable<Payment["method"]>, string> = { upwork: "Upwork", bank_transfer: "Bank transfer", payoneer: "Payoneer", wise: "Wise", other: "Other" };

// Care payments are made by a care plan (step G), never chosen by hand.
export const kindOptions = Object.entries(payKindName)
  .filter(([value]) => value !== "care")
  .map(([value, label]) => ({ value, label }));
const methodOptions = [{ value: "", label: "Choose" }, ...Object.entries(methodName).map(([value, label]) => ({ value, label }))];
export const currencyOptions = (currencies: string[]) => [{ value: "", label: "Choose" }, ...currencies.map((c) => ({ value: c, label: c }))];

const opener = "cursor-pointer py-1.5 text-sm font-semibold text-ink underline-offset-2 hover:underline";

function PaymentFields({ payment, currencies, currency }: { payment?: Payment; currencies: string[]; currency?: string | null }) {
  return (
    <>
      <Field name="kind" label="Type" defaultValue={payment?.kind ?? "extra"} options={kindOptions} />
      <Field name="amount" label="Amount" inputMode="decimal" required maxLength={13} defaultValue={payment?.amount} />
      <Field name="currency" label="Currency" required defaultValue={payment?.currency ?? currency} options={currencyOptions(currencies)} />
      <Field name="due_on" label="Due date (optional)" type="date" defaultValue={payment?.due_on} />
    </>
  );
}

export function AddPayment({ to, currencies, currency }: { to: { clientId?: string; projectId?: string; documentId?: string; phaseId?: string }; currencies: string[]; currency?: string | null }) {
  const action = to.phaseId ? addPhasePayment.bind(null, to.phaseId) : addPayment.bind(null, to);
  return (
    <details className="mt-4 border-t border-border pt-3">
      <summary className={opener}>Add a payment</summary>
      <ActionForm action={action} submitLabel="Add payment" tone="dark" resetOnSuccess className="mt-2 grid gap-3 sm:grid-cols-2">
        <PaymentFields currencies={currencies} currency={currency} />
      </ActionForm>
    </details>
  );
}

/** Money due and money received. Amounts are typed in by you; nothing here collects money. */
export function PaymentList({ payments: all, today, currencies, links, empty, archived }: { payments: Payment[]; today: string; currencies: string[]; links?: boolean; empty: string; archived?: boolean }) {
  // Archived payments are listed only under Money, Archived. They still count in every total.
  const payments = archived ? all : all.filter((p) => !p.archived_at);
  if (payments.length === 0) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <SelectList
      kind="payment"
      className="divide-y divide-border"
      items={payments.map((p) => {
        const late = !p.paid_on && p.due_on !== null && p.due_on < today;
        const what = `${payKindName[p.kind]} of ${money(p.amount, p.currency)}${p.client_name ? ` from ${p.client_name}` : ""}`;
        return {
          id: p.id,
          name: what,
          actions: archived ? ["unarchive"] : p.paid_on ? ["archive", "void", "delete"] : ["delete"],
          content: (
            <div className="py-3">
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
              <div className="min-w-0">
                <p className="break-words text-sm font-semibold text-ink">
                  {money(p.amount, p.currency)} <span className="font-normal text-muted">· {payKindName[p.kind]}</span>
                </p>
                <p className="flex flex-wrap gap-x-3 break-words text-sm text-muted">
                  {links && (
                    <Link href={p.project_id ? `/admin/projects/${p.project_id}#money` : `/admin/money/client/${p.client_id}`} className="underline underline-offset-2">
                      {[p.client_name, p.project_name].filter(Boolean).join(", ")}
                    </Link>
                  )}
                  {p.document_id && (
                    <Link href={`/admin/money/documents/${p.document_id}`} className="underline underline-offset-2">
                      {p.document_number ?? "Invoice"}
                    </Link>
                  )}
                </p>
              </div>
              <p className={cx("text-sm", late ? "font-semibold text-red-700" : p.paid_on ? "text-green-800" : "text-muted")}>
                {p.paid_on
                  ? `Paid ${plainDay(p.paid_on)}${p.method ? ` by ${methodName[p.method]}` : ""}${p.fee_amount ? `, fee ${money(p.fee_amount, p.currency)}` : ""}`
                  : p.due_on
                    ? `${late ? "Overdue since" : "Due"} ${plainDay(p.due_on)}`
                    : "No due date"}
              </p>
            </div>
            {p.paid_on ? (
              <div className="mt-2">
                <ActionButton action={markUnpaid.bind(null, p.id)} label="Mark unpaid" ariaLabel={`Mark unpaid: ${what}`} confirm="Mark this payment as not received?" />
              </div>
            ) : (
              <div className="mt-1 flex flex-wrap gap-x-5">
                <details className="min-w-0 open:basis-full">
                  <summary className={opener} aria-label={`Record as paid: ${what}`}>
                    Record as paid
                  </summary>
                  <ActionForm action={recordPaid.bind(null, p.id)} submitLabel="Save as paid" tone="dark" className="mt-2 grid gap-3 rounded-xl bg-surface p-3 sm:grid-cols-3">
                    <Field name="paid_on" label="Date paid" type="date" required defaultValue={today} />
                    <Field name="method" label="How you were paid" required options={methodOptions} />
                    <Field name="fee_amount" label="Fee taken (optional)" inputMode="decimal" maxLength={13} />
                  </ActionForm>
                </details>
                {p.kind === "care" ? (
                  <Link href={`/admin/clients/${p.client_id}#care`} className={opener}>
                    Change in the care plan
                  </Link>
                ) : (
                <details className="min-w-0 open:basis-full">
                  <summary className={opener} aria-label={`Change: ${what}`}>
                    Change
                  </summary>
                  <div className="mt-2 rounded-xl bg-surface p-3">
                    <ActionForm key={JSON.stringify(p)} action={editPayment.bind(null, p.id)} submitLabel="Save payment" tone="dark" className="grid gap-3 sm:grid-cols-2">
                      <PaymentFields payment={p} currencies={currencies} />
                    </ActionForm>
                  </div>
                </details>
                )}
              </div>
            )}
            </div>
          ),
        };
      })}
    />
  );
}

export function DocumentList({ documents: all, showClient, empty, archived }: { documents: DocumentRow[]; showClient?: boolean; empty: string; archived?: boolean }) {
  const documents = archived ? all : all.filter((d) => !d.archived_at);
  if (documents.length === 0) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <SelectList
      kind="document"
      className="divide-y divide-border"
      rowClassName="items-center"
      items={documents.map((d) => ({
        id: d.id,
        name: `${kindName[d.kind]} ${d.number}`,
        actions: archived ? ["unarchive"] : d.status === "draft" ? ["delete"] : d.status === "void" ? ["archive", "delete"] : ["archive", "void", "delete"],
        content: (
          <Link href={`/admin/money/documents/${d.id}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3 hover:bg-orange/5">
            <span className="min-w-0">
              <span className="block break-words text-sm font-semibold text-ink">
                {kindName[d.kind]} {d.number}
                {d.version > 1 ? ` (version ${d.version})` : ""}
              </span>
              <span className="block break-words text-sm text-muted">{[showClient ? d.client_name : null, d.title].filter(Boolean).join(", ")}</span>
            </span>
            <span className="flex items-center gap-3">
              {Number(d.total) !== 0 && <span className="text-sm tabular-nums text-ink">{money(d.total, d.currency)}</span>}
              <Badge tone={statusTone[d.status]}>{statusName[d.status]}</Badge>
            </span>
          </Link>
        ),
      }))}
    />
  );
}

export function NewDocumentLinks({ query }: { query?: string }) {
  return (
    <span className="flex flex-wrap gap-2">
      {(["proposal", "contract", "invoice"] as const).map((k) => (
        <Link key={k} href={`/admin/money/documents/new?kind=${k}${query ? `&${query}` : ""}`} className={adminBtn.outline}>
          New {k}
        </Link>
      ))}
    </span>
  );
}
