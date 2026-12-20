/** Delete, archive and void (supabase/migrations/0039_crm_delete_void_archive.sql). */
export const removeActions = ["delete", "archive", "unarchive", "void", "restore"] as const;
export const removeKinds = ["payment", "document", "order", "project", "client", "lead", "meeting", "subscriber", "file", "note", "update", "voided", "care_plan"] as const;
export type RemoveAction = (typeof removeActions)[number];
export type RemoveKind = (typeof removeKinds)[number];
export type RemoveResult = { ok: true; done: number; kept: { name: string; why: string }[] } | { ok: false; error: string };

export type ClientHolds = { id: string; name: string; paid: number; signed: number; voided: number; referrals: number; unpaid: number; documents: number; projects: number; leads: number };
/** A client with any of these can only be archived. */
export const clientHasRecords = (h: ClientHolds) => h.paid + h.signed + h.voided + h.referrals > 0;

/** What "Clear all money and care plan records" would remove (crm_money_care_summary). */
export type MoneyCareSummary = { real_clients_in: boolean; documents: number; payments: number; paid_payments: number; care_plans: number; voided: number; clients: number };

export type TestItem = { kind: "client" | "lead" | "project" | "document" | "file" | "subscriber"; id: string; name: string; detail: string | null };

export type ArchivedView<D, P> = {
  documents: D[];
  payments: P[];
  voided: { id: string; kind: "payment" | "document"; label: string; amount: number | null; currency: string | null; created_at: string; client_id: string; client_name: string }[];
};
