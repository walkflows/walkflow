/**
 * Server side of the free website check pop-up. Brevo does two separate jobs:
 *  1. emails the request to WALKFLOW (success is reported only if Brevo accepts it);
 *  2. only if the visitor ticked the optional box, starts Brevo's double opt-in,
 *     so nobody joins the marketing list without confirming from their own inbox.
 * BREVO_API_KEY is server-only and form contents are never logged.
 */
import { firstName } from "@/lib/first-name";

const SOURCES = { popup: "Website pop-up", "real-estate": "Real estate ad page" } as const;
export type FreeCheckSource = keyof typeof SOURCES;
export type FreeCheck = { name: string; email: string; website: string; marketing: boolean; source: FreeCheckSource; sourcePage?: string };
export type FreeCheckErrors = Partial<Record<"name" | "email" | "website", string>>;

const FIELDS = ["name", "email", "website", "marketing", "hpField", "source", "sourcePage"];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const hasControl = (s: string) => Array.from(s).some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127);

const sourcePage = (value: unknown) => (typeof value === "string" && /^\/[A-Za-z0-9/_\-.?=&%]{0,199}$/.test(value) ? value : undefined);

export function validateFreeCheck(body: unknown): { ok: true; data: FreeCheck } | { ok: false; errors: FreeCheckErrors } {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return { ok: false, errors: {} };
  const b = body as Record<string, unknown>;
  if (Object.keys(b).some((k) => !FIELDS.includes(k))) return { ok: false, errors: {} };
  if (b.hpField !== undefined && b.hpField !== "") return { ok: false, errors: {} };

  const errors: FreeCheckErrors = {};
  const text = (key: keyof FreeCheckErrors, message: string, max: number) => {
    const value = b[key];
    const t = typeof value === "string" ? value.trim() : "";
    if (!t || t.length > max || hasControl(t)) errors[key] = message;
    return t;
  };
  const name = text("name", "Please enter your name.", 120);
  const email = text("email", "Please enter a valid email address.", 254);
  if (!EMAIL_RE.test(email)) errors.email = "Please enter a valid email address.";
  const website = text("website", "Please enter your website address.", 200);
  if (/\s/.test(website) || !website.includes(".")) errors.website = "Please enter a website address, for example yourbusiness.com.";

  const source = b.source === undefined ? "popup" : b.source;
  if (typeof source !== "string" || !Object.hasOwn(SOURCES, source)) return { ok: false, errors: {} };

  return Object.keys(errors).length
    ? { ok: false, errors }
    : { ok: true, data: { name, email, website, marketing: b.marketing === true, source: source as FreeCheckSource, ...(sourcePage(b.sourcePage) ? { sourcePage: sourcePage(b.sourcePage) } : {}) } };
}

function config() {
  const { BREVO_API_KEY: key, BREVO_SENDER_EMAIL: sender, BREVO_NOTIFY_EMAIL: notify } = process.env;
  const listId = Number(process.env.BREVO_LIST_ID);
  const templateId = Number(process.env.BREVO_DOI_TEMPLATE_ID);
  if (!key || !sender || !notify || !(listId > 0) || !(templateId > 0)) return null;
  // The override exists only for the local stand-in used by scripts/test-free-check.mjs.
  const testBase = process.env.BREVO_TEST_BASE_URL;
  const base = testBase && /^http:\/\/127\.0\.0\.1(:\d+)?$/.test(testBase) ? testBase : "https://api.brevo.com";
  return { key, sender, notify, listId, templateId, base };
}

export const freeCheckConfigured = (): boolean => config() !== null;

export type SendResult =
  | { kind: "sent"; tips: "none" | "confirm" | "failed" }
  | { kind: "failed" }
  | { kind: "uncertain" }
  | { kind: "not-configured" };

export async function sendFreeCheck(data: FreeCheck): Promise<SendResult> {
  const c = config();
  if (!c) return { kind: "not-configured" };
  const post = (path: string, body: unknown) =>
    fetch(c.base + path, {
      method: "POST",
      headers: { "api-key": c.key, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });

  try {
    const res = await post("/v3/smtp/email", {
      sender: { email: c.sender, name: "WALKFLOW" },
      to: [{ email: c.notify }],
      replyTo: { email: data.email },
      subject: `New free website check request (${SOURCES[data.source]})`,
      textContent: `From: ${SOURCES[data.source]}\nName: ${data.name}\nEmail: ${data.email}\nWebsite: ${data.website}\nAsked for email tips: ${data.marketing ? "Yes (needs to confirm by email)" : "No"}`,
    });
    if (!res.ok) return { kind: "failed" };
  } catch {
    return { kind: "uncertain" };
  }

  if (!data.marketing) return { kind: "sent", tips: "none" };
  try {
    const res = await post("/v3/contacts/doubleOptinConfirmation", {
      email: data.email,
      attributes: { FIRSTNAME: firstName(data.name) },
      includeListIds: [c.listId],
      templateId: c.templateId,
      redirectionUrl: "https://walkflow.tech/",
    });
    return { kind: "sent", tips: res.ok ? "confirm" : "failed" };
  } catch {
    return { kind: "sent", tips: "failed" };
  }
}
