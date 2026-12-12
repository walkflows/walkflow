"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { trustedClientIp } from "@/lib/client-ip";
import { sharedRateLimit } from "@/lib/shared-rate-limit";
import { describeAuthError } from "@/lib/supabase/describe-auth-error";
import { createSessionClient } from "@/lib/supabase/session";
import { portalOrigin } from "@/lib/blog/config";

export type PortalLoginState = { status: "idle" | "sent" | "error"; message: string };

const WINDOW_MS = 10 * 60_000;
const memory = new Map<string, number[]>(); // fallback only, used when the shared Redis limiter is unavailable

async function tooMany(bucket: string, key: string, max: number): Promise<boolean> {
  const shared = await sharedRateLimit(bucket, key, max, WINDOW_MS / 1000);
  if (shared === "limited") return true;
  const now = Date.now();
  if (memory.size > 2_000) memory.clear();
  const id = `${bucket}:${key}`;
  const recent = (memory.get(id) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= max) return true;
  memory.set(id, [...recent, now]);
  return false;
}

/**
 * Sends a client a sign-in link. Every well-formed address gets exactly the same answer, whether or not it belongs to a
 * client, so the form never reveals who is invited. Sign-ups are off (shouldCreateUser: false): only an account that
 * Joshua added in Supabase can receive a link, and even then portal_me must find ACTIVE portal access to let them in.
 * Limits: 5 tries per visitor and 30 emails in total per 10 minutes, so the form cannot be used to flood an inbox.
 */
export async function requestPortalLink(_prev: PortalLoginState, formData: FormData): Promise<PortalLoginState> {
  const same: PortalLoginState = { status: "sent", message: "If that address has portal access, a sign-in link is on its way. It works once and expires soon. Check your inbox and spam folder, and open the link in this same browser." };
  const raw = formData.get("email");
  const email = typeof raw === "string" ? raw.trim().toLowerCase().slice(0, 254) : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { status: "error", message: "Enter a valid email address." };

  const client = trustedClientIp(await headers());
  if (await tooMany("portal-login", client, 5)) return { status: "error", message: "Too many attempts. Please wait 10 minutes and try again." };
  if (await tooMany("portal-login-send", "all", 30)) return { status: "error", message: "Too many sign-in emails were requested. Please wait 10 minutes and try again." };

  const db = await createSessionClient();
  if (!db) return { status: "error", message: "The portal is not connected yet. Please contact Joshua." };
  const { error } = await db.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false, emailRedirectTo: `${portalOrigin()}/portal/auth/callback` },
  });
  // Whatever the reason (no such account, email trouble), the visitor gets the same answer; the reason goes to the server log without the address.
  if (error) console.error(`[portal-login] sign-in email not sent: ${describeAuthError(error)}`);
  return same;
}

/** Signs the client out of this browser and returns to the sign-in page. */
export async function portalSignOut(): Promise<void> {
  const db = await createSessionClient();
  if (db) await db.auth.signOut();
  redirect("/portal/login");
}
