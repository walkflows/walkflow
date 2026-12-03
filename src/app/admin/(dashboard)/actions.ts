"use server";

import { redirect } from "next/navigation";
import { createSessionClient } from "@/lib/supabase/session";

export async function signOut(): Promise<void> {
  const db = await createSessionClient();
  if (db) await db.auth.signOut();
  redirect("/admin/login");
}
