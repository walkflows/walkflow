// Asks the LIVE database, from outside, with only the public key: can a stranger read or add anything in the CRM?
// Run on your PC after 0009 to 0017 are applied:   node scripts/check-crm-outsider.mjs
// Reads NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY from .env.local. Prints no values.
// Every request is expected to be refused. It does not start the website and sends nothing anywhere else.
import { readFileSync } from "node:fs";

const env = Object.fromEntries(readFileSync(".env.local", "utf8").split(/\r?\n/).map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=(.*)$/)).filter(Boolean).map((m) => [m[1], m[2].trim()]));
const base = new URL(env.NEXT_PUBLIC_SUPABASE_URL).origin;
const key = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const headers = { apikey: key, "Content-Type": "application/json", ...(key.startsWith("eyJ") ? { Authorization: `Bearer ${key}` } : {}) };

const tables = ["staff", "currencies", "lead_sources", "pipeline_stages", "clients", "contacts", "leads", "projects", "project_steps", "meetings", "tasks", "files", "documents", "document_lines", "payments", "project_costs", "internal_notes", "activities", "referrals", "credits", "reminders", "intake_log", "settings", "emails", "subscribers", "project_phases", "project_merges", "care_plans", "portal_access", "portal_approvals", "portal_events"].map((t) => `crm_${t}`);

