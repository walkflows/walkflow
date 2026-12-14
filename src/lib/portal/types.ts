import type { PortalPreview } from "@/lib/crm/types";

/** What the portal functions return. They are the same shapes the owner's "Preview as client" uses (one set of rules). */
export type PortalMe = { name: string | null; email: string; client_name: string };
export type PortalHome = PortalPreview["home"];
export type PortalProject = PortalPreview["projects"][number];
export type PortalPhase = PortalProject["phases"][number];

const PHASE_LABELS: Record<string, string> = {
  planned: "Planned",
  proposal: "Waiting for your acceptance",
  approved: "Accepted",
  building: "In progress",
  review: "Ready for your review",
  delivered: "Delivered",
  cancelled: "Cancelled",
};
export const phaseLabel = (status: string): string => PHASE_LABELS[status] ?? status.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

const PROJECT_LABELS: Record<string, string> = { active: "In progress", on_hold: "On hold", completed: "Completed", cancelled: "Cancelled" };
export const projectLabel = (status: string): string => PROJECT_LABELS[status] ?? status.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

/** Share of shared steps that are done, 0 to 100 (null when no step is shared). */
export const stepProgress = (steps: { done: boolean }[]): number | null => (steps.length === 0 ? null : Math.round((steps.filter((s) => s.done).length / steps.length) * 100));

/** One plain sentence per phase status, so a client never has to guess what a label means. */
const PHASE_HELP: Record<string, string> = {
  planned: "Coming up. Nothing is needed from you yet.",
  proposal: "We have written this order up. Please read it and accept it if you are happy to go ahead.",
  approved: "You have accepted. We will start soon.",
  building: "We are working on this right now.",
  review: "It is ready. Please have a look and tell us what you think.",
  delivered: "Finished and handed over.",
  cancelled: "This part is no longer going ahead.",
};
export const phaseHelp = (status: string): string => PHASE_HELP[status] ?? "";

/** One invoice as the portal list shows it, and one opened in full (no payment method, no fees: the database never returns them). */
export type PortalInvoiceRow = PortalPreview["invoices"][number];
export type PortalInvoice = {
  id: string; number: string; title: string; status: string; total: number; currency: string; due_on: string | null; sent_at: string | null;
  paid_amount: number; balance: number; paid_on: string | null; intro: string | null; terms: string | null; project_name: string | null;
  lines: { description: string; quantity: number; unit_price: number }[];
};
export type PortalFile = PortalPreview["files"][number] & { added_at?: string | null };
export type PortalMeeting = PortalPreview["meetings"][number] & { ends_at?: string | null };

/** "Paid", "Overdue" or "Waiting for payment": plain words for a client. `today` is a YYYY-MM-DD date in Lagos time. */
export function invoiceState(status: string, dueOn: string | null, today: string): { label: string; tone: "good" | "attention" | "neutral" } {
  if (status === "paid") return { label: "Paid", tone: "good" };
  if (dueOn && dueOn < today) return { label: "Overdue", tone: "attention" };
  return { label: "Waiting for payment", tone: "neutral" };
}

export type { PortalCarePlan, PortalReviewItem, PortalReferrals } from "@/lib/crm/types";
