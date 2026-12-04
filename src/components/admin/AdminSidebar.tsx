"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { signOut } from "@/app/admin/(dashboard)/actions";
import { IconBlog, IconCalendar, IconColumns, IconComment, IconFolder, IconGift, IconGlobe, IconInbox, IconLogout, IconUsers } from "@/components/admin/icons";
import { adminDisplayName, adminNav } from "@/content/admin-nav";
import { cx } from "@/lib/utils";

const navIcons: Record<string, ReactNode> = {
  blog: <IconBlog />,
  comments: <IconComment />,
  leads: <IconInbox />,
  pipeline: <IconColumns />,
  clients: <IconUsers />,
  projects: <IconFolder />,
  meetings: <IconCalendar />,
  referrals: <IconGift />,
};

/** The sidebar contents. Used fixed on desktop and inside the drawer on mobile (`onNavigate` closes the drawer). */
export function AdminSidebar({ email, pendingComments = 0, onNavigate }: { email: string; pendingComments?: number; onNavigate?: () => void }) {
  const pathname = usePathname();
  const initial = (adminDisplayName || email).charAt(0).toUpperCase();
  return (
    <div className="flex h-full min-h-0 flex-col bg-navy-deep text-white">
      <div className="flex items-center gap-3 px-6 pb-6 pt-7">
        <span aria-hidden="true" className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-orange font-heading text-sm font-bold text-navy-deep">
          W
        </span>
        <div className="min-w-0">
          <p className="font-heading text-base font-bold leading-none">
            <span className="text-orange">WALK</span>FLOW
          </p>
          <p className="mt-1.5 text-xs text-white/55">Admin dashboard</p>
        </div>
      </div>

      <nav aria-label="Admin sections" className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
        <p className="px-3 pb-2 text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-white/40">Manage</p>
        <ul className="space-y-1">
          {adminNav.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            if (item.status === "soon") {
              return (
                <li key={item.id}>
                  <span aria-disabled="true" className="flex items-center gap-3 rounded-xl px-3 py-2 text-[0.8rem] text-white/40">
                    <span className="flex-none opacity-70 [&>svg]:h-4 [&>svg]:w-4">{navIcons[item.id]}</span>
                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                    <span className="flex-none whitespace-nowrap rounded-full bg-white/[0.07] px-2 py-0.5 text-[0.6rem] font-medium uppercase tracking-wide text-white/45">Soon</span>
                  </span>
                </li>
              );
            }
            return (
              <li key={item.id}>
                <Link
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={cx("group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors", active ? "bg-orange text-navy-deep shadow-[0_8px_20px_-10px_rgba(255,153,28,0.9)]" : "text-white/80 hover:bg-white/10 hover:text-white")}
                >
                  <span className="flex-none">{navIcons[item.id]}</span>
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  {item.id === "comments" && pendingComments > 0 && (
                    <span className={cx("grid h-5 min-w-5 flex-none place-items-center rounded-full px-1.5 text-[0.7rem] font-bold leading-none", active ? "bg-navy-deep text-orange" : "bg-orange text-navy-deep")}>
                      <span aria-hidden="true">{pendingComments > 99 ? "99+" : pendingComments}</span>
                      <span className="sr-only">{pendingComments} waiting for approval</span>
                    </span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="m-3 rounded-2xl bg-white/[0.06] p-4 ring-1 ring-white/10">
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="grid h-10 w-10 flex-none place-items-center rounded-full bg-orange font-heading text-sm font-bold text-navy-deep">
            {initial}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{adminDisplayName}</p>
            <p className="truncate text-xs text-white/60" title={email}>
              {email}
            </p>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <a href="/" target="_blank" rel="noopener" className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-white/10 px-2 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20">
            <IconGlobe className="h-4 w-4" />
            View site
          </a>
          <form action={signOut}>
            <button type="submit" className="inline-flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-white/20 px-2 py-2 text-xs font-semibold text-white transition-colors hover:border-orange hover:text-orange">
              <IconLogout className="h-4 w-4" />
              Sign out
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
