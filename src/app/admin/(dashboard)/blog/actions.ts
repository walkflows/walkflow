"use server";

import { revalidatePath } from "next/cache";
import { findRelatedService } from "@/content/related-services";
import { getAdmin } from "@/lib/admin/auth";
import { slugify } from "@/lib/blog/format";
import { cleanText } from "@/lib/blog/sanitize";
import { POST_LIMITS } from "@/lib/blog/types";
import { isUuid, validatePost } from "@/lib/blog/validate";

export type SaveResult = { ok: true; id: string; slug: string; status: "draft" | "published"; warning?: string } | { ok: false; error: string; fieldErrors?: Record<string, string> };
export type SimpleResult = { ok: true } | { ok: false; error: string };

const NOT_ALLOWED = "Your session has ended. Please sign in again.";
const DB_ERROR = "The change could not be saved. Nothing was lost on this page. Please try again.";

/** Public pages are cached; this makes a change show at once without a redeploy. */
function refreshPublicPages() {
  revalidatePath("/blog", "layout");
  revalidatePath("/"); // the "Latest from our blog" section
  revalidatePath("/about"); // the "Read our latest insights" link
  revalidatePath("/author/joshua-ayomide"); // the author's list of articles
  revalidatePath("/sitemap.xml");
}

export type PostIntent = "save" | "publish" | "unpublish";

/** Create (id = null) or update a post. `intent` decides whether it ends as draft or published. */
export async function savePost(id: string | null, input: unknown, intent: PostIntent): Promise<SaveResult> {
  const admin = await getAdmin();
  if (!admin) return { ok: false, error: NOT_ALLOWED };
  if (id !== null && !isUuid(id)) return { ok: false, error: "That post could not be found." };
  if (intent !== "save" && intent !== "publish" && intent !== "unpublish") return { ok: false, error: "Unknown action." };

  const checked = validatePost(input, intent === "publish");
  if (!checked.ok) return { ok: false, error: "Please fix the highlighted fields.", fieldErrors: checked.fieldErrors };

  const { db } = admin;
  let existing: { status: "draft" | "published"; published_at: string | null } | null = null;
  if (id) {
    const found = await db.from("blog_posts").select("status, published_at").eq("id", id).maybeSingle();
    if (found.error) return { ok: false, error: DB_ERROR };
    if (!found.data) return { ok: false, error: "That post no longer exists." };
    existing = found.data as { status: "draft" | "published"; published_at: string | null };
  }

  const status: "draft" | "published" = intent === "publish" ? "published" : intent === "unpublish" ? "draft" : (existing?.status ?? "draft");
  const publishedAt = status === "published" ? (existing?.published_at ?? new Date().toISOString()) : (existing?.published_at ?? null);
  const row = { ...checked.clean, status, published_at: publishedAt };

  const result = id ? await db.from("blog_posts").update(row).eq("id", id).select("id, slug, status").single() : await db.from("blog_posts").insert(row).select("id, slug, status").single();
  if (result.error || !result.data) {
    if (result.error?.code === "23505") return { ok: false, error: "That address is already used by another post.", fieldErrors: { slug: "Another post already uses this address. Change it." } };
    return { ok: false, error: DB_ERROR };
  }
  const saved = result.data as { id: string; slug: string; status: "draft" | "published" };

  // The related service is stored with its own update, so saving a post still works before 0008 has been run.
  const chosen = findRelatedService((input as { relatedService?: unknown } | null)?.relatedService)?.slug ?? null;
  const linked = await db.from("blog_posts").update({ related_service: chosen }).eq("id", saved.id);
  const warning = linked.error && chosen ? "The related service was NOT saved. Run supabase/migrations/0008_blog_related_service.sql in Supabase, then save again." : undefined;

  refreshPublicPages();
  return { ok: true, id: saved.id, slug: saved.slug, status: saved.status, warning };
}

export async function deletePost(id: string): Promise<SimpleResult> {
  const admin = await getAdmin();
  if (!admin) return { ok: false, error: NOT_ALLOWED };
  if (!isUuid(id)) return { ok: false, error: "That post could not be found." };
  const { error } = await admin.db.from("blog_posts").delete().eq("id", id);
  if (error) return { ok: false, error: DB_ERROR };
  refreshPublicPages();
  return { ok: true };
}

function categoryFields(nameInput: unknown): { ok: true; name: string; slug: string } | { ok: false; error: string } {
  const name = cleanText(nameInput, POST_LIMITS.categoryName);
  const slug = slugify(name, 50);
  if (!name || !slug) return { ok: false, error: "Enter a category name (letters or numbers)." };
  return { ok: true, name, slug };
}

export async function addCategory(nameInput: unknown): Promise<SimpleResult> {
  const admin = await getAdmin();
  if (!admin) return { ok: false, error: NOT_ALLOWED };
  const fields = categoryFields(nameInput);
  if (!fields.ok) return fields;
  const last = await admin.db.from("blog_categories").select("sort_order").order("sort_order", { ascending: false }).limit(1);
  const next = ((last.data?.[0] as { sort_order: number } | undefined)?.sort_order ?? 0) + 1;
  const { error } = await admin.db.from("blog_categories").insert({ name: fields.name, slug: fields.slug, sort_order: next });
  if (error) return { ok: false, error: error.code === "23505" ? "A category with that name already exists." : DB_ERROR };
  refreshPublicPages();
  return { ok: true };
}

export async function renameCategory(id: string, nameInput: unknown): Promise<SimpleResult> {
  const admin = await getAdmin();
  if (!admin) return { ok: false, error: NOT_ALLOWED };
  if (!isUuid(id)) return { ok: false, error: "That category could not be found." };
  const fields = categoryFields(nameInput);
  if (!fields.ok) return fields;
  const { error } = await admin.db.from("blog_categories").update({ name: fields.name, slug: fields.slug }).eq("id", id);
  if (error) return { ok: false, error: error.code === "23505" ? "A category with that name already exists." : DB_ERROR };
  refreshPublicPages();
  return { ok: true };
}

export async function deleteCategory(id: string): Promise<SimpleResult> {
  const admin = await getAdmin();
  if (!admin) return { ok: false, error: NOT_ALLOWED };
  if (!isUuid(id)) return { ok: false, error: "That category could not be found." };
  const used = await admin.db.from("blog_posts").select("id", { count: "exact", head: true }).eq("category_id", id);
  if (used.error) return { ok: false, error: DB_ERROR };
  if ((used.count ?? 0) > 0) return { ok: false, error: "Posts still use this category. Move them to another category first." };
  const { error } = await admin.db.from("blog_categories").delete().eq("id", id);
  if (error) return { ok: false, error: DB_ERROR };
  refreshPublicPages();
  return { ok: true };
}
