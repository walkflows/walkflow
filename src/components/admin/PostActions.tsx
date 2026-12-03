"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { deletePost } from "@/app/admin/(dashboard)/blog/actions";
import { IconEdit, IconEye, IconTrash } from "@/components/admin/icons";

const iconBtn = "grid h-9 w-9 place-items-center rounded-lg border border-border bg-white text-ink transition-colors hover:border-navy-deep hover:bg-surface disabled:opacity-60";

/** Edit, view and delete for one post (delete asks first). */
export function PostActions({ id, title, slug, published }: { id: string; title: string; slug: string; published: boolean }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function remove() {
    if (busy) return;
    setBusy(true);
    setError("");
    const result = await deletePost(id);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setConfirming(false);
    router.refresh();
  }

  if (confirming) {
    return (
      <div className="flex flex-wrap items-center justify-end gap-2" role="group" aria-label={`Delete ${title}?`}>
        <span className="text-xs font-medium text-red-800">Delete for good?</span>
        <button type="button" disabled={busy} onClick={() => void remove()} className="rounded-lg bg-red-700 px-3 py-2 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-60">
          {busy ? "Deleting…" : "Yes, delete"}
        </button>
        <button type="button" disabled={busy} onClick={() => setConfirming(false)} className="rounded-lg border border-border bg-white px-3 py-2 text-xs font-semibold text-ink hover:bg-surface">
          Keep
        </button>
        {error && (
          <p role="alert" className="w-full text-right text-xs font-medium text-red-700">
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="flex items-center justify-end gap-2">
      <Link href={`/admin/blog/${id}`} className={iconBtn} title="Edit" aria-label={`Edit ${title}`}>
        <IconEdit className="h-4 w-4" />
      </Link>
      <Link href={published ? `/blog/${slug}` : `/admin/blog/${id}/preview`} target="_blank" className={iconBtn} title={published ? "View live post" : "Preview draft"} aria-label={`${published ? "View" : "Preview"} ${title} (opens in a new tab)`}>
        <IconEye className="h-4 w-4" />
      </Link>
      <button type="button" onClick={() => setConfirming(true)} className={`${iconBtn} text-red-700 hover:border-red-700 hover:bg-red-50`} title="Delete" aria-label={`Delete ${title}`}>
        <IconTrash className="h-4 w-4" />
      </button>
    </div>
  );
}
