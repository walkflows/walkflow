import Link from "next/link";
import { blogLatest } from "@/content/blog";
import { Container } from "@/components/ui/Container";
import { PostCard } from "@/components/blog/PostCard";
import { Reveal } from "@/components/ui/Reveal";
import { getPublishedPosts } from "@/lib/blog/data";
import type { BlogPost } from "@/lib/blog/types";

/**
 * Three newest published posts. Renders nothing when there are none, and also when the blog database cannot be read:
 * a blog problem must never break the home page.
 */
export async function LatestPosts() {
  let posts: BlogPost[] = [];
  try {
    posts = (await getPublishedPosts()).slice(0, 3);
  } catch {
    return null;
  }
  if (posts.length === 0) return null;

  return (
    <section aria-labelledby="latest-posts" className="relative isolate overflow-hidden border-t border-white/10 bg-navy-deep px-5 py-16 sm:px-8 sm:py-24">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[22rem] bg-[radial-gradient(ellipse_60%_60%_at_50%_0%,rgba(255,153,28,0.10),transparent)]" />
      <Container>
        <Reveal className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 id="latest-posts" className="text-[clamp(1.75rem,4vw,2.5rem)] leading-tight text-white">
              {blogLatest.heading}
            </h2>
            <p className="mt-3 max-w-xl text-white/70">{blogLatest.intro}</p>
          </div>
          <Link href="/blog" className="text-sm font-semibold text-white underline underline-offset-4 transition-colors hover:text-orange">
            {blogLatest.viewAll} →
          </Link>
        </Reveal>
        <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {posts.map((post, i) => (
            <Reveal key={post.id} delay={i * 0.08} className="h-full">
              <PostCard post={post} headingLevel={3} />
            </Reveal>
          ))}
        </div>
      </Container>
    </section>
  );
}
