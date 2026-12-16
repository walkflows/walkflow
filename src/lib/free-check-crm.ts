/**
 * Also records a free-check request in the CRM, through the same n8n server and secret as the enquiry form
 * (…/walkflow-business/enquiry -> …/walkflow-business/free-check). Best effort: the request has already been
 * emailed to WALKFLOW when this runs, so a failure here is never shown to the visitor. Contents are not logged.
 * No imports on purpose, so scripts/test-crm.mjs can run this file directly.
 */
export function freeCheckHookUrl(enquiryUrl: string | undefined): string | null {
  if (!enquiryUrl || !/\/enquiry$/.test(enquiryUrl)) return null;
  const local = process.env.ENQUIRY_TEST_RECEIVER === "1" && /^http:\/\/127\.0\.0\.1(:\d+)?\//.test(enquiryUrl);
  return /^https:\/\//.test(enquiryUrl) || local ? enquiryUrl.replace(/\/enquiry$/, "/free-check") : null;
}

export async function recordFreeCheck(data: { name: string; email: string; website: string; marketing: boolean; source: string; sourcePage?: string }): Promise<boolean> {
  const url = freeCheckHookUrl(process.env.N8N_ENQUIRY_WEBHOOK_URL);
  const secret = process.env.N8N_ENQUIRY_SECRET;
  if (!url || !secret) return false;
  const { name, email, website, marketing, source, sourcePage } = data;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-WalkFlow-Secret": secret },
      body: JSON.stringify({ name, email, website, marketing, source, sourcePage }),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
