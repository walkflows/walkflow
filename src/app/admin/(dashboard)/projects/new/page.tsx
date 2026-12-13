import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { addProject } from "@/app/admin/(dashboard)/crm-actions";
import { AdminPage } from "@/components/admin/AdminPage";
import { ActionForm, Field } from "@/components/admin/crm/ActionForm";
import { Card, Problem } from "@/components/admin/crm/parts";
import { adminBtn } from "@/components/admin/styles";
import { requireAdmin } from "@/lib/admin/auth";
import { isUuid } from "@/lib/blog/validate";
import { getClient, getLead, getLists, param } from "@/lib/crm/data";
import { today } from "@/lib/crm/format";

export const dynamic = "force-dynamic";

export default async function NewProjectPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin();
  const query = await searchParams;
  const leadId = param(query.lead) || null;
  const clientParam = param(query.client) || null;
  // A project always starts from a lead or a client.
  if (!leadId && !clientParam) redirect("/admin/clients");
  if ((leadId && !isUuid(leadId)) || (clientParam && !isUuid(clientParam))) notFound();
  const [lists, lead, client] = await Promise.all([getLists(admin), leadId ? getLead(admin, leadId) : null, !leadId && clientParam ? getClient(admin, clientParam) : null]);

  const problem = lists.problem ?? lead?.problem ?? client?.problem;
  if (problem || !lists.data) {
    return (
      <AdminPage title="New project" narrow>
        <Problem problem={problem ?? "load"} />
      </AdminPage>
    );
  }
  const owner = lead?.data?.client ?? client?.data?.client;
  if (!owner) notFound();
  const from = lead?.data?.lead;

  return (
    <AdminPage
      title="New project"
      narrow
      description={from ? `For ${owner.name}. The lead moves to Won.` : `For ${owner.name}.`}
      actions={
        <Link href={from ? `/admin/leads/${from.id}` : `/admin/clients/${owner.id}`} className={adminBtn.outline}>
          Cancel
        </Link>
      }
    >
      <Card>
        <p className="mb-4 text-sm text-muted">Fields marked * are required.</p>
        <ActionForm action={addProject.bind(null, { clientId: from ? null : owner.id, leadId: from?.id ?? null })} submitLabel="Create project" className="grid gap-4 sm:grid-cols-2">
          <Field name="name" label="Project name" required wide maxLength={200} defaultValue={[owner.name, from?.service].filter(Boolean).join(" · ").slice(0, 200)} />
          <Field name="service" label="Service (optional)" defaultValue={from?.service} maxLength={80} />
          <Field
            name="approval"
            label="Phase 1 approval"
            required
            wide
            defaultValue={from ? "agreed" : "online"}
            options={[
              { value: "agreed", label: "Already agreed (the client has said yes, tick \"Client accepts\")" },
              { value: "online", label: "The client approves online (they approve the proposal in the portal)" },
            ]}
            help="Choose online if you will send a proposal and want the client to approve it in their portal. You can still tick the step by hand later."
          />
          <Field name="starts_on" label="Start date" type="date" defaultValue={today()} />
          <Field name="due_on" label="Phase 1 deadline (optional)" type="date" />
          <Field name="price_amount" label="Phase 1 price (optional)" inputMode="decimal" defaultValue={from?.value_amount} maxLength={13} help="The project starts with Phase 1. Add more phases on the project page when the client approves more work." />
          <Field name="currency" label="Currency" defaultValue={from?.currency ?? owner.currency} options={[{ value: "", label: "Not set" }, ...lists.data.currencies.map((c) => ({ value: c, label: c }))]} />
        </ActionForm>
      </Card>
    </AdminPage>
  );
}
