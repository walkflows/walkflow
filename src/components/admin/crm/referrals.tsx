import Link from "next/link";
import { addReferral, deleteReferral, setReferral } from "@/app/admin/(dashboard)/crm-actions";
import { ActionButton, ActionForm, Field } from "@/components/admin/crm/ActionForm";
import { Badge, Card } from "@/components/admin/crm/parts";
import { adminBtn } from "@/components/admin/styles";
import { day, money } from "@/lib/crm/format";
import type { LeadReferral, Named, Referral, Stage } from "@/lib/crm/types";

const statusName: Record<Referral["status"], string> = { pending: "Waiting for deposit", qualified: "Deposit paid, price missing", rewarded: "Credit earned", void: "Cancelled" };
const statusTone: Record<Referral["status"], Stage["outcome"]> = { pending: "open", qualified: "open", rewarded: "won", void: "lost" };

export const choose = (items: Named[]) => [{ value: "", label: "Choose" }, ...items.map((i) => ({ value: i.id, label: i.name }))];

function Line({ referral: r, onLead }: { referral: Referral; onLead?: boolean }) {
  const referred = r.referred_name ?? "a deleted lead";
  const what = `${r.referrer_name} referred ${referred}`;
  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <p className="break-words text-sm text-ink">
            <Link href={`/admin/clients/${r.referrer_id}`} className="font-semibold underline-offset-2 hover:underline">
              {r.referrer_name}
            </Link>{" "}
            referred{" "}
            {r.lead_id && !onLead ? (
              <Link href={`/admin/leads/${r.lead_id}`} className="font-semibold underline-offset-2 hover:underline">
                {referred}
              </Link>
            ) : (
              <span className="font-semibold">{onLead ? "this business" : referred}</span>
            )}
          </p>
          <p className="mt-0.5 text-sm text-muted">
            Recorded {day(r.created_at)}
            {r.credit ? `, credit ${money(r.credit.amount, r.credit.currency)}` : ""}
            {r.status === "qualified" ? ". Add a price and currency to their first project." : ""}
          </p>
        </div>
        <Badge tone={statusTone[r.status]}>{statusName[r.status]}</Badge>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {r.status === "void" ? (
          <ActionButton action={setReferral.bind(null, r.id, true)} label="Restore" ariaLabel={`Restore: ${what}`} />
        ) : (
          <ActionButton action={setReferral.bind(null, r.id, false)} label="Cancel referral" ariaLabel={`Cancel: ${what}`} confirm={r.credit ? "Cancel it and remove the credit?" : "Cancel this referral?"} />
        )}
        {!r.credit && <ActionButton action={deleteReferral.bind(null, r.id)} label="Delete" ariaLabel={`Delete: ${what}`} confirm="Delete this referral for good?" className={adminBtn.danger} />}
      </div>
    </li>
  );
}

export function ReferralList({ referrals, onLead }: { referrals: Referral[]; onLead?: boolean }) {
  return (
    <ul className="divide-y divide-border">
      {referrals.map((r) => (
        <Line key={r.id} referral={r} onLead={onLead} />
      ))}
    </ul>
  );
}

/** On a lead's own page: who sent them, or a way to record it. */
export function LeadReferralCard({ leadId, info }: { leadId: string; info: LeadReferral }) {
  const { referral, welcome, taken, clients } = info;
  return (
    <Card title="Referral">
      {referral ? (
        <>
          <ReferralList referrals={[referral]} onLead />
          {referral.status !== "void" && welcome > 0 && <p className="mt-3 rounded-xl bg-surface p-3.5 text-sm text-ink">Welcome discount: {welcome}% off their first project. Add it as a minus line on their invoice.</p>}
        </>
      ) : taken ? (
        <p className="text-sm text-muted">This business is already recorded as referred, on another of its leads.</p>
      ) : clients.length === 0 ? (
        <p className="text-sm text-muted">There is no other client who could have referred them yet.</p>
      ) : (
        <details>
          <summary className="cursor-pointer py-1 text-sm font-semibold text-ink underline-offset-2 hover:underline">A client referred this lead</summary>
          <ActionForm action={addReferral.bind(null, leadId)} submitLabel="Record referral" tone="dark" className="mt-3 grid gap-3">
            <Field name="referrer_id" label="Referred by" required options={choose(clients)} />
          </ActionForm>
        </details>
      )}
    </Card>
  );
}
