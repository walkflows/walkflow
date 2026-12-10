import Link from "next/link";
import { notFound } from "next/navigation";
import { mergeProject } from "@/app/admin/(dashboard)/crm-actions";
import { AdminPage } from "@/components/admin/AdminPage";
import { ActionForm, Checkbox, Field } from "@/components/admin/crm/ActionForm";
import { Card, Problem } from "@/components/admin/crm/parts";
import { adminBtn } from "@/components/admin/styles";
import { requireAdmin } from "@/lib/admin/auth";
import { isUuid } from "@/lib/blog/validate";
import { getMergePreview, param } from "@/lib/crm/data";
import { money } from "@/lib/crm/format";

export const dynamic = "force-dynamic";

const countLabels: [
  keyof Omit<import("@/lib/crm/types").MergePreview["counts"], "paid">,
  string,
][] = [
  ["documents", "proposals, contracts and invoices"],
  ["payments", "payments"],
  ["costs", "costs"],
  ["ticked_steps", "ticked steps"],
  ["tasks", "tasks"],
  ["files", "file links"],
  ["notes", "notes"],
  ["timeline", "timeline lines"],
  ["meetings", "meetings"],
  ["reminders", "reminders"],
];

/** Step 11C: preview of merging another project into this one. Nothing changes until the button is pressed. */
export default async function MergeProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const admin = await requireAdmin();
  const { id } = await params;
  const other = param((await searchParams).from);
  if (!isUuid(id)) notFound();
  const back = (
    <Link href={`/admin/projects/${id}`} className={adminBtn.outline}>
      Back to the project
    </Link>
  );
  if (!isUuid(other)) {
    return (
      <AdminPage title="Merge projects" narrow actions={back}>
        <Card>
          <p className="text-sm text-ink">
            Choose the project to merge on the project page first.
          </p>
        </Card>
      </AdminPage>
    );
  }
  const result = await getMergePreview(admin, id, other);
  if (result.problem) {
    return (
      <AdminPage title="Merge projects" narrow actions={back}>
        <Problem problem={result.problem} />
      </AdminPage>
    );
  }
  if (!result.data) notFound();
  const { problem, keep, phases, counts } = result.data;
  const source = result.data.other;
  const moving = countLabels.filter(([key]) => counts[key] > 0);

  return (
    <AdminPage
      title="Merge projects"
      narrow
      description={
        source
          ? `Move “${source.name}” into “${keep.name}” as new phases.`
          : undefined
      }
      actions={back}
    >
      {problem || !source ? (
        <Card>
          <p className="text-sm font-medium text-red-700">
            ⚠ {problem ?? "That project could not be found."}
          </p>
        </Card>
      ) : (
        <div className="grid gap-5">
          <Card title="What will happen">
            <ul className="list-disc space-y-1.5 pl-5 text-sm text-ink">
              {phases.map((f) => (
                <li key={f.becomes}>
                  {phases.length === 1 ? `“${source.name}”` : `“${f.name}”`}{" "}
                  becomes <strong>{f.becomes}</strong> of “{keep.name}”
                  {f.price_amount !== null
                    ? ` (${money(f.price_amount, f.currency)})`
                    : ""}
                  .
                </li>
              ))}
              {moving.length > 0 ? (
                <li>
                  Moves with it:{" "}
                  {moving
                    .map(([key, label]) => `${counts[key]} ${label}`)
                    .join(", ")}
                  {Number(counts.paid) > 0 && source.currency
                    ? `, including ${money(counts.paid, source.currency)} already paid`
                    : ""}
                  .
                </li>
              ) : (
                <li>
                  It has no records to move apart from its phase
                  {phases.length === 1 ? "" : "s"}.
                </li>
              )}
              <li>
                Invoice numbers, amounts, dates and ticks stay exactly as they
                are.
              </li>
              <li>
                Once-per-job ticks are copied to this project where it has none
                yet; notes are joined.
              </li>
              <li>
                “{source.name}” is <strong>not deleted</strong>: it is archived
                and marked “merged into {keep.name}”. A full copy of both
                projects is saved before anything moves.
              </li>
            </ul>
          </Card>
          <Card title="Merge">
            <ActionForm
              action={mergeProject.bind(null, keep.id, source.id)}
              submitLabel={`Merge into “${keep.name}”`.slice(0, 80)}
              className="grid gap-4"
            >
              {phases.length === 1 && (
                <Field
                  name="name"
                  label="Name for the new phase (optional)"
                  maxLength={200}
                  defaultValue={source.name}
                  help={`Leave as is, or name it for example “${phases[0].becomes}: extra pages”.`}
                />
              )}
              <Checkbox
                name="confirm"
                label="I have checked the list above and want to merge these two projects."
              />
            </ActionForm>
          </Card>
        </div>
      )}
    </AdminPage>
  );
}
