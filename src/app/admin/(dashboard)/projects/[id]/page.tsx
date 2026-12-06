import Link from "next/link";
import { notFound } from "next/navigation";
import { addProjectFile, addProjectNote, addTask, archiveProject, deleteProject, removeFileLink, removeTask, saveStep, setReview, setTaskDone, updateProject } from "@/app/admin/(dashboard)/crm-actions";
import { AdminPage } from "@/components/admin/AdminPage";
import { ActionButton, ActionForm, Checkbox, Field } from "@/components/admin/crm/ActionForm";
import { Badge, Card, MeetingList, Notes, Problem, Timeline } from "@/components/admin/crm/parts";
import { adminBtn } from "@/components/admin/styles";
import { requireAdmin } from "@/lib/admin/auth";
import { isUuid } from "@/lib/blog/validate";
import { getLists, getProject } from "@/lib/crm/data";
import { dateValue, day, plainDay, today } from "@/lib/crm/format";
import type { Step } from "@/lib/crm/types";
import { cx } from "@/lib/utils";

export const dynamic = "force-dynamic";

/** Draft wording for the review request. You send it yourself (email or WhatsApp); the CRM sends nothing. */
const reviewMessage = (projectName: string) =>
  `Hi [first name],

Thank you for working with WALKFLOW on ${projectName}. If you are happy with the result, would you share a short review of your experience? It only takes a couple of minutes: [link to where you would like the review posted].

If anything is not right, tell me first and I will fix it.

Thank you,
Joshua`;

const reviewState = (p: { review_asked_on: string | null; review_result: string | null; review_on: string | null }, now: string) => {
  if (p.review_result === "received") return `Review received${p.review_on ? ` on ${plainDay(p.review_on)}` : ""}.`;
  if (p.review_result === "declined") return `No review given${p.review_on ? ` (recorded ${plainDay(p.review_on)})` : ""}.`;
  if (p.review_asked_on) return p.review_asked_on < now ? `Asked on ${plainDay(p.review_asked_on)}. No answer recorded yet; you get one reminder 7 days after asking.` : `Asked on ${plainDay(p.review_asked_on)}.`;
  return "Not asked yet. Tick “Ask for a review” on the checklist once you have sent your request.";
};

const statusName = { active: "Active", on_hold: "On hold", completed: "Completed", cancelled: "Cancelled" };

