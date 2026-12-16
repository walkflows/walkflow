/**
 * Blog + admin settings read from the environment (never from code).
 * NEXT_PUBLIC_SUPABASE_* are baked in at build time, so on the VPS they must be in build.env as well as web.env.
 * Only the public (anon) key is used by the website. The service-role key is used only in lib/supabase/portal-user.ts (optional), nowhere else:
 * every admin write runs as the signed-in admin and is limited by Row Level Security.
 */
/**
 * The project address, e.g. https://abcdefgh.supabase.co. If the value was copied with extra path text after it
 * (such as /rest/v1/), only the address part is used. Anything that is not a *.supabase.co address gives "" (= not configured).
 */
export const supabaseUrl = (): string => {
  try {
    const u = new URL((process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim());
    return u.protocol === "https:" && /^[a-z0-9-]+\.supabase\.co$/.test(u.hostname) ? `https://${u.hostname}` : "";
  } catch {
    return "";
  }
};
export const supabaseAnonKey = (): string => (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim();

export const supabaseConfigured = (): boolean => supabaseUrl() !== "" && supabaseAnonKey().length > 20;

/** The single address allowed into /admin. Empty = nobody can sign in. */
export const adminEmail = (): string => (process.env.ADMIN_EMAIL ?? "").trim().toLowerCase();

export const isAdminEmail = (email: string | null | undefined): boolean => {
  const allowed = adminEmail();
  return allowed.length > 3 && !!email && email.trim().toLowerCase() === allowed;
};

/** Public storage address of the blog images bucket. Only images served from here are allowed inside posts. */
export const blogImageBase = (): string => (supabaseConfigured() ? `${supabaseUrl()}/storage/v1/object/public/blog-images/` : "");

/** The public website's address. */
export const siteOrigin = (): string => {
  const fromEnv = (process.env.NEXT_PUBLIC_SITE_URL ?? "").trim().replace(/\/+$/, "");
  if (/^https?:\/\/[^\s/]+$/.test(fromEnv)) return process.env.NODE_ENV === "production" && fromEnv.includes("localhost") ? "https://walkflow.tech" : fromEnv;
  return process.env.NODE_ENV === "production" ? "https://walkflow.tech" : "http://localhost:3000";
};


/**
 * Where the private dashboard lives, e.g. https://admin.walkflow.tech (server-only setting ADMIN_SITE_URL).
 * Unset = the same address as the site, so localhost needs nothing extra.
 */
export const adminOrigin = (): string => {
  const fromEnv = (process.env.ADMIN_SITE_URL ?? "").trim().replace(/\/+$/, "");
  const usable = /^https?:\/\/[^\s/]+$/.test(fromEnv) && !(process.env.NODE_ENV === "production" && fromEnv.includes("localhost"));
  return usable ? fromEnv : siteOrigin();
};

/** Absolute URL for a dashboard redirect. In production it always uses the real dashboard address (never an internal host seen behind the proxy). */
export const redirectUrl = (path: string, requestUrl: string): URL => new URL(path, process.env.NODE_ENV === "production" ? adminOrigin() : requestUrl);

/**
 * Where the client portal lives, e.g. https://portal.walkflow.tech (server-only setting PORTAL_SITE_URL).
 * Unset in production = https://portal.walkflow.tech; unset elsewhere = the same address as the site, so localhost needs nothing extra.
 */
export const portalOrigin = (): string => {
  const fromEnv = (process.env.PORTAL_SITE_URL ?? "").trim().replace(/\/+$/, "");
  const usable = /^https?:\/\/[^\s/]+$/.test(fromEnv) && !(process.env.NODE_ENV === "production" && fromEnv.includes("localhost"));
  if (usable) return fromEnv;
  return process.env.NODE_ENV === "production" ? "https://portal.walkflow.tech" : siteOrigin();
};

/** Absolute URL for a portal redirect. In production it always uses the real portal address (never an internal host seen behind the proxy). */
export const portalRedirectUrl = (path: string, requestUrl: string): URL => new URL(path, process.env.NODE_ENV === "production" ? portalOrigin() : requestUrl);
