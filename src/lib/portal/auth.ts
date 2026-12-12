import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSessionClient } from "@/lib/supabase/session";
import type { PortalMe } from "./types";

export type PortalContext = { db: SupabaseClient; me: PortalMe };

export type PortalCheck = { status: "ok"; portal: PortalContext } | { status: "signed-out" } | { status: "no-access" } | { status: "unconfigured" };

/**
 * The real client check. Call it at the top of EVERY portal page and server action (a layout check alone is not enough).
 * getUser() asks Supabase to validate the login each time; portal_me then confirms the signed-in email has ACTIVE portal
 * access, so a login that exists but was never invited (or was switched off) gets nothing.
 */
export async function checkPortal(): Promise<PortalCheck> {
  const db = await createSessionClient();
  if (!db) return { status: "unconfigured" };
  const { data, error } = await db.auth.getUser();
  if (error || !data.user) return { status: "signed-out" };
  const me = await db.rpc("portal_me");
  if (me.error || !me.data) return { status: "no-access" };
  return { status: "ok", portal: { db, me: me.data as PortalMe } };
}

/** For pages: anyone who is not an invited, active client goes to the portal sign-in page. */
export async function requirePortal(): Promise<PortalContext> {
  const check = await checkPortal();
  if (check.status === "ok") return check.portal;
  redirect(check.status === "no-access" ? "/portal/login?error=access" : "/portal/login");
}
