import { author } from "@/content/author";
import { blogFallbackSocialImage } from "@/content/blog";
import type { BlogPost } from "@/lib/blog/types";

const SITE = "https://walkflow.tech";

const organization = {
  "@type": "Organization",
  "@id": `${SITE}/#organization`,
  name: "WALKFLOW",
  url: SITE,
  logo: { "@type": "ImageObject", url: `${SITE}/icon2.png` },
};

/** The author as a schema.org Person. The profile links come from content/author.ts. */
const person = {
  "@type": "Person",
  "@id": `${SITE}${author.path}#person`,
  name: author.name,
  url: `${SITE}${author.path}`,
  jobTitle: author.jobTitle,
  description: author.bio,
  image: `${SITE}${author.photo.src}`,
  worksFor: { "@type": "Organization", "@id": `${SITE}/#organization`, name: "WALKFLOW", url: SITE },
  sameAs: author.links.map((l) => l.href),
};

/** Article structured data. Only facts that exist: title, dates, image, the author and the WALKFLOW organisation. No ratings. */
export function postSchema(post: BlogPost) {
  const url = `${SITE}/blog/${post.slug}`;
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    mainEntityOfPage: { "@type": "WebPage", "@id": url },
    headline: (post.seo_title || post.title).slice(0, 110),
    description: post.meta_description || post.summary || undefined,
    image: post.cover_image_url || `${SITE}${blogFallbackSocialImage}`,
    datePublished: post.published_at ?? undefined,
    dateModified: post.updated_at,
    author: person,
    publisher: organization,
    ...(post.category ? { articleSection: post.category.name } : {}),
  };
}

export function authorPageSchema() {
  return { "@context": "https://schema.org", "@type": "ProfilePage", url: `${SITE}${author.path}`, mainEntity: person };
}
