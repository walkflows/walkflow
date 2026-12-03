"use client";

import { useEffect, useRef, useState } from "react";
import { postComment } from "@/app/blog/[slug]/actions";
import { COMMENT_LIMITS } from "@/lib/blog/comment-types";
import { cx } from "@/lib/utils";

const field = "mt-1.5 w-full rounded-xl border bg-navy-deep px-4 py-2.5 text-base text-white transition-shadow focus:border-orange focus:outline-none focus:ring-2 focus:ring-orange/30";
const label = "block text-sm font-semibold text-white";
const errorText = "mt-1.5 text-sm font-medium text-red-300";

export function CommentForm({ slug, onCancel, onSent }: { slug: string; onCancel: () => void; onSent: () => void }) {
  const box = useRef<HTMLTextAreaElement>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [comment, setComment] = useState("");
  const [website, setWebsite] = useState(""); // honeypot
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");

  // The comment box starts at three rows and grows with the text.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    if (comment) el.style.height = `${el.scrollHeight + 2}px`;
  }, [comment]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setErrors({});
    setMessage("");
    const result = await postComment(slug, { name, email, comment, website });
    setBusy(false);
    if (result.ok) {
      setName("");
      setEmail("");
      setComment("");
      onSent();
    } else {
      setErrors(result.fieldErrors ?? {});
      setMessage(result.error);
    }
  }

  const err = (k: string) => errors[k];
  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="c-name" className={label}>
            Name
          </label>
          <input id="c-name" value={name} maxLength={COMMENT_LIMITS.name} autoComplete="name" aria-invalid={!!err("name")} aria-describedby={err("name") ? "c-name-err" : undefined} onChange={(e) => setName(e.target.value)} className={cx(field, err("name") ? "border-red-400" : "border-white/15")} />
          {err("name") && (
            <p id="c-name-err" role="alert" className={errorText}>
              ⚠ {err("name")}
            </p>
          )}
        </div>
        <div>
          <label htmlFor="c-email" className={label}>
            Email <span className="font-normal text-white/55">(never shown publicly)</span>
          </label>
          <input id="c-email" type="email" value={email} maxLength={COMMENT_LIMITS.email} autoComplete="email" aria-invalid={!!err("email")} aria-describedby={err("email") ? "c-email-err" : undefined} onChange={(e) => setEmail(e.target.value)} className={cx(field, err("email") ? "border-red-400" : "border-white/15")} />
          {err("email") && (
            <p id="c-email-err" role="alert" className={errorText}>
              ⚠ {err("email")}
            </p>
          )}
        </div>
      </div>
      <div>
        <label htmlFor="c-comment" className={label}>
          Comment
        </label>
        <textarea ref={box} id="c-comment" rows={3} value={comment} maxLength={COMMENT_LIMITS.body} aria-invalid={!!err("comment")} aria-describedby={err("comment") ? "c-comment-err" : undefined} onChange={(e) => setComment(e.target.value)} className={cx(field, "resize-none overflow-hidden", err("comment") ? "border-red-400" : "border-white/15")} />
        {err("comment") && (
          <p id="c-comment-err" role="alert" className={errorText}>
            ⚠ {err("comment")}
          </p>
        )}
      </div>

      {/* Honeypot: hidden from people and screen readers; bots tend to fill it. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label htmlFor="c-website">Leave this empty</label>
        <input id="c-website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={busy} className="inline-flex items-center justify-center rounded-full bg-orange px-5 py-2.5 text-sm font-semibold text-navy transition-[transform,box-shadow,background-color] duration-200 hover:-translate-y-0.5 hover:bg-orange-hover hover:shadow-[0_12px_30px_-12px_rgba(255,153,28,0.8)] focus-visible:outline-2 focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-60 motion-reduce:hover:translate-y-0">
          {busy ? "Sending…" : "Post comment"}
        </button>
        <button type="button" onClick={onCancel} disabled={busy} className="rounded-full border border-white/25 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:border-orange hover:text-orange">
          Cancel
        </button>
        <p className="w-full text-xs text-white/55">Comments are checked before they appear. We only use your email to reply if needed.</p>
      </div>

      <div aria-live="polite">
        {message && <p className="rounded-xl border border-red-400/40 bg-red-400/10 px-4 py-3 text-sm font-medium text-red-200">{message}</p>}
      </div>
    </form>
  );
}
