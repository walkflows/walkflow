import type { ArchivedView, MoneyCareSummary, TestItem } from "@/lib/crm/remove";
import type { AdminContext } from "@/lib/admin/auth";
import type { SearchResults, PortalAccessRow, PortalItems, PortalPreview, BrevoSeen, CareView, LeadSubscription, MergePreview, ProjectPhases, SubscriberView } from "@/lib/crm/types";
import type { ClientDetail, ClientMoney, DocumentDetail, MoneyView, ProjectMoney, ClientRow, ClientWork, LeadCounts, LeadDetail, LeadRow, Lists, Meeting, ProjectDetail, ProjectRow, TodayView, LeadReferral, ReferralView, Report, AutomationView, LeadEmails, DocumentRow, Payment } from "./types";

/**
 * CRM reads. Each is one database function that runs as the signed-in admin, so Row Level Security applies.
 * `problem`: "setup" = the CRM database files have not been run (or this login is not the CRM owner); "load" = anything else.
 */
export type Read<T> = { data: T; problem: null } | { data: null; problem: "setup" | "load" };

const SETUP_CODES = ["PGRST202", "42883", "42501", "PGRST205", "42P01"];

async function read<T>({ db }: AdminContext, fn: string, args?: Record<string, unknown>): Promise<Read<T>> {
  const { data, error } = await db.rpc(fn, args);
  if (error) return { data: null, problem: SETUP_CODES.includes(error.code) ? "setup" : "load" };
  return { data: data as T, problem: null };
}

export type PaymentSettings = { how_to_pay: string; how_to_pay_upwork: string; standard_terms: string; last_backup_at: string };
export const getPaymentSettings = (admin: AdminContext) => read<PaymentSettings>(admin, "crm_payment_settings");
export const getClientPays = (admin: AdminContext, id: string) => read<{ chosen: string; effective: "direct" | "upwork" } | null>(admin, "crm_client_pays", { p_client: id });
export const getDocumentText = (admin: AdminContext, id: string) => read<{ standard_terms: string | null; how_to_pay: string | null } | null>(admin, "crm_document_text", { p_doc: id });

export const getLists = (admin: AdminContext) => read<Lists>(admin, "crm_lists");

export const listLeads = (admin: AdminContext, filter: { show: string; source: string; stage: string; search: string }) =>
  read<{ leads: LeadRow[]; counts: LeadCounts }>(admin, "crm_lead_list", { p_show: filter.show, p_source: filter.source, p_stage: filter.stage, p_search: filter.search });

/** `data` is null (with no problem) when there is no such record. */
export const getLead = (admin: AdminContext, id: string) => read<LeadDetail | null>(admin, "crm_lead_get", { p_id: id });

export const listClients = (admin: AdminContext, show: string, search: string) => read<ClientRow[]>(admin, "crm_client_list", { p_show: show, p_search: search });

export const getClient = (admin: AdminContext, id: string) => read<ClientDetail | null>(admin, "crm_client_get", { p_id: id });

export const listProjects = (admin: AdminContext, show: string) => read<ProjectRow[]>(admin, "crm_project_list", { p_show: show });

export const getProject = (admin: AdminContext, id: string) => read<ProjectDetail | null>(admin, "crm_project_get", { p_id: id });

export const getClientWork = (admin: AdminContext, id: string) => read<ClientWork>(admin, "crm_client_work", { p_client: id });

export const listMeetings = (admin: AdminContext, show: string) => read<Meeting[]>(admin, "crm_meeting_list", { p_show: show });

export const getArchived = (admin: AdminContext) => read<ArchivedView<DocumentRow, Payment>>(admin, "crm_archived_view");
export const getTestItems = (admin: AdminContext) => read<TestItem[]>(admin, "crm_test_list");

export const getMoneyCareSummary = (admin: AdminContext) => read<MoneyCareSummary>(admin, "crm_money_care_summary");

export const getMoney = (admin: AdminContext) => read<MoneyView>(admin, "crm_money_view");

export const getProjectMoney = (admin: AdminContext, id: string) => read<ProjectMoney | null>(admin, "crm_money_project", { p_project: id });

export const getClientMoney = (admin: AdminContext, id: string) => read<ClientMoney | null>(admin, "crm_money_client", { p_client: id });

export const getDocument = (admin: AdminContext, id: string) => read<DocumentDetail | null>(admin, "crm_document_get", { p_id: id });

export const getToday = (admin: AdminContext) => read<TodayView>(admin, "crm_today_view");

/** First value of a search parameter, trimmed and capped. */
export const param = (value: string | string[] | undefined): string => (typeof value === "string" ? value.trim().slice(0, 100) : "");

export const getReferrals = (admin: AdminContext) => read<ReferralView>(admin, "crm_referral_view");

export const getLeadReferral = (admin: AdminContext, leadId: string) => read<LeadReferral | null>(admin, "crm_referral_lead", { p_lead: leadId });

/** `from` (YYYY-MM-DD) limits the report to a period; null means everything. */
export const getReport = (admin: AdminContext, from: string | null) => read<Report>(admin, "crm_report", { p_from: from });

export const getAutomation = (admin: AdminContext) => read<AutomationView>(admin, "crm_automation_view");

export const getLeadEmails = (admin: AdminContext, id: string) => read<LeadEmails | null>(admin, "crm_lead_emails", { p_lead: id });

/** Step 10: the Brevo email list. `limit` is for the CSV export. */
export const getSubscribers = (admin: AdminContext, show: string, search: string, limit = 500) => read<SubscriberView>(admin, "crm_subscriber_list", { p_show: show, p_search: search, p_limit: limit });

export const getLeadSubscription = (admin: AdminContext, leadId: string) => read<LeadSubscription | null>(admin, "crm_lead_subscription", { p_lead: leadId });

export const getBrevoSeen = (admin: AdminContext) => read<BrevoSeen>(admin, "crm_brevo_seen");

/** Step 11: a project's phases with value, paid and due. */
export const getProjectPhases = (admin: AdminContext, id: string) => read<ProjectPhases | null>(admin, "crm_project_phases", { p_project: id });

/** Step 11C: what merging `other` into `keep` would move. Changes nothing. */
export const getMergePreview = (admin: AdminContext, keep: string, other: string) => read<MergePreview | null>(admin, "crm_project_merge_preview", { p_keep: keep, p_other: other });

/** Step G: care plans, all (Money), one client's, or one project's. */
export const getCare = (admin: AdminContext, scope: { clientId?: string; projectId?: string } = {}) =>
  read<CareView>(admin, "crm_care_view", { p_client: scope.clientId ?? null, p_project: scope.projectId ?? null });

/** Client portal P2 (needs 0029 and 0030): shareable items of a project, a client's access list, and the client's-eye preview. */
export const getPortalItems = (admin: AdminContext, projectId: string) => read<PortalItems | null>(admin, "crm_portal_items", { p_project: projectId });

export const getPortalAccess = (admin: AdminContext, clientId: string) => read<PortalAccessRow[]>(admin, "crm_portal_access_list", { p_client: clientId });

export const getPortalPreview = (admin: AdminContext, clientId: string) => read<PortalPreview | null>(admin, "crm_portal_preview", { p_client: clientId });

/** Step H (needs 0037): the one search box. */
export const search = (admin: AdminContext, q: string) => read<SearchResults>(admin, "crm_search", { p_q: q });
