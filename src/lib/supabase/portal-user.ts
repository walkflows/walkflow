/**
 * Makes the sign-in account a client needs for the portal, when portal access is given. Server only.
 *
 * It needs SUPABASE_SERVICE_ROLE_KEY, a master key that skips every database rule. It is used for this one request only and
 * only from the admin action that has already checked the owner. Without the key nothing happens and the account is added by
 * hand in Supabase, as before. Never log the key or the email address.
 */
export const canCreatePortalUsers = (): boolean => Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.NEXT_PUBLIC_SUPABASE_URL);

export async function ensurePortalUser(email: string): Promise<"ready" | "off" | "failed"> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!key || !url) return "off";
  try {
    const res = await fetch(`${new URL(url).origin}/auth/v1/admin/users`, {
      method: "POST",
      headers: { apikey: key, "Content-Type": "application/json", ...(key.startsWith("eyJ") ? { Authorization: `Bearer ${key}` } : {}) },
      body: JSON.stringify({ email, email_confirm: true }),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) return "ready";
    const body = (await res.json().catch(() => ({}))) as { error_code?: string; code?: string | number };
    // Already there (added by hand, or access switched on again): that is what we wanted.
    if (res.status === 422 && (body.error_code === "email_exists" || body.code === "email_exists")) return "ready";
    console.error(`[portal-user] account not created: ${res.status} ${body.error_code ?? ""}`);
    return "failed";
  } catch {
    console.error("[portal-user] account not created: no answer from the sign-in service");
    return "failed";
  }
}
