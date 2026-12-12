"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/** Hides the public website's header, footer, chat, pop-up and analytics on the private /admin and /portal areas. */
export function PublicOnly({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (pathname === "/admin" || pathname.startsWith("/admin/") || pathname === "/portal" || pathname.startsWith("/portal/")) return null;
  return <>{children}</>;
}
