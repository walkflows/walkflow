import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminPage } from "@/components/admin/AdminPage";
import { IconArrowLeft } from "@/components/admin/icons";
import { PostEditor } from "@/components/admin/PostEditor";
import { adminBtn } from "@/components/admin/styles";
import { relatedServices } from "@/content/related-services";
import { requireAdmin } from "@/lib/admin/auth";
import { getPostById, listCategories } from "@/lib/admin/posts";
import { readRelatedService } from "@/lib/blog/related-service";
import { isUuid } from "@/lib/blog/validate";

export const dynamic = "force-dynamic";

export default async function EditPostPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [{ post }, { categories }] = await Promise.all([getPostById(admin, id), listCategories(admin)]);
  if (!post) notFound();
  const service = await readRelatedService(admin.db, post.id);
  return (
    <AdminPage
      title="Edit post"
      description={post.title}
      actions={
        <Link href="/admin/blog" className={adminBtn.outline}>
          <IconArrowLeft className="h-4 w-4" />
          Back to posts
        </Link>
      }
    >
      <PostEditor post={post} categories={categories} services={relatedServices.map((s) => ({ slug: s.slug, name: s.name }))} relatedService={service.value} />
    </AdminPage>
  );
}
