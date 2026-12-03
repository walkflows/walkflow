"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { deleteComment, replyToComment, setCommentApproved, type CommentResult } from "@/app/admin/(dashboard)/comments/actions";
import { adminCard } from "@/components/admin/styles";
import type { AdminComment } from "@/lib/admin/comments";
import { formatDate } from "@/lib/blog/format";
import { cx } from "@/lib/utils";

const small = "inline-flex items-center justify-center rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors disabled:pointer-events-none disabled:opacity-60";

/** One comment with Approve / Reply / Delete. */
export function CommentModerator({ comment }: { comment: AdminComment }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [replying, setReplying] = useState(false);
  const [reply, setReply] = useState(comment.reply_text ?? "");
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const approved = comment.status === "approved";

  async function run(task: () => Promise<CommentResult>, after?: () => void) {
    if (busy) return;
    setBusy(true);
    setError("");
    const result = await task();
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    after?.();
    router.refresh();
  }

  return (
    <li className={cx(adminCard, "p-5")}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-ink">
            {comment.author_name} <span className="font-normal text-muted">· {comment.author_email}</span>
          </p>
          <p className="mt-0.5 text-xs text-muted">
            {formatDate(comment.created_at)} on{" "}
            {comment.post ? (
              <Link href={`/blog/${comment.post.slug}`} target="_blank" className="font-medium text-ink underline underline-offset-2">
                {comment.post.title}
              </Link>
            ) : (
              "a deleted post"
            )}
          </p>
        </div>
        <span className={cx("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold", approved ? "bg-green-100 text-green-900" : "bg-orange/15 text-orange-dark")}>
          <span aria-hidden="true" className={cx("h-1.5 w-1.5 rounded-full", approved ? "bg-green-600" : "bg-orange")} />
          {approved ? "Approved" : "Waiting for approval"}
        </span>
      </div>

      <p className="mt-3 whitespace-pre-line break-words leading-relaxed text-ink">{comment.body}</p>

      {comment.reply_text && !replying && (
        <div className="mt-3 rounded-xl border-l-4 border-orange bg-surface p-3.5 text-sm">
          <p className="font-semibold text-ink">Your reply{!approved && <span className="ml-2 font-normal text-muted">(shown once the comment is approved)</span>}</p>
          <p className="mt-1 whitespace-pre-line break-words text-ink/90">{comment.reply_text}</p>
        </div>
      )}

      {replying && (
        <div className="mt-4">
          <label htmlFor={`reply-${comment.id}`} className="block text-sm font-semibold text-ink">
            Public reply
          </label>
          <textarea id={`reply-${comment.id}`} rows={3} value={reply} maxLength={2000} onChange={(e) => setReply(e.target.value)} className="mt-1.5 w-full rounded-xl border border-border bg-white px-3.5 py-2.5 text-base text-ink focus:border-orange focus:outline-none focus:ring-2 focus:ring-orange/30" />
          <div className="mt-2.5 flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => void run(() => replyToComment(comment.id, reply), () => setReplying(false))} className={cx(small, "bg-orange text-navy-deep hover:bg-orange-hover")}>
              {busy ? "Saving…" : "Save reply"}
            </button>
            <button type="button" onClick={() => { setReplying(false); setReply(comment.reply_text ?? ""); }} className={cx(small, "border border-border bg-white text-ink hover:bg-surface")}>
              Cancel
            </button>
            <p className="self-center text-xs text-muted">Leave empty and save to remove the reply.</p>
          </div>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-4">
        {approved ? (
          <button type="button" disabled={busy} onClick={() => void run(() => setCommentApproved(comment.id, false))} className={cx(small, "border border-border bg-white text-ink hover:bg-surface")}>
            Hide again
          </button>
        ) : (
          <button type="button" disabled={busy} onClick={() => void run(() => setCommentApproved(comment.id, true))} className={cx(small, "bg-orange text-navy-deep hover:bg-orange-hover")}>
            Approve
          </button>
        )}
        {!replying && (
          <button type="button" onClick={() => setReplying(true)} className={cx(small, "border border-border bg-white text-ink hover:bg-surface")}>
            {comment.reply_text ? "Edit reply" : "Reply"}
          </button>
        )}
        <span className="ml-auto flex items-center gap-2">
          {confirming ? (
            <>
              <span className="text-xs font-medium text-red-800">Delete for good?</span>
              <button type="button" disabled={busy} onClick={() => void run(() => deleteComment(comment.id))} className={cx(small, "bg-red-700 text-white hover:bg-red-800")}>
                Yes, delete
              </button>
              <button type="button" onClick={() => setConfirming(false)} className={cx(small, "border border-border bg-white text-ink")}>
                Keep
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setConfirming(true)} className={cx(small, "text-red-700 hover:bg-red-50")}>
              Delete
            </button>
          )}
        </span>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm font-medium text-red-700">
          {error}
        </p>
      )}
    </li>
  );
}
