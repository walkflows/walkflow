// Asks the LIVE database, from outside, with only the public key: can a stranger read or add anything in the CRM?
// Run on your PC after 0009 to 0015 are applied:   node scripts/check-crm-outsider.mjs
// Reads NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY from .env.local. Prints no values.
// Every request is expected to be refused. It does not start the website and sends nothing anywhere else.
import { readFileSync } from "node:fs";

const env = Object.fromEntries(readFileSync(".env.local", "utf8").split(/\r?\n/).map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=(.*)$/)).filter(Boolean).map((m) => [m[1], m[2].trim()]));
const base = new URL(env.NEXT_PUBLIC_SUPABASE_URL).origin;
const key = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const headers = { apikey: key, "Content-Type": "application/json", ...(key.startsWith("eyJ") ? { Authorization: `Bearer ${key}` } : {}) };

const tables = ["staff", "currencies", "lead_sources", "pipeline_stages", "clients", "contacts", "leads", "projects", "project_steps", "meetings", "tasks", "files", "documents", "document_lines", "payments", "project_costs", "internal_notes", "activities", "referrals", "credits", "reminders", "intake_log", "settings"].map((t) => `crm_${t}`);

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
const functions = ["crm_lists", "crm_lead_list", "crm_client_list", "crm_new_intake_key", "crm_intake", "crm_project_list", "crm_meeting_list", "crm_today_view", "crm_telegram_set", "crm_alerts", "crm_lead_delete", "crm_project_delete", "crm_client_delete"];
const args = { crm_intake: { p_kind: "enquiry", p: {} }, crm_telegram_set: { p_on: false }, crm_alerts: { p_action: "pull" }, crm_lead_delete: { p_id: "00000000-0000-0000-0000-000000000000" }, crm_project_delete: { p_id: "00000000-0000-0000-0000-000000000000" }, crm_client_delete: { p_id: "00000000-0000-0000-0000-000000000000" } };
for (const fn of functions) {
  const res = await fetch(`${base}/rest/v1/rpc/${fn}`, { method: "POST", headers, body: JSON.stringify(args[fn] ?? {}) });
  const body = await res.json().catch(() => ({}));
  const refused = (res.status === 401 || res.status === 403) && body.code === "42501";
  if (!refused) failed++;
  console.log(`${refused ? "PASS" : "FAIL"}  a stranger cannot call ${fn}${refused ? "" : `  (got ${res.status} ${body.code ?? ""})`}`);
}
console.log(failed ? `\n${failed} check(s) FAILED` : `\nAll ${tables.length * 2 + functions.length} outsider checks passed.`);
process.exit(failed ? 1 : 0);
