import Link from "next/link";
import { addCarePlan, deleteCarePlan, saveCarePlan, setCarePlan, takeCareFreeMonth } from "@/app/admin/(dashboard)/crm-actions";
import { ActionButton, ActionForm, Field } from "@/components/admin/crm/ActionForm";
import { currencyOptions } from "@/components/admin/crm/money";
import { Badge } from "@/components/admin/crm/parts";
import { adminBtn } from "@/components/admin/styles";
import { money, plainDay } from "@/lib/crm/format";
import type { CarePlan, CarePlanStatus, CareView, Stage } from "@/lib/crm/types";

/**
 * Step G: care plans. A record of what you agreed; nothing here collects money.
 * Monthly plans: the next month's payment appears only when the previous one is recorded as paid.
 */
const statusName: Record<CarePlanStatus, string> = { active: "Active", paused: "Paused", ended: "Ended" };
const statusTone: Record<CarePlanStatus, Stage["outcome"]> = { active: "won", paused: "open", ended: "lost" };
const billingName = { one_off: "one-off", monthly: "a month" } as const;
const opener = "cursor-pointer py-1.5 text-sm font-semibold text-ink underline-offset-2 hover:underline";

/** The day after a date (YYYY-MM-DD), for "start the paid plan the day after the free support ends". */
export const dayAfter = (date: string | null): string | null => (date ? new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10) : null);

function PlanFields({ plan, currencies, currency, isNew, startsOn }: { plan?: CarePlan; currencies: string[]; currency?: string | null; isNew: boolean; startsOn?: string | null }) {
  return (
    <>
      <Field name="covers" label="What it covers" required maxLength={300} defaultValue={plan?.covers} help="For example: updates, backups and up to 1 hour of small edits a month." wide />
      <Field name="price" label="Price" inputMode="decimal" required maxLength={13} defaultValue={plan?.price} />
      <Field name="currency" label="Currency" required defaultValue={plan?.currency ?? currency} options={currencyOptions(currencies)} />
      {isNew && (
        <>
          <Field
            name="billing"
            label="Billing"
            required
            defaultValue="monthly"
            options={[
              { value: "monthly", label: "Monthly" },
              { value: "one_off", label: "One-off" },
            ]}
          />
          <Field name="starts_on" label="Start date" type="date" required defaultValue={startsOn} help="The first payment is due on this day." />
        </>
      )}
      <Field name="ends_on" label="End or renewal date (optional)" type="date" defaultValue={plan?.ends_on} help="Today shows a reminder 14 days before." />
      <Field name="notes" label="Notes (optional)" rows={2} maxLength={2000} defaultValue={plan?.notes} wide />
    </>
  );
}

export function AddCarePlan({ to, currencies, currency, startsOn, open }: { to: { clientId?: string; projectId?: string }; currencies: string[]; currency?: string | null; startsOn?: string | null; open?: boolean }) {
  return (
    <details className="mt-4 rounded-xl border border-dashed border-border" open={open}>
      <summary className="min-h-11 cursor-pointer px-3 py-3 text-sm font-semibold text-ink">+ Start a paid care plan</summary>
      <div className="border-t border-border p-3">
        <ActionForm action={addCarePlan.bind(null, to)} submitLabel="Start care plan" tone="dark" resetOnSuccess className="grid gap-3 sm:grid-cols-2">
          <PlanFields currencies={currencies} currency={currency} isNew startsOn={startsOn} />
        </ActionForm>
        <p className="mt-2 text-xs text-muted">Starting a plan adds its first payment to Money and ticks “Offer care plan”.</p>
      </div>
    </details>
  );
}

