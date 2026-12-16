"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";

/** The one CRM search box, at the top of every admin page. A plain GET form; "/" jumps to it. */
export function SearchBox() {
  const input = useRef<HTMLInputElement>(null);
  const params = useSearchParams();
  const onResults = usePathname() === "/admin/search";
  const q = onResults ? (params.get("q") ?? "") : "";

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || t?.closest("input, textarea, select, [contenteditable=true]")) return;
      e.preventDefault();
      input.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <form role="search" action="/admin/search" className="px-5 pt-5 sm:px-8">
      <input
        key={q}
        ref={input}
        type="search"
        name="q"
        defaultValue={q}
        minLength={2}
        maxLength={100}
        required
        aria-label="Search clients, orders and invoices"
        placeholder="Search clients, orders, invoices…  ( / )"
        className="w-full max-w-xl rounded-xl border border-border bg-white px-3.5 py-2.5 text-base text-ink focus:border-orange focus:outline-none focus:ring-2 focus:ring-orange/30"
      />
    </form>
  );
}
