import { createPublicClient } from "@/lib/supabase/public";
import { cleanBlogHtml } from "./sanitize";
import { blogImageBase } from "./config";
import type { BlogCategory, BlogPost } from "./types";

/**
 * Public reads for /blog, /blog/[slug] and the sitemap.
 * - Not configured -> empty results (the site still builds and shows an empty blog).
 * - A real read ERROR at run time is thrown, so Next.js keeps serving the last good copy of the page
 *   instead of caching an empty blog. During `next build` (no live traffic) errors give empty results instead.
 */
const POST_COLUMNS = "id, slug, title, summary, content_html, category_id, cover_image_url, cover_image_alt, seo_title, meta_description, status, published_at, created_at, updated_at, category:blog_categories(name, slug)";

const building = () => process.env.NEXT_PHASE === "phase-production-build";

/** The blog tables have not been created yet (the setup SQL has not been run). Treated as "no posts", not as a failure. */
const notSetUp = (error: { code?: string }) => error.code === "PGRST205" || error.code === "42P01";

type Row = Omit<BlogPost, "category"> & { category: BlogPost["category"] | BlogPost["category"][] };

function normalise(row: Row): BlogPost {
  const category = Array.isArray(row.category) ? (row.category[0] ?? null) : row.category;
  return { ...row, category };
}

/** Same cleaning as when saving; a hand-edited database row cannot add a script to the site. */
export const renderableHtml = (html: string): string => cleanBlogHtml(html, blogImageBase());

export async function getPublishedPosts(): Promise<BlogPost[]> {
  const db = createPublicClient();
  if (!db) return [];
  const { data, error } = await db.from("blog_posts").select(POST_COLUMNS).eq("status", "published").order("published_at", { ascending: false }).limit(200);
  if (error) {
    if (building() || notSetUp(error)) return [];
    throw new Error("Could not load blog posts");
  }
  return ((data ?? []) as unknown as Row[]).map(normalise);
}

/** null = the post does not exist (or is a draft). Throws if the database could not be read. */
export async function getPublishedPost(slug: string): Promise<BlogPost | null> {
  const db = createPublicClient();
  if (!db) return null;
  const { data, error } = await db.from("blog_posts").select(POST_COLUMNS).eq("slug", slug).eq("status", "published").maybeSingle();
  if (error) {
    if (building() || notSetUp(error)) return null;
    throw new Error("Could not load blog post");
  }
  return data ? normalise(data as unknown as Row) : null;
}

export async function getPublishedCategories(): Promise<BlogCategory[]> {
  const db = createPublicClient();
  if (!db) return [];
  const { data, error } = await db.from("blog_categories").select("id, name, slug, sort_order").order("sort_order").order("name");
  if (error) {
    if (building() || notSetUp(error)) return [];
    throw new Error("Could not load categories");
  }
  return (data ?? []) as BlogCategory[];
}

/** Up to `limit` other published posts, the same category first, then newest. */
export function pickRelated(current: BlogPost, all: BlogPost[], limit = 3): BlogPost[] {
  const others = all.filter((p) => p.id !== current.id);
  const same = others.filter((p) => current.category_id && p.category_id === current.category_id);
  const rest = others.filter((p) => !same.includes(p));
  return [...same, ...rest].slice(0, limit);
}

/** True when at least one post is published. Never throws: used for optional links, which must simply stay hidden if the blog cannot be read. */
export async function hasPublishedPosts(): Promise<boolean> {
  const db = createPublicClient();
  if (!db) return false;
  const { data, error } = await db.from("blog_posts").select("id").eq("status", "published").limit(1);
  return !error && (data?.length ?? 0) > 0;
}
