import Link from "next/link";
import { author } from "@/content/author";
import { blogCta, blogIndex } from "@/content/blog";
import { findRelatedService } from "@/content/related-services";
import { Button } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { AuthorBox } from "@/components/blog/AuthorBox";
import { CommentsSection } from "@/components/blog/CommentsSection";
import { PostCard } from "@/components/blog/PostCard";
import { ReadingProgress } from "@/components/blog/ReadingProgress";
import { RelatedServiceBox } from "@/components/blog/RelatedServiceBox";
import { Reveal } from "@/components/ui/Reveal";
import { renderableHtml } from "@/lib/blog/data";
import { formatDate, readingTimeMinutes } from "@/lib/blog/format";
import type { BlogPost } from "@/lib/blog/types";

/** One article page. Used by the public /blog/[slug] page and by the admin preview, so they always look the same. */
export function PostArticle({ post, related, relatedService = null, showEngagement = true }: { post: BlogPost; related: BlogPost[]; relatedService?: string | null; showEngagement?: boolean }) {
  const service = findRelatedService(relatedService);
  const minutes = readingTimeMinutes(post.content_html);
  return (
    <>
      <ReadingProgress targetId="article-body" />
      <article>
        <header className="relative isolate overflow-hidden bg-navy-deep pb-12 pt-14 text-white sm:pb-16 sm:pt-20">
          <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[24rem] bg-[radial-gradient(ellipse_60%_60%_at_50%_0%,rgba(255,153,28,0.14),transparent)]" />
          <Container className="max-w-3xl">
            <nav aria-label="Breadcrumb" className="text-sm text-white/70">
              <Link href="/blog" className="hover:text-orange">
                Blog
              </Link>
              {post.category && (
                <>
                  <span aria-hidden> / </span>
                  <span>{post.category.name}</span>
                </>
              )}
            </nav>
            <h1 className="mt-5 text-[clamp(1.9rem,4.6vw,3rem)] leading-[1.15] text-white">{post.title}</h1>
            {post.summary && <p className="mt-5 text-lg leading-relaxed text-white/75">{post.summary}</p>}
            <p className="mt-6 text-sm text-white/70">
              By{" "}
              <Link href={author.path} rel="author" className="font-semibold text-white underline-offset-4 hover:text-orange hover:underline">
                {author.name}
              </Link>{" "}
              · <time dateTime={post.published_at ?? undefined}>{formatDate(post.published_at)}</time> · {minutes} min read
            </p>
          </Container>
          {post.cover_image_url && (
            <Container className="mt-10 max-w-4xl sm:mt-12">
              {/* eslint-disable-next-line @next/next/no-img-element -- image comes from the Supabase bucket and is already shrunk when uploaded */}
              <img src={post.cover_image_url} alt={post.cover_image_alt ?? ""} width={1200} height={630} fetchPriority="high" decoding="async" className="aspect-[1200/630] h-auto w-full rounded-[var(--radius-lg)] border border-white/10 bg-navy object-cover shadow-[0_30px_80px_-30px_rgba(0,0,0,0.8)]" />
            </Container>
          )}
        </header>

        <Container className="max-w-[42rem] px-5 py-12 sm:px-0 sm:py-16">
          <div id="article-body" className="blog-prose" dangerouslySetInnerHTML={{ __html: renderableHtml(post.content_html) }} />
        </Container>
      </article>

      <div className="bg-navy-deep px-5 py-12 sm:px-8 sm:py-16">
        <div className="mx-auto w-full max-w-[46rem] space-y-6">
          {service && <RelatedServiceBox service={service} />}
          <AuthorBox />
          {showEngagement && <CommentsSection slug={post.slug} />}
        </div>
      </div>

      <section aria-labelledby="blog-cta" className="border-t border-border bg-sand px-5 py-16 sm:px-8">
        <Container className="max-w-2xl text-center">
          <h2 id="blog-cta" className="text-[clamp(1.5rem,3.4vw,2.1rem)] leading-tight text-ink">
            {blogCta.heading}
          </h2>
          <p className="mx-auto mt-4 max-w-lg leading-relaxed text-muted">{blogCta.body}</p>
          <div className="mt-7 flex justify-center">
            <Button href={blogCta.primary.href}>{blogCta.primary.label}</Button>
          </div>
        </Container>
      </section>

      {related.length > 0 && (
        <section aria-labelledby="blog-related" className="border-t border-white/10 bg-navy-deep px-5 py-16 sm:px-8 sm:py-20">
          <Container>
            <h2 id="blog-related" className="text-2xl text-white">
              {blogIndex.related}
            </h2>
            <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {related.map((p, i) => (
                <Reveal key={p.id} delay={i * 0.08} className="h-full">
                  <PostCard post={p} headingLevel={3} />
                </Reveal>
              ))}
            </div>
          </Container>
        </section>
      )}
    </>
  );
}
