import { saveAutomation, switchEmail } from "@/app/admin/(dashboard)/crm-actions";
import { AdminPage } from "@/components/admin/AdminPage";
import { ActionButton, ActionForm, Field } from "@/components/admin/crm/ActionForm";
import { EmailList, mailSilent } from "@/components/admin/crm/emails";
import { Card, Problem } from "@/components/admin/crm/parts";
import { adminBtn } from "@/components/admin/styles";
import { requireAdmin } from "@/lib/admin/auth";
import { getAutomation, getBrevoSeen } from "@/lib/crm/data";
import { dayAndTime, olderThanADay } from "@/lib/crm/format";
import { cx } from "@/lib/utils";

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

export default async function AutomationPage() {
  const admin = await requireAdmin();
  const [result, brevo] = await Promise.all([getAutomation(admin), getBrevoSeen(admin)]);
  const description = "The emails sent for you, and whether everything is arriving.";
  if (!result.data) {
    return (
      <AdminPage title="Automation" description={description}>
        <Problem problem={result.problem} />
      </AdminPage>
    );
  }
  const view = result.data;
  const s = view.settings;
  const silent = mailSilent(view);
  const brevoLate = olderThanADay(brevo.data?.synced ?? null);

  return (
    <AdminPage
      title="Automation"
      description={description}
      actions={
        <a href="/admin/automation/export" download className={adminBtn.outline}>
          Download leads (CSV)
        </a>
      }
    >
      {silent && (
        <p role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          Automatic emails are on, but the automation has not asked for any in the last 15 minutes. Check that n8n is running.
        </p>
      )}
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
            <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t border-border pt-4 text-sm">
              <dt className="text-muted">Email check last ran</dt>
              <dd className={cx("text-right", silent ? "font-semibold text-red-700" : "text-ink")}>{view.seen_mail ? dayAndTime(view.seen_mail) : "Never"}</dd>
              <dt className="text-muted">Calendar check last ran</dt>
              <dd className="text-right text-ink">{view.seen_bookings ? dayAndTime(view.seen_bookings) : "Never"}</dd>
              <dt className="text-muted">Brevo list sync last finished</dt>
              <dd className={cx("text-right", brevoLate ? "font-semibold text-red-700" : "text-ink")}>{brevo.data ? (brevo.data.synced ? dayAndTime(brevo.data.synced) : "Never") : "Not set up yet"}</dd>
            </dl>
          </Card>

          <Card title={`Needs you (${view.problems.length})`} className={view.problems.length ? "border-l-4 border-l-red-600" : undefined}>
            <EmailList emails={view.problems} empty="No email problems." withName />
          </Card>

          <Card title={`Arrivals that could not be saved, last 30 days (${view.arrivals.length})`} className={view.arrivals.length ? "border-l-4 border-l-red-600" : undefined}>
            {view.arrivals.length === 0 ? (
              <p className="text-sm text-muted">Everything that arrived was saved.</p>
            ) : (
              <ul className="divide-y divide-border">
                {view.arrivals.map((a) => (
                  <li key={a.id} className="py-3 first:pt-0 last:pb-0">
                    <p className="text-sm font-semibold text-ink">
                      {a.source}, {dayAndTime(a.at)}
                    </p>
                    <p className="break-words text-sm text-muted">{[a.ref && `Reference ${a.ref}`, a.problem].filter(Boolean).join(". ")}</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Waiting to be sent">
            <EmailList emails={view.waiting} empty="Nothing is waiting." withName />
          </Card>
          <Card title="Recently handled">
            <EmailList emails={view.recent} empty="Nothing yet." withName />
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
          <Card title="What is sent">
            <ul className="list-disc space-y-1.5 pl-5 text-sm text-ink">
              <li>A website enquiry gets a confirmation straight away, and you get a note with the details.</li>
              <li>The enquiry follow-up is dropped if they reply or book, or you pause, archive or move the lead on.</li>
              <li>The proposal follow-up goes only to leads from your website, free check or booking page.</li>
              <li>An email is never sent twice by itself. If it is unclear whether one went, it waits for you under Needs you.</li>
              <li>WhatsApp messages are never automated.</li>
            </ul>
          </Card>
        </div>
      </div>
    </AdminPage>
  );
}
