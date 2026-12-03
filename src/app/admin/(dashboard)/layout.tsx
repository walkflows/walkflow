import { AdminShell } from "@/components/admin/AdminShell";
import { requireAdmin } from "@/lib/admin/auth";
import { pendingCommentCount } from "@/lib/admin/comments";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();
  const pending = await pendingCommentCount(admin);
  return <AdminShell email={admin.user.email ?? ""} pendingComments={pending}>{children}</AdminShell>;
}
