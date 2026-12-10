import Link from "next/link";
import { AdminPage } from "@/components/admin/AdminPage";
import { EmailList, mailSilent } from "@/components/admin/crm/emails";
import { Card, Problem } from "@/components/admin/crm/parts";
import { adminBtn } from "@/components/admin/styles";
import { requireAdmin } from "@/lib/admin/auth";
import { getAutomation, getBrevoSeen } from "@/lib/crm/data";
import { dayAndTime, olderThanADay } from "@/lib/crm/format";
import { cx } from "@/lib/utils";

export const dynamic = "force-dynamic";

/** Step 11F: problems and the email queue. The switches and settings are on /admin/automation/settings. */
export default async function AutomationAlertsPage() {
  const admin = await requireAdmin();
  const [result, brevo] = await Promise.all([getAutomation(admin), getBrevoSeen(admin)]);
  const description = "Problems that need you, and the emails waiting or sent. Switches and settings are under Settings, Automation.";
  if (!result.data) {
    return (
      <AdminPage title="Alerts" description={description}>
        <Problem problem={result.problem} />
      </AdminPage>
    );
  }
  const view = result.data;
  const silent = mailSilent(view);
  const brevoLate = olderThanADay(brevo.data?.synced ?? null);

  return (
    <AdminPage
      title="Alerts"
      description={description}
      actions={
        <Link href="/admin/automation/settings" className={adminBtn.outline}>
          Automation settings
        </Link>
      }
    >
      {silent && (
        <p role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          Automatic emails are on, but the automation has not asked for any in the last 15 minutes. Check that n8n is running.
        </p>
      )}
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <div className="grid min-w-0 gap-5">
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

        </div>

        <div className="grid min-w-0 gap-5">
          <Card title="Is everything running?">
            <p className="mb-3 text-sm text-ink">
              Automatic emails are <span className="font-semibold">{view.emails_on ? "on" : "off"}</span>
              {view.test_mode ? ", in test mode (customer emails go only to your test address)" : ""}.{" "}
              <Link href="/admin/automation/settings" className="font-semibold underline underline-offset-2">
                Change
              </Link>
            </p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
              <dt className="text-muted">Email check last ran</dt>
              <dd className={cx("text-right", silent ? "font-semibold text-red-700" : "text-ink")}>{view.seen_mail ? dayAndTime(view.seen_mail) : "Never"}</dd>
              <dt className="text-muted">Calendar check last ran</dt>
              <dd className="text-right text-ink">{view.seen_bookings ? dayAndTime(view.seen_bookings) : "Never"}</dd>
              <dt className="text-muted">Brevo list sync last finished</dt>
              <dd className={cx("text-right", brevoLate ? "font-semibold text-red-700" : "text-ink")}>{brevo.data ? (brevo.data.synced ? dayAndTime(brevo.data.synced) : "Never") : "Not set up yet"}</dd>
            </dl>
          </Card>
          <Card title="Waiting to be sent">
            <EmailList emails={view.waiting} empty="Nothing is waiting." withName />
          </Card>
          <Card title="Recently handled">
            <EmailList emails={view.recent} empty="Nothing yet." withName />
          </Card>
        </div>
      </div>
    </AdminPage>
  );
}
