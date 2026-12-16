import Link from "next/link";
import { notFound } from "next/navigation";
import { convertClient, deleteLead, flagLead, updateLead } from "@/app/admin/(dashboard)/crm-actions";
import { AdminPage } from "@/components/admin/AdminPage";
import { ActionButton, ActionForm, Field } from "@/components/admin/crm/ActionForm";
import { LeadEmailsCard } from "@/components/admin/crm/emails";
import { AddMeeting } from "@/components/admin/crm/meetings";
import { Badge, Card, Details, Notes, Problem, Timeline } from "@/components/admin/crm/parts";
import { LeadReferralCard } from "@/components/admin/crm/referrals";
import { adminBtn } from "@/components/admin/styles";
import { requireAdmin } from "@/lib/admin/auth";
import { isUuid } from "@/lib/blog/validate";
import { getLead, getLeadEmails, getLeadReferral, getLeadSubscription, getLists } from "@/lib/crm/data";
import { dateValue, day, dayAndTime } from "@/lib/crm/format";
import type { LeadSubscription } from "@/lib/crm/types";

export const dynamic = "force-dynamic";

/** Where this person stands on the Brevo email list. Empty when they were never asked. */
function tipsStatus(s: LeadSubscription | null): string | null {
  if (!s) return null;
  if (s.status === "subscribed") return `Confirmed, on the list${s.since ? ` since ${day(s.since)}` : ""}`;
  if (s.status === "unsubscribed") return "Unsubscribed, or no longer on the list";
  if (s.status === "blocked") return "Blocked by Brevo (the address cannot be emailed)";
  if (s.asked) return s.synced ? "Asked, but not confirmed yet (they must click the link in the email)" : "Asked. Not checked yet: the Brevo sync has not run";
  return null;
}

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [lists, result, referral, emails, subscription] = await Promise.all([getLists(admin), getLead(admin, id), getLeadReferral(admin, id), getLeadEmails(admin, id), getLeadSubscription(admin, id)]);
  const problem = lists.problem ?? result.problem;
  if (problem || !lists.data) {
    return (
      <AdminPage title="Lead">
        <Problem problem={problem ?? "load"} />
      </AdminPage>
    );
  }
  if (!result.data) notFound();

  const { lead, client, contact, notes, activities } = result.data;
  const { sources, stages, currencies } = lists.data;
  const stage = stages.find((s) => s.key === lead.stage_key);
  const source = sources.find((s) => s.key === lead.source_key)?.name ?? lead.source_key;

  return (
    <AdminPage
      title={client.name}
      description={`Source: ${source}${lead.campaign ? ` · Campaign: ${lead.campaign}` : ""} · received ${dayAndTime(lead.received_at)}`}
      actions={
        <>
          <Badge tone={stage?.outcome}>{stage?.name ?? lead.stage_key}</Badge>
          <Link href="/admin/leads" className={adminBtn.outline}>
            All leads
          </Link>
          <Link href={`/admin/projects/new?lead=${lead.id}`} className={adminBtn.primary}>
            Create project
          </Link>
          <Link href={`/admin/clients/${client.id}`} className={adminBtn.dark}>
            Client profile
          </Link>
        </>
      }
    >
      {lead.archived_at && <p className="mb-5 rounded-xl border border-border bg-white px-4 py-3 text-sm font-medium text-ink">This lead is archived. It is hidden from the lists until you restore it.</p>}
      {stage?.outcome === "won" && client.status !== "client" && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-orange bg-orange/10 px-4 py-3">
          <p className="text-sm font-medium text-ink">This lead is won, but {client.name} is {client.status === "past" ? "marked as a past client" : "still a prospect"}. Convert them when the work is agreed.</p>
          <ActionButton action={convertClient.bind(null, client.id)} label={client.status === "past" ? "Mark as client again" : "Convert to client"} className={adminBtn.dark} />
        </div>
      )}
      {lead.needs_review && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-orange bg-orange/10 px-4 py-3">
          <p className="text-sm font-medium text-ink">Please check this lead: its email address was already on file, so it was added to the existing contact.</p>
          <ActionButton action={flagLead.bind(null, lead.id, "needs_review", false)} label="Mark as checked" />
        </div>
      )}

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <div className="grid min-w-0 gap-5">
          <Card title="Enquiry">
            <Details
              items={[
                ["Contact", contact?.name],
                ["Email", contact?.email ? <a className="underline underline-offset-2" href={`mailto:${contact.email}`}>{contact.email}</a> : null],
                ["WhatsApp", contact?.whatsapp],
                ["Prefers", contact ? (contact.preferred_method === "whatsapp" ? "WhatsApp" : "Email") : null],
                ["Industry", lead.other_industry || lead.industry],
                ["Wants to start", lead.start_timing],
                ["Source page", lead.source_page],
                ["Campaign", lead.campaign],
                ["Marketing consent", lead.marketing_consent === null ? null : lead.marketing_consent ? "Yes" : "No"],
                ["Email tips list", tipsStatus(subscription.data)],
                ["Last contacted", day(lead.last_contacted_at)],
              ]}
            />
            {lead.message && <p className="mt-4 whitespace-pre-line break-words rounded-xl bg-surface p-3.5 text-sm text-ink">{lead.message}</p>}
          </Card>

          <Card title="Progress and next step">
            {/* The key makes the fields show the newest saved values after any change. */}
            <ActionForm key={JSON.stringify([lead.stage_key, lead.lost_reason, lead.service, lead.value_amount, lead.currency, lead.next_action, lead.follow_up_at])} action={updateLead.bind(null, lead.id)} submitLabel="Save changes" className="grid gap-4 sm:grid-cols-2">
              <Field name="stage_key" label="Stage" defaultValue={lead.stage_key} options={stages.map((s) => ({ value: s.key, label: s.name }))} />
              <Field name="service" label="Service" defaultValue={lead.service} maxLength={80} />
              <Field name="next_action" label="Next action" defaultValue={lead.next_action} maxLength={300} />
              <Field name="follow_up_on" label="Follow-up date" type="date" defaultValue={dateValue(lead.follow_up_at)} />
              <Field name="value_amount" label="Estimated value" inputMode="decimal" defaultValue={lead.value_amount} maxLength={13} />
              <Field name="currency" label="Currency" defaultValue={lead.currency} options={[{ value: "", label: "Not set" }, ...currencies.map((c) => ({ value: c, label: c }))]} />
              <Field name="lost_reason" label="If lost, why? (optional)" defaultValue={lead.lost_reason} maxLength={300} wide />
            </ActionForm>
            <div className="mt-5 flex flex-wrap gap-3 border-t border-border pt-4">
              <ActionButton
                action={flagLead.bind(null, lead.id, "archived", !lead.archived_at)}
                label={lead.archived_at ? "Restore lead" : "Archive lead"}
                confirm={lead.archived_at ? undefined : "Hide this lead? You can restore it."}
              />
              <ActionButton
                action={deleteLead.bind(null, lead.id)}
                label="Delete lead"
                confirm="Delete this lead for good? This cannot be undone. Its notes, history and calls go too, and so does the client profile if nothing else is attached to it."
                className={adminBtn.danger}
              />
            </div>
          </Card>
        </div>

        <div className="grid min-w-0 gap-5">
          {emails.data && <LeadEmailsCard leadId={lead.id} info={emails.data} />}
          {referral.data && <LeadReferralCard leadId={lead.id} info={referral.data} />}
          <Card title="Meetings">
            <p className="text-sm text-muted">
              Calls booked on your booking page are added by themselves. Their list is on the{" "}
              <Link href={`/admin/clients/${client.id}`} className="font-semibold text-ink underline underline-offset-2">
                client profile
              </Link>
              .
            </p>
            <AddMeeting to={{ leadId: lead.id }} />
          </Card>
          <Timeline clientId={client.id} leadId={lead.id} activities={activities} />
          <Notes clientId={client.id} leadId={lead.id} notes={notes} />
        </div>
      </div>
    </AdminPage>
  );
}
