import Link from "next/link";
import type { ReactNode } from "react";
import { AdminPage } from "@/components/admin/AdminPage";
import { IconBlog, IconCalendar, IconCheckCircle, IconImage, IconPencil, IconPlus, IconTag } from "@/components/admin/icons";
import { PostActions } from "@/components/admin/PostActions";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { adminBtn, adminCard } from "@/components/admin/styles";
import { requireAdmin } from "@/lib/admin/auth";
import { listAllPosts, listCategories } from "@/lib/admin/posts";
import { formatDate } from "@/lib/blog/format";

export const dynamic = "force-dynamic";

const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

function Stat({ icon, label, value, hint }: { icon: ReactNode; label: string; value: string; hint: string }) {
  return (
    <div className={`${adminCard} flex items-start gap-4 p-5`}>
      <span className="grid h-11 w-11 flex-none place-items-center rounded-xl bg-orange/15 text-orange-dark">{icon}</span>
      <div className="min-w-0">
        <p className="text-sm font-medium text-muted">{label}</p>
        <p className="mt-1 text-2xl font-extrabold leading-tight tabular-nums text-ink">{value}</p>
        <p className="mt-1 truncate text-xs text-muted">{hint}</p>
      </div>
    </div>
  );
}

function Thumb({ url, alt }: { url: string | null; alt: string | null }) {
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element -- admin thumbnail from this project's bucket
    <img src={url} alt={alt ?? ""} className="h-12 w-[4.5rem] flex-none rounded-lg border border-border object-cover" />
  ) : (
    <span aria-hidden="true" className="grid h-12 w-[4.5rem] flex-none place-items-center rounded-lg border border-dashed border-border bg-surface text-muted">
      <IconImage />
    </span>
  );
}

export default async function AdminBlogList() {
  const admin = await requireAdmin();
  const [{ posts, error }, { categories }] = await Promise.all([listAllPosts(admin), listCategories(admin)]);

  const published = posts.filter((p) => p.status === "published");
  const drafts = posts.length - published.length;
  const lastPublished = published.map((p) => p.published_at).filter((d): d is string => !!d).sort().at(-1);

  return (
    <AdminPage
      title="Blog posts"
      description="Write, publish and manage the articles on walkflow.tech/blog."
      actions={
        <>
          <Link href="/admin/blog/categories" className={adminBtn.outline}>
            <IconTag className="h-4 w-4" />
            Categories
          </Link>
          <Link href="/admin/blog/new" className={adminBtn.primary}>
            <IconPlus className="h-4 w-4" />
            New post
          </Link>
        </>
      }
    >
      {error && (
        <p role="alert" className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          The posts could not be loaded. Check that the database setup file has been run, then refresh.
        </p>
      )}

      <section aria-label="Overview" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat icon={<IconCheckCircle />} label="Published posts" value={String(published.length)} hint="Live on the blog" />
        <Stat icon={<IconPencil />} label="Drafts" value={String(drafts)} hint="Not visible to visitors" />
        <Stat icon={<IconTag />} label="Categories" value={String(categories.length)} hint="Used to group posts" />
        <Stat icon={<IconCalendar />} label="Last published" value={lastPublished ? shortDate(lastPublished) : "—"} hint={lastPublished ? "Most recent live post" : "Nothing published yet"} />
      </section>

      {!error && posts.length === 0 && (
        <section className={`${adminCard} mt-6 px-6 py-14 text-center`}>
          <span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-orange/15 text-orange-dark">
            <IconBlog className="h-8 w-8" />
          </span>
          <h2 className="mt-5 text-lg font-bold text-ink">No posts yet</h2>
          <p className="mx-auto mt-2 max-w-sm text-sm text-muted">Your first article is a few minutes away. Write a draft, add a cover image, then publish when you are happy with it.</p>
          <Link href="/admin/blog/new" className={`${adminBtn.primary} mt-6`}>
            <IconPlus className="h-4 w-4" />
            Write the first post
          </Link>
        </section>
      )}

      {posts.length > 0 && (
        <section className={`${adminCard} mt-6 overflow-hidden`} aria-label="All posts">
          <div className="flex items-center justify-between border-b border-border px-5 py-4">
            <h2 className="text-base font-bold text-ink">All posts</h2>
            <p className="text-xs text-muted">{posts.length} total, newest change first</p>
          </div>

          {/* Wide screens: table */}
          <table className="hidden w-full text-left text-sm md:table">
            <caption className="sr-only">All blog posts, newest change first</caption>
            <thead className="bg-surface text-xs uppercase tracking-wide text-muted">
              <tr>
                <th scope="col" className="px-5 py-3 font-semibold">Post</th>
                <th scope="col" className="px-3 py-3 font-semibold">Category</th>
                <th scope="col" className="px-3 py-3 font-semibold">Status</th>
                <th scope="col" className="px-3 py-3 font-semibold">Updated</th>
                <th scope="col" className="px-5 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {posts.map((post) => (
                <tr key={post.id} className="border-t border-border transition-colors hover:bg-surface/60">
                  <td className="px-5 py-3.5">
                    <div className="flex min-w-0 items-center gap-3.5">
                      <Thumb url={post.cover_image_url} alt={post.cover_image_alt} />
                      <div className="min-w-0">
                        <Link href={`/admin/blog/${post.id}`} className="line-clamp-2 font-semibold text-ink underline-offset-2 hover:underline">
                          {post.title || "Untitled"}
                        </Link>
                        <p className="mt-0.5 truncate text-xs text-muted">/blog/{post.slug}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3.5">
                    {post.category ? <span className="inline-block whitespace-nowrap rounded-full bg-navy-deep px-2.5 py-1 text-xs font-semibold text-white">{post.category.name}</span> : <span className="text-muted">—</span>}
                  </td>
                  <td className="px-3 py-3.5">
                    <StatusBadge status={post.status} />
                  </td>
                  <td className="whitespace-nowrap px-3 py-3.5 text-muted">{formatDate(post.updated_at)}</td>
                  <td className="px-5 py-3.5">
                    <PostActions id={post.id} title={post.title} slug={post.slug} published={post.status === "published"} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Small screens: cards */}
          <ul className="divide-y divide-border md:hidden">
            {posts.map((post) => (
              <li key={post.id} className="space-y-3 p-4">
                <div className="flex items-start gap-3">
                  <Thumb url={post.cover_image_url} alt={post.cover_image_alt} />
                  <div className="min-w-0 flex-1">
                    <Link href={`/admin/blog/${post.id}`} className="line-clamp-2 font-semibold text-ink">
                      {post.title || "Untitled"}
                    </Link>
                    <p className="mt-0.5 truncate text-xs text-muted">/blog/{post.slug}</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={post.status} />
                  {post.category && <span className="rounded-full bg-navy-deep px-2.5 py-1 text-xs font-semibold text-white">{post.category.name}</span>}
                  <span className="text-xs text-muted">{formatDate(post.updated_at)}</span>
                </div>
                <PostActions id={post.id} title={post.title} slug={post.slug} published={post.status === "published"} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </AdminPage>
  );
}
