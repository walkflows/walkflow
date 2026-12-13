// The offer/invoice email, tested against a LOCAL stand-in for Brevo. No email is sent.
//   node --experimental-strip-types scripts/test-offer-email.mjs
import { createServer } from "node:http";
import { buildOfferEmail, emailClient } from "../src/lib/crm/offer-email.ts";

const calls = [];
const brevo = createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => { calls.push({ key: req.headers["api-key"], body: JSON.parse(raw) }); res.writeHead(raw.includes("fail@") ? 500 : 201).end("{}"); });
});
await new Promise((r) => brevo.listen(4602, "127.0.0.1", r));
let pass = 0, fail = 0;
const check = (w, ok) => { ok ? pass++ : fail++; console.log(`${ok ? "PASS" : "FAIL"} ${w}`); };
const url = "https://portal.walkflow.tech";
const people = [{ email: "a@client.example", name: "Sam Client" }];

delete process.env.BREVO_API_KEY; delete process.env.BREVO_SENDER_EMAIL;
check("not configured: nothing sent, reported honestly", (await emailClient("offer", people, "Site", url)) === "not-configured" && calls.length === 0);
process.env.BREVO_API_KEY = "k"; process.env.BREVO_SENDER_EMAIL = "hello@walkflow.example"; process.env.BREVO_TEST_BASE_URL = "http://127.0.0.1:4602";
check("no recipient: nothing sent", (await emailClient("offer", [], "Site", url)) === "no-recipient" && (await emailClient("offer", [{ email: "bad", name: null }], "Site", url)) === "no-recipient" && calls.length === 0);
check("sent", (await emailClient("offer", people, "Alpha site", url)) === "sent" && calls.length === 1);
const c = calls[0];
check("key and sender used, one recipient", c.key === "k" && c.body.sender.email === "hello@walkflow.example" && c.body.to.length === 1 && c.body.to[0].email === "a@client.example");
check("email has the link, project name and first name, and no money words", /portal\.walkflow\.tech/.test(c.body.textContent) && /Alpha site/.test(c.body.textContent) && /^Hi Sam,/.test(c.body.textContent) && !/\$|price|deposit|USD/i.test(c.body.textContent));
check("two people = two separate emails (nobody sees the other's address)", (await emailClient("invoice", [...people, { email: "b@client.example", name: null }], "Site", url)) === "sent" && calls.length === 3 && calls[1].body.to.length === 1 && calls[2].body.to.length === 1 && /Hi there,/.test(calls[2].body.textContent));
check("provider failure is reported, not hidden", (await emailClient("offer", [{ email: "fail@client.example", name: null }], "Site", url)) === "failed");
const odd = buildOfferEmail("offer", { email: "a@b.co", name: "Eve\nBcc: x@y.z" }, "P\r\nBcc: z", url);
check("control characters removed; the subject is fixed text", !/[\r\n]/.test(odd.subject) && !/Eve\n|\r/.test(odd.text) && odd.text.split("\n")[0].startsWith("Hi ") && odd.subject === "Your offer from WALKFLOW is ready");
brevo.close();
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
