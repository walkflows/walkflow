"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { deletePost, savePost, type PostIntent } from "@/app/admin/(dashboard)/blog/actions";
import { adminCard } from "@/components/admin/styles";
import { RichTextEditor } from "@/components/admin/RichTextEditor";
import { uploadBlogImage } from "@/lib/blog/client-upload";
import { slugify } from "@/lib/blog/format";
import { POST_LIMITS, type BlogCategory, type BlogPost } from "@/lib/blog/types";
import { cx } from "@/lib/utils";

type Props = { post: BlogPost | null; categories: BlogCategory[]; services: { slug: string; name: string }[]; relatedService: string | null };

const input = "mt-1.5 w-full rounded-xl border bg-white px-3.5 py-2.5 text-base text-ink transition-shadow focus:border-orange focus:outline-none focus:ring-2 focus:ring-orange/30";
const btnBase = "inline-flex items-center justify-center rounded-xl px-5 py-2.5 text-sm font-semibold transition-colors disabled:pointer-events-none disabled:opacity-60";

function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-semibold text-ink">
        {label}
      </label>
      {hint && (
        <p id={`${id}-hint`} className="mt-0.5 text-xs text-muted">
          {hint}
        </p>
      )}
      {children}
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1.5 text-sm font-medium text-red-700">
          ⚠ {error}
        </p>
      )}
    </div>
  );
}

