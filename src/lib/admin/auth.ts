import { redirect } from "next/navigation";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createSessionClient } from "@/lib/supabase/session";
import { isAdminEmail } from "@/lib/blog/config";

export type AdminContext = { db: SupabaseClient; user: User };

/**
 * The real admin check. Call it at the top of EVERY admin page, server action and admin API route
 * (a layout check alone is not enough: server actions can be called without rendering the layout).
 * getUser() asks Supabase to validate the login each time, so a copied or expired cookie is refused.
 * Returns null when not signed in as the one allowed email.
 */
export async function getAdmin(): Promise<AdminContext | null> {
  const db = await createSessionClient();
  if (!db) return null;
  const { data, error } = await db.auth.getUser();
  if (error || !data.user || !isAdminEmail(data.user.email)) return null;
  return { db, user: data.user };
}

/** For pages: send anyone else to the login page. */
export async function requireAdmin(): Promise<AdminContext> {
  const admin = await getAdmin();
  if (!admin) redirect("/admin/login");
  return admin;
}
