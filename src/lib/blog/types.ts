export type PostStatus = "draft" | "published";

export type BlogCategory = { id: string; name: string; slug: string; sort_order: number };

export type BlogPost = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  content_html: string;
  category_id: string | null;
  cover_image_url: string | null;
  cover_image_alt: string | null;
  seo_title: string | null;
  meta_description: string | null;
  status: PostStatus;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  category: { name: string; slug: string } | null;
};

/** Everything the editor sends when saving. The server re-checks every field. */
export type PostInput = {
  title: string;
  slug: string;
  summary: string;
  contentHtml: string;
  categoryId: string | null;
  /** Slug of a service page, or null. Saved separately (column added by 0008). */
  relatedService: string | null;
  coverImageUrl: string | null;
  coverImageAlt: string;
  seoTitle: string;
  metaDescription: string;
};

export const POST_LIMITS = { title: 140, summary: 300, slug: 80, seoTitle: 70, metaDescription: 170, coverAlt: 200, categoryName: 40 } as const;
