/**
 * Sidebar of the private admin dashboard. To add a section later,
 * build its pages under src/app/admin/(dashboard)/<name>/ and change its `status` to "live" with an `href`.
 * Add its icon in AdminSidebar.tsx (navIcons). Nothing else needs rebuilding.
 */
export type AdminNavItem = { id: string; label: string; href: string; status: "live" | "soon"; also?: string[] };

/** Name used in the greeting and the account card. */
export const adminDisplayName = "Joshua";

/**
 * Only "live" items are shown.
 * `also` lists other addresses that belong to the same menu item (shown as tabs at the top of those pages, see AdminTabs.tsx).
 */
export const adminNav: AdminNavItem[] = [
  { id: "today", label: "Today", href: "/admin/today", status: "live", also: ["/admin/meetings"] },
  { id: "people", label: "People", href: "/admin/leads", status: "live", also: ["/admin/pipeline", "/admin/clients", "/admin/subscribers"] },
  { id: "projects", label: "Projects", href: "/admin/projects", status: "live" },
  { id: "money", label: "Money", href: "/admin/money", status: "live", also: ["/admin/referrals", "/admin/reports"] },
  { id: "blog", label: "Blog", href: "/admin/blog", status: "live", also: ["/admin/comments"] },
  { id: "settings", label: "Settings", href: "/admin/automation", status: "live", also: ["/admin/automation/settings", "/admin/automation/terms", "/admin/automation/test-data"] },
];

/** The tab bars shown at the top of the list pages of a merged menu item. */
export const adminTabs: Record<string, { label: string; href: string }[]> = {
  today: [{ label: "Today", href: "/admin/today" }, { label: "Meetings", href: "/admin/meetings" }],
  people: [{ label: "Leads", href: "/admin/leads" }, { label: "Pipeline", href: "/admin/pipeline" }, { label: "Clients", href: "/admin/clients" }, { label: "Email list", href: "/admin/subscribers" }],
  money: [{ label: "Overview", href: "/admin/money" }, { label: "Referrals", href: "/admin/referrals" }, { label: "Reports", href: "/admin/reports" }],
  blog: [{ label: "Posts", href: "/admin/blog" }, { label: "Comments", href: "/admin/comments" }],
  settings: [{ label: "Alerts", href: "/admin/automation" }, { label: "Automation", href: "/admin/automation/settings" }, { label: "Payments & terms", href: "/admin/automation/terms" }, { label: "Test data", href: "/admin/automation/test-data" }],
};
