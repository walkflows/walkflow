"use client";

import { useEffect, useRef, useState } from "react";
import { likePost } from "@/app/blog/[slug]/actions";
import { cx } from "@/lib/utils";

type State = { count: number; liked: boolean };

/** Heart button: one like per browser, no login. Hidden if likes are not available (for example before the database setup). */
export function LikeButton({ slug }: { slug: string }) {
  const [state, setState] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);
  const [pop, setPop] = useState(false);
  const [error, setError] = useState("");
  const popTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    let live = true;
    fetch(`/api/blog/engagement?slug=${encodeURIComponent(slug)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d: { available?: boolean; count?: number; liked?: boolean }) => {
        if (live && d.available) setState({ count: d.count ?? 0, liked: d.liked === true });
      })
      .catch(() => {});
    return () => {
      live = false;
      clearTimeout(popTimer.current);
    };
  }, [slug]);

  if (!state) return null;

  async function like() {
    if (busy || !state || state.liked) return;
    setBusy(true);
    setError("");
    setState({ count: state.count + 1, liked: true }); // instant feedback; replaced by the real count below
    setPop(true);
    popTimer.current = setTimeout(() => setPop(false), 600);
    const result = await likePost(slug);
    setBusy(false);
    if (result.ok) setState(result.state);
    else {
      setState(state);
      setError(result.error);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        onClick={() => void like()}
        disabled={busy}
        aria-pressed={state.liked}
        aria-label={`${state.liked ? "You liked this article" : "Like this article"}. ${state.count} ${state.count === 1 ? "like" : "likes"}`}
        className={cx(
          "group inline-flex items-center gap-2.5 rounded-full border px-4 py-2 text-sm font-semibold transition-[transform,box-shadow,background-color,border-color] duration-200 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 motion-reduce:hover:translate-y-0",
          state.liked ? "border-orange bg-orange/15 text-orange-light" : "border-white/25 text-white hover:border-orange hover:shadow-[0_10px_30px_-14px_rgba(255,153,28,0.7)]",
        )}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" className={cx("h-5 w-5 transition-colors", pop && "heart-pop", state.liked ? "fill-orange stroke-orange" : "fill-transparent stroke-current")} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 20.5s-7.5-4.6-9.3-9.2C1.5 8 3.4 5 6.6 5c2 0 3.5 1.1 5.4 3.2C13.9 6.1 15.4 5 17.4 5c3.2 0 5.1 3 3.9 6.3-1.8 4.6-9.3 9.2-9.3 9.2z" />
        </svg>
        <span className="tabular-nums">{state.count}</span>
        <span>{state.liked ? "Liked" : "Like"}</span>
      </button>
      {error && (
        <p role="alert" className="text-sm text-red-300">
          {error}
        </p>
      )}
    </div>
  );
}
