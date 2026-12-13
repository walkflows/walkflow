/** Only https links are ever opened from the portal. */
export const safeLink = (url: string | null | undefined): string | null => (url && /^https:\/\//i.test(url) ? url : null);

/** The place a client can pick a time for another call. Optional: PORTAL_BOOKING_URL (https only). Empty means "ask by email". */
export function bookingUrl(): string | null {
  return safeLink((process.env.PORTAL_BOOKING_URL ?? "").trim());
}

const stamp = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, "");

/** A "add to Google Calendar" link for a call. Built from what the client already sees; nothing is sent anywhere. */
export function googleCalendarLink(title: string, startsAt: string, endsAt: string | null | undefined, joinLink: string | null): string {
  const start = new Date(startsAt);
  const end = endsAt ? new Date(endsAt) : new Date(start.getTime() + 30 * 60_000);
  const p = new URLSearchParams({ action: "TEMPLATE", text: title, dates: `${stamp(start)}/${stamp(end)}` });
  if (joinLink) p.set("details", `Join: ${joinLink}`);
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}

/** The current time in milliseconds (kept out of page components so they stay pure). */
export const nowMs = (): number => Date.now();
