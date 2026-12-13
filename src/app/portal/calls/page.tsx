import { Icon, Pill, PortalCard, PortalShell } from "@/components/portal/parts";
import { site } from "@/content/site";
import { dayAndTime } from "@/lib/crm/format";
import { requirePortal } from "@/lib/portal/auth";
import { googleCalendarLink, nowMs, safeLink } from "@/lib/portal/links";
import type { PortalMeeting } from "@/lib/portal/types";

export const dynamic = "force-dynamic";

const label = (s: string) => s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const what = (m: PortalMeeting) => `${label(m.kind)} ${m.mode === "chat" ? "chat" : "call"}`;

export default async function PortalCallsPage() {
  const { db, me } = await requirePortal();
  const result = await db.rpc("portal_meetings");
  const all = result.error ? null : ((result.data ?? []) as PortalMeeting[]);
  const now = nowMs();
  const isUpcoming = (m: PortalMeeting) => (m.status === "scheduled" || m.status === "rescheduled") && !!m.starts_at && Date.parse(m.starts_at) >= now;
  const upcoming = (all ?? []).filter(isUpcoming).sort((a, b) => Date.parse(a.starts_at ?? "") - Date.parse(b.starts_at ?? ""));
  const past = (all ?? []).filter((m) => !isUpcoming(m) && m.status === "completed" && m.starts_at);
  const bookingResult = await db.rpc("portal_booking");
  const booking = bookingResult.error ? null : safeLink(bookingResult.data as string | null);
  const askHref = `mailto:${site.contact.email}?subject=${encodeURIComponent("Another call")}`;

  return (
    <PortalShell me={me} active="calls">
      <h1 className="text-2xl text-ink sm:text-3xl">Calls</h1>
      <p className="mt-1 text-sm text-muted">Your upcoming and past calls with WALKFLOW. All times are Lagos time.</p>

      {!all ? (
        <p role="alert" className="mt-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          We could not load your calls just now. Please refresh in a moment. If it keeps happening, contact Joshua.
        </p>
      ) : (
        <div className="mt-6 grid items-start gap-5 lg:grid-cols-[1.3fr_1fr]">
          <div className="grid min-w-0 gap-5">
            <PortalCard title="Coming up" icon="calendar" className={upcoming.length > 0 ? "border-l-4 border-l-orange" : ""}>
              {upcoming.length === 0 ? (
                <p className="text-muted">No call is booked right now. If we agree a time, it will appear here.</p>
              ) : (
                <ul className="grid gap-4">
                  {upcoming.map((m, i) => {
                    const join = safeLink(m.meet_link);
                    return (
                      <li key={i} className="rounded-xl bg-surface p-4">
                        <p className="font-semibold text-ink">{what(m)}</p>
                        <p className="mt-0.5 text-ink">{dayAndTime(m.starts_at ?? "")}</p>
                        <p className="mt-3 flex flex-wrap gap-3">
                          {join && (
                            <a href={join} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-full bg-orange px-5 text-sm font-semibold text-ink transition-colors hover:bg-orange-hover">
                              Join <span className="sr-only">{what(m)} (opens in a new tab)</span>
                            </a>
                          )}
                          <a
                            href={googleCalendarLink(`WALKFLOW: ${what(m)}`, m.starts_at ?? "", m.ends_at, join)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-11 items-center rounded-full border border-border bg-white px-5 text-sm font-semibold text-ink transition-colors hover:bg-white/60"
                          >
                            Add to Google Calendar
                          </a>
                        </p>
                        {!join && <p className="mt-2 text-xs text-muted">The join link will appear here once it is ready.</p>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </PortalCard>

            <PortalCard title="Past calls" icon="updates">
              {past.length === 0 ? (
                <p className="text-muted">Nothing here yet.</p>
              ) : (
                <ul className="divide-y divide-border">
                  {past.map((m, i) => (
                    <li key={i} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
                      <span className="text-ink">
                        <span className="font-semibold">{what(m)}</span>
                        <span className="block text-sm text-muted">{dayAndTime(m.starts_at ?? "")}</span>
                      </span>
                      <Pill tone="good">Done</Pill>
                    </li>
                  ))}
                </ul>
              )}
            </PortalCard>
          </div>

          <PortalCard title="Need another call?" icon="spark">
            <p className="text-muted">
              {booking ? "Pick a time that suits you." : "Send us a message with a few times that suit you."} A time is only confirmed once you receive a calendar invite from us.
            </p>
            <p className="mt-4">
              <a
                href={booking ?? askHref}
                {...(booking ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-orange px-5 text-sm font-semibold text-ink transition-colors hover:bg-orange-hover"
              >
                {booking ? "Choose a time" : "Ask for another call"}
                <Icon name="next" className="h-4 w-4" />
              </a>
            </p>
          </PortalCard>
        </div>
      )}
    </PortalShell>
  );
}
