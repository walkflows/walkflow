import Link from "next/link";
import { saveAutomation, switchEmail } from "@/app/admin/(dashboard)/crm-actions";
import { AdminPage } from "@/components/admin/AdminPage";
import { ActionButton, ActionForm, Field } from "@/components/admin/crm/ActionForm";
import { Card, Problem } from "@/components/admin/crm/parts";
import { adminBtn } from "@/components/admin/styles";
import { requireAdmin } from "@/lib/admin/auth";
import { getAutomation } from "@/lib/crm/data";

export const dynamic = "force-dynamic";

function Switch({ title, state, text, children }: { title: string; state: string; text: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-ink">
          {title}: {state}
        </p>
        <p className="break-words text-sm text-muted">{text}</p>
      </div>
      {children}
    </div>
  );
}

/** Step 11F: the automation's switches and settings. Problems and the email queue are on Alerts (/admin/automation). */
export default async function AutomationSettingsPage() {
  const admin = await requireAdmin();
  const result = await getAutomation(admin);
  const description = "What is sent for you, and how. Problems and the email queue are on Alerts.";
  if (!result.data) {
    return (
      <AdminPage title="Automation" description={description}>
        <Problem problem={result.problem} />
      </AdminPage>
    );
  }
  const view = result.data;
  const s = view.settings;

  return (
    <AdminPage
      title="Automation"
      description={description}
      actions={
        <>
          <Link href="/admin/automation" className={adminBtn.outline}>
            Alerts
          </Link>
          <a href="/admin/automation/export" download className={adminBtn.outline}>
            Download leads (CSV)
          </a>
        </>
      }
    >
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <div className="grid min-w-0 gap-5">
          <Card title="Switches">
            <div className="divide-y divide-border">
              <Switch title="Automatic emails" state={view.emails_on ? "on" : "off"} text={view.emails_on ? "Due emails are sent from hello@walkflow.tech." : "Nothing is sent. Emails planned meanwhile and more than an hour late are dropped when you switch on."}>
                <ActionButton action={switchEmail.bind(null, "emails", !view.emails_on)} label={view.emails_on ? "Switch off" : "Switch on"} ariaLabel={`${view.emails_on ? "Switch off" : "Switch on"} automatic emails`} confirm={view.emails_on ? undefined : "Start sending?"} />
              </Switch>
              <Switch title="Test mode" state={view.test_mode ? "on" : "off"} text={view.test_mode ? `Customer emails go only to ${view.test_address ?? "your test address"}.` : "Customer emails go to your real customers."}>
                <ActionButton action={switchEmail.bind(null, "test", !view.test_mode)} label={view.test_mode ? "Switch off" : "Switch on"} ariaLabel={`${view.test_mode ? "Switch off" : "Switch on"} test mode`} confirm={view.test_mode ? "Real customers will receive emails. Continue?" : undefined} />
              </Switch>
            </div>
          </Card>
          <Card title="What is sent">
            <ul className="list-disc space-y-1.5 pl-5 text-sm text-ink">
              <li>A website enquiry gets a confirmation straight away, and you get a note with the details.</li>
              <li>The enquiry follow-up is dropped if they reply or book, or you pause, archive or move the lead on.</li>
              <li>The proposal follow-up goes only to leads from your website, free check or booking page.</li>
              <li>An email is never sent twice by itself. If it is unclear whether one went, it waits for you under Needs you on Alerts.</li>
              <li>WhatsApp messages are never automated.</li>
            </ul>
          </Card>
        </div>

        <div className="grid min-w-0 gap-5">
          <Card title="Settings">
            <ActionForm key={JSON.stringify(s)} action={saveAutomation} submitLabel="Save settings" tone="dark" className="grid gap-4">
              <Field name="business_name" label="Business name in emails" required maxLength={100} defaultValue={s.business_name} />
              <Field name="booking_page_link" label="Booking page link" type="url" maxLength={300} defaultValue={s.booking_page_link} help="Put into emails. Leave empty and emails ask the person to reply instead." />
              <Field name="notification_email" label="Send notes to me at" type="email" maxLength={254} defaultValue={s.notification_email} help={`Empty: ${view.notify_address ?? "your sign-in address"}`} />
              <Field name="test_email" label="Test address" type="email" maxLength={254} defaultValue={s.test_email} help="Where customer emails go in test mode. Empty: same as above." />
              <Field name="followup_hours_after_enquiry" label="Enquiry follow-up, hours later" maxLength={40} defaultValue={s.followup_hours_after_enquiry} help="For example 48, or 48, 120 for two. Empty: none." />
              <Field name="followup_hours_after_proposal" label="Proposal follow-up, hours later" maxLength={40} defaultValue={s.followup_hours_after_proposal} help="Counted from moving a lead to Proposal sent. Empty: none." />
              <Field name="calendar_id" label="Booking calendar" maxLength={200} defaultValue={s.calendar_id} help="The calendar address your booking page uses, or primary." />
              <Field name="appointment_title" label="Booking title" required maxLength={100} defaultValue={s.appointment_title} help="Only calendar events with these words are treated as bookings." />
            </ActionForm>
          </Card>
        </div>
      </div>
    </AdminPage>
  );
}
