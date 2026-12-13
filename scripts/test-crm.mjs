// Focused checks for the CRM form rules. Run: node scripts/test-crm.mjs (starts nothing, sends nothing).
import { toCsv } from "../src/lib/crm/csv.ts";
import { freeCheckHookUrl } from "../src/lib/free-check-crm.ts";
import { check as run, checkAutomation, checkActivity, checkContact, checkCredit, checkDocument, checkLine, checkNewDocument, checkPaid, checkPayment, checkReferral, checkReview, checkWelcome, checkFileLink, checkLeadUpdate, checkNewLead, checkNewProject, checkPhase, checkMerge, checkMeeting, checkQuickAdd, checkCarePlan, checkNote, checkProject, checkStep, checkTask } from "../src/lib/crm/validate.ts";

let failed = 0;
const check = (name, ok, detail) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
  if (!ok) {
    failed++;
    if (detail !== undefined) console.log("      got:", JSON.stringify(detail));
  }
};

let r = checkNewLead({ source_key: "referral", name: "  Ada   Test ", email: "ADA@Example.com", value_amount: "1,500.50", currency: "GBP", extra: "x", needs_review: "true" }, false);
check("good lead is tidied", r.ok && r.clean.name === "Ada Test" && r.clean.email === "ada@example.com" && r.clean.value_amount === "1500.50", r);
check("unexpected fields are dropped", r.ok && !("extra" in r.clean) && !("needs_review" in r.clean), r);
r = checkNewLead({}, false);
check("source and name are required", !r.ok && r.fieldErrors.source_key && r.fieldErrors.name, r);
r = checkNewLead({ source_key: "other", client_id: "abc", name: "Ignored" }, true);
check("from a client profile no name is asked, and none passes through", r.ok && !("name" in r.clean) && !("client_id" in r.clean), r);
r = checkNewLead({ source_key: "other", name: "A", value_amount: "10" }, false);
check("a value needs a currency", !r.ok && r.fieldErrors.currency, r);
r = checkNewLead({ name: "A", email: "bad", value_amount: "10" }, false);
check("all mistakes are reported together", !r.ok && r.fieldErrors.currency && r.fieldErrors.email && r.fieldErrors.source_key, r);
for (const bad of ["-1", "1.999", "abc", "1e9", "12345678901"]) check(`amount ${bad} refused`, !checkLeadUpdate({ stage_key: "new", value_amount: bad, currency: "USD" }).ok);
for (const bad of ["2027-02-30", "10/01/2027", "tomorrow"]) check(`date ${bad} refused`, !checkLeadUpdate({ stage_key: "new", follow_up_on: bad }).ok);
check("bad email refused", !checkContact({ name: "A", email: "a@b" }).ok);
check("contact method limited", !checkContact({ name: "A", preferred_method: "fax" }).ok);
for (const bad of ["javascript:alert(1)", "http://drive.google.com/x", "https://user:pw@example.com", "drive.google.com"]) check(`file link ${bad} refused`, !checkFileLink({ label: "x", url: bad }).ok);
check("https file link accepted", checkFileLink({ label: "x", url: "https://drive.google.com/drive/folders/abc" }).ok);
r = checkNote({ body: "one\r\ntwo\u0007" });
check("notes keep line breaks and lose control characters", r.ok && r.clean.body === "one\ntwo", r);
check("note too long refused", !checkNote({ body: "x".repeat(8001) }).ok);
check("timeline cannot claim a stage change", !checkActivity({ kind: "stage_change", summary: "x" }).ok);
check("a file sent in a text field is ignored", !run({ name: { size: 1 } }, { name: { label: "Name", max: 5, required: true } }).ok);

