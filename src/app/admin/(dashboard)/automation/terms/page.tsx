import { savePaymentSettings } from "@/app/admin/(dashboard)/crm-actions";
import { AdminPage } from "@/components/admin/AdminPage";
import { ActionForm, Field } from "@/components/admin/crm/ActionForm";
import { Card, Problem } from "@/components/admin/crm/parts";
import { requireAdmin } from "@/lib/admin/auth";
import { getPaymentSettings } from "@/lib/crm/data";
import { dayAndTime } from "@/lib/crm/format";

export const dynamic = "force-dynamic";

/** How clients are told to pay, and the standard terms kept with each offer and invoice. */
export default async function PaymentsAndTermsPage() {
  const admin = await requireAdmin();
  const result = await getPaymentSettings(admin);
  const description = "What clients see on offers and invoices in their portal.";
  if (!result.data) {
    return (
      <AdminPage title="Payments & terms" description={description}>
        <Problem problem={result.problem} />
      </AdminPage>
    );
  }
  const s = result.data;
  return (
    <AdminPage title="Payments & terms" description={description}>
      <ActionForm key={JSON.stringify(s)} action={savePaymentSettings} submitLabel="Save" tone="dark" className="grid max-w-3xl gap-5">
        <Card title="How to pay">
          <div className="grid gap-4">
            <Field name="how_to_pay" label="Direct clients" rows={6} maxLength={2000} defaultValue={s.how_to_pay} help="Your payment instructions. Shown on unpaid invoices. Leave empty and the invoice asks the client to contact you." />
            <Field name="how_to_pay_upwork" label="Upwork clients" rows={3} maxLength={2000} defaultValue={s.how_to_pay_upwork} />
          </div>
        </Card>
        <Card title="Standard terms">
          <Field name="standard_terms" label="Terms" rows={16} maxLength={4000} defaultValue={s.standard_terms} help="Copied onto each offer and invoice when you send it. Changing this never changes what was already sent." />
        </Card>
      </ActionForm>
      <p className="mt-6 text-sm text-muted">{s.last_backup_at ? `Last database backup: ${dayAndTime(s.last_backup_at)}. You get a Telegram alert if it stops for more than a day and a half.` : "Database backup: not set up yet on the server."}</p>
    </AdminPage>
  );
}
