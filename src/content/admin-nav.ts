/**
 * Sidebar of the private admin dashboard. To add a section later,
 * build its pages under src/app/admin/(dashboard)/<name>/ and change its `status` to "live" with an `href`.
 * Add its icon in AdminSidebar.tsx (navIcons). Nothing else needs rebuilding.
 */
export type AdminNavItem = { id: string; label: string; href: string; status: "live" | "soon"; group: string; also?: string[] };

/** Name used in the greeting and the account card. */
export const adminDisplayName = "Joshua";

/**
 * Only "live" items are shown. Items with the same group sit together under that name.
 * `also` lists other addresses that belong to the same menu item (shown as tabs at the top of those pages, see AdminTabs.tsx).
 */
export const adminNav: AdminNavItem[] = [
  { id: "today", label: "Today", href: "/admin/today", status: "live", group: "Work" },
  { id: "people", label: "People", href: "/admin/leads", status: "live", group: "Work", also: ["/admin/pipeline", "/admin/clients"] },
  { id: "projects", label: "Projects", href: "/admin/projects", status: "live", group: "Work" },
  { id: "meetings", label: "Meetings", href: "/admin/meetings", status: "live", group: "Work" },
  { id: "money", label: "Money", href: "/admin/money", status: "live", group: "Work", also: ["/admin/referrals", "/admin/reports"] },
  { id: "subscribers", label: "Subscribers", href: "/admin/subscribers", status: "live", group: "Marketing" },
  { id: "blog", label: "Blog", href: "/admin/blog", status: "live", group: "Website", also: ["/admin/comments"] },
  { id: "settings", label: "Settings", href: "/admin/automation", status: "live", group: "Settings", also: ["/admin/automation/settings"] },
];

/** The tab bars shown at the top of the list pages of a merged menu item. */
export const adminTabs: Record<string, { label: string; href: string }[]> = {
  people: [{ label: "Leads", href: "/admin/leads" }, { label: "Pipeline", href: "/admin/pipeline" }, { label: "Clients", href: "/admin/clients" }],
  money: [{ label: "Overview", href: "/admin/money" }, { label: "Referrals", href: "/admin/referrals" }, { label: "Reports", href: "/admin/reports" }],
  blog: [{ label: "Posts", href: "/admin/blog" }, { label: "Comments", href: "/admin/comments" }],
  settings: [{ label: "Alerts", href: "/admin/automation" }, { label: "Automation", href: "/admin/automation/settings" }],
};