check("project needs a name", !checkNewProject({}).ok);
check("project price needs a currency", !checkNewProject({ name: "x", price_amount: "5" }).ok);
check("phase deadline before start refused", !checkPhase({ name: "x", deposit_percent: "50", starts_on: "2027-02-02", due_on: "2027-02-01" }).ok);
check("phase price needs a currency", !checkPhase({ name: "x", deposit_percent: "50", price_amount: "5" }).ok);
check("phase deposit 0 and 100 allowed", checkPhase({ name: "x", deposit_percent: "0" }).ok && checkPhase({ name: "x", deposit_percent: "100" }).ok);
check("phase deposit over 100 or a fraction refused", !checkPhase({ name: "x", deposit_percent: "101" }).ok && !checkPhase({ name: "x", deposit_percent: "50.5" }).ok);
check("new phase may leave the name empty (it becomes Phase N)", checkPhase({ deposit_percent: "50" }, true).ok);
check("merge needs the confirmation box", !checkMerge({ name: "x" }).ok && checkMerge({ confirm: "true" }).ok);
const qa = { source_key: "referral", name: "Ada", status: "prospect", project_name: "Site", deposit_percent: "50", approval: "agreed" };
check("quick add: minimal form passes", checkQuickAdd(qa, false).ok);
check("quick add: needs a name and a project name", !checkQuickAdd({ ...qa, name: "" }, false).ok && !checkQuickAdd({ ...qa, project_name: "" }, false).ok);
check("quick add: from a client profile no name is needed", checkQuickAdd({ ...qa, name: "" }, true).ok);
check("quick add: status only prospect or client", !checkQuickAdd({ ...qa, status: "past" }, false).ok);
check("quick add: price needs a currency, deadline not before start", !checkQuickAdd({ ...qa, price_amount: "5" }, false).ok && !checkQuickAdd({ ...qa, starts_on: "2027-02-02", due_on: "2027-02-01" }, false).ok);
check("quick add: Phase 1 approval choice is required and limited", !checkQuickAdd({ ...qa, approval: "" }, false).ok && !checkQuickAdd({ ...qa, approval: "maybe" }, false).ok && checkQuickAdd({ ...qa, approval: "online" }, false).ok);
check("new project: Phase 1 approval choice is required and limited", !checkNewProject({ name: "x" }).ok && !checkNewProject({ name: "x", approval: "maybe" }).ok && checkNewProject({ name: "x", approval: "online" }).ok && checkNewProject({ name: "x", approval: "agreed" }).ok);
check("quick add: unknown fields are dropped", !("admin" in (checkQuickAdd({ ...qa, admin: "x" }, false).clean ?? {})));
const mt = { kind: "discovery", mode: "call", on: "2030-01-02", at: "14:30", minutes: "30" };
check("meeting: a valid meeting passes", checkMeeting(mt).ok);
check("meeting: date and time required, time must be HH:MM", !checkMeeting({ ...mt, on: "" }).ok && !checkMeeting({ ...mt, at: "" }).ok && !checkMeeting({ ...mt, at: "25:00" }).ok && !checkMeeting({ ...mt, at: "2pm" }).ok);
check("meeting: kind, mode and length only from the lists", !checkMeeting({ ...mt, kind: "party" }).ok && !checkMeeting({ ...mt, mode: "fax" }).ok && !checkMeeting({ ...mt, minutes: "999" }).ok);
check("meeting: link must be https", !checkMeeting({ ...mt, meet_link: "http://x.example" }).ok && checkMeeting({ ...mt, meet_link: "https://meet.example/x" }).ok);
const cp = { covers: "Updates and backups", price: "50", currency: "USD", billing: "monthly", starts_on: "2027-01-13", ends_on: "", notes: "" };
check("care plan: a valid new plan passes", checkCarePlan(cp, true).ok);
check("care plan: covers, price, currency, billing and start are required", ["covers", "price", "currency", "billing", "starts_on"].every((k) => !checkCarePlan({ ...cp, [k]: "" }, true).ok));
check("care plan: price above zero, billing only one-off or monthly", !checkCarePlan({ ...cp, price: "0" }, true).ok && !checkCarePlan({ ...cp, billing: "weekly" }, true).ok);
check("care plan: end date not before start", !checkCarePlan({ ...cp, ends_on: "2027-01-01" }, true).ok && checkCarePlan({ ...cp, ends_on: "2028-01-13" }, true).ok);
check("care plan: when changing, billing and start are ignored", (() => { const r = checkCarePlan({ ...cp, billing: "weekly", starts_on: "x" }, false); return r.ok && !("billing" in r.clean) && !("starts_on" in r.clean); })());
check("care plan: unknown fields are dropped", !("client_id" in (checkCarePlan({ ...cp, client_id: "x" }, true).clean ?? {})));
check("project details no longer take price or deadline", (() => { const r = checkProject({ name: "x", status: "active", price_amount: "5", due_on: "2027-01-01" }); return r.ok && !("price_amount" in r.clean) && !("due_on" in r.clean); })());
check("unknown care period refused", !checkProject({ name: "x", status: "active", care_period: "1_year" }).ok);
r = checkStep({ done: "true", meeting_mode: "chat" }, true);
check("chat step needs a note", !r.ok && r.fieldErrors.note, r);
check("chat step with a note passes", checkStep({ done: "true", meeting_mode: "chat", note: "ok" }, true).ok);
r = checkStep({ done: "true", meeting_mode: "chat" }, false);
check("a non-meeting step ignores call or chat", r.ok && !("meeting_mode" in r.clean), r);
check("review: received with a link and date passes", checkReview({ result: "received", on: "2027-01-05", link: "https://g.page/r/abc" }).ok);
check("review: empty result reopens it", checkReview({ result: "" }).ok);
check("review: a link needs a received review", !checkReview({ result: "declined", link: "https://g.page/r/abc" }).ok);
check("review: result must be listed", !checkReview({ result: "maybe" }).ok);
for (const bad of ["http://g.page/x", "javascript:alert(1)", "https://u:p@x.com", "g.page/x"]) check(`review link ${bad} refused`, !checkReview({ result: "received", link: bad }).ok);
check("review: bad date refused", !checkReview({ result: "received", on: "2027-02-30" }).ok);
check("review: unexpected fields dropped", (() => { const x = checkReview({ result: "received", status: "x" }); return x.ok && !("status" in x.clean); })());
check("task needs a title", !checkTask({ due_on: "2027-01-01" }).ok);

