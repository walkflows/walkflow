import Link from "next/link";
import { blogIndex } from "@/content/blog";
import { formatDate, readingTimeMinutes } from "@/lib/blog/format";
import type { BlogPost } from "@/lib/blog/types";

/** Dark card (same family as the FAQ cards): subtle border, orange glow and a small lift on hover, slow image zoom. */
export function PostCard({ post, headingLevel = 2 }: { post: BlogPost; headingLevel?: 2 | 3 }) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-[var(--radius-lg)] border border-white/10 bg-navy transition-[transform,box-shadow,border-color] duration-300 ease-out hover:-translate-y-1 hover:border-orange/50 hover:shadow-[0_0_0_1px_rgba(255,153,28,0.25),0_24px_60px_-24px_rgba(255,153,28,0.45)] focus-within:border-orange/50 motion-reduce:hover:translate-y-0">
      <div className="relative aspect-[1200/630] w-full overflow-hidden bg-navy-deep">
        {post.cover_image_url ? (
          // eslint-disable-next-line @next/next/no-img-element -- images come from the Supabase bucket and are already shrunk when uploaded
          <img src={post.cover_image_url} alt={post.cover_image_alt ?? ""} width={1200} height={630} loading="lazy" decoding="async" className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.06] motion-reduce:group-hover:scale-100" />
        ) : (
          <div aria-hidden className="flex h-full w-full items-center justify-center bg-[radial-gradient(ellipse_70%_80%_at_50%_100%,rgba(255,153,28,0.28),transparent)] font-heading text-2xl font-bold text-white/80">
            <span className="text-orange">WALK</span>FLOW
          </div>
        )}
      </div>
      <div className="flex flex-1 flex-col p-5 sm:p-6">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold uppercase tracking-wide text-orange-light">
          {post.category && <span>{post.category.name}</span>}
          <span className="font-medium normal-case tracking-normal text-white/65">
            <time dateTime={post.published_at ?? undefined}>{formatDate(post.published_at)}</time> · {readingTimeMinutes(post.content_html)} min read
          </span>
        </p>
        <Heading className="mt-3 text-xl leading-snug text-white">
          <Link href={`/blog/${post.slug}`} className="after:absolute after:inset-0 after:content-[''] focus-visible:after:outline-2">
            {post.title}
          </Link>
        </Heading>
        <p className="mt-3 flex-1 text-sm leading-relaxed text-white/70">{post.summary}</p>
        <p aria-hidden className="mt-5 text-sm font-semibold text-orange transition-transform duration-300 group-hover:translate-x-1 motion-reduce:group-hover:translate-x-0">
          {blogIndex.readMore} →
        </p>
      </div>
    </article>
  );
}
