/**
 * Sidebar of the private admin dashboard. To add a section later,
 * build its pages under src/app/admin/(dashboard)/<name>/ and change its `status` to "live" with an `href`.
 * Add its icon in AdminSidebar.tsx (navIcons). Nothing else needs rebuilding.
 */
export type AdminNavItem = { id: string; label: string; href: string; status: "live" | "soon"; group: string };

/** Name used in the greeting and the account card. */
export const adminDisplayName = "Joshua";

/** Only "live" items are shown. Items with the same group sit together under that name. */
export const adminNav: AdminNavItem[] = [
  { id: "today", label: "Today", href: "/admin/today", status: "live", group: "Work" },
  { id: "leads", label: "Leads", href: "/admin/leads", status: "live", group: "Work" },
  { id: "pipeline", label: "Pipeline", href: "/admin/pipeline", status: "live", group: "Work" },
  { id: "meetings", label: "Meetings", href: "/admin/meetings", status: "live", group: "Work" },
  { id: "clients", label: "Clients", href: "/admin/clients", status: "live", group: "Work" },
  { id: "projects", label: "Projects", href: "/admin/projects", status: "live", group: "Work" },
  { id: "alerts", label: "Alerts", href: "/admin/automation", status: "live", group: "Work" },
  { id: "money", label: "Money", href: "/admin/money", status: "live", group: "Money" },
  { id: "referrals", label: "Referrals", href: "/admin/referrals", status: "live", group: "Money" },
  { id: "reports", label: "Reports", href: "/admin/reports", status: "live", group: "Money" },
  { id: "subscribers", label: "Subscribers", href: "/admin/subscribers", status: "live", group: "Marketing" },
  { id: "blog", label: "Blog", href: "/admin/blog", status: "live", group: "Website" },
  { id: "comments", label: "Comments", href: "/admin/comments", status: "live", group: "Website" },
  { id: "automation", label: "Automation", href: "/admin/automation/settings", status: "live", group: "Settings" },
];
