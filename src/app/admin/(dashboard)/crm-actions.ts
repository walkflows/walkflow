"use server";

import { revalidatePath } from "next/cache";
import { getAdmin, type AdminContext } from "@/lib/admin/auth";
import { isUuid } from "@/lib/blog/validate";
import {
  checkActivity,
  checkClient,
  checkContact,
  checkFileLink,
  checkLeadUpdate,
  checkNewLead,
  checkNewProject,
  checkNote,
  checkProject,
  checkStageName,
  checkStep,
  checkTask,
  type Checked,
  type Values,
} from "@/lib/crm/validate";

export type CrmResult = { ok: true; href?: string } | { ok: false; error: string; fieldErrors?: Values };

const NOT_ALLOWED = "Your session has ended. Please sign in again.";
const NOT_FOUND = "That record could not be found. Please refresh the page.";
const DB_ERROR = "The change could not be saved. Please try again.";
const CHECK = "Please check the highlighted fields.";
const KEPT = "This cannot be deleted because it has money or referral records. Archive it instead.";

const fields = (form: FormData): Record<string, unknown> => Object.fromEntries(form.entries());

/**
 * Every action goes through here: admin check first, then one database function (which checks the owner again).
 * A function that returns false or null changed nothing, so that is reported, never shown as success.
 */
async function save(ids: (string | null)[], checked: Checked, work: (admin: AdminContext, clean: Values) => PromiseLike<{ data: unknown; error: unknown }>, href?: (data: unknown) => string): Promise<CrmResult> {
  const admin = await getAdmin();
  if (!admin) return { ok: false, error: NOT_ALLOWED };
  if (ids.some((id) => id !== null && !isUuid(id))) return { ok: false, error: NOT_FOUND };
  if (!checked.ok) return { ok: false, error: CHECK, fieldErrors: checked.fieldErrors };
  const { data, error } = await work(admin, checked.clean);
  if (error) return { ok: false, error: (error as { code?: string }).code === "23001" ? KEPT : DB_ERROR };
  if (data === false || data === null) return { ok: false, error: NOT_FOUND };
  revalidatePath("/admin", "layout");
  return { ok: true, href: href?.(data) };
}

const nothing: Checked = { ok: true, clean: {} };

export async function addLead(clientId: string | null, form: FormData): Promise<CrmResult> {
  return save(
    [clientId],
    checkNewLead(fields(form), clientId !== null),
    ({ db }, clean) => db.rpc("crm_lead_add", { p: { ...clean, client_id: clientId ?? "" } }),
    (data) => `/admin/leads/${(data as { id: string }).id}`,
  );
}

export async function updateLead(id: string, form: FormData): Promise<CrmResult> {
  return save([id], checkLeadUpdate(fields(form)), ({ db }, clean) => db.rpc("crm_lead_update", { p_id: id, p: clean }));
}

export async function moveLead(id: string, form: FormData): Promise<CrmResult> {
  const stage = String(form.get("stage_key") ?? "");
  return save([id], nothing, ({ db }) => db.rpc("crm_lead_move", { p_id: id, p_stage: stage }));
}

export async function flagLead(id: string, flag: "archived" | "needs_review", on: boolean): Promise<CrmResult> {
  return save([id], nothing, ({ db }) => db.rpc("crm_lead_flag", { p_id: id, p_flag: flag, p_on: on }));
}

/** Permanent. The database keeps the client profile if anything else is attached to it. */
export async function deleteLead(id: string): Promise<CrmResult> {
  return save([id], nothing, ({ db }) => db.rpc("crm_lead_delete", { p_id: id }), () => "/admin/leads");
}

export async function deleteProject(id: string): Promise<CrmResult> {
  return save([id], nothing, ({ db }) => db.rpc("crm_project_delete", { p_id: id }), () => "/admin/projects");
}

export async function deleteClient(id: string): Promise<CrmResult> {
  return save([id], nothing, ({ db }) => db.rpc("crm_client_delete", { p_id: id }), () => "/admin/clients");
}

export async function renameStage(key: string, form: FormData): Promise<CrmResult> {
  return save([], checkStageName(fields(form)), ({ db }, clean) => db.rpc("crm_stage_rename", { p_key: key, p_name: clean.name }));
}

export async function shiftStage(key: string, by: -1 | 1): Promise<CrmResult> {
  return save([], nothing, ({ db }) => db.rpc("crm_stage_shift", { p_key: key, p_by: by }));
}

export async function updateClient(id: string, form: FormData): Promise<CrmResult> {
  return save([id], checkClient(fields(form)), ({ db }, clean) => db.rpc("crm_client_update", { p_id: id, p: clean }));
}

export async function archiveClient(id: string, on: boolean): Promise<CrmResult> {
  return save([id], nothing, ({ db }) => db.rpc("crm_client_archive", { p_id: id, p_on: on }));
}

