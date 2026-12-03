import type { Metadata } from "next";
import Image from "next/image";
import { AuthorLinks } from "@/components/blog/AuthorLinks";
import { PostCard } from "@/components/blog/PostCard";
import { Container } from "@/components/ui/Container";
import { Reveal } from "@/components/ui/Reveal";
import { author, authorText } from "@/content/author";
import { getPublishedPosts } from "@/lib/blog/data";
import { authorPageSchema } from "@/lib/seo/blog-schema";

// Cached page. Publishing, editing or deleting a post refreshes it at once; this is the safety net.
export const revalidate = 300; // seconds. Must be a plain number for Next.js.

export const metadata: Metadata = {
  title: { absolute: authorText.pageSeoTitle },
  description: authorText.pageSeoDescription,
  alternates: { canonical: author.path },
  openGraph: {
    type: "profile",
    siteName: "WALKFLOW",
    locale: "en_GB",
    url: author.path,
    title: author.heading,
    description: authorText.pageSeoDescription,
    images: [{ url: author.photo.src, width: author.photo.width, height: author.photo.height, alt: author.photo.alt }],
  },
};

export default async function AuthorPage() {
  // Every published post is by this author (the blog has one author).
  const posts = await getPublishedPosts();
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(authorPageSchema()).replace(/</g, "\\u003c") }} />
      <section className="relative isolate overflow-hidden bg-navy-deep pb-14 pt-14 text-white sm:pb-20 sm:pt-20">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[26rem] bg-[radial-gradient(ellipse_60%_60%_at_50%_0%,rgba(255,153,28,0.14),transparent)]" />
        <Container className="max-w-4xl">
          <div className="flex flex-col items-start gap-8 md:flex-row md:items-center">
            <Image src={author.photo.src} alt={author.photo.alt} width={240} height={240} priority className="h-44 w-44 flex-none rounded-[var(--radius-xl)] border border-white/15 object-cover shadow-[0_30px_80px_-30px_rgba(255,153,28,0.45)] md:h-60 md:w-60" />
            <div className="min-w-0">
              <h1 className="text-[clamp(1.75rem,4vw,2.6rem)] leading-[1.18] text-white">{author.heading}</h1>
              <p className="mt-5 text-base leading-relaxed text-white/75 sm:text-lg">{author.bio}</p>
              <div className="mt-6">
                <AuthorLinks />
              </div>
            </div>
          </div>
        </Container>
      </section>

      <section aria-labelledby="author-posts" className="border-t border-white/10 bg-navy-deep py-14 sm:py-20">
        <Container className="max-w-6xl">
          <h2 id="author-posts" className="text-2xl text-white">
            {authorText.postsHeading}
          </h2>
          {posts.length === 0 ? (
            <p className="mt-8 rounded-[var(--radius-lg)] border border-dashed border-white/20 bg-navy p-10 text-center text-white/70">{authorText.noPosts}</p>
          ) : (
            <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {posts.map((post, i) => (
                <Reveal key={post.id} delay={(i % 3) * 0.08} className="h-full">
                  <PostCard post={post} headingLevel={3} />
                </Reveal>
              ))}
            </div>
          )}
        </Container>
      </section>
    </>
  );
}
