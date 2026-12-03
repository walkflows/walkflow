/**
 * Sidebar of the private admin dashboard. To add a section later (Phase 2: Leads & Clients, Projects, Referrals),
 * build its pages under src/app/admin/(dashboard)/<name>/ and change its `status` to "live" with an `href`.
 * Add its icon in AdminSidebar.tsx (navIcons). Nothing else needs rebuilding.
 */
export type AdminNavItem = { id: string; label: string; href: string; status: "live" | "soon" };

/** Name used in the greeting and the account card. */
export const adminDisplayName = "Joshua";

export const adminNav: AdminNavItem[] = [
  { id: "blog", label: "Blog", href: "/admin/blog", status: "live" },
  { id: "comments", label: "Comments", href: "/admin/comments", status: "live" },
  { id: "leads", label: "Leads & Clients", href: "/admin/leads", status: "soon" },
  { id: "projects", label: "Projects", href: "/admin/projects", status: "soon" },
  { id: "referrals", label: "Referrals", href: "/admin/referrals", status: "soon" },
];
