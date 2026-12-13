import Link from "next/link";
import { Icon, Pill, PortalCard, PortalShell } from "@/components/portal/parts";
import { money, plainDay, today } from "@/lib/crm/format";
import { requirePortal } from "@/lib/portal/auth";
import { invoiceState, type PortalInvoiceRow } from "@/lib/portal/types";

export const dynamic = "force-dynamic";

export default async function PortalInvoicesPage() {
  const { db, me } = await requirePortal();
  const result = await db.rpc("portal_invoices");
  const invoices = result.error ? null : ((result.data ?? []) as PortalInvoiceRow[]);
  const now = today();
  // Unpaid first (oldest due date first), then paid, newest first.
  const sorted = [...(invoices ?? [])].sort((a, b) => {
    const pa = a.status === "paid" ? 1 : 0;
    const pb = b.status === "paid" ? 1 : 0;
    if (pa !== pb) return pa - pb;
    return pa === 0 ? (a.due_on ?? "9999").localeCompare(b.due_on ?? "9999") : (b.paid_on ?? "").localeCompare(a.paid_on ?? "");
  });
  const unpaid = sorted.filter((i) => i.status !== "paid");
  const totals = new Map<string, number>();
  for (const i of unpaid) totals.set(i.currency, (totals.get(i.currency) ?? 0) + Number(i.total));

  return (
    <PortalShell me={me} active="invoices">
      <h1 className="text-2xl text-ink sm:text-3xl">Invoices</h1>
      <p className="mt-1 text-sm text-muted">Everything we have invoiced you for, and whether it has been paid.</p>

      {!invoices ? (
        <p role="alert" className="mt-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          We could not load your invoices just now. Please refresh in a moment. If it keeps happening, contact Joshua.
        </p>
      ) : sorted.length === 0 ? (
        <PortalCard title="No invoices yet" icon="invoice" className="mt-6">
          <p className="text-muted">When we send you an invoice, it will appear here. You will also get it by email.</p>
        </PortalCard>
      ) : (
        <>
          <section
            aria-label="Summary"
            className={`mt-6 flex flex-wrap items-center gap-4 rounded-[var(--radius-xl)] p-5 ${unpaid.length > 0 ? "bg-orange/15 ring-1 ring-orange/40" : "bg-green-50 ring-1 ring-green-200"}`}
          >
            <span className={`flex h-10 w-10 flex-none items-center justify-center rounded-full ${unpaid.length > 0 ? "bg-orange text-ink" : "bg-green-600 text-white"}`}>
              <Icon name={unpaid.length > 0 ? "invoice" : "check"} />
            </span>
            <p className="min-w-0 text-ink">
              {unpaid.length > 0 ? (
                <>
                  <strong>
                    {unpaid.length} invoice{unpaid.length === 1 ? " is" : "s are"} waiting for payment
                  </strong>{" "}
                  ({[...totals].map(([c, t]) => money(t, c)).join(" + ")}). Payment details are in the email we sent with each invoice.
                </>
              ) : (
                <>
                  <strong>You are all paid up.</strong> Thank you.
                </>
              )}
            </p>
          </section>

          <ul className="mt-6 grid gap-3">
            {sorted.map((i) => {
              const state = invoiceState(i.status, i.due_on, now);
              return (
                <li key={i.id}>
                  <Link
                    href={`/portal/invoices/${i.id}`}
                    className="group block rounded-[var(--radius-xl)] border border-border bg-white p-5 shadow-[var(--shadow-soft)] transition-colors hover:border-orange-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-dark"
                  >
                    <span className="flex flex-wrap items-start justify-between gap-3">
                      <span className="min-w-0">
                        <span className="block text-xs font-semibold text-muted">{i.number}</span>
                        <span className="block font-semibold text-ink">{i.title}</span>
                        <span className="mt-1 block text-sm text-muted">
                          {i.status === "paid" ? (i.paid_on ? `Paid on ${plainDay(i.paid_on)}` : "Paid") : i.due_on ? `Due ${plainDay(i.due_on)}` : "No due date"}
                        </span>
                      </span>
                      <span className="flex flex-col items-end gap-2">
                        <span className="text-lg font-semibold text-ink">{money(Number(i.total), i.currency)}</span>
                        <Pill tone={state.tone}>{state.label}</Pill>
                      </span>
                    </span>
                    <span className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-orange-dark">
                      Open invoice
                      <Icon name="next" className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </PortalShell>
  );
}
