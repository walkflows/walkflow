import Link from "next/link";
import { flagLead, setEmail } from "@/app/admin/(dashboard)/crm-actions";
import { ActionButton } from "@/components/admin/crm/ActionForm";
import { Card } from "@/components/admin/crm/parts";
import { adminBtn } from "@/components/admin/styles";
import { dayAndTime } from "@/lib/crm/format";
import type { AutomationView, EmailRow, LeadEmails } from "@/lib/crm/types";
import { cx } from "@/lib/utils";

const purposes: Record<EmailRow["purpose"], string> = {
  enquiry_confirmation: "Enquiry confirmation",
  alert_enquiry: "Note to you: new enquiry",
  enquiry_followup: "Enquiry follow-up",
  proposal_followup: "Proposal follow-up",
  alert_booking: "Note to you: check a booking",
  review_request: "Review request",
};

/** Emails are on but n8n has gone quiet. */
export const mailSilent = (view: AutomationView, now: number = Date.now()): boolean => view.emails_on && (!view.seen_mail || now - Date.parse(view.seen_mail) > 15 * 60_000);

function state(e: EmailRow): string {
  if (e.status === "waiting") return e.will_stop ? `Will not be sent: ${e.will_stop}` : `Due ${dayAndTime(e.send_at)}${e.problem ? `. ${e.problem}` : ""}`;
  if (e.status === "sending") return "Being sent now";
  if (e.status === "sent") return `Sent ${e.sent_at ? dayAndTime(e.sent_at) : ""}${e.is_test ? " (test, to your test address)" : ""}`;
  if (e.status === "cancelled") return `Not sent${e.problem ? `: ${e.problem}` : ""}`;
  return e.problem ?? "Needs your attention";
}

const badge: Record<EmailRow["status"], [string, string]> = {
  waiting: ["Waiting", "bg-orange/15 text-orange-dark"],
  sending: ["Sending", "bg-orange/15 text-orange-dark"],
  sent: ["Sent", "bg-green-100 text-green-900"],
  failed: ["Failed", "bg-red-100 text-red-800"],
  needs_checking: ["Check", "bg-red-100 text-red-800"],
  cancelled: ["Not sent", "bg-surface text-muted ring-1 ring-border"],
};

export function EmailList({ emails, empty, withName }: { emails: EmailRow[]; empty: string; withName?: boolean }) {
  if (emails.length === 0) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <ul className="divide-y divide-border">
      {emails.map((e) => {
        const [label, tone] = badge[e.status];
        const about = `${purposes[e.purpose]}${e.name ? ` for ${e.name}` : ""}`;
        return (
          <li key={e.id} className="py-3 first:pt-0 last:pb-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="min-w-0 break-words text-sm font-semibold text-ink">
                {purposes[e.purpose]}
                {withName && e.name ? (
                  <>
                    {" · "}
                    {e.lead_id ? (
                      <Link href={`/admin/leads/${e.lead_id}`} className="underline underline-offset-2">
                        {e.name}
                      </Link>
                    ) : (
                      e.name
                    )}
                  </>
                ) : null}
              </p>
              <span className={cx("inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold", tone)}>{label}</span>
            </div>
            <p className="mt-1 break-words text-sm text-muted">{state(e)}</p>
            {(e.status === "waiting" || e.status === "failed" || e.status === "needs_checking") && (
              <div className="mt-2 flex flex-wrap gap-2">
                {e.status === "needs_checking" && <ActionButton action={setEmail.bind(null, e.id, "sent")} label="It was sent" ariaLabel={`It was sent: ${about}`} />}
                {e.status !== "waiting" && (
                  <ActionButton
                    action={setEmail.bind(null, e.id, "retry")}
                    label="Send again"
                    ariaLabel={`Send again: ${about}`}
                    confirm={e.status === "needs_checking" ? "Only if it is NOT in Gmail Sent. Send again?" : undefined}
                  />
                )}
                <ActionButton action={setEmail.bind(null, e.id, "cancel")} label="Do not send" ariaLabel={`Do not send: ${about}`} confirm="Cancel this email?" />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function LeadEmailsCard({ leadId, info }: { leadId: string; info: LeadEmails }) {
  return (
    <Card title="Automatic emails">
      {!info.emails_on && (
        <p className="mb-3 text-sm text-muted">
          Automatic emails are switched off.{" "}
          <Link href="/admin/automation/settings" className="font-semibold text-ink underline underline-offset-2">
            Automation
          </Link>
        </p>
      )}
      {info.replied_at && <p className="mb-3 text-sm font-medium text-ink">They emailed you on {dayAndTime(info.replied_at)}.</p>}
      <EmailList emails={info.emails} empty="None planned for this lead." />
      <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-border pt-4">
        <ActionButton action={flagLead.bind(null, leadId, "followups_paused", !info.paused)} label={info.paused ? "Resume follow-ups" : "Pause follow-ups"} className={info.paused ? adminBtn.dark : adminBtn.outline} />
        <p className="text-sm text-muted">{info.paused ? "Follow-ups are paused for this lead." : "Follow-ups stop by themselves when they reply or book."}</p>
      </div>
    </Card>
  );
}
