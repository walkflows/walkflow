import { notFound, redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin/auth";
import { isUuid } from "@/lib/blog/validate";

export const dynamic = "force-dynamic";

/** Step 11: a project's money now lives on the project page, phase by phase. Old links land there. */
export default async function ProjectMoneyPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  redirect(`/admin/projects/${id}#money`);
}
