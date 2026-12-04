import { NextResponse, type NextRequest } from "next/server";
import { createSessionClient } from "@/lib/supabase/session";
import { isAdminEmail, redirectUrl } from "@/lib/blog/config";

export const dynamic = "force-dynamic";

/**
 * The sign-in link lands here with a one-time code (default email link; open it in the same browser you asked from)
 * or a one-time token_hash (works in any browser, if the Supabase email template is switched to that style).
 * Either way the signed-in email must be the admin's, otherwise the login is dropped again.
 */
export async function GET(request: NextRequest) {
  const login = (reason: string) => NextResponse.redirect(redirectUrl(`/admin/login?error=${reason}`, request.url));
  const code = request.nextUrl.searchParams.get("code");
  const tokenHash = request.nextUrl.searchParams.get("token_hash");
  const type = request.nextUrl.searchParams.get("type");
  if (!code && !(tokenHash && (type === "magiclink" || type === "email"))) return login("link");

  const db = await createSessionClient();
  if (!db) return login("config");
  const { data, error } = code ? await db.auth.exchangeCodeForSession(code) : await db.auth.verifyOtp({ token_hash: tokenHash ?? "", type: type === "email" ? "email" : "magiclink" });
  if (error || !data.user) return login("link");
  if (!isAdminEmail(data.user.email)) {
    await db.auth.signOut();
    return login("denied");
  }
  return NextResponse.redirect(redirectUrl("/admin/today", request.url));
}
