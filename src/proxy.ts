import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { portalRedirectUrl, redirectUrl, supabaseAnonKey, supabaseConfigured, supabaseUrl } from "@/lib/blog/config";
import { loginCookieOptions } from "@/lib/supabase/cookie-options";

/**
 * Runs only for /admin and /portal pages. It (1) refreshes the login cookie, which Server Components cannot do,
 * and (2) sends anyone who is not signed in to the matching login page (the dashboard's, or the client portal's). This is a convenience check only: every admin
 * page, action and API route checks the admin again on the server (src/lib/admin/auth.ts).
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  if (!supabaseConfigured()) return response; // pages explain that the dashboard is not configured yet

  const supabase = createServerClient(supabaseUrl(), supabaseAnonKey(), {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of list) response.cookies.set(name, value, loginCookieOptions(options));
      },
    },
  });

  const { data } = await supabase.auth.getUser();
  const path = request.nextUrl.pathname;
  const portal = path === "/portal" || path.startsWith("/portal/");
  const open = portal ? path === "/portal/login" || path.startsWith("/portal/auth/") : path === "/admin/login" || path.startsWith("/admin/auth/");
  if (!data.user && !open) {
    return NextResponse.redirect(portal ? portalRedirectUrl("/portal/login", request.url) : redirectUrl("/admin/login", request.url));
  }
  return response;
}

export const config = { matcher: ["/admin/:path*", "/portal/:path*"] };