function StepRow({ projectId, step, next, now }: { projectId: string; step: Step; next: boolean; now: string }) {
  const done = step.done_at !== null;
  const late = !done && step.due_on !== null && step.due_on < now;
  const facts = [done ? `done ${day(step.done_at)}` : null, step.meeting_mode ? (step.meeting_mode === "chat" ? "chat update" : "call") : null, !done && step.due_on ? `${late ? "overdue" : "due"} ${plainDay(step.due_on)}` : null];
  return (
    <li>
      <details className={cx("rounded-xl border bg-white", next ? "border-orange" : "border-border")}>
        <summary className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2.5">
          <span aria-hidden="true" className={cx("grid h-6 w-6 flex-none place-items-center rounded-full text-xs font-bold", done ? "bg-green-700 text-white" : "border border-border text-muted")}>
            {done ? "✓" : step.position}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block break-words text-sm font-semibold text-ink">
              {step.title}
              <span className="sr-only">{done ? " (done)" : " (not done)"}</span>
            </span>
            <span className={cx("block break-words text-xs", late ? "font-semibold text-red-700" : "text-muted")}>{[next ? "next step" : null, ...facts].filter(Boolean).join(" · ")}</span>
            {step.note && <span className="block whitespace-pre-line break-words text-xs text-ink">{step.note}</span>}
          </span>
        </summary>
        <ActionForm key={JSON.stringify(step)} action={saveStep.bind(null, projectId, step.id, step.meeting_mode !== null)} submitLabel="Save step" tone="dark" className="grid gap-3 border-t border-border p-3 sm:grid-cols-2">
          <Checkbox name="done" label="Done" defaultChecked={done} />
          <Field name="done_on" label="Done on" type="date" defaultValue={dateValue(step.done_at)} help="Leave empty for today." />
          <Field name="due_on" label="Due date (optional)" type="date" defaultValue={step.due_on} />
          {step.meeting_mode && <Field name="meeting_mode" label="Call or chat" defaultValue={step.meeting_mode} options={[{ value: "call", label: "Call" }, { value: "chat", label: "Chat update (needs a note)" }]} />}
          <Field name="note" label="Note (optional)" rows={2} maxLength={2000} defaultValue={step.note} wide />
        </ActionForm>
      </details>
    </li>
  );
}

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [lists, result] = await Promise.all([getLists(admin), getProject(admin, id)]);
  const problem = result.problem ?? lists.problem;
  if (problem || !lists.data) {
    return (
      <AdminPage title="Project">
        <Problem problem={problem ?? "load"} />
      </AdminPage>
    );
  }
  if (!result.data) notFound();
  const { project, client, steps, tasks, files, meetings, notes, activities } = result.data;
  const now = today();
  const nextStep = steps.find((s) => !s.done_at)?.id;

  return (
    <AdminPage
      title={project.name}
      description={[client.name, `${steps.filter((s) => s.done_at).length} of ${steps.length} steps done`, project.care_ends_on ? `care period ends ${plainDay(project.care_ends_on)}` : null].filter(Boolean).join(" · ")}
      actions={
        <>
          <Badge tone={project.status === "completed" ? "won" : project.status === "cancelled" ? "lost" : "open"}>{statusName[project.status]}</Badge>
          <Link href="/admin/projects" className={adminBtn.outline}>
            All projects
          </Link>
          <Link href={`/admin/money/project/${project.id}`} className={adminBtn.primary}>
            Money
          </Link>
          <Link href={`/admin/clients/${client.id}`} className={adminBtn.dark}>
            Client profile
          </Link>
        </>
      }
    >
      {project.archived_at && <p className="mb-5 rounded-xl border border-border bg-white px-4 py-3 text-sm font-medium text-ink">This project is archived and hidden from the lists.</p>}
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <div className="grid min-w-0 gap-5">
          <Card title="Journey checklist">
            <p className="mb-3 text-sm text-muted">Open a step to tick it off or add a note.</p>
            <ol className="space-y-2">
              {steps.map((s) => (
                <StepRow key={s.id} projectId={project.id} step={s} next={s.id === nextStep} now={now} />
              ))}
            </ol>
          </Card>

          <Card title="Review">
            <p className="mb-3 text-sm text-ink">{reviewState(project, now)}</p>
            <ActionForm key={JSON.stringify([project.review_result, project.review_on, project.review_link])} action={setReview.bind(null, project.id)} submitLabel="Save review result" tone="dark" className="grid gap-3 sm:grid-cols-2">
              <Field name="result" label="What happened" defaultValue={project.review_result} options={[{ value: "", label: "Waiting for an answer" }, { value: "received", label: "Review received" }, { value: "declined", label: "Declined or not given" }]} />
              <Field name="on" label="Date (empty means today)" type="date" defaultValue={project.review_on} />
              <Field name="link" label="Link to the review (optional)" type="url" maxLength={1000} defaultValue={project.review_link} help="Only with a received review. Links only." wide />
            </ActionForm>
            {project.review_link && (
              <p className="mt-3 text-sm">
                <a href={project.review_link} target="_blank" rel="noopener noreferrer" className="break-words font-semibold text-ink underline underline-offset-2">
                  Open the review
                </a>
              </p>
            )}
            <details className="mt-4 rounded-xl border border-border bg-white">
              <summary className="min-h-12 cursor-pointer px-3 py-3 text-sm font-semibold text-ink">Draft wording to send (edit it first)</summary>
              <div className="border-t border-border p-3">
                <label htmlFor="review-draft" className="sr-only">
                  Draft review request
                </label>
                <textarea id="review-draft" readOnly rows={9} defaultValue={reviewMessage(project.name)} className="w-full rounded-xl border border-border bg-surface p-3 text-sm text-ink" />
                <p className="mt-2 text-xs text-muted">Select the text and copy it. Fill in the square brackets before sending. Nothing is sent from here.</p>
              </div>
            </details>
          </Card>
        </div>

        <div className="grid min-w-0 gap-5">
          <Card title="Tasks and deadlines">
            {tasks.length > 0 && (
              <ul className="mb-4 divide-y divide-border">
                {tasks.map((t) => {
                  const due = dateValue(t.due_at);
                  const late = !t.done_at && due !== "" && due < now;
                  return (
                    <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0">
                      <div className="min-w-0">
                        <p className={cx("break-words text-sm font-semibold text-ink", t.done_at && "line-through opacity-60")}>{t.title}</p>
                        <p className={cx("text-xs", late ? "font-semibold text-red-700" : "text-muted")}>{t.done_at ? `Done ${day(t.done_at)}` : t.due_at ? `${late ? "Overdue" : "Due"} ${day(t.due_at)}` : "No deadline"}</p>
                      </div>
                      <span className="flex flex-wrap gap-2">
                        <ActionButton action={setTaskDone.bind(null, project.id, t.id, !t.done_at)} label={t.done_at ? "Reopen" : "Done"} ariaLabel={`${t.done_at ? "Reopen" : "Finish"} task ${t.title}`} />
                        <ActionButton action={removeTask.bind(null, project.id, t.id)} label="Remove" ariaLabel={`Remove task ${t.title}`} confirm="Remove this task?" />
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
            <ActionForm action={addTask.bind(null, project.id)} submitLabel="Add task" tone="dark" resetOnSuccess className="grid gap-3 sm:grid-cols-2">
              <Field name="title" label="New task" required maxLength={300} />
              <Field name="due_on" label="Deadline (optional)" type="date" />
            </ActionForm>
          </Card>

          <Card title="Details">
            <ActionForm key={JSON.stringify(project)} action={updateProject.bind(null, project.id)} submitLabel="Save details" tone="dark" className="grid gap-3 sm:grid-cols-2">
              <Field name="name" label="Project name" required maxLength={200} defaultValue={project.name} />
              <Field name="status" label="Status" defaultValue={project.status} options={Object.entries(statusName).map(([value, label]) => ({ value, label }))} />
              <Field name="service" label="Service" defaultValue={project.service} maxLength={80} />
              <Field name="price_amount" label="Price" inputMode="decimal" defaultValue={project.price_amount} maxLength={13} />
              <Field name="currency" label="Currency" defaultValue={project.currency} options={[{ value: "", label: "Not set" }, ...lists.data.currencies.map((c) => ({ value: c, label: c }))]} />
              <Field name="starts_on" label="Start date" type="date" defaultValue={project.starts_on} />
              <Field name="due_on" label="Deadline" type="date" defaultValue={project.due_on} />
              <Field name="handover_on" label="Handover date" type="date" defaultValue={project.handover_on} />
              <Field name="care_period" label="Care period" defaultValue={project.care_period} help="Counted from the handover date." options={[{ value: "", label: "Not set" }, { value: "1_week", label: "1 week" }, { value: "2_weeks", label: "2 weeks" }, { value: "1_month", label: "1 month" }]} />
            </ActionForm>
            <div className="mt-5 flex flex-wrap gap-3 border-t border-border pt-4">
              <ActionButton action={archiveProject.bind(null, project.id, !project.archived_at)} label={project.archived_at ? "Restore project" : "Archive project"} confirm={project.archived_at ? undefined : "Hide this project? You can restore it."} />
              <ActionButton
                action={deleteProject.bind(null, project.id)}
                label="Delete project"
                confirm="Delete this project for good, with its checklist, tasks, notes, history and saved links? The client and lead stay. This cannot be undone."
                className={adminBtn.danger}
              />
            </div>
          </Card>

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
            <ActionForm action={addProjectFile.bind(null, project.id)} submitLabel="Add link" tone="dark" resetOnSuccess className="grid gap-3 sm:grid-cols-2">
              <Field name="label" label="Name" maxLength={200} required />
              <Field name="url" label="Google Drive link" type="url" maxLength={1000} required help="Links only. Never save passwords here." />
            </ActionForm>
          </Card>

          <Card title="Meetings">
            <MeetingList meetings={meetings} empty="No meetings linked to this project." />
          </Card>
          <Notes clientId={client.id} leadId={null} notes={notes} action={addProjectNote.bind(null, project.id)} />
          <Timeline clientId={client.id} leadId={null} activities={activities} readOnly />
        </div>
      </div>
    </AdminPage>
  );
}
