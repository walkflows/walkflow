"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { signOut } from "@/app/admin/(dashboard)/actions";
import { BrandMark } from "@/components/admin/BrandMark";
import { IconAlert, IconAt, IconBell, IconBlog, IconCalendar, IconChart, IconColumns, IconComment, IconFolder, IconGift, IconGlobe, IconInbox, IconLogout, IconSettings, IconUsers, IconWallet } from "@/components/admin/icons";
import { adminDisplayName, adminNav } from "@/content/admin-nav";
import { cx } from "@/lib/utils";

const navIcons: Record<string, ReactNode> = {
  blog: <IconBlog />,
  comments: <IconComment />,
  today: <IconBell />,
  leads: <IconInbox />,
  pipeline: <IconColumns />,
  clients: <IconUsers />,
  projects: <IconFolder />,
  meetings: <IconCalendar />,
  referrals: <IconGift />,
  money: <IconWallet />,
  reports: <IconChart />,
  alerts: <IconAlert />,
  automation: <IconSettings />,
  subscribers: <IconAt />,
};

const groups = [...new Set(adminNav.map((i) => i.group))].map((g) => [g, adminNav.filter((i) => i.group === g && i.status === "live")] as const);

/** The sidebar contents. Used fixed on desktop and inside the drawer on mobile (`onNavigate` closes the drawer). */
export function AdminSidebar({ email, pendingComments = 0, onNavigate }: { email: string; pendingComments?: number; onNavigate?: () => void }) {
  const pathname = usePathname();
  const initial = (adminDisplayName || email).charAt(0).toUpperCase();
  return (
    <div className="flex h-full min-h-0 flex-col bg-navy-deep text-white">
      <div className="flex items-center gap-3 px-5 pb-5 pt-6">
        <BrandMark />
        <div className="min-w-0">
          <p className="font-heading text-base font-bold leading-none">
            <span className="text-orange">WALK</span>FLOW
          </p>
          <p className="mt-1.5 text-xs text-white/55">Admin dashboard</p>
        </div>
      </div>

      <div className="px-4 pb-3">
        <Link href="/admin/leads/new" onClick={onNavigate} className="flex min-h-10 items-center justify-center rounded-lg bg-orange px-3 text-sm font-semibold text-navy-deep transition-colors hover:bg-orange-hover">
          + Add lead
        </Link>
      </div>

      <nav aria-label="Admin sections" className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        {groups.map(([group, items]) => (
          <div key={group} className="mt-4 first:mt-1">
            <p className="px-3 pb-1.5 text-xs font-medium text-white/45">{group}</p>
            <ul className="space-y-0.5">
              {items.map((item) => {
                // The most specific matching link wins (Automation settings sits inside the Alerts address).
                const matches = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
                const active = matches(item.href) && !adminNav.some((o) => o.href.length > item.href.length && matches(o.href));
                return (
                  <li key={item.id}>
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      className={cx("relative flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors", active ? "bg-white/10 text-white before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-full before:bg-orange" : "text-white/70 hover:bg-white/5 hover:text-white")}
                    >
                      <span className={cx("flex-none [&>svg]:h-[1.15rem] [&>svg]:w-[1.15rem]", active && "text-orange")}>{navIcons[item.id]}</span>
                      <span className="min-w-0 flex-1 truncate">{item.label}</span>
                      {item.id === "comments" && pendingComments > 0 && (
                        <span className="grid h-5 min-w-5 flex-none place-items-center rounded-full bg-orange px-1.5 text-[0.7rem] font-semibold leading-none text-navy-deep">
                          <span aria-hidden="true">{pendingComments > 99 ? "99+" : pendingComments}</span>
                          <span className="sr-only">{pendingComments} waiting for approval</span>
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-white/10 p-4">
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="grid h-9 w-9 flex-none place-items-center rounded-full bg-white/10 text-sm font-semibold text-orange">
            {initial}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{adminDisplayName}</p>
            <p className="truncate text-xs text-white/55" title={email}>
              {email}
            </p>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <a href="https://walkflow.tech" target="_blank" rel="noopener" className="inline-flex min-h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-white/10 px-2 text-xs font-medium text-white transition-colors hover:bg-white/20">
            <IconGlobe className="h-4 w-4" />
            View site
          </a>
          <form action={signOut}>
            <button type="submit" className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-white/20 px-2 text-xs font-medium text-white transition-colors hover:border-orange hover:text-orange">
              <IconLogout className="h-4 w-4" />
              Sign out
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