export async function saveContact(clientId: string, contactId: string | null, form: FormData): Promise<CrmResult> {
  return save([clientId, contactId], checkContact(fields(form)), ({ db }, clean) =>
    db.rpc("crm_contact_save", { p_client: clientId, p_contact: contactId, p: { ...clean, is_primary: clean.is_primary === "true" } }),
  );
}

export async function addNote(clientId: string, leadId: string | null, form: FormData): Promise<CrmResult> {
  return save([clientId, leadId], checkNote(fields(form)), ({ db }, clean) => db.rpc("crm_note_add", { p_client: clientId, p_lead: leadId, p_body: clean.body }));
}

export async function addActivity(clientId: string, leadId: string | null, form: FormData): Promise<CrmResult> {
  return save([clientId, leadId], checkActivity(fields(form)), ({ db }, clean) =>
    db.rpc("crm_activity_add", { p_client: clientId, p_lead: leadId, p_kind: clean.kind, p_summary: clean.summary, p_on: clean.on || null }),
  );
}

export async function addFileLink(clientId: string, form: FormData): Promise<CrmResult> {
  return save([clientId], checkFileLink(fields(form)), ({ db }, clean) => db.rpc("crm_file_add", { p_client: clientId, p_label: clean.label, p_url: clean.url }));
}

export async function removeFileLink(clientId: string, fileId: string): Promise<CrmResult> {
  return save([clientId, fileId], nothing, ({ db }) => db.rpc("crm_file_remove", { p_client: clientId, p_id: fileId }));
}

export async function addProject(from: { clientId: string | null; leadId: string | null }, form: FormData): Promise<CrmResult> {
  return save(
    [from.clientId, from.leadId],
    checkNewProject(fields(form)),
    ({ db }, clean) => db.rpc("crm_project_add", { p: { ...clean, client_id: from.clientId ?? "", lead_id: from.leadId ?? "" } }),
    (data) => `/admin/projects/${(data as { id: string }).id}`,
  );
}

export async function updateProject(id: string, form: FormData): Promise<CrmResult> {
  return save([id], checkProject(fields(form)), ({ db }, clean) => db.rpc("crm_project_update", { p_id: id, p: clean }));
}

export async function archiveProject(id: string, on: boolean): Promise<CrmResult> {
  return save([id], nothing, ({ db }) => db.rpc("crm_project_archive", { p_id: id, p_on: on }));
}

export async function saveStep(projectId: string, stepId: string, meeting: boolean, form: FormData): Promise<CrmResult> {
  return save([projectId, stepId], checkStep(fields(form), meeting), ({ db }, clean) => db.rpc("crm_step_save", { p_project: projectId, p_step: stepId, p: { ...clean, done: clean.done === "true" } }));
}

export async function addTask(projectId: string, form: FormData): Promise<CrmResult> {
  return save([projectId], checkTask(fields(form)), ({ db }, clean) => db.rpc("crm_task_add", { p_project: projectId, p_title: clean.title, p_due: clean.due_on || null }));
}

export async function setTaskDone(projectId: string, taskId: string, on: boolean): Promise<CrmResult> {
  return save([projectId, taskId], nothing, ({ db }) => db.rpc("crm_task_done", { p_project: projectId, p_task: taskId, p_on: on }));
}

export async function removeTask(projectId: string, taskId: string): Promise<CrmResult> {
  return save([projectId, taskId], nothing, ({ db }) => db.rpc("crm_task_remove", { p_project: projectId, p_task: taskId }));
}

export async function addProjectNote(projectId: string, form: FormData): Promise<CrmResult> {
  return save([projectId], checkNote(fields(form)), ({ db }, clean) => db.rpc("crm_project_note_add", { p_project: projectId, p_body: clean.body }));
}

export async function addProjectFile(projectId: string, form: FormData): Promise<CrmResult> {
  return save([projectId], checkFileLink(fields(form)), ({ db }, clean) => db.rpc("crm_project_file_add", { p_project: projectId, p_label: clean.label, p_url: clean.url }));
}

export async function completeMeeting(id: string, on: boolean): Promise<CrmResult> {
  return save([id], nothing, ({ db }) => db.rpc("crm_meeting_complete", { p_id: id, p_on: on }));
}

/** `days` null means done; a number hides the item until that many days from today. */
export async function setReminder(key: string, days: number | null): Promise<CrmResult> {
  return save([], nothing, ({ db }) => db.rpc("crm_reminder_set", { p_key: key, p_days: days }));
}

export async function setTelegram(on: boolean): Promise<CrmResult> {
  return save([], nothing, ({ db }) => db.rpc("crm_telegram_set", { p_on: on }));
}
