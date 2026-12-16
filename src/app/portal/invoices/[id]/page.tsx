import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon, Pill, PortalShell } from "@/components/portal/parts";
import { PrintButton } from "@/components/portal/PrintButton";
import { site } from "@/content/site";
import { isUuid } from "@/lib/blog/validate";
import { money, plainDay, today } from "@/lib/crm/format";
import { requirePortal } from "@/lib/portal/auth";
import { invoiceState, type PortalInvoice } from "@/lib/portal/types";

export const dynamic = "force-dynamic";

export default async function PortalInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { me, db } = await requirePortal();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  // The database refuses anything that is not this client's own, shared, sent invoice: a plain "not found" here.
  const result = await db.rpc("portal_invoice", { p_id: id });
  if (result.error || !result.data) notFound();
  const inv = result.data as PortalInvoice;
  // Missing only until database file 0038 is run.
  const extra = (await db.rpc("portal_document_text", { p_doc: id })).data as { standard_terms: string | null; how_to_pay: string | null } | null;
  const state = invoiceState(inv.status, inv.due_on, today());
  const cur = inv.currency;
  const askHref = `mailto:${site.contact.email}?subject=${encodeURIComponent(`Question about invoice ${inv.number}`)}`;

  return (
    <PortalShell me={me} active="invoices">
      <Link href="/portal/invoices" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-orange-dark underline underline-offset-2 print:hidden">
        <span aria-hidden="true">←</span> Back to invoices
      </Link>

      <article className="mt-2 rounded-[var(--radius-2xl)] border border-border bg-white p-6 shadow-[var(--shadow-soft)] sm:p-8 print:border-0 print:p-0 print:shadow-none">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-muted">Invoice {inv.number}</p>
            <h1 className="mt-1 text-2xl text-ink sm:text-3xl">{inv.title}</h1>
            {inv.project_name && <p className="mt-1 text-sm text-muted">For: {inv.project_name}</p>}
          </div>
          <div className="text-right">
            <Pill tone={state.tone}>{state.label}</Pill>
            <p className="mt-2 text-sm text-muted">
              {inv.sent_at && <>Issued {plainDay(inv.sent_at.slice(0, 10))}</>}
              {inv.status === "paid" ? (inv.paid_on ? <> · Paid {plainDay(inv.paid_on)}</> : null) : inv.due_on ? <> · Due {plainDay(inv.due_on)}</> : null}
            </p>
          </div>
        </header>

        {inv.intro && <p className="mt-5 whitespace-pre-line text-ink">{inv.intro}</p>}

        <div className="mt-6 overflow-x-auto">
          <table className="w-full min-w-[28rem] text-left text-sm">
            <caption className="sr-only">What this invoice is for</caption>
            <thead>
              <tr className="border-b border-border text-xs uppercase tracking-wide text-muted">
                <th scope="col" className="py-2 pr-3 font-semibold">
                  Item
                </th>
                <th scope="col" className="px-3 py-2 text-right font-semibold">
                  Qty
                </th>
                <th scope="col" className="px-3 py-2 text-right font-semibold">
                  Price
                </th>
                <th scope="col" className="py-2 pl-3 text-right font-semibold">
                  Amount
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {inv.lines.map((l, i) => (
                <tr key={i}>
                  <td className="py-3 pr-3 text-ink">{l.description}</td>
                  <td className="px-3 py-3 text-right text-muted">{Number(l.quantity)}</td>
                  <td className="px-3 py-3 text-right text-muted">{money(Number(l.unit_price), cur)}</td>
                  <td className="py-3 pl-3 text-right font-semibold text-ink">{money(Number(l.quantity) * Number(l.unit_price), cur)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <dl className="ml-auto mt-4 grid max-w-xs gap-1.5 text-sm">
          <div className="flex justify-between gap-6">
            <dt className="text-muted">Total</dt>
            <dd className="font-semibold text-ink">{money(Number(inv.total), cur)}</dd>
          </div>
          {Number(inv.paid_amount) > 0 && (
            <div className="flex justify-between gap-6">
              <dt className="text-muted">Paid so far</dt>
              <dd className="text-ink">{money(Number(inv.paid_amount), cur)}</dd>
            </div>
          )}
          <div className="flex justify-between gap-6 border-t border-border pt-2 text-base">
            <dt className="font-semibold text-ink">{Number(inv.balance) > 0 ? "Still to pay" : "Balance"}</dt>
            <dd className="font-semibold text-ink">{money(Number(inv.balance), cur)}</dd>
          </div>
        </dl>

        {inv.terms && (
          <section className="mt-6">
            <h2 className="text-sm text-ink">Terms</h2>
            <p className="mt-1 whitespace-pre-line text-sm text-muted">{inv.terms}</p>
          </section>
        )}

        {extra?.standard_terms && (
          <section className="mt-6">
            <h2 className="text-sm text-ink">Standard terms</h2>
            <p className="mt-1 whitespace-pre-line break-words text-sm text-muted">{extra.standard_terms}</p>
          </section>
        )}

        {Number(inv.balance) > 0 && (
          <section className="mt-6 flex gap-3 rounded-xl border border-orange/40 bg-orange/10 p-4 text-sm text-ink">
            <Icon name="invoice" className="mt-0.5 h-5 w-5 flex-none text-orange-dark print:hidden" />
            <div className="min-w-0">
              <h2 className="text-sm text-ink">How to pay</h2>
              {extra?.how_to_pay ? (
                <>
                  <p className="mt-1 whitespace-pre-line break-words">{extra.how_to_pay}</p>
                  <p className="mt-2">
                    Please quote <strong>{inv.number}</strong> when you pay.
                  </p>
                </>
              ) : (
                <p className="mt-1">
                  <a href={askHref} className="font-semibold text-orange-dark underline underline-offset-2">
                    Ask us for the payment details
                  </a>{" "}
                  and quote <strong>{inv.number}</strong>.
                </p>
              )}
            </div>
          </section>
        )}
      </article>

      <p className="mt-4 flex flex-wrap gap-3 print:hidden">
        <PrintButton />
        <a href={askHref} className="inline-flex min-h-11 items-center rounded-full border border-border bg-white px-5 text-sm font-semibold text-ink transition-colors hover:bg-surface">
          I have a question about this invoice
        </a>
      </p>
    </PortalShell>
  );
}
