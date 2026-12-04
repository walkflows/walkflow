import Link from "next/link";
import { moveLead, renameStage, shiftStage } from "@/app/admin/(dashboard)/crm-actions";
import { AdminPage } from "@/components/admin/AdminPage";
import { ActionButton, ActionForm, Field } from "@/components/admin/crm/ActionForm";
import { Card, Problem } from "@/components/admin/crm/parts";
import { StageSelect } from "@/components/admin/crm/StageSelect";
import { adminBtn } from "@/components/admin/styles";
import { requireAdmin } from "@/lib/admin/auth";
import { getLists, listLeads } from "@/lib/crm/data";
import { day, money } from "@/lib/crm/format";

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
      description="Choose a new stage on a card to move it."
      actions={
        <Link href="/admin/leads/new" className={adminBtn.primary}>
          Add lead
        </Link>
      }
    >
      {/* Side by side on wide screens (scrolls inside its own box), stacked on phones. */}
      <div className="relative flex flex-col gap-4 md:flex-row md:overflow-x-auto md:pb-3" role="list" aria-label="Pipeline stages">
        {stages.map((stage) => {
          const cards = leads.filter((l) => l.stage_key === stage.key);
          return (
            <section key={stage.key} role="listitem" aria-label={stage.name} className="min-w-0 rounded-2xl border border-border bg-white/60 p-3 md:w-72 md:flex-none">
              <h2 className="flex items-center justify-between gap-2 px-1 text-sm font-bold text-ink">
                <span className="break-words">{stage.name}</span>
                <span className="rounded-full bg-navy-deep px-2 text-xs leading-5 text-white">{cards.length}</span>
              </h2>
              <ul className="mt-3 space-y-3">
                {cards.map((l) => (
                  <li key={l.id} className="rounded-xl border border-border bg-white p-3">
                    <Link href={`/admin/leads/${l.id}`} className="break-words text-sm font-semibold text-ink underline-offset-2 hover:underline">
                      {l.client_name}
                    </Link>
                    <p className="mt-0.5 break-words text-xs text-muted">{[sources.find((s) => s.key === l.source_key)?.name, money(l.value_amount, l.currency)].filter(Boolean).join(" · ")}</p>
                    {(l.next_action || l.follow_up_at) && <p className="mt-1 break-words text-xs text-ink">Next: {[l.next_action, day(l.follow_up_at)].filter(Boolean).join(" · ")}</p>}
                    <StageSelect action={moveLead.bind(null, l.id)} stages={stages} current={l.stage_key} name={l.client_name} />
                  </li>
                ))}
                {cards.length === 0 && <li className="px-1 py-3 text-xs text-muted">No leads here.</li>}
              </ul>
            </section>
          );
        })}
      </div>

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
