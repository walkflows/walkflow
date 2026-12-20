import Link from "next/link";
import { notFound } from "next/navigation";
import { addLine, newDocumentVersion, removeLine, saveDocument, setDocumentStatus } from "@/app/admin/(dashboard)/crm-actions";
import { AdminPage } from "@/components/admin/AdminPage";
import { ActionButton, ActionForm, Field } from "@/components/admin/crm/ActionForm";
import { AddPayment, currencyOptions, kindName, kindOptions, PaymentList, statusName, statusTone } from "@/components/admin/crm/money";
import { RemoveButton } from "@/components/admin/crm/remove";
import { Badge, Card, Details, Problem } from "@/components/admin/crm/parts";
import { adminBtn } from "@/components/admin/styles";
import { requireAdmin } from "@/lib/admin/auth";
import { isUuid } from "@/lib/blog/validate";
import { getDocument, getLists } from "@/lib/crm/data";
import { day, money, plainDay, today } from "@/lib/crm/format";
import type { DocumentDetail } from "@/lib/crm/types";

export const dynamic = "force-dynamic";

function Lines({ detail }: { detail: DocumentDetail }) {
  const { document: d, lines } = detail;
  const draft = d.status === "draft";
  return (
    <Card title="Lines">
      {lines.length === 0 ? (
        <p className="text-sm text-muted">No lines yet.</p>
      ) : (
        <ul className="divide-y divide-border">
          {lines.map((l) => (
            <li key={l.id} className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0">
              <div className="min-w-0">
                <p className="whitespace-pre-line break-words text-sm font-semibold text-ink">{l.description}</p>
                <p className="text-sm text-muted">
                  {l.quantity} × {money(l.unit_price, d.currency)}
                </p>
              </div>
              <span className="flex items-center gap-3">
                <span className="text-sm tabular-nums text-ink">{money(Math.round(l.quantity * l.unit_price * 100) / 100, d.currency)}</span>
                {draft && <ActionButton action={removeLine.bind(null, d.id, l.id)} label="Remove" ariaLabel={`Remove line ${l.description}`} confirm="Remove this line?" />}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 flex justify-between gap-3 border-t border-border pt-3 text-base font-semibold text-ink">
        <span>Total</span>
        <span className="tabular-nums">{money(d.total, d.currency)}</span>
      </p>
      {draft && (
        <ActionForm action={addLine.bind(null, d.id)} submitLabel="Add line" tone="dark" resetOnSuccess className="mt-4 grid gap-3 border-t border-border pt-4 sm:grid-cols-2">
          <Field name="description" label="Description" required maxLength={1000} wide />
          <Field name="quantity" label="Quantity" required inputMode="decimal" defaultValue={1} maxLength={11} />
          <Field name="unit_price" label="Price each" required maxLength={13} help="Use a minus number for a discount." />
        </ActionForm>
      )}
    </Card>
  );
}

export default async function DocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [lists, result] = await Promise.all([getLists(admin), getDocument(admin, id)]);
  const problem = result.problem ?? lists.problem;
  if (problem || !lists.data) {
    return (
      <AdminPage title="Document">
        <Problem problem={problem ?? "load"} />
      </AdminPage>
    );
  }
  if (!result.data) notFound();
  const detail = result.data;
  const { document: d, client, project, payments, versions } = detail;
  const draft = d.status === "draft";
  const name = kindName[d.kind].toLowerCase();
  const back = project ? `/admin/projects/${project.id}#money` : `/admin/money/client/${client.id}`;

  return (
    <AdminPage
      title={`${kindName[d.kind]} ${d.number}`}
      description={[d.title, client.name, project && !d.title.includes(project.name) ? project.name : null, d.version > 1 ? `version ${d.version}` : null].filter(Boolean).join(", ")}
      actions={
        <>
          <Badge tone={statusTone[d.status]}>{statusName[d.status]}</Badge>
          <Link href={back} className={adminBtn.outline}>
            Back
          </Link>
          <a href={`/admin/print/${d.id}`} target="_blank" rel="noopener noreferrer" className={adminBtn.dark}>
            View and save as PDF
          </a>
        </>
      }
    >
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <div className="grid min-w-0 gap-5">
          <Lines detail={detail} />
          {draft ? (
            <Card title="Details">
              <ActionForm key={JSON.stringify(d)} action={saveDocument.bind(null, d.id)} submitLabel="Save details" tone="dark" className="grid gap-3 sm:grid-cols-2">
                <Field name="title" label="Title" required maxLength={200} defaultValue={d.title} wide />
                <Field name="currency" label="Currency" required defaultValue={d.currency} options={currencyOptions(lists.data.currencies)} />
                {d.kind === "proposal" && <Field name="valid_until" label="Valid until (optional)" type="date" defaultValue={d.valid_until} />}
                {d.kind === "invoice" && <Field name="due_on" label="Due date" type="date" defaultValue={d.due_on} help="Empty means 7 days after you mark it sent." />}
                {d.kind === "invoice" && <Field name="payment_kind" label="This invoice is for" defaultValue={d.content.payment_kind ?? "extra"} options={kindOptions} />}
                <Field name="intro" label={d.kind === "contract" ? "Agreement text (optional)" : "Text above the lines (optional)"} rows={4} maxLength={8000} defaultValue={d.content.intro} wide />
                {d.kind === "invoice" ? (
                  <Field name="payment_note" label="How to pay (optional: empty uses Settings > Payments & terms)" rows={3} maxLength={2000} defaultValue={d.content.payment_note} wide help="Shown on the invoice. Never type passwords or card numbers." />
                ) : (
                  <Field name="terms" label="Terms (optional)" rows={8} maxLength={20000} defaultValue={d.content.terms} wide help="Your own wording. The CRM adds no legal text." />
                )}
              </ActionForm>
            </Card>
          ) : (
            <Card title="Details">
              <Details
                items={[
                  ["Sent", day(d.sent_at)],
                  ["Accepted", day(d.accepted_at)],
                  ["Signed", day(d.signed_at)],
                  ["Due", plainDay(d.due_on)],
                  ["Valid until", plainDay(d.valid_until)],
                ]}
              />
              {[d.content.intro, d.content.terms, d.content.payment_note].filter(Boolean).map((text, i) => (
                <p key={i} className="mt-4 whitespace-pre-line break-words border-t border-border pt-4 text-sm text-ink">
                  {text}
                </p>
              ))}
            </Card>
          )}
        </div>

        <div className="grid min-w-0 gap-5">
          <Card title={draft ? "When you have sent it" : "What happened next"}>
            <p className="mb-3 text-sm text-muted">
              {draft
                ? `The CRM sends nothing. Save the ${name} as a PDF, send it yourself, then record it here. A sent ${name} is locked.`
                : d.status === "void"
                  ? "This one is void and no longer counts."
                  : d.kind === "invoice"
                    ? "It becomes Paid by itself when the payments below cover the total."
                    : "Record the client's answer here."}
            </p>
            <div className="flex flex-wrap gap-3">
              {draft && <ActionButton action={setDocumentStatus.bind(null, d.id, "sent")} label="Mark as sent" className={adminBtn.primary} confirm={`Record this ${name} as sent? It can no longer be edited.`} />}
              {draft && <RemoveButton kind="document" id={d.id} name={`${kindName[d.kind]} ${d.number}`} label="Delete draft" className={adminBtn.danger} href={back} />}
              {d.status === "sent" && d.kind === "proposal" && (
                <>
                  <ActionButton action={setDocumentStatus.bind(null, d.id, "accepted")} label="Client accepted" className={adminBtn.primary} confirm="Record this proposal as accepted?" />
                  <ActionButton action={setDocumentStatus.bind(null, d.id, "declined")} label="Client declined" confirm="Record this proposal as declined?" />
                </>
              )}
              {d.status === "sent" && d.kind === "contract" && <ActionButton action={setDocumentStatus.bind(null, d.id, "signed")} label="Signed" className={adminBtn.primary} confirm="Record this contract as signed?" />}
              {!draft && <ActionButton action={newDocumentVersion.bind(null, d.id)} label="Make a new version" />}
              {!draft && d.status !== "void" && <RemoveButton action="void" kind="document" id={d.id} name={`${kindName[d.kind]} ${d.number}`} label="Mark void" className={adminBtn.danger} />}
              {!draft && <RemoveButton action="archive" kind="document" id={d.id} name={`${kindName[d.kind]} ${d.number}`} label="Archive" />}
              {!draft && <RemoveButton kind="document" id={d.id} name={`${kindName[d.kind]} ${d.number}`} label="Delete" className={adminBtn.danger} href={back} />}
            </div>
          </Card>

          {d.kind === "invoice" && !draft && (
            <Card title="Payments">
              <PaymentList payments={payments} today={today()} currencies={lists.data.currencies} empty="No payment is listed for this invoice." />
              {d.status !== "void" && <AddPayment to={{ documentId: d.id }} currencies={lists.data.currencies} currency={d.currency} />}
            </Card>
          )}

          {versions.length > 1 && (
            <Card title="Versions">
              <ul className="space-y-2 text-sm">
                {versions.map((v) => (
                  <li key={v.id}>
                    {v.id === d.id ? (
                      <span className="font-semibold text-ink">
                        Version {v.version}, {statusName[v.status].toLowerCase()} (this one)
                      </span>
                    ) : (
                      <Link href={`/admin/money/documents/${v.id}`} className="text-ink underline underline-offset-2">
                        Version {v.version}, {statusName[v.status].toLowerCase()}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </AdminPage>
  );
}