export function CarePlanList({ plans, today, currencies, showClient, showProject, empty }: { plans: CarePlan[]; today: string; currencies: string[]; showClient?: boolean; showProject?: boolean; empty: string }) {
  if (plans.length === 0) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <ul className="divide-y divide-border">
      {plans.map((c) => {
        const late = c.waiting?.due_on ? c.waiting.due_on < today : false;
        const endingSoon = c.status !== "ended" && c.ends_on !== null && c.ends_on >= today && Date.parse(c.ends_on) - Date.parse(today) <= 30 * 86_400_000;
        const canFree = c.ambassador && !c.free_month_on && c.billing === "monthly" && c.status === "active" && c.waiting !== null;
        return (
          <li key={c.id} className="py-4 first:pt-0 last:pb-0">
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
              <div className="min-w-0">
                <p className="break-words text-sm font-semibold text-ink">
                  {c.covers} <span className="font-normal text-muted">· {money(c.price, c.currency)} {billingName[c.billing]}</span>
                </p>
                <p className="flex flex-wrap gap-x-3 break-words text-sm text-muted">
                  {showClient && (
                    <Link href={`/admin/clients/${c.client_id}`} className="underline underline-offset-2">
                      {c.client_name}
                    </Link>
                  )}
                  {showProject && c.project_id && (
                    <Link href={`/admin/projects/${c.project_id}`} className="underline underline-offset-2">
                      {c.project_name}
                    </Link>
                  )}
                  <span>
                    From {plainDay(c.starts_on)}
                    {c.ends_on ? `${c.billing === "monthly" && c.status !== "ended" ? ", renews" : ", ends"} ${plainDay(c.ends_on)}` : ""}
                  </span>
                </p>
              </div>
              <span className="flex flex-wrap items-center gap-2">
                {endingSoon && <Badge tone="open">Ends soon</Badge>}
                <Badge tone={statusTone[c.status]}>{statusName[c.status]}</Badge>
              </span>
            </div>
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
              <dt className="text-muted">Next payment</dt>
              <dd className={late ? "font-semibold text-red-700" : "text-ink"}>
                {c.waiting ? `${money(c.waiting.amount, c.waiting.currency)}, ${late ? "overdue since" : "due"} ${plainDay(c.waiting.due_on)}` : c.status === "ended" ? "None (ended)" : "None waiting"}
              </dd>
              <dt className="text-muted">Received so far</dt>
              <dd className="tabular-nums text-ink">{money(c.paid_total, c.currency)}</dd>
              {c.free_month_on && (
                <>
                  <dt className="text-muted">Free month</dt>
                  <dd className="text-ink">Used {plainDay(c.free_month_on)}</dd>
                </>
              )}
            </dl>
            {c.notes && <p className="mt-2 whitespace-pre-line break-words text-sm text-muted">{c.notes}</p>}
            {c.waiting && (
              <p className="mt-2 text-sm">
                <Link href={`/admin/money/client/${c.client_id}`} className="font-semibold text-ink underline underline-offset-2">
                  Record the payment in Money
                </Link>
              </p>
            )}
            <div className="mt-2 flex flex-wrap items-start gap-x-5 gap-y-2">
              {c.status === "active" && <ActionButton action={setCarePlan.bind(null, c.id, "pause")} label="Pause" ariaLabel={`Pause care plan: ${c.covers}`} />}
              {c.status === "paused" && <ActionButton action={setCarePlan.bind(null, c.id, "resume")} label="Restart" ariaLabel={`Restart care plan: ${c.covers}`} />}
              {c.status !== "ended" && (
                <ActionButton action={setCarePlan.bind(null, c.id, "end")} label="End plan" ariaLabel={`End care plan: ${c.covers}`} confirm="End this plan today? Waiting payments due after today are removed." />
              )}
              {canFree && (
                <ActionButton
                  action={takeCareFreeMonth.bind(null, c.id)}
                  label="Use Ambassador free month"
                  confirm="Skip one month? The waiting payment moves one month later. This can be used once."
                  className={adminBtn.outline}
                />
              )}
            </div>
            {c.status !== "ended" && (
              <details className="mt-2">
                <summary className={opener} aria-label={`Change care plan: ${c.covers}`}>
                  Change
                </summary>
                <div className="mt-2 rounded-xl bg-surface p-3">
                  <ActionForm key={JSON.stringify(c)} action={saveCarePlan.bind(null, c.id)} submitLabel="Save care plan" tone="dark" className="grid gap-3 sm:grid-cols-2">
                    <PlanFields plan={c} currencies={currencies} isNew={false} />
                  </ActionForm>
                  <p className="mt-2 text-xs text-muted">A new price also applies to the payment still waiting (unless it is on an invoice). To switch between one-off and monthly, end this plan and start a new one.</p>
                  {c.paid_total === 0 && (
                    <div className="mt-3">
                      <ActionButton action={deleteCarePlan.bind(null, c.id)} label="Delete plan" confirm="Delete this plan and its waiting payment?" className={adminBtn.danger} />
                    </div>
                  )}
                </div>
              </details>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Money tab: monthly income from active monthly plans, and how many end within 30 days. */
export function CareSummary({ view }: { view: CareView }) {
  return (
    <div className="mb-4 flex flex-wrap gap-x-8 gap-y-2 border-b border-border pb-4 text-sm">
      {view.monthly.length === 0 ? (
        <p className="text-muted">No active monthly plans.</p>
      ) : (
        view.monthly.map((m) => (
          <p key={m.currency}>
            <span className="block text-muted">Monthly care income ({m.plans} {m.plans === 1 ? "plan" : "plans"})</span>
            <span className="text-lg font-semibold tabular-nums text-ink">{money(m.amount, m.currency)}</span>
          </p>
        ))
      )}
      <p>
        <span className="block text-muted">Ending in the next 30 days</span>
        <span className="text-lg font-semibold tabular-nums text-ink">{view.ending_soon}</span>
      </p>
    </div>
  );
}
