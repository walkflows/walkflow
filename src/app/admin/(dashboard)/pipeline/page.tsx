import Link from "next/link";
import { renameStage, shiftStage } from "@/app/admin/(dashboard)/crm-actions";
import { AdminPage } from "@/components/admin/AdminPage";
import { ActionButton, ActionForm, Field } from "@/components/admin/crm/ActionForm";
import { Board } from "@/components/admin/crm/Board";
import { Card, Problem } from "@/components/admin/crm/parts";
import { adminBtn } from "@/components/admin/styles";
import { requireAdmin } from "@/lib/admin/auth";
import { getLists, listLeads } from "@/lib/crm/data";

export const dynamic = "force-dynamic";

const arrow = "grid h-10 w-10 place-items-center rounded-lg border border-border bg-white text-ink hover:bg-surface disabled:opacity-40";

export default async function PipelinePage() {
  const admin = await requireAdmin();
  const [lists, result] = await Promise.all([getLists(admin), listLeads(admin, { show: "active", source: "", stage: "", search: "" })]);
  if (!lists.data || !result.data) {
    return (
      <AdminPage title="Pipeline">
        <Problem problem={lists.problem ?? result.problem ?? "load"} />
      </AdminPage>
    );
  }
  const { stages, sources } = lists.data;
  const { leads } = result.data;

  return (
    <AdminPage
      title="Pipeline"
      description="Each column is a stage. Drag a lead to where you are with them, or press the button on its card."
      actions={
        <Link href="/admin/leads/new" className={adminBtn.primary}>
          Add lead
        </Link>
      }
    >
      <Board stages={stages} sources={sources} leads={leads} />

      <details className="mt-6">
        <summary className="cursor-pointer text-sm font-semibold text-ink">Rename or reorder stages</summary>
        <Card className="mt-3 max-w-2xl">
          <ul className="divide-y divide-border">
            {stages.map((s, i) => (
              <li key={s.key} className="flex flex-wrap items-end gap-3 py-3 first:pt-0 last:pb-0">
                <ActionForm key={s.name} action={renameStage.bind(null, s.key)} submitLabel="Save name" tone="outline" className="grid min-w-0 flex-1 basis-56 gap-2">
                  <Field name="name" label={`Stage ${i + 1}${s.outcome === "open" ? "" : ` (counts as ${s.outcome})`}`} defaultValue={s.name} maxLength={40} />
                </ActionForm>
                <span className="flex gap-2">
                  <ActionButton action={shiftStage.bind(null, s.key, -1)} label="↑" ariaLabel={`Move ${s.name} earlier`} className={arrow} disabled={i === 0} />
                  <ActionButton action={shiftStage.bind(null, s.key, 1)} label="↓" ariaLabel={`Move ${s.name} later`} className={arrow} disabled={i === stages.length - 1} />
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </details>
    </AdminPage>
  );
}