check("document needs a type, title and currency", !checkNewDocument({}).ok);
check("unknown document type refused", !checkNewDocument({ kind: "receipt", title: "x", currency: "USD" }).ok);
r = checkDocument({ title: "x", currency: "USD", status: "paid", total: "5" });
check("status and total cannot be sent by the browser", r.ok && !("status" in r.clean) && !("total" in r.clean), r);
check("a discount line is allowed", checkLine({ description: "x", quantity: "1", unit_price: "-50" }).ok);
check("zero quantity refused", !checkLine({ description: "x", quantity: "0", unit_price: "5" }).ok);
check("zero or negative payment refused", !checkPayment({ kind: "other", amount: "0", currency: "USD" }).ok && !checkPayment({ kind: "other", amount: "-5", currency: "USD" }).ok);
check("paid needs a date and a method", !checkPaid({}).ok && checkPaid({ paid_on: "2026-01-02", method: "wise" }).ok);
check("unknown credit type refused", !checkCredit({ entry: "gift", amount: "5", currency: "USD" }).ok);

check("a referral needs both sides", !checkReferral({}).ok && checkReferral({ referrer_id: "00000000-0000-4000-8000-000000000001", lead_id: "00000000-0000-4000-8000-000000000002" }).ok);
check("welcome discount is a whole number from 0 to 50", ["0", "10", "50"].every((v) => checkWelcome({ percent: v }).ok) && ["", "51", "-1", "2.5", "x"].every((v) => !checkWelcome({ percent: v }).ok));

// Step 8: automation settings, export file and the free-check hand-over
const auto = { business_name: "WALKFLOW", appointment_title: "Call", followup_hours_after_enquiry: "48, 120", calendar_id: "primary", booking_page_link: "", notification_email: "", test_email: "", followup_hours_after_proposal: "" };
check("good automation settings pass", checkAutomation(auto).ok);
for (const [k, v] of [["followup_hours_after_enquiry", "soon"], ["calendar_id", "https://x/y"], ["booking_page_link", "http://x.example"], ["notification_email", "a@b"], ["business_name", ""]]) {
  r = checkAutomation({ ...auto, [k]: v });
  check(`automation ${k} "${v}" refused`, !r.ok && r.fieldErrors[k], r);
}
const csv = toCsv(["a", "b"], [{ a: '=1+1, "x"', b: null }, { a: "+234 800", b: 5 }]);
check("export file quotes text and disarms formulas", csv === 'a,b\r\n"\'=1+1, ""x""",\r\n\'+234 800,5\r\n', csv);
check("free check goes beside the enquiry address", freeCheckHookUrl("https://n.example/webhook/walkflow-business/enquiry") === "https://n.example/webhook/walkflow-business/free-check");
for (const bad of [undefined, "", "https://n.example/webhook/other", "http://n.example/webhook/walkflow-business/enquiry"]) check(`no free check hand-over for ${bad}`, freeCheckHookUrl(bad) === null);

console.log(failed ? `\n${failed} FAILED` : "\nAll CRM form checks passed.");
process.exit(failed ? 1 : 0);
