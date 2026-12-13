// The status strip and "next action" rules for a phase. No database needed.
//   node --experimental-strip-types scripts/test-offer-state.mjs
import { offerState, OFFER_STAGES } from "../src/lib/crm/offer.ts";
let pass = 0, fail = 0;
const check = (w, ok) => { ok ? pass++ : fail++; console.log(`${ok ? "PASS" : "FAIL"} ${w}`); };
const S = (...keys) => keys.map((k) => ({ step_key: k, done_at: "2026-12-01" }));
const ph = (o = {}) => ({ status: "planned", deposit_percent: 50, price_amount: 100, ...o });
const doc = (kind, status, id = "d1") => ({ kind, status, id, number: "N", created_at: "2026-12-01" });
const at = (st, steps, pays = [], docs = [], skip = false) => offerState(ph(st), steps, pays, docs, skip);
check("seven stage names", OFFER_STAGES.join("|") === "Draft|Offer sent|Approved|Deposit paid|In progress|Delivered|Paid");
check("new phase = Draft, prepare", at({}, []).stage === 0 && at({}, []).action === "prepare");
check("draft proposal found", at({}, [], [], [doc("proposal", "draft", "p1")]).draftProposal?.id === "p1");
check("sent = Offer sent, waiting", at({ status: "proposal" }, S("proposal_sent"), [], [doc("proposal", "sent")]).stage === 1 && at({ status: "proposal" }, S("proposal_sent")).action === "wait_approval");
check("approved, no contract = contract", at({ status: "approved" }, S("proposal_sent", "accepted")).action === "contract");
check("contract exists, no deposit invoice = deposit_invoice", at({}, S("accepted"), [], [doc("contract", "sent")]).action === "deposit_invoice");
check("skip contract works", at({}, S("accepted"), [], [], true).action === "deposit_invoice");
check("deposit invoiced = wait_deposit", at({}, S("accepted"), [{ kind: "deposit", document_id: "i1" }], [doc("contract", "sent")]).action === "wait_deposit");
check("void contract does not count", at({}, S("accepted"), [], [doc("contract", "void")]).action === "contract");
check("deposit paid = start", at({}, S("accepted", "deposit")).stage === 3 && at({}, S("accepted", "deposit")).action === "start");
check("build done = in progress, deliver", at({}, S("accepted", "deposit", "build")).stage === 4 && at({}, S("accepted", "deposit", "build")).action === "deliver");
check("delivered = final invoice", at({ status: "delivered" }, S("accepted", "deposit", "build")).stage === 5 && at({ status: "delivered" }, S("accepted", "deposit", "build")).action === "final_invoice");
check("final invoiced = wait_final", at({ status: "delivered" }, S("accepted", "deposit", "build"), [{ kind: "final", document_id: "i2" }]).action === "wait_final");
check("final paid = Paid, done", at({ status: "delivered" }, S("accepted", "deposit", "build", "final_payment")).stage === 6 && at({ status: "delivered" }, S("accepted", "deposit", "final_payment")).action === "done");
check("100% upfront: deposit alone is not 'Paid' before delivery", at({ deposit_percent: 100 }, S("accepted", "deposit", "final_payment")).stage === 3);
check("100% upfront delivered with nothing left = done", at({ status: "delivered", deposit_percent: 100 }, S("accepted", "deposit", "final_payment")).action === "done");
check("cancelled phase = closed", at({ status: "cancelled" }, S("accepted")).action === "closed");
check("0% deposit (auto-ticked) skips to start", at({ deposit_percent: 0 }, S("accepted", "deposit")).action === "start");
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
