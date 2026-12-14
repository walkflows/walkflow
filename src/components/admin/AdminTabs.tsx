"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { adminTabs } from "@/content/admin-nav";
import { cx } from "@/lib/utils";

/**
 * The tab bar of a merged menu item (People: Leads, Pipeline, Clients; Money: Overview, Referrals, Reports; Blog: Posts, Comments;
 * Settings: Alerts, Automation). It shows only on those list pages themselves, never on a detail page, so detail pages look as before.
 */
export function AdminTabs() {
  const pathname = usePathname().replace(/\/+$/, "");
  const set = Object.values(adminTabs).find((tabs) => tabs.some((t) => t.href === pathname));
  if (!set) return null;
  return (
    <nav aria-label="Sections" className="px-5 pt-5 sm:px-8">
      <ul className="flex flex-wrap gap-1 border-b border-border">
        {set.map((t) => {
          const active = t.href === pathname;
          return (
            <li key={t.href}>
              <Link
                href={t.href}
                aria-current={active ? "page" : undefined}
                className={cx(
                  "-mb-px inline-flex min-h-10 items-center border-b-2 px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-dark",
                  active ? "border-orange text-ink" : "border-transparent text-muted hover:text-ink",
                )}
              >
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
