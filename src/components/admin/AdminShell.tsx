"use client";

import { BrandMark } from "@/components/admin/BrandMark";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AdminSidebar } from "@/components/admin/AdminSidebar";
import { IconClose, IconMenu } from "@/components/admin/icons";

/** Fixed full-height sidebar on large screens; a top bar with a menu button and a slide-in drawer on small ones. */
export function AdminShell({ email, pendingComments = 0, children }: { email: string; pendingComments?: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        menuButton.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open]);

  return (
    <div className="min-h-screen bg-surface">
      {/* Desktop: fixed to the left edge, full height, no gap. */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 lg:block" aria-label="Sidebar">
        <AdminSidebar email={email} pendingComments={pendingComments} />
      </aside>

      {/* Mobile top bar */}
      <div className="sticky top-0 z-20 flex items-center justify-between gap-3 bg-navy-deep px-4 py-3 text-white lg:hidden">
        <p className="flex min-w-0 items-center gap-2.5 font-heading text-base font-bold">
          <BrandMark className="h-9 w-9" />
          <span>
            <span className="text-orange">WALK</span>FLOW <span className="ml-1 hidden font-body text-xs font-medium text-white/55 min-[400px]:inline">Admin</span>
          </span>
        </p>
        <button ref={menuButton} type="button" onClick={() => setOpen(true)} aria-expanded={open} aria-controls="admin-drawer" className="inline-flex h-10 items-center gap-2 rounded-lg bg-white/10 px-3 text-sm font-semibold hover:bg-white/20">
          <IconMenu />
          Menu
          {pendingComments > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-orange px-1.5 text-[0.7rem] font-bold leading-none text-navy-deep">{pendingComments > 99 ? "99+" : pendingComments}</span>}
        </button>
      </div>

      {/* Mobile drawer */}
      <div className={open ? "lg:hidden" : "hidden"}>
        <div className="fixed inset-0 z-40 bg-black/60" onClick={() => setOpen(false)} aria-hidden="true" />
        <div id="admin-drawer" role="dialog" aria-modal="true" aria-label="Admin menu" className="fixed inset-y-0 left-0 z-50 w-[18rem] max-w-[85vw] shadow-2xl">
          <AdminSidebar email={email} pendingComments={pendingComments} onNavigate={() => setOpen(false)} />
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              menuButton.current?.focus();
            }}
            aria-label="Close menu"
            className="absolute right-3 top-4 grid h-9 w-9 place-items-center rounded-lg text-white/80 hover:bg-white/10 hover:text-white"
          >
            <IconClose />
          </button>
        </div>
      </div>

      <main className="min-w-0 lg:pl-64">{children}</main>
    </div>
  );
}
