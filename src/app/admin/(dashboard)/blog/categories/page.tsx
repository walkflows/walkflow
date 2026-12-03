import Link from "next/link";
import { AdminPage } from "@/components/admin/AdminPage";
import { CategoryManager } from "@/components/admin/CategoryManager";
import { IconArrowLeft } from "@/components/admin/icons";
import { adminBtn } from "@/components/admin/styles";
import { requireAdmin } from "@/lib/admin/auth";
import { listCategories } from "@/lib/admin/posts";

export const dynamic = "force-dynamic";

export default async function CategoriesPage() {
  const admin = await requireAdmin();
  const { categories, error } = await listCategories(admin);
  return (
    <AdminPage
      title="Blog categories"
      description="Renaming a category updates it on every post. A category can only be deleted when no post uses it."
      actions={
        <Link href="/admin/blog" className={adminBtn.outline}>
          <IconArrowLeft className="h-4 w-4" />
          Back to posts
        </Link>
      }
    >
      {error ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          Categories could not be loaded. Check that the database setup file has been run, then refresh.
        </p>
      ) : (
        <CategoryManager categories={categories} />
      )}
    </AdminPage>
  );
}
