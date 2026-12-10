import type { DueItem } from "@/lib/crm/types";

/** The screen where a due item is dealt with. */
export const dueHref = (i: DueItem): string => {
  if (i.kind === "payment") return i.project_id ? `/admin/projects/${i.project_id}#money` : `/admin/money/client/${i.client_id}`;
  if (i.project_id) return `/admin/projects/${i.project_id}`;
  if (i.lead_id) return `/admin/leads/${i.lead_id}`;
  return i.client_id ? `/admin/clients/${i.client_id}` : "/admin/meetings";
};
