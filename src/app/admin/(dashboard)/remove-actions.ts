"use server";

import { revalidatePath } from "next/cache";
import { getAdmin } from "@/lib/admin/auth";
import { isUuid } from "@/lib/blog/validate";
import { removeActions, removeKinds, type ClientHolds, type RemoveAction, type RemoveKind, type RemoveResult } from "@/lib/crm/remove";

const NOT_ALLOWED = "Your session has ended. Please sign in again.";
const DB_ERROR = "Nothing was changed. Please try again.";
const NOT_SET_UP = "Run supabase/migrations/0039 and 0040 in the Supabase SQL Editor first.";
const goodIds = (ids: unknown): ids is string[] => Array.isArray(ids) && ids.length > 0 && ids.length <= 500 && ids.every((id) => typeof id === "string" && isUuid(id));

const failure = (error: { code?: string; message?: string }): RemoveResult => ({
  ok: false,
  error: error.code === "P0001" && error.message ? error.message : error.code === "PGRST202" || error.code === "42883" ? NOT_SET_UP : DB_ERROR,
});

/** Delete, archive, void or restore. The database decides what is allowed and reports anything it kept, with the reason. */
export async function removeItems(action: RemoveAction, kind: RemoveKind, ids: string[]): Promise<RemoveResult> {
  const admin = await getAdmin();
  if (!admin) return { ok: false, error: NOT_ALLOWED };
  if (!removeActions.includes(action) || !removeKinds.includes(kind) || !goodIds(ids)) return { ok: false, error: DB_ERROR };
  const { data, error } = await admin.db.rpc("crm_remove", { p_action: action, p_kind: kind, p_ids: ids });
  if (error) return failure(error);
  revalidatePath("/admin", "layout");
  return { ok: true, ...(data as { done: number; kept: { name: string; why: string }[] }) };
}

/** What each client has, shown before deleting them. */
export async function clientHolds(ids: string[]): Promise<ClientHolds[] | null> {
  const admin = await getAdmin();
  if (!admin || !goodIds(ids)) return null;
  const { data, error } = await admin.db.rpc("crm_client_holds_list", { p_ids: ids });
  return error ? null : (data as ClientHolds[]);
}

export async function deleteTestData(ids: string[]): Promise<RemoveResult> {
  const admin = await getAdmin();
  if (!admin) return { ok: false, error: NOT_ALLOWED };
  if (!goodIds(ids)) return { ok: false, error: DB_ERROR };
  const { data, error } = await admin.db.rpc("crm_test_delete", { p_ids: ids });
  if (error) return failure(error);
  revalidatePath("/admin", "layout");
  return { ok: true, ...(data as { done: number; kept: { name: string; why: string }[] }) };
}

/** Deletes every money and care plan record. The database refuses it once "Real clients are in the CRM" is on. */
export async function clearMoneyCare(): Promise<RemoveResult> {
  const admin = await getAdmin();
  if (!admin) return { ok: false, error: NOT_ALLOWED };
  const { data, error } = await admin.db.rpc("crm_money_care_clear");
  if (error) return failure(error);
  revalidatePath("/admin", "layout");
  const s = data as { documents: number; payments: number; care_plans: number };
  return { ok: true, done: s.documents + s.payments + s.care_plans, kept: [] };
}

/** The "Real clients are in the CRM" switch. */
export async function setRealClientsIn(on: boolean): Promise<RemoveResult> {
  const admin = await getAdmin();
  if (!admin) return { ok: false, error: NOT_ALLOWED };
  if (typeof on !== "boolean") return { ok: false, error: DB_ERROR };
  const { error } = await admin.db.rpc("crm_real_clients_set", { p_on: on });
  if (error) return failure(error);
  revalidatePath("/admin", "layout");
  return { ok: true, done: 1, kept: [] };
}
