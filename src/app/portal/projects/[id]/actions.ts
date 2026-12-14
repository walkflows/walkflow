"use server";

import { revalidatePath } from "next/cache";
import { checkPortal } from "@/lib/portal/auth";
import { isUuid } from "@/lib/blog/validate";
import { sharedRateLimit } from "@/lib/shared-rate-limit";
import { emailClient } from "@/lib/crm/offer-email";
import { portalOrigin } from "@/lib/blog/config";

export type ApproveState = { status: "idle" | "done" | "error"; message: string; already?: boolean; invoiced?: number };

const memory = new Map<string, number[]>(); // fallback only, used when the shared limiter is unavailable
const WINDOW_MS = 10 * 60_000;
async function tooMany(email: string): Promise<boolean> {
  const shared = await sharedRateLimit("portal-approve", email, 8, WINDOW_MS / 1000);
  if (shared === "limited") return true;
  const now = Date.now();
  if (memory.size > 2_000) memory.clear();
  const recent = (memory.get(email) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= 8) return true;
  memory.set(email, [...recent, now]);
  return false;
}

/**
 * The client accepts one order (the offer is the agreement: they type their name and tick that they agree to the terms). Every rule that matters (whose phase it is, that it is shared and waiting, that the proposal
 * is the one they were shown, that it has not expired, that a second click adds nothing) is enforced by the database function
 * portal_approve_phase; this action only checks the login, tidies the input and rate-limits. The typed name is never logged.
 */
export async function approvePhase(_prev: ApproveState, formData: FormData): Promise<ApproveState> {
  const check = await checkPortal();
  if (check.status !== "ok") return { status: "error", message: "Your sign-in has ended. Please sign in again to approve." };
  const { db, me } = check.portal;

  const phase = formData.get("phase");
  const document = formData.get("document");
  const project = formData.get("project");
  const rawName = formData.get("name");
  const agree = formData.get("agree");
  const name = typeof rawName === "string" ? rawName.replace(/\s+/g, " ").trim() : "";
  if (typeof phase !== "string" || typeof document !== "string" || typeof project !== "string" || !isUuid(phase) || !isUuid(document) || !isUuid(project)) {
    return { status: "error", message: "Something went wrong with this page. Please refresh and try again." };
  }
  if (agree !== "yes") return { status: "error", message: "Please tick the box to agree to the terms." };
  if (name.length < 2 || name.length > 300) return { status: "error", message: "Please type your full name to accept." };
  if (await tooMany(me.email)) return { status: "error", message: "Too many attempts. Please wait a few minutes and try again." };

  const { data, error } = await db.rpc("portal_approve_phase", { p_phase: phase, p_document: document, p_name: name, p_agreed: true });
  if (error) {
    // Messages written for clients by the database (22023) are shown; anything else gets a calm, generic answer.
    if (error.code === "22023" && error.message) return { status: "error", message: error.message };
    if (error.code === "P0002") return { status: "error", message: "We could not find this offer. Please refresh the page." };
    console.error(`[portal-approve] not recorded (code ${error.code ?? "unknown"})`);
    return { status: "error", message: "We could not record your approval just now. Nothing was changed. Please try again, or contact Joshua." };
  }
  revalidatePath("/portal");
  revalidatePath(`/portal/projects/${project}`);
  const result = data as { approved?: boolean; already?: boolean; invoiced?: number } | null;
  if (!result?.approved) return { status: "error", message: "We could not record your approval just now. Nothing was changed. Please try again, or contact Joshua." };
  const invoiced = typeof result.invoiced === "number" ? result.invoiced : 0;
  // The invoice(s) due on acceptance were just made for them; a short email with the portal link is sent to the person who accepted (never fails the acceptance).
  if (invoiced > 0) {
    const projectName = typeof formData.get("projectName") === "string" ? String(formData.get("projectName")) : "";
    await emailClient("invoice", [{ email: me.email, name: me.name }], projectName, `${portalOrigin()}/portal/invoices`).catch(() => "failed");
  }
  return { status: "done", already: result.already === true, invoiced, message: "" };
}
