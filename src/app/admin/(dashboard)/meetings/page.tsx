import { AdminPage } from "@/components/admin/AdminPage";
import { Card, MeetingList, Problem, Tabs } from "@/components/admin/crm/parts";
import { requireAdmin } from "@/lib/admin/auth";
import { listMeetings, param } from "@/lib/crm/data";

export const dynamic = "force-dynamic";

export default async function MeetingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin();
  const show = param((await searchParams).show) === "past" ? "past" : "upcoming";
  const result = await listMeetings(admin, show);

  return (
    <AdminPage title="Meetings" description="Calls from your Google Calendar booking page. Times are Lagos time.">
      {!result.data ? (
        <Problem problem={result.problem} />
      ) : (
        <>
          <Tabs
            label="Meeting views"
            tabs={[
              { href: "/admin/meetings", label: "Upcoming", current: show === "upcoming" },
              { href: "/admin/meetings?show=past", label: "Past and cancelled", current: show === "past" },
            ]}
          />
          <Card>
            <MeetingList meetings={result.data} empty={show === "past" ? "No past meetings." : "No upcoming meetings."} />
          </Card>
        </>
      )}
    </AdminPage>
  );
}
