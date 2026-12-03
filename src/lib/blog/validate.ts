import { blogImageBase } from "./config";
import { isValidSlug, slugify, stripHtml } from "./format";
import { cleanBlogHtml, cleanText } from "./sanitize";
import { POST_LIMITS, type PostInput } from "./types";

export type CleanPost = {
  title: string;
  slug: string;
  summary: string;
  content_html: string;
  category_id: string | null;
  cover_image_url: string | null;
  cover_image_alt: string | null;
  seo_title: string | null;
  meta_description: string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

/**
 * Checks and cleans what the editor sent. Never trusts the browser: types, lengths, slug shape, the category id and
 * the image address (only this project's own blog-images bucket is accepted) are all re-checked here.
 * `publishing` adds the rules a post must meet before it can go live.
 */
export function validatePost(input: unknown, publishing: boolean): { ok: true; clean: CleanPost } | { ok: false; fieldErrors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const raw = (input && typeof input === "object" ? input : {}) as Partial<Record<keyof PostInput, unknown>>;

  const title = cleanText(raw.title, POST_LIMITS.title);
  if (!title) errors.title = "Add a title.";

  const slugSource = typeof raw.slug === "string" && raw.slug.trim() ? raw.slug : title;
  const slug = slugify(String(slugSource), POST_LIMITS.slug);
  if (!isValidSlug(slug)) errors.slug = "Use letters, numbers and single hyphens only.";

  const summary = cleanText(raw.summary, POST_LIMITS.summary);
  const seoTitle = cleanText(raw.seoTitle, POST_LIMITS.seoTitle);
  const metaDescription = cleanText(raw.metaDescription, POST_LIMITS.metaDescription);

  const contentSource = typeof raw.contentHtml === "string" ? raw.contentHtml : "";
  if (contentSource.length > 400_000) errors.contentHtml = "This post is too long to save. Split it into two posts.";
  const content = cleanBlogHtml(contentSource.slice(0, 400_000), blogImageBase());
  if (content.length > 200_000) errors.contentHtml = "This post is too long to save. Split it into two posts.";

  let categoryId: string | null = null;
  if (raw.categoryId !== null && raw.categoryId !== undefined && raw.categoryId !== "") {
    if (isUuid(raw.categoryId)) categoryId = raw.categoryId;
    else errors.categoryId = "Choose a category from the list.";
  }

  let coverUrl: string | null = null;
  const base = blogImageBase();
  if (typeof raw.coverImageUrl === "string" && raw.coverImageUrl.trim()) {
    const url = raw.coverImageUrl.trim();
    if (base && url.startsWith(base) && url.length <= 500 && !/[\s"'<>]/.test(url)) coverUrl = url;
    else errors.coverImageUrl = "The cover image must be uploaded through the dashboard.";
  }
  const coverAlt = cleanText(raw.coverImageAlt, POST_LIMITS.coverAlt);

  if (publishing) {
    if (stripHtml(content).length < 50) errors.contentHtml = "Write the post before publishing (at least a few sentences).";
    if (!summary) errors.summary = "Add a short summary. It shows on the blog list.";
    if (!categoryId) errors.categoryId = "Choose a category before publishing.";
    if (coverUrl && !coverAlt) errors.coverImageAlt = "Describe the cover image in a few words (for screen readers and search).";
  }

  if (Object.keys(errors).length > 0) return { ok: false, fieldErrors: errors };
  return {
    ok: true,
    clean: {
      title,
      slug,
      summary,
      content_html: content,
      category_id: categoryId,
      cover_image_url: coverUrl,
      cover_image_alt: coverUrl ? coverAlt || null : null,
      seo_title: seoTitle || null,
      meta_description: metaDescription || null,
    },
  };
}
