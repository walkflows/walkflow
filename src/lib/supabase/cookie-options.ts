import type { CookieOptions } from "@supabase/ssr";

const IDLE_SECONDS = 7 * 24 * 60 * 60;

/**
 * Settings for the dashboard's login cookie. No Domain, so it is sent only to the address that set it
 * (admin.walkflow.tech, never walkflow.tech). The browser never talks to Supabase itself, so page scripts do not need
 * to read it (HttpOnly). It lasts 7 days from its last renewal; a removal (maxAge 0) stays a removal.
 */
export function loginCookieOptions(options: CookieOptions = {}): CookieOptions {
  return {
    ...options,
    domain: undefined,
    expires: undefined,
    path: "/",
    sameSite: "lax",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    maxAge: options.maxAge === 0 ? 0 : IDLE_SECONDS,
  };
}
