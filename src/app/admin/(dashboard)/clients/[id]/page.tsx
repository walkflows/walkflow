import Link from "next/link";
import { notFound } from "next/navigation";
import { addFileLink, archiveClient, convertClient, deleteClient, removeFileLink, saveClientPays, saveContact, updateClient } from "@/app/admin/(dashboard)/crm-actions";
import { AdminPage } from "@/components/admin/AdminPage";
import { ActionButton, ActionForm, Checkbox, Field } from "@/components/admin/crm/ActionForm";
import { AddCarePlan, CarePlanList } from "@/components/admin/crm/care";
import { AddMeeting } from "@/components/admin/crm/meetings";
import { PortalAccess } from "@/components/admin/crm/portal";
import { Badge, Card, MeetingList, Notes, Problem, Timeline } from "@/components/admin/crm/parts";
import { adminBtn } from "@/components/admin/styles";
import { requireAdmin } from "@/lib/admin/auth";
import { isUuid } from "@/lib/blog/validate";
import { getCare, getClient, getClientPays, getClientWork, getLists, getPortalAccess } from "@/lib/crm/data";
import { day, money, plainDay } from "@/lib/crm/format";
import type { Contact } from "@/lib/crm/types";

export const dynamic = "force-dynamic";

function ContactFields({ contact }: { contact?: Contact }) {
  return (
    <>
      <Field name="name" label="Name" defaultValue={contact?.name} required maxLength={300} />
      <Field name="job_role" label="Role (optional)" defaultValue={contact?.job_role} maxLength={300} />
      <Field name="email" label="Email (optional)" type="email" defaultValue={contact?.email} maxLength={254} />
      <Field name="whatsapp" label="WhatsApp number (optional)" type="tel" defaultValue={contact?.whatsapp} maxLength={40} />
      <Field name="preferred_method" label="Preferred contact method" defaultValue={contact?.preferred_method ?? "email"} options={[{ value: "email", label: "Email" }, { value: "whatsapp", label: "WhatsApp" }]} />
      <Checkbox name="is_primary" label="Main contact" defaultChecked={contact?.is_primary} />
    </>
  );
}

