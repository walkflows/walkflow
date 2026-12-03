import type { Metadata } from "next";
import { blogIndex } from "@/content/blog";
import { Container } from "@/components/ui/Container";
import { Reveal } from "@/components/ui/Reveal";
import { PostCard } from "@/components/blog/PostCard";
import { getPublishedPosts } from "@/lib/blog/data";

// Cached page. It refreshes at once when a post is published, edited or deleted, and at the latest every few minutes.
export const revalidate = 300; // seconds. Must be a plain number for Next.js (an imported constant is rejected).

export const metadata: Metadata = {
  title: { absolute: blogIndex.seoTitle },
  description: blogIndex.seoDescription,
  alternates: { canonical: "/blog" },
};

export default async function BlogIndexPage() {
  const posts = await getPublishedPosts();
  return (
    <>
      <section className="relative isolate overflow-hidden bg-navy-deep pb-16 pt-16 text-white sm:pb-20 sm:pt-24">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[26rem] bg-[radial-gradient(ellipse_60%_60%_at_50%_0%,rgba(255,153,28,0.14),transparent)]" />
        <Container className="max-w-3xl">
          <p className="text-sm font-semibold uppercase tracking-wide text-orange-light">{blogIndex.eyebrow}</p>
          <h1 className="mt-4 text-[clamp(2rem,5vw,3.25rem)] leading-[1.12] text-white">{blogIndex.heading}</h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-white/75">{blogIndex.intro}</p>
        </Container>
      </section>

      <section aria-label="Articles" className="border-t border-white/10 bg-navy-deep px-5 py-14 sm:px-8 sm:py-20">
        <Container>
          {posts.length === 0 ? (
            <p className="rounded-[var(--radius-lg)] border border-dashed border-white/20 bg-navy p-10 text-center text-white/70">{blogIndex.empty}</p>
          ) : (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {posts.map((post, i) => (
                <Reveal key={post.id} delay={(i % 3) * 0.08} className="h-full">
                  <PostCard post={post} />
                </Reveal>
              ))}
            </div>
          )}
        </Container>
      </section>
    </>
  );
}
