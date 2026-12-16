"use server";

import { revalidatePath } from "next/cache";
import { getAdmin, type AdminContext } from "@/lib/admin/auth";
import { isUuid } from "@/lib/blog/validate";
import { portalOrigin } from "@/lib/blog/config";
import { ensurePortalUser } from "@/lib/supabase/portal-user";
import { emailClient, type OfferEmailKind, type Person } from "@/lib/crm/offer-email";
import {
  checkActivity,
  checkCarePlan,
  checkAutomation,
  checkClient,
  checkClientPays,
  checkPaymentSettings,
  checkCost,
  checkCredit,
  checkDocument,
  checkContact,
  checkFileLink,
  checkLeadUpdate,
  checkLine,
  checkMeeting,
  checkMerge,
  checkQuickAdd,
  checkNewDocument,
  checkNewLead,
  checkNewProject,
  checkNote,
  checkPaid,
  checkPayment,
  checkPhase,
  checkProject,
  checkReferral,
  checkReview,
  checkStageName,
  checkStep,
  checkTask,
  checkWelcome,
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
  if (error) {
    // P0001 is a plain-language refusal written in the CRM database files, safe to show.
    const { code, message } = error as { code?: string; message?: string };
    return { ok: false, error: code === "23001" ? KEPT : code === "P0001" && message ? message : DB_ERROR };
  }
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

/** Step 11E: lead (Won), client, project and Phase 1 in one all-or-nothing step; opens the new project. */
export async function quickAdd(clientId: string | null, form: FormData): Promise<CrmResult> {
  return save(
    [clientId],
    checkQuickAdd(fields(form), clientId !== null),
    ({ db }, clean) => db.rpc("crm_quick_add", { p: { ...clean, client_id: clientId ?? "" } }),
    (data) => `/admin/projects/${(data as { id: string }).id}`,
  );
}

export async function updateLead(id: string, form: FormData): Promise<CrmResult> {
  return save([id], checkLeadUpdate(fields(form)), ({ db }, clean) => db.rpc("crm_lead_update", { p_id: id, p: clean }));
}

export async function moveLead(id: string, form: FormData): Promise<CrmResult> {
  const stage = String(form.get("stage_key") ?? "");
  return save([id], nothing, ({ db }) => db.rpc("crm_lead_move", { p_id: id, p_stage: stage }));
}

export async function flagLead(id: string, flag: "archived" | "needs_review" | "followups_paused", on: boolean): Promise<CrmResult> {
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

export async function savePaymentSettings(form: FormData): Promise<CrmResult> {
  return save([], checkPaymentSettings(fields(form)), ({ db }, clean) => db.rpc("crm_payment_settings_save", { p: clean }));
}

export async function saveClientPays(id: string, form: FormData): Promise<CrmResult> {
  return save([id], checkClientPays(fields(form)), ({ db }, clean) => db.rpc("crm_client_pays_save", { p_client: id, p_via: clean.pays_via }));
}

/** Step 11D: a prospect (or past client) becomes a client, only when you press the button. */
export async function convertClient(id: string): Promise<CrmResult> {
  return save([id], nothing, ({ db }) => db.rpc("crm_client_convert", { p_id: id }));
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
  return save([clientId], checkFileLink(fields(form)), ({ db }, clean) => db.rpc("crm_file_add", { p_client: clientId, p_label: clean.label, p_url: clean.url, p_shared: form.get("shared") === "true" }));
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

/** Step 11D: the "Next step" button ticks one step off (today's date; due date and note kept). */
export async function tickStep(projectId: string, stepId: string): Promise<CrmResult> {
  return save([projectId, stepId], nothing, ({ db }) => db.rpc("crm_step_tick", { p_project: projectId, p_step: stepId }));
}

export async function setReview(projectId: string, form: FormData): Promise<CrmResult> {
  return save([projectId], checkReview(fields(form)), ({ db }, clean) => db.rpc("crm_review_set", { p_project: projectId, p: clean }));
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
  return save([projectId], checkFileLink(fields(form)), ({ db }, clean) => db.rpc("crm_project_file_add", { p_project: projectId, p_label: clean.label, p_url: clean.url, p_shared: form.get("shared") === "true" }));
}

/** Step 11F: a call or chat agreed outside the booking page, on a lead, client or project. */
export async function addMeeting(to: { leadId?: string; clientId?: string; projectId?: string }, form: FormData): Promise<CrmResult> {
  return save([to.leadId ?? null, to.clientId ?? null, to.projectId ?? null], checkMeeting(fields(form)), ({ db }, clean) =>
    db.rpc("crm_meeting_add", { p: { ...clean, lead_id: to.leadId ?? "", client_id: to.clientId ?? "", project_id: to.projectId ?? "" } }),
  );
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

/** Step 6: money records. Nothing here takes money or sends anything to a client. */
export async function addDocument(from: { clientId: string | null; projectId: string | null; phaseId?: string | null }, form: FormData): Promise<CrmResult> {
  const input = { ...fields(form), ...(from.clientId ? { client_id: from.clientId } : {}) };
  let checked = checkNewDocument(input);
  if (checked.ok && !from.projectId && !from.phaseId && !isUuid(checked.clean.client_id)) checked = { ok: false, fieldErrors: { client_id: "Choose a client." } };
  return save(
    [from.clientId, from.projectId, from.phaseId ?? null],
    checked,
    ({ db }, clean) =>
      from.phaseId
        ? db.rpc("crm_phase_document_add", { p_phase: from.phaseId, p: clean })
        : db.rpc("crm_document_add", { p: { ...clean, project_id: from.projectId ?? "" } }),
    (data) => `/admin/money/documents/${(data as { id: string }).id}`,
  );
}

export async function saveDocument(id: string, form: FormData): Promise<CrmResult> {
  return save([id], checkDocument(fields(form)), ({ db }, clean) => db.rpc("crm_document_save", { p_id: id, p: clean }));
}

export async function addLine(documentId: string, form: FormData): Promise<CrmResult> {
  return save([documentId], checkLine(fields(form)), ({ db }, c) => db.rpc("crm_line_add", { p_doc: documentId, p_description: c.description, p_quantity: c.quantity, p_unit_price: c.unit_price }));
}

export async function removeLine(documentId: string, lineId: string): Promise<CrmResult> {
  return save([documentId, lineId], nothing, ({ db }) => db.rpc("crm_line_remove", { p_doc: documentId, p_id: lineId }));
}

export async function setDocumentStatus(id: string, status: "sent" | "accepted" | "declined" | "signed" | "void"): Promise<CrmResult> {
  return save([id], nothing, ({ db }) => db.rpc("crm_document_status", { p_id: id, p_status: status }));
}

export async function newDocumentVersion(id: string): Promise<CrmResult> {
  return save([id], nothing, ({ db }) => db.rpc("crm_document_new_version", { p_id: id }), (data) => `/admin/money/documents/${(data as { id: string }).id}`);
}

export async function deleteDocument(id: string): Promise<CrmResult> {
  return save([id], nothing, ({ db }) => db.rpc("crm_document_delete", { p_id: id }), () => "/admin/money?show=documents");
}

export async function addPayment(to: { clientId?: string; projectId?: string; documentId?: string }, form: FormData): Promise<CrmResult> {
  return save([to.clientId ?? null, to.projectId ?? null, to.documentId ?? null], checkPayment(fields(form)), ({ db }, clean) =>
    db.rpc("crm_payment_save", { p_id: null, p: { ...clean, client_id: to.clientId ?? "", project_id: to.projectId ?? "", document_id: to.documentId ?? "" } }),
  );
}

export async function editPayment(id: string, form: FormData): Promise<CrmResult> {
  return save([id], checkPayment(fields(form)), ({ db }, clean) => db.rpc("crm_payment_save", { p_id: id, p: clean }));
}

export async function recordPaid(id: string, form: FormData): Promise<CrmResult> {
  return save([id], checkPaid(fields(form)), ({ db }, clean) => db.rpc("crm_payment_paid", { p_id: id, p: clean }));
}

export async function markUnpaid(id: string): Promise<CrmResult> {
  return save([id], nothing, ({ db }) => db.rpc("crm_payment_paid", { p_id: id, p: { paid_on: "" } }));
}

export async function deletePayment(id: string): Promise<CrmResult> {
  return save([id], nothing, ({ db }) => db.rpc("crm_payment_delete", { p_id: id }));
}

export async function planPayments(projectId: string): Promise<CrmResult> {
  return save([projectId], nothing, ({ db }) => db.rpc("crm_payment_plan", { p_project: projectId }));
}

export async function addCost(projectId: string, form: FormData): Promise<CrmResult> {
  return save([projectId], checkCost(fields(form)), ({ db }, clean) => db.rpc("crm_cost_add", { p_project: projectId, p: clean }));
}

export async function removeCost(projectId: string, costId: string): Promise<CrmResult> {
  return save([projectId, costId], nothing, ({ db }) => db.rpc("crm_cost_remove", { p_project: projectId, p_id: costId }));
}

export async function addCredit(clientId: string, form: FormData): Promise<CrmResult> {
  return save([clientId], checkCredit(fields(form)), ({ db }, clean) => db.rpc("crm_credit_add", { p_client: clientId, p: clean }));
}

export async function removeCredit(clientId: string, creditId: string): Promise<CrmResult> {
  return save([clientId, creditId], nothing, ({ db }) => db.rpc("crm_credit_remove", { p_client: clientId, p_id: creditId }));
}

/** `leadId` is set on a lead's own page; on the Referrals page the lead is chosen in the form. */
export async function addReferral(leadId: string | null, form: FormData): Promise<CrmResult> {
  const input = fields(form);
  const checked = checkReferral(leadId ? { ...input, lead_id: leadId } : input);
  const ids = checked.ok ? [checked.clean.referrer_id, checked.clean.lead_id] : [];
  return save(ids, checked, ({ db }, clean) => db.rpc("crm_referral_add", { p_referrer: clean.referrer_id, p_lead: clean.lead_id }));
}

export async function setReferral(id: string, on: boolean): Promise<CrmResult> {
  return save([id], nothing, ({ db }) => db.rpc("crm_referral_set", { p_id: id, p_on: on }));
}

export async function deleteReferral(id: string): Promise<CrmResult> {
  return save([id], nothing, ({ db }) => db.rpc("crm_referral_delete", { p_id: id }));
}

export async function saveWelcomeDiscount(form: FormData): Promise<CrmResult> {
  return save([], checkWelcome(fields(form)), ({ db }, clean) => db.rpc("crm_referral_welcome", { p_percent: Number(clean.percent) }));
}

export async function saveAutomation(form: FormData): Promise<CrmResult> {
  return save([], checkAutomation(fields(form)), ({ db }, clean) => db.rpc("crm_automation_save", { p: clean }));
}

export async function switchEmail(what: "emails" | "test", on: boolean): Promise<CrmResult> {
  return save([], nothing, ({ db }) => db.rpc("crm_email_switch", { p_what: what, p_on: on }));
}

export async function setEmail(id: string, action: "cancel" | "retry" | "sent"): Promise<CrmResult> {
  return save([id], nothing, ({ db }) => db.rpc("crm_email_set", { p_id: id, p_action: action }));
}

/** Step 11: phases of a project. Each phase has its own scope, price, deposit %, deadline, steps and money. */
export async function addPhase(projectId: string, form: FormData): Promise<CrmResult> {
  return save([projectId], checkPhase(fields(form), true), ({ db }, clean) => db.rpc("crm_phase_add", { p_project: projectId, p: clean }));
}

export async function savePhase(phaseId: string, form: FormData): Promise<CrmResult> {
  return save([phaseId], checkPhase(fields(form)), ({ db }, clean) => db.rpc("crm_phase_save", { p_id: phaseId, p: clean }));
}

export async function setPhase(phaseId: string, action: "delivered" | "cancelled" | "reopen"): Promise<CrmResult> {
  return save([phaseId], nothing, ({ db }) => db.rpc("crm_phase_set", { p_id: phaseId, p_action: action }));
}

export async function deletePhase(phaseId: string): Promise<CrmResult> {
  return save([phaseId], nothing, ({ db }) => db.rpc("crm_phase_delete", { p_id: phaseId }));
}

export async function planPhase(phaseId: string): Promise<CrmResult> {
  return save([phaseId], nothing, ({ db }) => db.rpc("crm_phase_plan", { p_id: phaseId }));
}

export async function addPhasePayment(phaseId: string, form: FormData): Promise<CrmResult> {
  return save([phaseId], checkPayment(fields(form)), ({ db }, clean) => db.rpc("crm_phase_payment_add", { p_phase: phaseId, p: clean }));
}

/** Step 11C: merge `otherId` into `keepId`. One all-or-nothing database step; the other project is archived, never deleted. */
export async function mergeProject(keepId: string, otherId: string, form: FormData): Promise<CrmResult> {
  return save(
    [keepId, otherId],
    checkMerge(fields(form)),
    ({ db }, clean) => db.rpc("crm_project_merge", { p_keep: keepId, p_other: otherId, p_name: clean.name }),
    () => `/admin/projects/${keepId}`,
  );
}

/** Step G: care plans. Started from a project (pre-filled from its care period) or from a client. */
export async function addCarePlan(to: { clientId?: string; projectId?: string }, form: FormData): Promise<CrmResult> {
  return save([to.clientId ?? null, to.projectId ?? null], checkCarePlan(fields(form), true), ({ db }, clean) =>
    db.rpc("crm_care_plan_add", { p: { ...clean, client_id: to.clientId ?? "", project_id: to.projectId ?? "" } }),
  );
}

export async function saveCarePlan(id: string, form: FormData): Promise<CrmResult> {
  return save([id], checkCarePlan(fields(form), false), ({ db }, clean) => db.rpc("crm_care_plan_save", { p_id: id, p: clean }));
}

const careActions = ["pause", "resume", "end"] as const;

export async function setCarePlan(id: string, action: (typeof careActions)[number]): Promise<CrmResult> {
  if (!careActions.includes(action)) return { ok: false, error: NOT_FOUND };
  return save([id], nothing, ({ db }) => db.rpc("crm_care_plan_set", { p_id: id, p_action: action }));
}

export async function deleteCarePlan(id: string): Promise<CrmResult> {
  return save([id], nothing, ({ db }) => db.rpc("crm_care_plan_delete", { p_id: id }));
}

/** Ambassador reward: one free care month per client. */
export async function takeCareFreeMonth(id: string): Promise<CrmResult> {
  return save([id], nothing, ({ db }) => db.rpc("crm_care_free_month", { p_id: id }));
}

/** Client portal P2: one "Share with client" switch. Nothing is shared unless Joshua turns it on. */
const portalKinds = ["project", "phase", "step", "document", "file", "meeting", "update"] as const;

export async function sharePortalItem(kind: (typeof portalKinds)[number], id: string, on: boolean): Promise<CrmResult> {
  if (!portalKinds.includes(kind) || typeof on !== "boolean") return { ok: false, error: NOT_FOUND };
  return save([id], nothing, ({ db }) => db.rpc("crm_portal_share", { p_kind: kind, p_id: id, p_on: on }));
}

/** A short update the client sees in their portal at once. */
export async function postPortalUpdate(projectId: string, form: FormData): Promise<CrmResult> {
  const text = String(form.get("text") ?? "").trim();
  const checked: Checked = text.length >= 1 && text.length <= 1000 ? { ok: true, clean: { text } } : { ok: false, fieldErrors: { text: "Write an update of 1 to 1000 characters." } };
  return save([projectId], checked, ({ db }, clean) => db.rpc("crm_portal_post_update", { p_project: projectId, p_text: clean.text }));
}

/** Give a contact portal access (and make their sign-in account), or switch it off. Switching off keeps the account. */
export async function setPortalAccess(contactId: string, action: "invite" | "off"): Promise<CrmResult> {
  if (action !== "invite" && action !== "off") return { ok: false, error: NOT_FOUND };
  let email = "";
  const saved = await save([contactId], nothing, async ({ db }) => {
    const res = await db.rpc("crm_portal_access_set", { p_contact: contactId, p_action: action });
    email = String((res.data as { email?: string } | null)?.email ?? "");
    return res;
  });
  if (!saved.ok || action !== "invite" || !email) return saved;
  return (await ensurePortalUser(email)) === "failed"
    ? { ok: false, error: "Access is on, but the sign-in account was not created. Refresh, switch off and on again, or add this email in Supabase under Authentication, Users." }
    : saved;
}

/**
 * The "Prepare offer" flow. Each step is one database function that does everything or nothing. Sending an email
 * happens only after that succeeds, and a failed email never undoes the send: it is reported on its own.
 */
export type OfferResult = { ok: true; message: string; href?: string } | { ok: false; error: string };

async function offer(
  phaseId: string,
  work: (admin: AdminContext) => PromiseLike<{ data: unknown; error: unknown }>,
  done: (data: unknown) => Promise<{ message: string; href?: string }> | { message: string; href?: string },
): Promise<OfferResult> {
  const admin = await getAdmin();
  if (!admin) return { ok: false, error: NOT_ALLOWED };
  if (!isUuid(phaseId)) return { ok: false, error: NOT_FOUND };
  const { data, error } = await work(admin);
  if (error) {
    const { code, message } = error as { code?: string; message?: string };
    return { ok: false, error: code === "P0001" && message ? message : DB_ERROR };
  }
  if (data === false || data === null) return { ok: false, error: NOT_FOUND };
  revalidatePath("/admin", "layout");
  return { ok: true, ...(await done(data)) };
}

type Sent = { id: string; number: string; project_name: string; people: Person[] };

async function emailLine(kind: OfferEmailKind, alsoEmail: boolean, sent: Sent, what: string): Promise<string> {
  if (!alsoEmail) return `${what} sent in the portal. No email was sent, as you chose.`;
  const outcome = await emailClient(kind, sent.people ?? [], sent.project_name, portalOrigin());
  if (outcome === "sent") return `${what} sent, and the client has been emailed.`;
  if (outcome === "no-recipient") return `${what} sent, but nobody has portal access yet, so no email went out. Give portal access under Client portal, then email them yourself.`;
  if (outcome === "not-configured") return `${what} sent, but email is not set up on the server, so no email went out. Tell the client yourself.`;
  return `${what} sent, but the email could not be delivered. Tell the client yourself.`;
}

/** Step 4: send the proposal and share project, phase and proposal in one go; optionally email the client. */
export async function sendOffer(phaseId: string, alsoEmail: boolean): Promise<OfferResult> {
  return offer(phaseId, ({ db }) => db.rpc("crm_offer_send", { p_phase: phaseId }), async (data) => ({ message: await emailLine("offer", alsoEmail === true, data as Sent, "The offer was") }));
}

/** Orders and milestones (0035). An order is a phase; a milestone is one of its payments. */
export type PlanInput = { scope: string; price: string; currency: string; milestones: { name: string; amount: string; due: string; due_on: string }[] };

export async function planOrder(phaseId: string, input: PlanInput): Promise<OfferResult> {
  const ms = Array.isArray(input?.milestones) ? input.milestones.slice(0, 13) : [];
  const details = {
    scope: String(input?.scope ?? "").trim().slice(0, 5001),
    price_amount: String(input?.price ?? "").trim().slice(0, 20),
    currency: String(input?.currency ?? "").trim().slice(0, 3),
    milestones: ms.map((m) => ({ name: String(m?.name ?? "").slice(0, 121), amount: String(m?.amount ?? "").trim().slice(0, 20), due: String(m?.due ?? "").slice(0, 12), due_on: String(m?.due_on ?? "").slice(0, 10) })),
  };
  return offer(phaseId, ({ db }) => db.rpc("crm_order_plan", { p_phase: phaseId, p: details }), () => ({ message: "The plan is saved and the offer is ready as a draft. The client cannot see it yet." }));
}

export async function invoiceMilestone(paymentId: string, alsoEmail: boolean): Promise<OfferResult> {
  return offer(paymentId, ({ db }) => db.rpc("crm_order_invoice", { p_payment: paymentId }), async (data) => ({ message: await emailLine("invoice", alsoEmail === true, data as Sent, "The invoice was") }));
}

export async function workMilestone(paymentId: string, on: boolean): Promise<OfferResult> {
  if (typeof on !== "boolean") return { ok: false, error: NOT_FOUND };
  return offer(paymentId, ({ db }) => db.rpc("crm_order_work", { p_payment: paymentId, p_on: on }), () => ({ message: on ? "Marked." : "Unmarked." }));
}

const PAY_METHODS = ["upwork", "bank_transfer", "payoneer", "wise", "other"];
export async function payMilestone(paymentId: string, paidOn: string, method: string): Promise<OfferResult> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(paidOn) || !PAY_METHODS.includes(method)) return { ok: false, error: "Choose the date and how you were paid." };
  return offer(paymentId, ({ db }) => db.rpc("crm_payment_paid", { p_id: paymentId, p: { paid_on: paidOn, method } }), () => ({ message: "Payment recorded." }));
}