export default async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  // Projects and meetings are read separately, so the profile still opens before the step 4 database file is run.
  // Care plans too (step G), so the profile still opens before 0028 is run.
  const [pays, lists, result, work, care, portal] = await Promise.all([getClientPays(admin, id), getLists(admin), getClient(admin, id), getClientWork(admin, id), getCare(admin, { clientId: id }), getPortalAccess(admin, id)]);
  const problem = lists.problem ?? result.problem;
  if (problem || !lists.data) {
    return (
      <AdminPage title="Client">
        <Problem problem={problem ?? "load"} />
      </AdminPage>
    );
  }
  if (!result.data) notFound();
  const { client, contacts, leads, files, notes, activities } = result.data;
  const { stages, sources, currencies } = lists.data;

  return (
    <AdminPage
      title={client.name}
      description={[client.status === "client" ? "Client" : client.status === "past" ? "Past client" : "Prospect", client.country].filter(Boolean).join(" · ")}
      actions={
        <>
          <Link href="/admin/clients" className={adminBtn.outline}>
            All clients
          </Link>
          <Link href={`/admin/money/client/${client.id}`} className={adminBtn.dark}>
            Money
          </Link>
          <Link href={`/admin/quick-add?client=${client.id}`} className={adminBtn.outline}>
            New project
          </Link>
          <Link href={`/admin/leads/new?client=${client.id}`} className={adminBtn.primary}>
            Add lead
          </Link>
          {client.status !== "client" && (
            <ActionButton action={convertClient.bind(null, client.id)} label={client.status === "past" ? "Mark as client again" : "Convert to client"} className={adminBtn.dark} />
          )}
        </>
      }
    >
      {client.archived_at && <p className="mb-5 rounded-xl border border-border bg-white px-4 py-3 text-sm font-medium text-ink">This client is archived and hidden from the list.</p>}

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <div className="grid min-w-0 gap-5">
          <Card title="Contacts">
            <ul className="divide-y divide-border">
              {contacts.map((c) => (
                <li key={c.id} className="py-3 first:pt-0">
                  <p className="break-words text-sm font-semibold text-ink">
                    {c.name} {c.is_primary && <span className="font-normal text-muted">· main contact</span>}
                  </p>
                  <p className="break-words text-sm text-muted">
                    {c.email && (
                      <a href={`mailto:${c.email}`} className="underline underline-offset-2">
                        {c.email}
                      </a>
                    )}
                    {[c.whatsapp, c.job_role, c.preferred_method === "whatsapp" ? "prefers WhatsApp" : null].filter(Boolean).map((t) => ` · ${t}`)}
                  </p>
                  <details className="mt-1.5">
                    <summary className="cursor-pointer py-1 text-sm font-semibold text-orange-dark">Edit {c.name}</summary>
                    <ActionForm key={JSON.stringify(c)} action={saveContact.bind(null, client.id, c.id)} submitLabel="Save contact" tone="dark" className="mt-3 grid gap-3 sm:grid-cols-2">
                      <ContactFields contact={c} />
                    </ActionForm>
                  </details>
                </li>
              ))}
            </ul>
            {contacts.length === 0 && <p className="text-sm text-muted">No contacts yet.</p>}
            <details className="mt-3 border-t border-border pt-3">
              <summary className="cursor-pointer py-1 text-sm font-semibold text-ink">Add a contact</summary>
              <ActionForm action={saveContact.bind(null, client.id, null)} submitLabel="Add contact" tone="dark" resetOnSuccess className="mt-3 grid gap-3 sm:grid-cols-2">
                <ContactFields />
              </ActionForm>
            </details>
          </Card>

          <Card title="Leads">
            {leads.length === 0 ? (
              <p className="text-sm text-muted">No leads yet.</p>
            ) : (
              <ul className="divide-y divide-border">
                {leads.map((l) => {
                  const stage = stages.find((s) => s.key === l.stage_key);
                  return (
                    <li key={l.id} className="py-3 first:pt-0 last:pb-0">
                      <Link href={`/admin/leads/${l.id}`} className="flex flex-wrap items-center justify-between gap-2">
                        <span className="min-w-0 break-words text-sm text-ink underline-offset-2 hover:underline">
                          {[l.service || "Enquiry", sources.find((s) => s.key === l.source_key)?.name, day(l.received_at), money(l.value_amount, l.currency), l.archived_at ? "archived" : null].filter(Boolean).join(" · ")}
                        </span>
                        <Badge tone={stage?.outcome}>{stage?.name ?? l.stage_key}</Badge>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          {work.data && (
            <>
              <Card
                title="Projects"
              >
                {work.data.projects.length === 0 ? (
                  <p className="text-sm text-muted">No projects yet.</p>
                ) : (
                  <ul className="divide-y divide-border">
                    {work.data.projects.map((p) => (
                      <li key={p.id} className="py-3 first:pt-0 last:pb-0">
                        <Link href={`/admin/projects/${p.id}`} className="break-words text-sm font-semibold text-ink underline-offset-2 hover:underline">
                          {p.name}
                        </Link>
                        <p className="text-sm text-muted">{[p.status.replace("_", " "), p.due_on ? `deadline ${plainDay(p.due_on)}` : null, money(p.price_amount, p.currency), p.merged_into ? "merged into another project" : p.archived_at ? "archived" : null].filter(Boolean).join(" · ")}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
              {care.data && (
                <Card title="Care plans" id="care">
                  <CarePlanList plans={care.data.plans} today={care.data.today} currencies={currencies} showProject empty="No care plans yet." />
                  <AddCarePlan to={{ clientId: client.id }} currencies={currencies} currency={client.currency} startsOn={care.data.today} />
                </Card>
              )}
              <Card title="Meetings">
                <MeetingList meetings={work.data.meetings} empty="No meetings yet." />
                <AddMeeting to={{ clientId: client.id }} />
              </Card>
            </>
          )}

          {portal.data && (
            <Card title="Client portal" id="portal">
              <PortalAccess clientId={client.id} contacts={contacts} access={portal.data} />
            </Card>
          )}

          <Card title="Files">
            {files.length > 0 && (
              <ul className="mb-4 divide-y divide-border">
                {files.map((f) => (
                  <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0">
                    <a href={f.url} target="_blank" rel="noopener noreferrer" className="min-w-0 break-words text-sm font-semibold text-ink underline underline-offset-2">
                      {f.label}
                    </a>
                    <ActionButton action={removeFileLink.bind(null, client.id, f.id)} label="Remove" ariaLabel={`Remove link ${f.label}`} confirm="Remove this link? The file stays in Drive." />
                  </li>
                ))}
              </ul>
            )}
            <ActionForm action={addFileLink.bind(null, client.id)} submitLabel="Add link" tone="dark" resetOnSuccess className="grid gap-3 sm:grid-cols-2">
              <Field name="label" label="Name" maxLength={200} required />
              <Field name="url" label="Google Drive link" type="url" maxLength={1000} required help="Links only. Never save passwords here." />
              <Checkbox name="shared" label="For client (they can see this link in their portal)" defaultChecked />
            </ActionForm>
          </Card>

          <Card title="Details">
            <ActionForm key={JSON.stringify(client)} action={updateClient.bind(null, client.id)} submitLabel="Save details" tone="dark" className="grid gap-3 sm:grid-cols-2">
              <Field name="name" label="Name" defaultValue={client.name} required maxLength={300} />
              <Field name="status" label="Status" defaultValue={client.status} options={[{ value: "prospect", label: "Prospect" }, { value: "client", label: "Client" }, { value: "past", label: "Past client" }]} />
              <Field name="country" label="Country" defaultValue={client.country} maxLength={80} />
              <Field name="time_zone" label="Time zone" defaultValue={client.time_zone} maxLength={60} help="For example Europe/London." />
              <Field name="currency" label="Currency" defaultValue={client.currency} options={[{ value: "", label: "Not set" }, ...currencies.map((c) => ({ value: c, label: c }))]} />
              <Field name="website" label="Website" type="url" defaultValue={client.website} maxLength={500} />
            </ActionForm>
            {pays.data && (
              <ActionForm key={pays.data.chosen} action={saveClientPays.bind(null, client.id)} submitLabel="Save payment method" tone="outline" className="mt-5 grid gap-3 border-t border-border pt-4">
                <Field
                  name="pays_via"
                  label="How they pay"
                  defaultValue={pays.data.chosen}
                  options={[{ value: "", label: `Automatic (now: ${pays.data.effective === "upwork" ? "Upwork" : "Direct"})` }, { value: "direct", label: "Direct" }, { value: "upwork", label: "Upwork" }]}
                  help="Upwork clients are told on their invoices to pay through Upwork."
                />
              </ActionForm>
            )}
            <div className="mt-5 flex flex-wrap gap-3 border-t border-border pt-4">
              <ActionButton action={archiveClient.bind(null, client.id, !client.archived_at)} label={client.archived_at ? "Restore client" : "Archive client"} confirm={client.archived_at ? undefined : "Hide this client? You can restore it."} />
              <ActionButton
                action={deleteClient.bind(null, client.id)}
                label="Delete client"
                confirm={`Delete ${client.name} and everything attached for good: contacts, ${leads.length} ${leads.length === 1 ? "lead" : "leads"}, ${work.data?.projects.length ?? 0} ${work.data?.projects.length === 1 ? "project" : "projects"}, calls, notes and history? This cannot be undone.`}
                className={adminBtn.danger}
              />
            </div>
          </Card>
        </div>

        <div className="grid min-w-0 gap-5">
          <Timeline clientId={client.id} leadId={null} activities={activities} />
          <Notes clientId={client.id} leadId={null} notes={notes} />
        </div>
      </div>
    </AdminPage>
  );
}
