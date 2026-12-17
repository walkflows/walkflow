import Link from "next/link";
import { AdminPage } from "@/components/admin/AdminPage";
import { SelectList } from "@/components/admin/crm/remove";
import { Empty, Problem, Tabs } from "@/components/admin/crm/parts";
import { adminBtn, adminCard } from "@/components/admin/styles";
import { requireAdmin } from "@/lib/admin/auth";
import { listProjects, param } from "@/lib/crm/data";
import { plainDay, today } from "@/lib/crm/format";
import { cx } from "@/lib/utils";

export const dynamic = "force-dynamic";

const views = [
  { id: "active", label: "In progress" },
  { id: "completed", label: "Completed" },
  { id: "cancelled", label: "Cancelled" },
  { id: "archived", label: "Archived" },
] as const;

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin();
  const wanted = param((await searchParams).show);
  const show = views.find((v) => v.id === wanted)?.id ?? "active";
  const result = await listProjects(admin, show);
  const now = today();

  return (
    <AdminPage
      title="Projects"
      description="Each project's next step and next deadline. Start one from a lead or a client."
    >
      {!result.data ? (
        <Problem problem={result.problem} />
      ) : (
        <>
          <Tabs label="Project views" tabs={views.map((v) => ({ href: v.id === "active" ? "/admin/projects" : `/admin/projects?show=${v.id}`, label: v.label, current: show === v.id }))} />
          {result.data.length === 0 ? (
            <Empty title={show === "active" ? "No projects in progress" : "Nothing here"} text="Open a lead and choose Create project when a client accepts." />
          ) : (
            <SelectList
              kind="project"
              className="grid gap-3 md:grid-cols-2"
              items={result.data.map((p) => {
                const late = show === "active" && p.next_on !== null && p.next_on < now;
                return {
                  id: p.id,
                  name: p.name,
                  content: (
                    <Link href={`/admin/projects/${p.id}`} className={cx(adminCard, "block h-full p-4 transition-colors hover:border-orange")}>
                      <p className="break-words font-semibold text-ink">{p.name}</p>
                      <p className="break-words text-sm text-muted">{[p.client_name, p.status === "on_hold" ? "on hold" : null].filter(Boolean).join(" · ")}</p>
                      <span aria-hidden="true" className="mt-3 block h-1.5 overflow-hidden rounded-full bg-surface">
                        <span className="block h-full rounded-full bg-orange" style={{ width: `${p.steps_total ? (100 * p.steps_done) / p.steps_total : 0}%` }} />
                      </span>
                      <p className="mt-3 break-words text-sm text-ink">Next step: {p.next_step ?? "all steps done"}</p>
                      {p.next_on && <p className={cx("text-sm", late ? "font-semibold text-red-700" : "text-ink")}>{late ? "Overdue: " : "Next deadline: "}{plainDay(p.next_on)}</p>}
                      <p className="mt-1 text-xs text-muted">{[`${p.steps_done} of ${p.steps_total} steps`, `${p.open_tasks} open ${p.open_tasks === 1 ? "task" : "tasks"}`, p.care_ends_on ? `care ends ${plainDay(p.care_ends_on)}` : null].filter(Boolean).join(" · ")}</p>
                    </Link>
                  ),
                };
              })}
            />
          )}
        </>
      )}
    </AdminPage>
  );
}
