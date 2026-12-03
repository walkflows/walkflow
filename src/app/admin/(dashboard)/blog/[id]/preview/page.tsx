import { notFound } from "next/navigation";
import { PostArticle } from "@/components/blog/PostArticle";
import { requireAdmin } from "@/lib/admin/auth";
import { getPostById } from "@/lib/admin/posts";
import { pickRelated } from "@/lib/blog/data";
import { readRelatedService } from "@/lib/blog/related-service";
import { isUuid } from "@/lib/blog/validate";

export const dynamic = "force-dynamic";

/** Shows the SAVED version exactly as visitors will see it. Drafts are visible here to the admin only. */
export default async function PreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { post } = await getPostById(admin, id);
  if (!post) notFound();
  const relatedService = (await readRelatedService(admin.db, post.id)).value;
  const preview = { ...post, published_at: post.published_at ?? post.created_at };
  return (
    <div>
      <p role="status" className="bg-orange px-5 py-2.5 text-center text-sm font-semibold text-navy-deep">
        Preview of the saved {post.status === "published" ? "published" : "draft"} version. {post.status === "draft" && "Visitors cannot see this yet."}
      </p>
      <PostArticle post={preview} related={pickRelated(preview, [])} relatedService={relatedService} showEngagement={false} />
    </div>
  );
}
