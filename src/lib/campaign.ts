/**
 * The page a form was sent from, plus the advert or email campaign tags of the address this visit started on.
 * Nothing is stored in the browser: the starting address is read from the browser's own navigation record.
 * The CRM uses it to label a lead "Ads" or "Brevo" and to keep the campaign name.
 */
export function campaignPage(current: string = window.location.href, landed: string = performance.getEntriesByType("navigation")[0]?.name ?? current): string {
  const from = new URL(landed);
  const tags = new URLSearchParams();
  for (const key of ["utm_source", "utm_medium", "utm_campaign"]) {
    const value = (from.searchParams.get(key) ?? "").replace(/[^A-Za-z0-9_.-]+/g, "-").slice(0, 35);
    if (value) tags.set(key, value);
  }
  // Google Ads tags its links by itself with "gclid" instead of utm tags.
  if (from.searchParams.has("gclid") && !tags.has("utm_medium")) tags.set("utm_medium", "cpc");
  const path = new URL(current).pathname.replace(/[^A-Za-z0-9/_.-]+/g, "").slice(0, 50);
  const query = tags.toString();
  return `${path}${query ? `?${query}` : ""}`;
}
