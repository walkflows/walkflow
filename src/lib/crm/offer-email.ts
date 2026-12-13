/**
 * The short email that tells a client something is waiting in their portal. It carries a link and the project name only:
 * no prices, no scope, no documents. Sent through Brevo with the same server-only settings the website pop-up uses
 * (BREVO_API_KEY, BREVO_SENDER_EMAIL). Addresses and names are never logged. Dependency-free on purpose so it can be tested alone.
 */
export type OfferEmailKind = "offer" | "invoice";
export type Person = { email: string; name: string | null };
export type OfferEmailOutcome = "sent" | "not-configured" | "no-recipient" | "failed";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const clean = (s: string, max: number) => Array.from(s).filter((c) => c.charCodeAt(0) >= 32 && c.charCodeAt(0) !== 127).join("").trim().slice(0, max);

export function buildOfferEmail(kind: OfferEmailKind, person: Person, projectName: string, portalUrl: string): { subject: string; text: string } {
  const first = clean(person.name ?? "", 60).split(/\s+/)[0] || "there";
  const project = clean(projectName, 120) || "your project";
  const what = kind === "offer" ? "A new offer for" : "A new invoice for";
  return {
    subject: kind === "offer" ? "Your offer from WALKFLOW is ready" : "Your invoice from WALKFLOW is ready",
    text: `Hi ${first},\n\n${what} ${project} is ready for you in your WALKFLOW client portal:\n\n${portalUrl}\n\nSign in with this email address and we will send you a one-time link. If you have any questions, just reply to this email.\n\nJoshua\nWALKFLOW`,
  };
}

export async function emailClient(kind: OfferEmailKind, people: Person[], projectName: string, portalUrl: string): Promise<OfferEmailOutcome> {
  const { BREVO_API_KEY: key, BREVO_SENDER_EMAIL: sender } = process.env;
  if (!key || !sender) return "not-configured";
  const to = people.filter((p) => typeof p.email === "string" && EMAIL_RE.test(p.email) && p.email.length <= 254);
  if (to.length === 0) return "no-recipient";
  // The override exists only for the local stand-in used by the test script.
  const testBase = process.env.BREVO_TEST_BASE_URL;
  const base = testBase && /^http:\/\/127\.0\.0\.1(:\d+)?$/.test(testBase) ? testBase : "https://api.brevo.com";
  let failures = 0;
  for (const person of to) {
    const { subject, text } = buildOfferEmail(kind, person, projectName, portalUrl);
    try {
      const res = await fetch(`${base}/v3/smtp/email`, {
        method: "POST",
        headers: { "api-key": key, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ sender: { email: sender, name: "WALKFLOW" }, to: [{ email: person.email }], replyTo: { email: sender }, subject, textContent: text }),
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) failures++;
    } catch {
      failures++;
    }
  }
  return failures === 0 ? "sent" : "failed";
}