export function PostEditor({ post, categories, services, relatedService }: Props) {
  const router = useRouter();
  const [id, setId] = useState<string | null>(post?.id ?? null);
  const [status, setStatus] = useState<"draft" | "published">(post?.status ?? "draft");
  const [title, setTitle] = useState(post?.title ?? "");
  const [slug, setSlug] = useState(post?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(!!post);
  const [summary, setSummary] = useState(post?.summary ?? "");
  const [categoryId, setCategoryId] = useState(post?.category_id ?? "");
  const [service, setService] = useState(relatedService ?? "");
  const [coverUrl, setCoverUrl] = useState(post?.cover_image_url ?? "");
  const [coverAlt, setCoverAlt] = useState(post?.cover_image_alt ?? "");
  const [seoTitle, setSeoTitle] = useState(post?.seo_title ?? "");
  const [metaDescription, setMetaDescription] = useState(post?.meta_description ?? "");
  const [html, setHtml] = useState(post?.content_html ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [coverBusy, setCoverBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const touch = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setDirty(true);
  };

  async function run(intent: PostIntent) {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    setErrors({});
    const result = await savePost(id, { title, slug, summary, contentHtml: html, categoryId: categoryId || null, relatedService: service || null, coverImageUrl: coverUrl || null, coverImageAlt: coverAlt, seoTitle, metaDescription }, intent);
    setBusy(false);
    if (!result.ok) {
      setErrors(result.fieldErrors ?? {});
      setMessage({ kind: "error", text: result.error });
      return;
    }
    setDirty(false);
    setStatus(result.status);
    setSlug(result.slug);
    setSlugTouched(true);
    const text = intent === "publish" ? "Published. The post is live now." : intent === "unpublish" ? "Unpublished. The post is hidden from the public blog." : result.status === "published" ? "Changes saved and live." : "Draft saved.";
    // The post itself is saved; a warning means only the related service could not be stored.
    setMessage(result.warning ? { kind: "error", text: `${text} ${result.warning}` } : { kind: "ok", text });
    if (!id) {
      setId(result.id);
      window.history.replaceState(null, "", `/admin/blog/${result.id}`); // keeps this page (and the message) instead of reloading it
    }
  }

  async function remove() {
    if (!id || busy) return;
    setBusy(true);
    const result = await deletePost(id);
    setBusy(false);
    if (!result.ok) {
      setConfirmDelete(false);
      setMessage({ kind: "error", text: result.error });
      return;
    }
    setDirty(false);
    router.replace("/admin/blog");
  }

  async function chooseCover(file: File | undefined) {
    if (!file) return;
    setCoverBusy(true);
    setErrors((e) => ({ ...e, coverImageUrl: "" }));
    const result = await uploadBlogImage(file);
    setCoverBusy(false);
    if (result.ok) {
      setCoverUrl(result.url);
      setDirty(true);
    } else {
      setErrors((e) => ({ ...e, coverImageUrl: result.error }));
    }
  }

  const err = (k: string) => errors[k] || undefined;
  const border = (k: string) => (err(k) ? "border-red-500" : "border-border");
  const described = (k: string, hint = false) => [hint ? `${k}-hint` : "", err(k) ? `${k}-error` : ""].filter(Boolean).join(" ") || undefined;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void run("save");
      }}
      className="space-y-8"
      noValidate
    >
      <div aria-live="polite" className="min-h-6">
        {message && (
          <p className={cx("rounded-xl border px-4 py-3 text-sm font-medium", message.kind === "ok" ? "border-green-200 bg-green-50 text-green-900" : "border-red-200 bg-red-50 text-red-800")}>
            {message.text}
            {message.kind === "ok" && status === "published" && slug && (
              <>
                {" "}
                <a href={`/blog/${slug}`} target="_blank" rel="noopener" className="underline">
                  View live post
                </a>
              </>
            )}
          </p>
        )}
      </div>

      <section className={cx("space-y-5 p-5 sm:p-6", adminCard)}>
        <Field id="title" label="Title" error={err("title")}>
          <input
            id="title"
            value={title}
            maxLength={POST_LIMITS.title}
            aria-invalid={!!err("title")}
            aria-describedby={described("title")}
            onChange={(e) => {
              touch(setTitle)(e.target.value);
              if (!slugTouched) setSlug(slugify(e.target.value));
            }}
            className={cx(input, border("title"))}
          />
        </Field>
        <Field id="summary" label="Short summary" hint={`Shows on the blog list and as the fallback description. ${summary.length}/${POST_LIMITS.summary}`} error={err("summary")}>
          <textarea id="summary" rows={3} value={summary} maxLength={POST_LIMITS.summary} aria-invalid={!!err("summary")} aria-describedby={described("summary", true)} onChange={(e) => touch(setSummary)(e.target.value)} className={cx(input, border("summary"))} />
        </Field>
        <Field id="category" label="Category" error={err("categoryId")}>
          <select id="category" value={categoryId} aria-invalid={!!err("categoryId")} aria-describedby={described("categoryId")} onChange={(e) => touch(setCategoryId)(e.target.value)} className={cx(input, border("categoryId"))}>
            <option value="">Choose a category…</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <p className="mt-1.5 text-xs text-muted">
            <Link href="/admin/blog/categories" className="underline">
              Edit categories
            </Link>
          </p>
        </Field>
        <Field id="relatedService" label="Related service (optional)" hint="Shows a box under the article that links to this service page." error={err("relatedService")}>
          <select id="relatedService" value={service} aria-describedby={described("relatedService", true)} onChange={(e) => touch(setService)(e.target.value)} className={cx(input, border("relatedService"))}>
            <option value="">No related service</option>
            {services.map((s) => (
              <option key={s.slug} value={s.slug}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
      </section>

      <section className={cx("space-y-3 p-5 sm:p-6", adminCard)}>
        <h2 className="text-base font-semibold text-ink">Post content</h2>
        <RichTextEditor initialHtml={post?.content_html ?? ""} onChange={touch(setHtml)} invalid={!!err("contentHtml")} describedBy={err("contentHtml") ? "contentHtml-error" : undefined} />
        {err("contentHtml") && (
          <p id="contentHtml-error" role="alert" className="text-sm font-medium text-red-700">
            ⚠ {err("contentHtml")}
          </p>
        )}
      </section>

      <section className={cx("space-y-5 p-5 sm:p-6", adminCard)}>
        <h2 className="text-base font-semibold text-ink">Cover image</h2>
        <p className="text-xs text-muted">JPEG, PNG or WebP. Large pictures are shrunk automatically. Around 1200 × 630 works best for social sharing.</p>
        {coverUrl ? (
          <div className="flex flex-wrap items-start gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element -- admin preview */}
            <img src={coverUrl} alt="" className="aspect-[1200/630] w-60 rounded-lg border border-border object-cover" />
            <button
              type="button"
              className={cx(btnBase, "border border-border bg-white text-ink hover:bg-surface")}
              onClick={() => {
                setCoverUrl("");
                setCoverAlt("");
                setDirty(true);
              }}
            >
              Remove cover image
            </button>
          </div>
        ) : (
          <div>
            <label className={cx(btnBase, "cursor-pointer border border-border bg-white text-ink hover:bg-surface", coverBusy && "opacity-60")}>
              {coverBusy ? "Uploading…" : "Choose cover image"}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                disabled={coverBusy}
                onChange={(e) => {
                  void chooseCover(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
          </div>
        )}
        {err("coverImageUrl") && (
          <p role="alert" className="text-sm font-medium text-red-700">
            ⚠ {err("coverImageUrl")}
          </p>
        )}
        {coverUrl && (
          <Field id="coverAlt" label="Describe the cover image" hint="Required to publish. Short and plain, for screen readers and search." error={err("coverImageAlt")}>
            <input id="coverAlt" value={coverAlt} maxLength={POST_LIMITS.coverAlt} aria-invalid={!!err("coverImageAlt")} aria-describedby={described("coverImageAlt", true)} onChange={(e) => touch(setCoverAlt)(e.target.value)} className={cx(input, border("coverImageAlt"))} />
          </Field>
        )}
      </section>

      <section className={cx("space-y-5 p-5 sm:p-6", adminCard)}>
        <h2 className="text-base font-semibold text-ink">Search and sharing (SEO)</h2>
        <Field id="slug" label="Page address" hint={`walkflow.tech/blog/${slug || "your-post"}`} error={err("slug")}>
          <input
            id="slug"
            value={slug}
            maxLength={POST_LIMITS.slug}
            aria-invalid={!!err("slug")}
            aria-describedby={described("slug", true)}
            onChange={(e) => {
              setSlugTouched(true);
              touch(setSlug)(slugify(e.target.value, POST_LIMITS.slug).replace(/^-/, ""));
            }}
            className={cx(input, border("slug"))}
          />
          {status === "published" && <p className="mt-1.5 text-xs text-muted">This post is live. Changing the address breaks links people may already have.</p>}
        </Field>
        <Field id="seoTitle" label="SEO title (optional)" hint={`Leave empty to use the post title. ${seoTitle.length}/${POST_LIMITS.seoTitle}`} error={err("seoTitle")}>
          <input id="seoTitle" value={seoTitle} maxLength={POST_LIMITS.seoTitle} aria-describedby={described("seoTitle", true)} onChange={(e) => touch(setSeoTitle)(e.target.value)} className={cx(input, border("seoTitle"))} />
        </Field>
        <Field id="metaDescription" label="Meta description (optional)" hint={`Leave empty to use the summary. ${metaDescription.length}/${POST_LIMITS.metaDescription}`} error={err("metaDescription")}>
          <textarea id="metaDescription" rows={3} value={metaDescription} maxLength={POST_LIMITS.metaDescription} aria-describedby={described("metaDescription", true)} onChange={(e) => touch(setMetaDescription)(e.target.value)} className={cx(input, border("metaDescription"))} />
        </Field>
      </section>

      <div className="sticky bottom-0 z-10 -mx-5 flex flex-wrap items-center gap-3 border-t border-border bg-white/95 px-5 py-4 shadow-[0_-10px_30px_-20px_rgba(0,0,0,0.3)] backdrop-blur sm:-mx-8 sm:px-8 lg:-mx-10 lg:px-10">
        <span className={cx("rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-wide", status === "published" ? "bg-green-100 text-green-900" : "bg-orange/15 text-orange-dark")}>{status === "published" ? "Published" : "Draft"}</span>
        <button type="submit" disabled={busy} className={cx(btnBase, "border border-navy-deep text-ink hover:bg-navy-deep hover:text-white")}>
          {busy ? "Working…" : status === "published" ? "Save changes" : "Save draft"}
        </button>
        {status === "draft" ? (
          <button type="button" disabled={busy} onClick={() => void run("publish")} className={cx(btnBase, "bg-orange text-navy hover:bg-orange-hover")}>
            Publish
          </button>
        ) : (
          <button type="button" disabled={busy} onClick={() => void run("unpublish")} className={cx(btnBase, "border border-border bg-white text-ink hover:bg-surface")}>
            Unpublish
          </button>
        )}
        {id && (
          <Link href={`/admin/blog/${id}/preview`} target="_blank" className={cx(btnBase, "border border-border bg-white text-ink hover:bg-surface")}>
            Preview (saved version)
          </Link>
        )}
        <Link href="/admin/blog" className="text-sm font-medium text-muted underline underline-offset-2 hover:text-ink">
          Back to posts
        </Link>
        {id && (
          <span className="ml-auto flex items-center gap-2">
            {confirmDelete ? (
              <>
                <span className="text-sm text-red-800">Delete this post for good?</span>
                <button type="button" disabled={busy} onClick={() => void remove()} className={cx(btnBase, "bg-red-700 text-white hover:bg-red-800")}>
                  Yes, delete
                </button>
                <button type="button" onClick={() => setConfirmDelete(false)} className={cx(btnBase, "border border-border bg-white text-ink")}>
                  Keep it
                </button>
              </>
            ) : (
              <button type="button" onClick={() => setConfirmDelete(true)} className="text-sm text-red-700 underline">
                Delete post
              </button>
            )}
          </span>
        )}
      </div>
    </form>
  );
}
