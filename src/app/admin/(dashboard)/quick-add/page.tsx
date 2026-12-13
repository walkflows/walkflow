import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { quickAdd } from "@/app/admin/(dashboard)/crm-actions";
import { AdminPage } from "@/components/admin/AdminPage";
import { ActionForm, Field } from "@/components/admin/crm/ActionForm";
import { Card, Problem } from "@/components/admin/crm/parts";
import { adminBtn } from "@/components/admin/styles";
import { requireAdmin } from "@/lib/admin/auth";
import { isUuid } from "@/lib/blog/validate";
import { getClient, getLists, param } from "@/lib/crm/data";

export const dynamic = "force-dynamic";

/** Step 11E: work agreed outside the website, entered once: lead (Won), client, project and Phase 1. */
export default async function QuickAddPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin();
  const clientId = param((await searchParams).client) || null;
  if (clientId && !isUuid(clientId)) notFound();
  const [lists, client] = await Promise.all([getLists(admin), clientId ? getClient(admin, clientId) : null]);

  if (!lists.data || client?.problem) {
    return (
      <AdminPage title="Add client from off-site" narrow>
        <Problem problem={lists.problem ?? client?.problem ?? "load"} />
      </AdminPage>
    );
  }
  if (client && !client.data) notFound();
  const { sources, currencies } = lists.data;
  const existing = client?.data?.client;

  return (
    <AdminPage
      title={existing ? `New project for ${existing.name}` : "Add client from off-site"}
      narrow
      description="For work agreed on WhatsApp, by referral, on Upwork or anywhere else. One form creates the lead (marked Won), the client, the project and its Phase 1."
      actions={
        <Link href={existing ? `/admin/clients/${existing.id}` : "/admin/today"} className={adminBtn.outline}>
          Cancel
        </Link>
      }
    >
      <Card>
        <p className="mb-4 text-sm text-muted">Fields marked * are required.</p>
        <ActionForm action={quickAdd.bind(null, existing?.id ?? null)} submitLabel="Create project" className="grid gap-4 sm:grid-cols-2">
          {/* One number per opened form, so saving the same form twice creates everything once. */}
          <input type="hidden" name="external_ref" value={randomUUID()} />
          <Field name="source_key" label="Where did they come from?" required wide options={[{ value: "", label: "Choose a source" }, ...sources.map((s) => ({ value: s.key, label: s.name }))]} />

          {!existing && (
            <>
              <h2 className="text-sm font-semibold text-ink sm:col-span-2">The client</h2>
              <Field name="name" label="Person's name" required maxLength={300} />
              <Field name="company" label="Business name (optional)" maxLength={300} />
              <Field name="email" label="Email (optional)" type="email" maxLength={254} help="If this email is already in the CRM, the work is added to that client and flagged for you to check." />
              <Field name="whatsapp" label="WhatsApp number (optional)" type="tel" maxLength={40} help="Include the country code." />
              <Field name="preferred_method" label="Preferred contact method" options={[{ value: "email", label: "Email" }, { value: "whatsapp", label: "WhatsApp" }]} />
              <Field name="country" label="Country (optional)" maxLength={80} />
              <Field name="job_role" label="Role (optional)" maxLength={300} />
              <Field name="website" label="Website (optional)" type="url" maxLength={500} />
            </>
          )}
          <Field
            name="status"
            label="Mark them as"
            required
            wide
            defaultValue="prospect"
            options={[
              { value: "prospect", label: "Prospect (convert to client later with the button)" },
              { value: "client", label: "Client (the work is agreed)" },
            ]}
            help={existing && existing.status !== "prospect" ? `${existing.name} is already a ${existing.status === "past" ? "past client" : "client"}; choosing Prospect leaves that as it is.` : undefined}
          />

          <h2 className="text-sm font-semibold text-ink sm:col-span-2">The project and Phase 1</h2>
          <Field name="project_name" label="Project name" required maxLength={200} wide />
          <Field name="service" label="Service (optional)" maxLength={80} />
          <Field name="price_amount" label="Phase 1 price (optional)" inputMode="decimal" maxLength={13} />
          <Field name="currency" label="Currency" defaultValue={existing?.currency ?? ""} options={[{ value: "", label: "Not set" }, ...currencies.map((c) => ({ value: c, label: c }))]} />
          <Field
            name="approval"
            label="Phase 1 approval"
            required
            wide
            defaultValue="agreed"
            options={[
              { value: "agreed", label: "Already agreed (the client has said yes, tick \"Client accepts\")" },
              { value: "online", label: "The client approves online (they approve the proposal in the portal)" },
            ]}
            help="Choose online if you will send a proposal and want the client to approve it in their portal. You can still tick the step by hand later."
          />
          <Field name="deposit_percent" label="Deposit %" required inputMode="decimal" maxLength={3} defaultValue="50" help="0 = no deposit, 100 = all upfront." />
          <Field name="starts_on" label="Start date (optional)" type="date" help="Leave empty for today." />
          <Field name="due_on" label="Phase 1 deadline (optional)" type="date" />
          <Field name="scope" label="Scope: what Phase 1 covers (optional)" rows={4} maxLength={5000} wide />
        </ActionForm>
      </Card>
    </AdminPage>
  );
}
