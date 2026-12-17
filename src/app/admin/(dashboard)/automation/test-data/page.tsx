import { AdminPage } from "@/components/admin/AdminPage";
import { Card, Empty, Problem } from "@/components/admin/crm/parts";
import { TestDataDelete } from "@/components/admin/crm/remove";
import { requireAdmin } from "@/lib/admin/auth";
import { getTestItems } from "@/lib/crm/data";

export const dynamic = "force-dynamic";

export default async function TestDataPage() {
  const admin = await requireAdmin();
  const result = await getTestItems(admin);
  const description = "Everything whose name starts with TEST, in capital letters. Check the list, then delete it in one go.";

  return (
    <AdminPage title="Test data" description={description}>
      {!result.data ? (
        <Problem problem={result.problem} />
      ) : result.data.length === 0 ? (
        <Empty title="No TEST data" text="Nothing has a name starting with TEST." />
      ) : (
        <Card title="What will be deleted">
          <p className="mb-4 text-sm text-muted">A TEST client is removed with everything on it, including paid amounts. Paid records of other clients stay, unless the project or invoice itself is named TEST.</p>
          <TestDataDelete items={result.data} />
        </Card>
      )}
    </AdminPage>
  );
}
