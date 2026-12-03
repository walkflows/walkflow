import Link from "next/link";
import { AdminPage } from "@/components/admin/AdminPage";
import { IconArrowLeft } from "@/components/admin/icons";
import { PostEditor } from "@/components/admin/PostEditor";
import { adminBtn } from "@/components/admin/styles";
import { relatedServices } from "@/content/related-services";
import { requireAdmin } from "@/lib/admin/auth";
import { listCategories } from "@/lib/admin/posts";

export const dynamic = "force-dynamic";

export default async function NewPostPage() {
  const admin = await requireAdmin();
  const { categories } = await listCategories(admin);
  return (
    <AdminPage
      title="New post"
      description="Save a draft any time. Nothing is public until you publish."
      actions={
        <Link href="/admin/blog" className={adminBtn.outline}>
          <IconArrowLeft className="h-4 w-4" />
          Back to posts
        </Link>
      }
    >
      <PostEditor post={null} categories={categories} services={relatedServices.map((s) => ({ slug: s.slug, name: s.name }))} relatedService={null} />
    </AdminPage>
  );
}
