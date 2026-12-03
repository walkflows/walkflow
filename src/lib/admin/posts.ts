import type { AdminContext } from "./auth";
import type { BlogCategory, BlogPost } from "@/lib/blog/types";

const COLUMNS = "id, slug, title, summary, content_html, category_id, cover_image_url, cover_image_alt, seo_title, meta_description, status, published_at, created_at, updated_at, category:blog_categories(name, slug)";

type Row = Omit<BlogPost, "category"> & { category: BlogPost["category"] | BlogPost["category"][] };
const normalise = (row: Row): BlogPost => ({ ...row, category: Array.isArray(row.category) ? (row.category[0] ?? null) : row.category });

/** Admin reads (drafts included). Runs as the signed-in admin, so Row Level Security allows it. */
export async function listAllPosts({ db }: AdminContext): Promise<{ posts: BlogPost[]; error: boolean }> {
  const { data, error } = await db.from("blog_posts").select(COLUMNS).order("updated_at", { ascending: false }).limit(500);
  return { posts: ((data ?? []) as unknown as Row[]).map(normalise), error: !!error };
}

export async function getPostById({ db }: AdminContext, id: string): Promise<{ post: BlogPost | null; error: boolean }> {
  const { data, error } = await db.from("blog_posts").select(COLUMNS).eq("id", id).maybeSingle();
  return { post: data ? normalise(data as unknown as Row) : null, error: !!error };
}

export async function listCategories({ db }: AdminContext): Promise<{ categories: BlogCategory[]; error: boolean }> {
  const { data, error } = await db.from("blog_categories").select("id, name, slug, sort_order").order("sort_order").order("name");
  return { categories: (data ?? []) as BlogCategory[], error: !!error };
}
