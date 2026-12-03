import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { blogFallbackSocialImage } from "@/content/blog";
import { PostArticle } from "@/components/blog/PostArticle";
import { getPublishedPost, getPublishedPosts, pickRelated } from "@/lib/blog/data";
import { isValidSlug } from "@/lib/blog/format";
import { getPublicRelatedService } from "@/lib/blog/related-service";
import { author } from "@/content/author";
import { postSchema } from "@/lib/seo/blog-schema";

// Cached page. Publishing, editing or deleting in the dashboard refreshes it at once; this is the safety net.
export const revalidate = 300; // seconds. Must be a plain number for Next.js (an imported constant is rejected).

export async function generateStaticParams() {
  const posts = await getPublishedPosts();
  return posts.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  if (!isValidSlug(slug)) return {};
  const post = await getPublishedPost(slug);
  if (!post) return { robots: { index: false, follow: false } };
  const title = post.seo_title || post.title;
  const description = post.meta_description || post.summary || undefined;
  const image = post.cover_image_url || blogFallbackSocialImage;
  return {
    title: { absolute: `${title} | WALKFLOW` },
    description,
    alternates: { canonical: `/blog/${post.slug}` },
    authors: [{ name: author.name, url: author.path }],
    openGraph: {
      type: "article",
      siteName: "WALKFLOW",
      locale: "en_GB",
      url: `/blog/${post.slug}`,
      title,
      description,
      authors: [`https://walkflow.tech${author.path}`],
      publishedTime: post.published_at ?? undefined,
      modifiedTime: post.updated_at,
      images: [{ url: image, alt: post.cover_image_alt || post.title }],
    },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

export default async function BlogPostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!isValidSlug(slug)) notFound();
  const post = await getPublishedPost(slug);
  if (!post) notFound();
  const [posts, relatedService] = await Promise.all([getPublishedPosts(), getPublicRelatedService(post.id)]);
  const related = pickRelated(post, posts);
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(postSchema(post)).replace(/</g, "\\u003c") }} />
      <PostArticle post={post} related={related} relatedService={relatedService} />
    </>
  );
}
