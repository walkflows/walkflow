"use server";

import { createPublicClient } from "@/lib/supabase/public";

export type UnsubscribeOutcome = "idle" | "done" | "invalid" | "error";

/** Runs only when the person presses the button. Success is reported only when the database confirms it. */
export async function confirmUnsubscribe(_prev: UnsubscribeOutcome, form: FormData): Promise<UnsubscribeOutcome> {
  const token = String(form.get("token") ?? "");
  if (!/^[0-9a-f]{64}$/.test(token)) return "invalid";
  const db = createPublicClient();
  if (!db) return "error";
  try {
    const { data, error } = await db.rpc("crm_unsubscribe", { p_token: token });
    if (error) return "error";
    return data && typeof data === "object" && (data as { ok?: boolean }).ok === true ? "done" : "invalid";
  } catch {
    return "error";
  }
}
