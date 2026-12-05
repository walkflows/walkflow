// Free website check, tested against a LOCAL stand-in for Brevo. No email is sent.
//   npm run build && node scripts/test-free-check.mjs
import { createServer } from "node:http";
import { spawn } from "node:child_process";

const SITE = "http://127.0.0.1:3101";
const calls = [];
const brevo = createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    calls.push({ path: req.url, key: req.headers["api-key"], body: JSON.parse(raw) });
    res.writeHead(raw.includes("fail.example") ? 500 : 201).end("{}");
  });
});
await new Promise((r) => brevo.listen(4601, "127.0.0.1", r));

let pass = 0, fail = 0;
const check = (what, ok) => {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "PASS" : "FAIL"} ${what}`);
};

async function run(env, tests) {
  const next = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", "3101", "-H", "127.0.0.1"], { env: { ...process.env, ...env }, stdio: "ignore" });
  for (let i = 0; i < 60; i++) {
    try {
      await fetch(SITE + "/api/free-check");
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  try {
    await tests();
  } finally {
    const gone = new Promise((r) => next.once("exit", r));
    next.kill();
    await gone;
  }
}
let ip = 0;
const send = async (body, client = `10.0.0.${++ip}`) => {
  const res = await fetch(SITE + "/api/free-check", { method: "POST", headers: { "Content-Type": "application/json", "x-test-ip": client }, body: JSON.stringify(body) });
  return { status: res.status, json: await res.json() };
};
const enabled = async () => (await (await fetch(SITE + "/api/free-check")).json()).enabled;
const base = { name: "Test Person", email: "a@example.com", website: "example.com", marketing: false, hpField: "" };

await run({ BREVO_API_KEY: "" }, async () => {
  check("hidden when unconfigured", (await enabled()) === false);
  const r = await send(base);
  check("unconfigured never reports success", r.status === 503 && r.json.ok === false);
});

const configured = {
  BREVO_API_KEY: "test-key",
  BREVO_SENDER_EMAIL: "s@example.com",
  BREVO_NOTIFY_EMAIL: "n@example.com",
  BREVO_LIST_ID: "2",
  BREVO_DOI_TEMPLATE_ID: "3",
  BREVO_TEST_BASE_URL: "http://127.0.0.1:4601",
  CLIENT_IP_HEADER: "x-test-ip",
  REDIS_URL: "",
};
await run(configured, async () => {
  check("shown when configured", (await enabled()) === true);
  check("bad email refused", (await send({ ...base, email: "nope" })).status === 400);
  check("unexpected field refused", (await send({ ...base, extra: 1 })).status === 400);
  check("honeypot refused", (await send({ ...base, hpField: "x" })).status === 400);
  check("nothing sent for refused input", calls.length === 0);
  let r = await send(base);
  check("request sent without marketing", r.json.ok === true && r.json.tips === "none" && calls.length === 1 && calls[0].path === "/v3/smtp/email" && calls[0].key === "test-key");
  r = await send(base);
  check("repeat is not sent twice", r.json.ok === true && calls.length === 1);
  r = await send({ ...base, email: "b@example.com", marketing: true });
  check("ticked box starts double opt-in", r.json.tips === "confirm" && calls.at(-1).path === "/v3/contacts/doubleOptinConfirmation");
  r = await send({ ...base, website: "fail.example" });
  check("Brevo failure is not success", r.status === 503 && r.json.ok === false);
  check("unknown source refused", (await send({ ...base, source: "other" })).status === 400);
  r = await send({ ...base, email: "c@example.com", source: "real-estate" });
  check("ad page source is named in the notification", r.json.ok === true && calls.at(-1).body.subject.includes("Real estate ad page"));
  let last;
  for (let i = 0; i < 4; i++) last = await send({ ...base, email: `r${i}@example.com` }, "10.9.9.9");
  check("rate limited", last.status === 429);
});

// The hand-over to the CRM, against a local stand-in for n8n.
const hooks = [];
let hookStatus = 200;
const n8n = createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    hooks.push({ path: req.url, secret: req.headers["x-walkflow-secret"], body: JSON.parse(raw) });
    res.writeHead(hookStatus).end("{}");
  });
});
await new Promise((r) => n8n.listen(4602, "127.0.0.1", r));
const arrived = async (count) => {
  for (let i = 0; i < 40 && hooks.length < count; i++) await new Promise((r) => setTimeout(r, 100));
  return hooks.length === count;
};
await run({ ...configured, N8N_ENQUIRY_WEBHOOK_URL: "http://127.0.0.1:4602/webhook/walkflow-business/enquiry", N8N_ENQUIRY_SECRET: "test-secret", ENQUIRY_TEST_RECEIVER: "1" }, async () => {
  let r = await send({ ...base, email: "d@example.com" });
  check("a sent request is also handed to the CRM", r.json.ok === true && (await arrived(1)) && hooks[0].path === "/webhook/walkflow-business/free-check" && hooks[0].secret === "test-secret" && hooks[0].body.email === "d@example.com" && !("hpField" in hooks[0].body));
  r = await send({ ...base, website: "fail.example", email: "e@example.com" });
  await new Promise((res) => setTimeout(res, 500));
  check("a request that was not sent is not handed over", r.json.ok === false && hooks.length === 1);
  hookStatus = 500;
  r = await send({ ...base, email: "f@example.com" });
  check("a CRM problem never shows the visitor an error", r.json.ok === true && (await arrived(2)));
});
n8n.close();

brevo.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
