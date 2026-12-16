"use server";

import { redirect } from "next/navigation";
import { createSessionClient } from "@/lib/supabase/session";

/** Uses the one-time token from the email, then checks that this email has ACTIVE portal access. */
export async function confirmPortalLink(formData: FormData): Promise<void> {
  const tokenHash = formData.get("token_hash");
  const type = formData.get("type");
  if (typeof tokenHash !== "string" || !tokenHash || tokenHash.length > 500 || (type !== "magiclink" && type !== "email")) redirect("/portal/login?error=link");
  const db = await createSessionClient();
  if (!db) redirect("/portal/login?error=config");
  const { data, error } = await db.auth.verifyOtp({ token_hash: tokenHash, type });
  if (error || !data.user) redirect("/portal/login?error=link");
  const me = await db.rpc("portal_me");
  if (me.error || !me.data) {
    await db.auth.signOut();
    redirect("/portal/login?error=access");
  }
  await db.rpc("portal_touch"); // "last seen"; a failure here must not stop the sign-in
  redirect("/portal");
}
