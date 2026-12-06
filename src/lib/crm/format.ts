/** Dates are shown in Lagos time, the time zone the CRM and its reminders use. */
const zone = "Africa/Lagos";

export const day = (iso: string | null): string => (iso ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: zone }).format(new Date(iso)) : "");

export const dayAndTime = (iso: string): string =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: zone }).format(new Date(iso));

/** YYYY-MM-DD for a date input. */
export const dateValue = (iso: string | null): string => (iso ? new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(new Date(iso)) : "");

/** A plain date (YYYY-MM-DD) from the database. */
export const plainDay = (date: string | null): string => (date ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`)) : "");

export const today = (): string => dateValue(new Date().toISOString());

export const money = (amount: number | null, currency: string | null): string =>
  amount === null || !currency ? "" : new Intl.NumberFormat("en-GB", { style: "currency", currency, currencyDisplay: "code" }).format(amount);

/** True when a time is more than a day old (used for "the sync has stopped" warnings). */
export const olderThanADay = (iso: string | null, now: number = Date.now()): boolean => Boolean(iso && now - Date.parse(iso) > 24 * 3600_000);
