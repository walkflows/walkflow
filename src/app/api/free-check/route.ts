import { after, NextResponse, type NextRequest } from "next/server";
import { trustedClientIp } from "@/lib/client-ip";
import { recordFreeCheck } from "@/lib/free-check-crm";
import { freeCheckConfigured, sendFreeCheck, validateFreeCheck, type FreeCheckErrors } from "@/lib/free-check-server";
import { readLimitedText } from "@/lib/read-body";
import { sharedRateLimit } from "@/lib/shared-rate-limit";

/** GET says whether the pop-up may be shown. POST sends one request. Never logs form contents. */
export const dynamic = "force-dynamic";

export type FreeCheckResponse =
  | { ok: true; tips: "none" | "confirm" | "failed" }
  | { ok: false; code: "invalid" | "rate_limited" | "failed" | "uncertain"; fieldErrors?: FreeCheckErrors };

const reply = (body: FreeCheckResponse | { enabled: boolean }, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export function GET(): Response {
  return reply({ enabled: freeCheckConfigured() });
}

const WINDOW_MS = 10 * 60_000;
const hits = new Map<string, number[]>();
const alreadySent = new Map<string, number>(); // stops a repeat click or retry sending twice

export async function POST(request: NextRequest): Promise<Response> {
  const body = await readLimitedText(request, 2 * 1024);
  if (!body.ok) return reply({ ok: false, code: "invalid" }, 413);
  let payload: unknown;
  try {
    payload = JSON.parse(body.text);
  } catch {
    return reply({ ok: false, code: "invalid" }, 400);
  }
  const checked = validateFreeCheck(payload);
  if (!checked.ok) return reply({ ok: false, code: "invalid", fieldErrors: checked.errors }, 400);

  const client = trustedClientIp(request.headers);
  const shared = await sharedRateLimit("free-check", client, 3, WINDOW_MS / 1000);
  const now = Date.now();
  if (hits.size > 5_000) hits.clear();
  const recent = (hits.get(client) ?? []).filter((t) => now - t < WINDOW_MS);
  if (shared === "limited" || recent.length >= 3) return reply({ ok: false, code: "rate_limited" }, 429);
  hits.set(client, [...recent, now]);

  if (alreadySent.size > 5_000) alreadySent.clear();
  const key = `${checked.data.email.toLowerCase()}|${checked.data.website.toLowerCase()}|${checked.data.marketing}`;
  if (now - (alreadySent.get(key) ?? 0) < WINDOW_MS) return reply({ ok: true, tips: checked.data.marketing ? "confirm" : "none" });

  const result = await sendFreeCheck(checked.data);
  if (result.kind === "sent") {
    after(() => recordFreeCheck(checked.data)); // into the CRM too, without making the visitor wait
    if (result.tips !== "failed") alreadySent.set(key, now);
    return reply({ ok: true, tips: result.tips });
  }
  if (result.kind === "uncertain") return reply({ ok: false, code: "uncertain" }, 504);
  return reply({ ok: false, code: "failed" }, 503);
}
