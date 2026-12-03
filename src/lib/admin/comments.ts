import type { AdminContext } from "./auth";

export type AdminComment = {
  id: string;
  author_name: string;
  author_email: string;
  body: string;
  status: "pending" | "approved";
  reply_text: string | null;
  replied_at: string | null;
  created_at: string;
  post: { title: string; slug: string } | null;
};

type Row = Omit<AdminComment, "post"> & { post: AdminComment["post"] | AdminComment["post"][] };

const COLUMNS = "id, author_name, author_email, body, status, reply_text, replied_at, created_at, post:blog_posts(title, slug)";

/** Admin reads run as the signed-in admin, so Row Level Security allows them. `setup: false` = the comments SQL has not been run yet. */
export async function listComments({ db }: AdminContext, status: "pending" | "approved" | "all"): Promise<{ comments: AdminComment[]; error: boolean; setup: boolean }> {
  let query = db.from("blog_comments").select(COLUMNS).order("created_at", { ascending: false }).limit(300);
  if (status !== "all") query = query.eq("status", status);
  const { data, error } = await query;
  if (error) return { comments: [], error: true, setup: error.code !== "PGRST205" && error.code !== "42P01" };
  const comments = ((data ?? []) as unknown as Row[]).map((r) => ({ ...r, post: Array.isArray(r.post) ? (r.post[0] ?? null) : r.post }));
  return { comments, error: false, setup: true };
}

/** Number of comments waiting for approval (0 when the table does not exist yet or on any error). */
export async function pendingCommentCount({ db }: AdminContext): Promise<number> {
  const { count, error } = await db.from("blog_comments").select("id", { count: "exact", head: true }).eq("status", "pending");
  return error ? 0 : (count ?? 0);
}
