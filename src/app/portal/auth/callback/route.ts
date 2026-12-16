import { NextResponse, type NextRequest } from "next/server";
import { createSessionClient } from "@/lib/supabase/session";
import { portalRedirectUrl } from "@/lib/blog/config";

export const dynamic = "force-dynamic";

/**
 * The sign-in link lands here with a one-time code (open it in the same browser you asked from) or a one-time token_hash.
 * Either way the signed-in email must have ACTIVE portal access (portal_me), otherwise the login is dropped again.
 */
export async function GET(request: NextRequest) {
  const login = (reason: string) => NextResponse.redirect(portalRedirectUrl(`/portal/login?error=${reason}`, request.url));
  const code = request.nextUrl.searchParams.get("code");
  const tokenHash = request.nextUrl.searchParams.get("token_hash");
  const type = request.nextUrl.searchParams.get("type");
  if (!code && !(tokenHash && (type === "magiclink" || type === "email"))) return login("link");

  // A token link works in any browser. It is only used up when the person presses "Sign in" on the next page,
  // so an email scanner that opens links cannot spend it first.
  if (!code) return NextResponse.redirect(portalRedirectUrl(`/portal/auth/confirm?${new URLSearchParams({ token_hash: tokenHash ?? "", type: type ?? "" })}`, request.url));

  const db = await createSessionClient();
  if (!db) return login("config");
  const { data, error } = await db.auth.exchangeCodeForSession(code);
  if (error || !data.user) return login("link");

  const me = await db.rpc("portal_me");
  if (me.error || !me.data) {
    await db.auth.signOut();
    return login("access");
  }
  await db.rpc("portal_touch"); // "last seen"; a failure here must not stop the sign-in
  return NextResponse.redirect(portalRedirectUrl("/portal", request.url));
}
