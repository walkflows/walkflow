import type { PortalPreview } from "@/lib/crm/types";

/** What the portal functions return. They are the same shapes the owner's "Preview as client" uses (one set of rules). */
export type PortalMe = { name: string | null; email: string; client_name: string };
export type PortalHome = PortalPreview["home"];
export type PortalProject = PortalPreview["projects"][number];
export type PortalPhase = PortalProject["phases"][number];

const PHASE_LABELS: Record<string, string> = {
  planned: "Planned",
  proposal: "Waiting for your approval",
  approved: "Approved",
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
