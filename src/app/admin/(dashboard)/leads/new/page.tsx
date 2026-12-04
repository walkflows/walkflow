import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { addLead } from "@/app/admin/(dashboard)/crm-actions";
import { AdminPage } from "@/components/admin/AdminPage";
import { ActionForm, Field } from "@/components/admin/crm/ActionForm";
import { Card, Problem } from "@/components/admin/crm/parts";
import { adminBtn } from "@/components/admin/styles";
import { requireAdmin } from "@/lib/admin/auth";
import { isUuid } from "@/lib/blog/validate";
import { getClient, getLists, param } from "@/lib/crm/data";

export const dynamic = "force-dynamic";

export default async function NewLeadPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin();
  const clientId = param((await searchParams).client) || null;
  if (clientId && !isUuid(clientId)) notFound();
  const [lists, client] = await Promise.all([getLists(admin), clientId ? getClient(admin, clientId) : null]);

  if (!lists.data || client?.problem) {
    return (
      <AdminPage title="Add lead" narrow>
        <Problem problem={lists.problem ?? client?.problem ?? "load"} />
      </AdminPage>
    );
  }
  if (client && !client.data) notFound();
  const { sources, currencies } = lists.data;
  const existing = client?.data?.client;

  return (
    <AdminPage
      title="Add lead"
      narrow
      description={existing ? `A new opportunity for ${existing.name}.` : "For referrals, WhatsApp, Upwork, Fiverr and anything else that did not come through the website."}
      actions={
        <Link href={existing ? `/admin/clients/${existing.id}` : "/admin/leads"} className={adminBtn.outline}>
          Cancel
        </Link>
      }
    >
      <Card>
        <p className="mb-4 text-sm text-muted">Fields marked * are required.</p>
        <ActionForm action={addLead.bind(null, existing?.id ?? null)} submitLabel="Save lead" className="grid gap-4 sm:grid-cols-2">
          {/* One number per opened form, so saving the same form twice cannot create two leads. */}
          <input type="hidden" name="external_ref" value={randomUUID()} />
          <Field name="source_key" label="Where did they come from?" required wide options={[{ value: "", label: "Choose a source" }, ...sources.map((s) => ({ value: s.key, label: s.name }))]} />
          {!existing && (
            <>
              <Field name="name" label="Person's name" required maxLength={300} />
              <Field name="company" label="Business name (optional)" maxLength={300} />
              <Field name="email" label="Email (optional)" type="email" maxLength={254} />
              <Field name="whatsapp" label="WhatsApp number (optional)" type="tel" maxLength={40} help="Include the country code." />
              <Field name="preferred_method" label="Preferred contact method" options={[{ value: "email", label: "Email" }, { value: "whatsapp", label: "WhatsApp" }]} />
              <Field name="job_role" label="Role (optional)" maxLength={300} />
              <Field name="country" label="Country (optional)" maxLength={80} />
              <Field name="website" label="Website (optional)" type="url" maxLength={500} />
            </>
          )}
          <Field name="service" label="Service (optional)" maxLength={80} />
          <Field name="next_action" label="Next action (optional)" maxLength={300} />
          <Field name="value_amount" label="Estimated value (optional)" inputMode="decimal" maxLength={13} />
          <Field name="currency" label="Currency" options={[{ value: "", label: "Not set" }, ...currencies.map((c) => ({ value: c, label: c }))]} />
          <Field name="follow_up_on" label="Follow-up date (optional)" type="date" />
          <Field name="message" label="What they need (optional)" rows={5} maxLength={5000} wide />
        </ActionForm>
      </Card>
    </AdminPage>
  );
}
