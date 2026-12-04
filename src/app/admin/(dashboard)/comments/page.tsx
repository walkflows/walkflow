import Link from "next/link";
import { AdminPage } from "@/components/admin/AdminPage";
import { CommentModerator } from "@/components/admin/CommentModerator";
import { IconComment } from "@/components/admin/icons";
import { adminCard } from "@/components/admin/styles";
import { requireAdmin } from "@/lib/admin/auth";
import { listComments, pendingCommentCount } from "@/lib/admin/comments";
import { cx } from "@/lib/utils";

export const dynamic = "force-dynamic";

type Filter = "pending" | "approved" | "all";
const filters: { id: Filter; label: string }[] = [
  { id: "pending", label: "Waiting" },
  { id: "approved", label: "Approved" },
  { id: "all", label: "All" },
];

export default async function CommentsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const admin = await requireAdmin();
  const { status } = await searchParams;
  const filter: Filter = status === "approved" || status === "all" ? status : "pending";
  const [{ comments, error, setup }, waiting] = await Promise.all([listComments(admin, filter), pendingCommentCount(admin)]);

  return (
    <AdminPage title="Comments" description="Nothing appears on a post until you approve it. You can also reply or delete.">
      <nav aria-label="Filter comments" className="mb-5 flex flex-wrap gap-1 border-b border-border">
        {filters.map((f) => (
          <Link
            key={f.id}
            href={f.id === "pending" ? "/admin/comments" : `/admin/comments?status=${f.id}`}
            aria-current={filter === f.id ? "page" : undefined}
            className={cx("-mb-px inline-flex min-h-10 items-center gap-2 border-b-2 px-3 text-sm font-semibold transition-colors", filter === f.id ? "border-orange text-ink" : "border-transparent text-muted hover:text-ink")}
          >
            {f.label}
            {f.id === "pending" && waiting > 0 && <span className="rounded-full bg-orange px-1.5 text-[0.7rem] font-bold leading-5 text-navy-deep">{waiting}</span>}
          </Link>
        ))}
      </nav>

      {error && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {setup ? "The comments could not be loaded. Please refresh." : "Comments are not set up yet. Run the file supabase/migrations/0007_blog_engagement.sql in the Supabase SQL Editor, then refresh."}
        </p>
      )}

      {!error && comments.length === 0 && (
        <section className={cx(adminCard, "px-6 py-14 text-center")}>
          <span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-orange/15 text-orange-dark">
            <IconComment className="h-8 w-8" />
          </span>
          <h2 className="mt-5 text-lg font-bold text-ink">{filter === "pending" ? "Nothing waiting for approval" : "No comments here yet"}</h2>
          <p className="mx-auto mt-2 max-w-sm text-sm text-muted">When a visitor comments on a post, it shows up here first. You will also get a Telegram alert once the alert workflow is connected.</p>
        </section>
      )}

      {comments.length > 0 && (
        <ul className="space-y-4">
          {comments.map((c) => (
            <CommentModerator key={c.id} comment={c} />
          ))}
        </ul>
      )}
    </AdminPage>
  );
}
