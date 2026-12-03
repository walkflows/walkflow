"use client";

import { useRef, useState } from "react";
import { CommentForm } from "@/components/blog/CommentForm";
import { LikeButton } from "@/components/blog/LikeButton";
import { blogComments } from "@/content/blog";
import type { PublicComment } from "@/lib/blog/comment-types";
import { formatDate } from "@/lib/blog/format";
import { cx } from "@/lib/utils";

const PAGE = 3;

/** Likes and comments in one compact card: newest comments first, three at a time, form closed until asked for. */
export function CommentsCard({ slug, comments }: { slug: string; comments: PublicComment[] }) {
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const newestFirst = [...comments].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const visible = newestFirst.slice(0, shown);
  const hidden = newestFirst.length - visible.length;

  function openForm() {
    setSent(false);
    setOpen(true);
    // Wait for the panel to stop being inert before moving the cursor into it.
    requestAnimationFrame(() => document.getElementById("c-name")?.focus({ preventScroll: true }));
  }
  function closeForm() {
    setOpen(false);
    requestAnimationFrame(() => opener.current?.focus({ preventScroll: true }));
  }

  return (
    <section aria-labelledby="blog-comments" className="rounded-[var(--radius-lg)] border border-white/10 bg-navy p-5 sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 id="blog-comments" className="text-xl text-white">
          {blogComments.heading} ({comments.length})
        </h2>
        <LikeButton slug={slug} />
      </div>

      {visible.length > 0 ? (
        <ul className="mt-5 divide-y divide-white/10 border-y border-white/10">
          {visible.map((c) => (
            <li key={c.id} className="py-4">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <p className="text-sm font-semibold text-white">{c.author_name}</p>
                <time dateTime={c.created_at} className="text-xs text-white/55">
                  {formatDate(c.created_at)}
                </time>
              </div>
              <p className="mt-1.5 whitespace-pre-line break-words text-sm leading-relaxed text-white/80">{c.body}</p>
              {c.reply_text && (
                <div className="mt-3 border-l-2 border-orange pl-3.5">
                  <p className="text-xs font-semibold text-orange-light">
                    {blogComments.replied}
                    {c.replied_at && <span className="ml-2 font-normal text-white/55">{formatDate(c.replied_at)}</span>}
                  </p>
                  <p className="mt-1 whitespace-pre-line break-words text-sm leading-relaxed text-white/80">{c.reply_text}</p>
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-sm text-white/65">{blogComments.none}</p>
      )}

      {hidden > 0 && (
        <button type="button" onClick={() => setShown((n) => n + PAGE)} className="mt-3 text-sm font-semibold text-orange underline-offset-4 hover:underline">
          {blogComments.showMore} ({hidden})
        </button>
      )}

      {!open && (
        <div className="mt-5">
          <button ref={opener} type="button" onClick={openForm} aria-expanded={false} aria-controls="comment-panel" className="inline-flex items-center justify-center rounded-full bg-orange px-5 py-2.5 text-sm font-semibold text-navy transition-[transform,box-shadow,background-color] duration-200 hover:-translate-y-0.5 hover:bg-orange-hover hover:shadow-[0_12px_30px_-12px_rgba(255,153,28,0.8)] motion-reduce:hover:translate-y-0">
            {blogComments.formHeading}
          </button>
        </div>
      )}
      <div role="status">{sent && !open && <p className="mt-4 rounded-xl border border-green-400/40 bg-green-400/10 px-4 py-3 text-sm font-medium text-green-200">{blogComments.sent}</p>}</div>

      {/* Grows from zero height to its own height. `inert` keeps the closed form out of reach of keyboard and screen readers. */}
      <div id="comment-panel" inert={!open} className={cx("grid transition-[grid-template-rows,opacity] duration-300 ease-out", open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")}>
        <div className="min-h-0 overflow-hidden">
          <div className="relative px-1 pb-1 pt-5">
            <CommentForm
              slug={slug}
              onCancel={closeForm}
              onSent={() => {
                setSent(true);
                closeForm();
              }}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
