// Focused checks for the CRM form rules. Run: node scripts/test-crm.mjs (starts nothing, sends nothing).
import { check as run, checkActivity, checkContact, checkFileLink, checkLeadUpdate, checkNewLead, checkNote } from "../src/lib/crm/validate.ts";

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

console.log(failed ? `\n${failed} FAILED` : "\nAll CRM form checks passed.");
process.exit(failed ? 1 : 0);
