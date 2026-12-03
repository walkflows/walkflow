"use server";

import { headers } from "next/headers";
import { trustedClientIp } from "@/lib/client-ip";
import { sharedRateLimit } from "@/lib/shared-rate-limit";
import { describeAuthError } from "@/lib/supabase/describe-auth-error";
import { createSessionClient } from "@/lib/supabase/session";
import { adminOrigin, isAdminEmail } from "@/lib/blog/config";

export type LoginState = { status: "idle" | "sent" | "error"; message: string };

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
 * Sends the admin a sign-in link. Wrong addresses get exactly the same answer as the right one and no email is
 * sent, so the form never reveals which address is allowed. Limits: 5 tries per visitor and 5 emails in total per
 * 10 minutes, so the form cannot be used to flood the admin's inbox.
 */
export async function requestLoginLink(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const same: LoginState = { status: "sent", message: "If that address is allowed, a sign-in link is on its way. It works once and expires soon. Check your inbox and spam folder." };
  const raw = formData.get("email");
  const email = typeof raw === "string" ? raw.trim().toLowerCase().slice(0, 254) : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { status: "error", message: "Enter a valid email address." };

  const client = trustedClientIp(await headers());
  if (await tooMany("admin-login", client, 5)) return { status: "error", message: "Too many attempts. Please wait 10 minutes and try again." };

  if (!isAdminEmail(email)) return same;
  if (await tooMany("admin-login-send", "all", 5)) return { status: "error", message: "Too many sign-in emails were requested. Please wait 10 minutes and try again." };

  const db = await createSessionClient();
  if (!db) return { status: "error", message: "The dashboard is not connected to its database yet." };
  const { error } = await db.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false, emailRedirectTo: `${adminOrigin()}/admin/auth/callback` },
  });
  if (error) {
    // The visitor gets a general message; the real reason goes to the server log, without the email address.
    console.error(`[admin-login] sign-in email failed: ${describeAuthError(error)}`);
    return { status: "error", message: "The sign-in email could not be sent. Please try again in a few minutes." };
  }
  return same;
}
