import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { kindName } from "@/components/admin/crm/money";
import { PrintButton } from "@/components/admin/crm/PrintButton";
import { site } from "@/content/site";
import { requireAdmin } from "@/lib/admin/auth";
import { isUuid } from "@/lib/blog/validate";
import { getDocument, getDocumentText } from "@/lib/crm/data";
import { day, money, plainDay } from "@/lib/crm/format";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

async function load(params: Props["params"]) {
  const admin = await requireAdmin();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const result = await getDocument(admin, id);
  if (!result.data) notFound();
  const text = await getDocumentText(admin, id);
  return { ...result.data, text: text.data };
}

/** The title is what the browser suggests as the PDF file name. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { document: d, client } = await load(params);
  return { title: { absolute: `WALKFLOW ${kindName[d.kind]} ${d.number} - ${client.name}` } };
}

const para = "mt-6 whitespace-pre-line break-words text-sm leading-6";

/** A clean page of one document, for the browser's "Save as PDF". Only the signed-in owner can open it. */
export default async function PrintDocumentPage({ params }: Props) {
  const { document: d, client, contact, project, lines, payments, text } = await load(params);
  const howToPay = text?.how_to_pay ?? d.content.payment_note;
  const paid = payments.filter((p) => p.paid_on).reduce((sum, p) => sum + Number(p.amount), 0);
  const flag = d.status === "draft" ? "DRAFT" : d.status === "void" ? "VOID" : null;

  return (
    <div className="min-h-screen bg-surface px-4 py-6 print:bg-white print:p-0">
      <div className="mx-auto mb-4 flex max-w-3xl flex-wrap items-center justify-between gap-3 print:hidden">
        <p className="text-sm text-muted">In the print window, choose &ldquo;Save as PDF&rdquo;.</p>
        <PrintButton />
      </div>
      <main className="mx-auto max-w-3xl rounded-2xl border border-border bg-white p-6 text-ink sm:p-10 print:max-w-none print:rounded-none print:border-0 print:p-0">
        <header className="flex flex-wrap items-start justify-between gap-6 border-b-4 border-orange pb-6">
          <div>
            <p className="font-heading text-2xl">WALKFLOW</p>
            <p className="mt-2 text-sm leading-6 text-muted">
              walkflow.tech
              <br />
              {site.contact.email}
              <br />
              {site.contact.phone}
            </p>
          </div>
          <div className="sm:text-right print:text-right">
            <h1 className="text-2xl">
              {kindName[d.kind]}
              {flag ? <span className="ml-2 text-red-700">{flag}</span> : null}
            </h1>
            <p className="mt-2 text-sm leading-6">
              Number: {d.number}
              {d.version > 1 ? `, version ${d.version}` : ""}
              <br />
              Date: {day(d.sent_at ?? d.created_at)}
              {d.due_on && (
                <>
                  <br />
                  Due: {plainDay(d.due_on)}
                </>
              )}
              {d.valid_until && (
                <>
                  <br />
                  Valid until: {plainDay(d.valid_until)}
                </>
              )}
            </p>
          </div>
        </header>

        <section className="mt-6 flex flex-wrap justify-between gap-6 text-sm leading-6">
          <div className="min-w-0">
            <h2 className="text-xs text-muted">For</h2>
            <p className="break-words">
              <strong>{client.name}</strong>
              {contact && contact.name !== client.name && (
                <>
                  <br />
                  {contact.name}
                </>
              )}
              {contact?.email && (
                <>
                  <br />
                  {contact.email}
                </>
              )}
              {client.country && (
                <>
                  <br />
                  {client.country}
                </>
              )}
            </p>
          </div>
          <div className="min-w-0">
            <h2 className="text-xs text-muted">Subject</h2>
            <p className="break-words">
              {d.title}
              {project && !d.title.includes(project.name) && (
                <>
                  <br />
                  Project: {project.name}
                </>
              )}
            </p>
          </div>
        </section>

        {d.content.intro && <p className={para}>{d.content.intro}</p>}

        {lines.length > 0 && (
          <table className="mt-6 w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-ink text-left">
                <th className="py-2 pr-3 font-semibold">Description</th>
                <th className="py-2 pr-3 text-right font-semibold">Qty</th>
                <th className="hidden py-2 pr-3 text-right font-semibold sm:table-cell print:table-cell">Price</th>
                <th className="py-2 text-right font-semibold">Amount</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.id} className="break-inside-avoid border-b border-border align-top">
                  <td className="whitespace-pre-line break-words py-2 pr-3">{l.description}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{l.quantity}</td>
                  <td className="hidden py-2 pr-3 text-right tabular-nums sm:table-cell print:table-cell">{money(l.unit_price, d.currency)}</td>
                  <td className="py-2 text-right tabular-nums">{money(Math.round(l.quantity * l.unit_price * 100) / 100, d.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {(d.kind === "invoice" || lines.length > 0) && (
          <dl className="ml-auto mt-4 grid w-full max-w-xs grid-cols-2 gap-y-1 text-sm">
            <dt className="font-semibold">Total</dt>
            <dd className="text-right font-semibold tabular-nums">{money(d.total, d.currency)}</dd>
            {d.kind === "invoice" && paid > 0 && (
              <>
                <dt>Paid</dt>
                <dd className="text-right tabular-nums">{money(paid, d.currency)}</dd>
                <dt className="font-semibold">Balance</dt>
                <dd className="text-right font-semibold tabular-nums">{money(Math.max(0, Math.round((d.total - paid) * 100) / 100), d.currency)}</dd>
              </>
            )}
          </dl>
        )}

        {howToPay && (
          <section className="mt-6">
            <h2 className="text-sm">How to pay</h2>
            <p className="mt-1 whitespace-pre-line break-words text-sm leading-6">{howToPay}</p>
          </section>
        )}
        {d.content.terms && (
          <section className="mt-6">
            <h2 className="text-sm">Terms</h2>
            <p className="mt-1 whitespace-pre-line break-words text-sm leading-6">{d.content.terms}</p>
          </section>
        )}
        {text?.standard_terms && (
          <section className="mt-6">
            <h2 className="text-sm">Standard terms</h2>
            <p className="mt-1 whitespace-pre-line break-words text-sm leading-6">{text.standard_terms}</p>
          </section>
        )}
        {d.kind === "contract" && (
          <section className="mt-14 grid break-inside-avoid gap-10 text-sm sm:grid-cols-2 print:grid-cols-2">
            {["WALKFLOW", client.name].map((party) => (
              <div key={party}>
                <p className="border-t border-ink pt-2">Signature for {party}</p>
                <p className="mt-8 border-t border-ink pt-2">Name and date</p>
              </div>
            ))}
          </section>
        )}
      </main>
    </div>
  );
}
