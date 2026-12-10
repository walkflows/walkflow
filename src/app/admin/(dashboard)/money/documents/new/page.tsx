import Link from "next/link";
import { notFound } from "next/navigation";
import { addDocument } from "@/app/admin/(dashboard)/crm-actions";
import { AdminPage } from "@/components/admin/AdminPage";
import { ActionForm, Field } from "@/components/admin/crm/ActionForm";
import { currencyOptions, kindName } from "@/components/admin/crm/money";
import { Card, Problem } from "@/components/admin/crm/parts";
import { adminBtn } from "@/components/admin/styles";
import { requireAdmin } from "@/lib/admin/auth";
import { isUuid } from "@/lib/blog/validate";
import { getClientMoney, getLists, getProjectMoney, getProjectPhases, listClients, param } from "@/lib/crm/data";

export const dynamic = "force-dynamic";

export default async function NewDocumentPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin();
  const query = await searchParams;
  const kind = (["proposal", "contract", "invoice"] as const).find((k) => k === param(query.kind)) ?? "invoice";
  const projectId = param(query.project) || null;
  const clientId = projectId ? null : param(query.client) || null;
  const phaseId = projectId ? param(query.phase) || null : null;
  if ((projectId && !isUuid(projectId)) || (clientId && !isUuid(clientId)) || (phaseId && !isUuid(phaseId))) notFound();
  const [lists, project, phases, client, clients] = await Promise.all([
    getLists(admin),
    projectId ? getProjectMoney(admin, projectId) : null,
    phaseId && projectId ? getProjectPhases(admin, projectId) : null,
    clientId ? getClientMoney(admin, clientId) : null,
    !projectId && !clientId ? listClients(admin, "active", "") : null,
  ]);
  const problem = lists.problem ?? project?.problem ?? phases?.problem ?? client?.problem ?? clients?.problem;
  const title = `New ${kind}`;
  if (problem || !lists.data) {
    return (
      <AdminPage title={title} narrow>
        <Problem problem={problem ?? "load"} />
      </AdminPage>
    );
  }
  if ((projectId && !project?.data) || (clientId && !client?.data)) notFound();
  const p = project?.data?.project;
  // A phase must belong to this project; anything else is treated as not found.
  const phase = phaseId ? (phases?.data?.phases.find((f) => f.id === phaseId) ?? null) : null;
  if (phaseId && !phase) notFound();
  const who = p?.client_name ?? client?.data?.client.name;
  const currency = phase?.currency ?? p?.currency ?? client?.data?.client.currency;

  return (
    <AdminPage
      title={title}
      narrow
      description={who ? `For ${who}${p ? `, project ${p.name}` : ""}${phase ? `, ${phase.name}` : ""}.` : "Choose who it is for. To link it to a project and phase, start from the phase on the project page."}
      actions={
        <Link href={p ? `/admin/projects/${p.id}` : clientId ? `/admin/money/client/${clientId}` : "/admin/money"} className={adminBtn.outline}>
          Back
        </Link>
      }
    >
      {clients?.data?.length === 0 ? (
        <Card>
          <p className="text-sm text-ink">Add a lead first. A document always belongs to a client.</p>
        </Card>
      ) : (
        <Card>
          <ActionForm action={addDocument.bind(null, { clientId, projectId, phaseId })} submitLabel={`Create draft ${kind}`} className="grid gap-4 sm:grid-cols-2">
            <input type="hidden" name="kind" value={kind} />
            {clients?.data && <Field name="client_id" label="Client" required wide options={[{ value: "", label: "Choose" }, ...clients.data.map((c) => ({ value: c.id, label: c.name }))]} />}
            <Field name="title" label="Title" required maxLength={200} wide defaultValue={p ? `${kindName[kind]}: ${p.name}${phase && phase.number > 1 ? ` (${phase.name})` : ""}`.slice(0, 200) : ""} />
            <Field name="currency" label="Currency" required defaultValue={currency} options={currencyOptions(lists.data.currencies)} />
          </ActionForm>
        </Card>
      )}
    </AdminPage>
  );
}