let failed = 0;
for (const table of tables) {
  for (const [what, init] of [["read", { headers }], ["add to", { method: "POST", headers, body: "{}" }]]) {
    const res = await fetch(`${base}/rest/v1/${table}${what === "read" ? "?select=*&limit=1" : ""}`, init);
    const body = await res.json().catch(() => ({}));
    // 42501 = "permission denied": the table exists and the public key is refused. Anything else is a failure.
    const refused = (res.status === 401 || res.status === 403) && body.code === "42501";
    if (!refused) failed++;
    console.log(`${refused ? "PASS" : "FAIL"}  a stranger cannot ${what} ${table}${refused ? "" : `  (got ${res.status} ${body.code ?? ""})`}`);
  }
}
// The step 2 functions must refuse the public key too, and step 3 must refuse it without the n8n secret.
const functions = ["crm_lists", "crm_lead_list", "crm_client_list", "crm_new_intake_key", "crm_intake", "crm_project_list", "crm_meeting_list", "crm_today_view", "crm_telegram_set", "crm_alerts", "crm_lead_delete", "crm_project_delete", "crm_client_delete", "crm_money_view", "crm_money_client", "crm_document_add", "crm_document_get", "crm_document_status", "crm_payment_save", "crm_payment_paid", "crm_credit_add", "crm_referral_view", "crm_referral_add", "crm_referral_set", "crm_referral_welcome", "crm_report", "crm_mail", "crm_automation_view", "crm_automation_save", "crm_email_switch", "crm_email_set", "crm_lead_emails", "crm_export_leads", "crm_review_set", "crm_brevo", "crm_subscriber_list", "crm_lead_subscription", "crm_brevo_seen", "crm_phase_add", "crm_phase_save", "crm_phase_set", "crm_phase_delete", "crm_phase_plan", "crm_phase_document_add", "crm_phase_payment_add", "crm_record_phase", "crm_project_phases", "crm_project_merge", "crm_project_merge_preview", "crm_client_convert", "crm_step_tick", "crm_quick_add", "crm_meeting_add", "crm_care_plan_add", "crm_care_plan_save", "crm_care_plan_set", "crm_care_plan_delete", "crm_care_free_month", "crm_care_view", "crm_due_portal_base", "portal_me", "portal_home", "portal_project", "portal_invoices", "portal_files", "portal_meetings", "portal_touch", "portal_approve_phase", "portal_invoice", "crm_portal_invoice_work", "portal_care", "portal_review", "portal_referrals", "portal_booking", "crm_portal_care_work", "crm_portal_review_work", "crm_portal_referrals_work", "crm_portal_access_set", "crm_portal_access_list", "crm_portal_items", "crm_portal_share", "crm_portal_post_update", "crm_portal_preview"];
const nil = "00000000-0000-0000-0000-000000000000";
const args = { crm_intake: { p_kind: "enquiry", p: {} }, crm_telegram_set: { p_on: false }, crm_alerts: { p_action: "pull" }, crm_lead_delete: { p_id: "00000000-0000-0000-0000-000000000000" }, crm_project_delete: { p_id: "00000000-0000-0000-0000-000000000000" }, crm_client_delete: { p_id: "00000000-0000-0000-0000-000000000000" }, crm_money_client: { p_client: nil }, crm_document_add: { p: {} }, crm_document_get: { p_id: nil }, crm_document_status: { p_id: nil, p_status: "void" }, crm_payment_save: { p_id: null, p: {} }, crm_payment_paid: { p_id: nil, p: {} }, crm_credit_add: { p_client: nil, p: {} }, crm_referral_add: { p_referrer: nil, p_lead: nil }, crm_referral_set: { p_id: nil, p_on: false }, crm_referral_welcome: { p_percent: 0 }, crm_report: { p_from: null }, crm_mail: { p_action: "pull" }, crm_automation_save: { p: {} }, crm_email_switch: { p_what: "emails", p_on: false }, crm_email_set: { p_id: nil, p_action: "cancel" }, crm_lead_emails: { p_lead: nil }, crm_review_set: { p_project: nil, p: {} }, crm_brevo: { p_action: "cursor" }, crm_lead_subscription: { p_lead: nil }, crm_phase_add: { p_project: nil, p: {} }, crm_phase_save: { p_id: nil, p: {} }, crm_phase_set: { p_id: nil, p_action: "reopen" }, crm_phase_delete: { p_id: nil }, crm_phase_plan: { p_id: nil }, crm_phase_document_add: { p_phase: nil, p: {} }, crm_phase_payment_add: { p_phase: nil, p: {} }, crm_record_phase: { p_kind: "task", p_id: nil, p_phase: nil }, crm_project_phases: { p_project: nil }, crm_project_merge: { p_keep: nil, p_other: nil, p_name: "" }, crm_project_merge_preview: { p_keep: nil, p_other: nil }, crm_client_convert: { p_id: nil }, crm_step_tick: { p_project: nil, p_step: nil }, crm_quick_add: { p: {} }, crm_meeting_add: { p: {} }, crm_care_plan_add: { p: {} }, crm_care_plan_save: { p_id: nil, p: {} }, crm_care_plan_set: { p_id: nil, p_action: "end" }, crm_care_plan_delete: { p_id: nil }, crm_care_free_month: { p_id: nil }, crm_care_view: { p_client: null, p_project: null }, portal_project: { p_project: nil }, portal_invoice: { p_id: nil }, crm_portal_invoice_work: { p_client: nil, p_doc: nil }, crm_portal_care_work: { p_client: nil }, crm_portal_review_work: { p_client: nil }, crm_portal_referrals_work: { p_client: nil }, portal_approve_phase: { p_phase: nil, p_document: nil, p_name: "x" }, crm_portal_access_set: { p_contact: nil, p_action: "off" }, crm_portal_access_list: { p_client: nil }, crm_portal_items: { p_project: nil }, crm_portal_share: { p_kind: "step", p_id: nil, p_on: false }, crm_portal_post_update: { p_project: nil, p_text: "x" }, crm_portal_preview: { p_client: nil } };
for (const fn of functions) {
  const res = await fetch(`${base}/rest/v1/rpc/${fn}`, { method: "POST", headers, body: JSON.stringify(args[fn] ?? {}) });
  const body = await res.json().catch(() => ({}));
  const refused = (res.status === 401 || res.status === 403) && body.code === "42501";
  if (!refused) failed++;
  console.log(`${refused ? "PASS" : "FAIL"}  a stranger cannot call ${fn}${refused ? "" : `  (got ${res.status} ${body.code ?? ""})`}`);
}
console.log(failed ? `\n${failed} check(s) FAILED` : `\nAll ${tables.length * 2 + functions.length} outsider checks passed.`);
process.exit(failed ? 1 : 0);
