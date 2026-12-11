import Link from "next/link";
import { addReferral, saveWelcomeDiscount } from "@/app/admin/(dashboard)/crm-actions";
import { AdminPage } from "@/components/admin/AdminPage";
import { ActionForm, Field } from "@/components/admin/crm/ActionForm";
import { Badge, Card, Problem } from "@/components/admin/crm/parts";
import { choose, ReferralList } from "@/components/admin/crm/referrals";
import { requireAdmin } from "@/lib/admin/auth";
import { getReferrals } from "@/lib/crm/data";
import { day, money, plainDay } from "@/lib/crm/format";

export const dynamic = "force-dynamic";

export default async function ReferralsPage() {
  const admin = await requireAdmin();
  const result = await getReferrals(admin);
  const description = "Who sent you new business, and the credit they have earned toward their next project.";
  if (!result.data) {
    return (
      <AdminPage title="Referrals" description={description}>
        <Problem problem={result.problem} />
      </AdminPage>
    );
  }
  const { percent, welcome, referrals, referrers, clients, leads } = result.data;

  return (
    <AdminPage title="Referrals" description={description}>
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <div className="grid min-w-0 gap-5">
          <Card title="Referrers">
            {referrers.length === 0 ? (
              <p className="text-sm text-muted">No one has referred a business yet.</p>
            ) : (
              <ul className="divide-y divide-border">
                {referrers.map((r) => (
                  <li key={r.client_id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <Link href={`/admin/money/client/${r.client_id}`} className="break-words text-sm font-semibold text-ink underline-offset-2 hover:underline">
                        {r.name}
                      </Link>
                      <p className="text-sm text-muted">
                        {r.successful} successful
                        {r.balances.length ? `, credit available ${r.balances.map((b) => money(b.amount, b.currency)).join(", ")}` : ""}
                      </p>
                      {(r.tier === "Partner" || r.tier === "Ambassador") && <p className="text-sm text-muted">{r.tier === "Ambassador"
                            ? `Gets priority booking and a free care-plan month${r.free_month_on ? ` (used ${plainDay(r.free_month_on)})` : " (not used yet: use it from their care plan)"}.`
                            : "Gets priority booking."}</p>}
                    </div>
                    <Badge tone={r.tier ? "won" : "lost"}>{r.tier ?? "No level yet"}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="All referrals">{referrals.length === 0 ? <p className="text-sm text-muted">Record one with the form, or from a lead&rsquo;s own page.</p> : <ReferralList referrals={referrals} />}</Card>
        </div>

        <div className="grid min-w-0 gap-5">
          <Card title="Record a referral">
            {leads.length === 0 || clients.length < 2 ? (
              <p className="text-sm text-muted">You need an existing client and a new lead from a different business. Add the lead first.</p>
            ) : (
              <ActionForm action={addReferral.bind(null, null)} submitLabel="Record referral" tone="dark" resetOnSuccess className="grid gap-3">
                <Field name="referrer_id" label="Referred by" required options={choose(clients)} />
                <Field name="lead_id" label="Referred lead" required options={choose(leads.map((l) => ({ id: l.id, name: `${l.name} (${day(l.received_at)})` })))} />
              </ActionForm>
            )}
          </Card>
          <Card title="Rules">
            <ul className="list-disc space-y-1.5 pl-5 text-sm text-ink">
              <li>
                When the referred client&rsquo;s deposit is recorded as paid, the referrer earns {percent}% of the referred client&rsquo;s first project price as credit.
              </li>
              <li>Credit goes toward the referrer&rsquo;s next project. It is not paid out as cash.</li>
              <li>Member: 1 successful referral. Partner: 3, with priority booking. Ambassador: 5 or more, with priority booking and a free care-plan month.</li>
            </ul>
            <ActionForm action={saveWelcomeDiscount} submitLabel="Save discount" tone="outline" className="mt-4 grid gap-3 border-t border-border pt-4">
              <Field name="percent" label="Welcome discount for referred clients (%)" required inputMode="decimal" maxLength={2} defaultValue={welcome} help="0 means no discount. It is shown on the referred lead; you add it to their invoice." />
            </ActionForm>
          </Card>
        </div>
      </div>
    </AdminPage>
  );
}
