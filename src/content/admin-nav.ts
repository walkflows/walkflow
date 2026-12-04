/**
 * Sidebar of the private admin dashboard. To add a section later (next: Referrals),
 * build its pages under src/app/admin/(dashboard)/<name>/ and change its `status` to "live" with an `href`.
 * Add its icon in AdminSidebar.tsx (navIcons). Nothing else needs rebuilding.
 */
export type AdminNavItem = { id: string; label: string; href: string; status: "live" | "soon" };

/** Name used in the greeting and the account card. */
export const adminDisplayName = "Joshua";

export const adminNav: AdminNavItem[] = [
  { id: "blog", label: "Blog", href: "/admin/blog", status: "live" },
  { id: "comments", label: "Comments", href: "/admin/comments", status: "live" },
  { id: "leads", label: "Leads", href: "/admin/leads", status: "live" },
  { id: "pipeline", label: "Pipeline", href: "/admin/pipeline", status: "live" },
  { id: "clients", label: "Clients", href: "/admin/clients", status: "live" },
  { id: "projects", label: "Projects", href: "/admin/projects", status: "live" },
  { id: "meetings", label: "Meetings", href: "/admin/meetings", status: "live" },
  { id: "referrals", label: "Referrals", href: "/admin/referrals", status: "soon" },
];
