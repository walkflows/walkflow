import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { supabaseAnonKey, supabaseConfigured, supabaseUrl } from "@/lib/blog/config";
import { loginCookieOptions } from "./cookie-options";

/**
 * Supabase client that acts AS the signed-in visitor (the admin), using the login cookie.
 * Server-only: the browser never talks to Supabase directly, so no Supabase address or key
 * needs adding to the Content-Security-Policy connect-src. Returns null when not configured.
 */
export async function createSessionClient() {
  if (!supabaseConfigured()) return null;
  const cookieStore = await cookies();
  return createServerClient(supabaseUrl(), supabaseAnonKey(), {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) cookieStore.set(name, value, loginCookieOptions(options));
        } catch {
          // Called from a Server Component, which cannot set cookies. proxy.ts refreshes the login instead.
        }
      },
    },
  });
}
