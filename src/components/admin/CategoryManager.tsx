"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { addCategory, deleteCategory, renameCategory } from "@/app/admin/(dashboard)/blog/actions";
import { adminCard } from "@/components/admin/styles";
import type { BlogCategory } from "@/lib/blog/types";

const field = "w-full rounded-xl border border-border bg-white px-3.5 py-2.5 text-base text-ink focus:border-orange focus:outline-none focus:ring-2 focus:ring-orange/30";
const btn = "inline-flex items-center justify-center rounded-xl border border-border bg-white px-4 py-2 text-sm font-semibold text-ink hover:bg-surface disabled:opacity-60";

export function CategoryManager({ categories }: { categories: BlogCategory[] }) {
  const router = useRouter();
  const [names, setNames] = useState<Record<string, string>>(() => Object.fromEntries(categories.map((c) => [c.id, c.name])));
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  async function run(task: () => Promise<{ ok: true } | { ok: false; error: string }>, okText: string, after?: () => void) {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    const result = await task();
    setBusy(false);
    if (result.ok) {
      setMessage({ kind: "ok", text: okText });
      after?.();
      router.refresh();
    } else {
      setMessage({ kind: "error", text: result.error });
    }
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div aria-live="polite" className="min-h-6">
        {message && <p className={message.kind === "ok" ? "rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-900" : "rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"}>{message.text}</p>}
      </div>

      <ul className={`${adminCard} divide-y divide-border`}>
        {categories.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-2 p-3 sm:p-4">
            <label htmlFor={`cat-${c.id}`} className="sr-only">
              Category name
            </label>
            <input id={`cat-${c.id}`} value={names[c.id] ?? ""} maxLength={40} onChange={(e) => setNames((n) => ({ ...n, [c.id]: e.target.value }))} className={`${field} min-w-0 flex-1`} />
            <button type="button" disabled={busy || (names[c.id] ?? "").trim() === c.name} className={btn} onClick={() => run(() => renameCategory(c.id, names[c.id]), "Category renamed.")}>
              Save
            </button>
            <button type="button" disabled={busy} className={`${btn} text-red-700`} onClick={() => run(() => deleteCategory(c.id), "Category deleted.")}>
              Delete
            </button>
          </li>
        ))}
      </ul>

      <form
        className={`${adminCard} flex flex-wrap items-end gap-2 p-4 sm:p-5`}
        onSubmit={(e) => {
          e.preventDefault();
          void run(() => addCategory(newName), "Category added.", () => setNewName(""));
        }}
      >
        <div className="min-w-0 flex-1">
          <label htmlFor="new-category" className="block text-sm font-semibold text-ink">
            Add a category
          </label>
          <input id="new-category" value={newName} maxLength={40} onChange={(e) => setNewName(e.target.value)} className={`${field} mt-1.5`} />
        </div>
        <button type="submit" disabled={busy || !newName.trim()} className="inline-flex items-center justify-center rounded-xl bg-orange px-5 py-2.5 text-sm font-semibold text-navy-deep hover:bg-orange-hover disabled:opacity-60">
          Add
        </button>
      </form>
    </div>
  );
}
