"use server";

import { revalidatePath } from "next/cache";
import { getAdmin } from "@/lib/admin/auth";
import { cleanText } from "@/lib/blog/sanitize";
import { isUuid } from "@/lib/blog/validate";

export type CommentResult = { ok: true } | { ok: false; error: string };

const NOT_ALLOWED = "Your session has ended. Please sign in again.";
const DB_ERROR = "The change could not be saved. Please try again.";

/** Approved comments are shown on cached post pages, so refresh them at once. */
const refresh = () => {
  revalidatePath("/blog", "layout");
  revalidatePath("/admin/comments");
};

export async function setCommentApproved(id: string, approved: boolean): Promise<CommentResult> {
  const admin = await getAdmin();
  if (!admin) return { ok: false, error: NOT_ALLOWED };
  if (!isUuid(id)) return { ok: false, error: "That comment could not be found." };
  const { error } = await admin.db.from("blog_comments").update({ status: approved ? "approved" : "pending", approved_at: approved ? new Date().toISOString() : null }).eq("id", id);
  if (error) return { ok: false, error: DB_ERROR };
  refresh();
  return { ok: true };
}

/** Saves (or, with empty text, removes) the public reply. The reply only shows once the comment is approved. */
export async function replyToComment(id: string, text: unknown): Promise<CommentResult> {
  const admin = await getAdmin();
  if (!admin) return { ok: false, error: NOT_ALLOWED };
  if (!isUuid(id)) return { ok: false, error: "That comment could not be found." };
  const reply = cleanText(text, 2000);
  const { error } = await admin.db.from("blog_comments").update({ reply_text: reply || null, replied_at: reply ? new Date().toISOString() : null }).eq("id", id);
  if (error) return { ok: false, error: DB_ERROR };
  refresh();
  return { ok: true };
}

export async function deleteComment(id: string): Promise<CommentResult> {
  const admin = await getAdmin();
  if (!admin) return { ok: false, error: NOT_ALLOWED };
  if (!isUuid(id)) return { ok: false, error: "That comment could not be found." };
  const { error } = await admin.db.from("blog_comments").delete().eq("id", id);
  if (error) return { ok: false, error: DB_ERROR };
  refresh();
  return { ok: true };
}
