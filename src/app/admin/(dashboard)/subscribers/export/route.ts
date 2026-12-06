import { getAdmin } from "@/lib/admin/auth";
import { getSubscribers, param } from "@/lib/crm/data";
import { toCsv } from "@/lib/crm/csv";
import { today } from "@/lib/crm/format";

export const dynamic = "force-dynamic";

const COLUMNS = ["email", "name", "status", "joined", "is_lead"] as const;
const SHOWS = ["all", "subscribed", "unsubscribed", "blocked", "leads", "others"];

/** The owner's own copy of the subscriber list. Never cached, never public. */
export async function GET(request: Request): Promise<Response> {
  const admin = await getAdmin();
  const headers = { "Cache-Control": "no-store" };
  if (!admin) return new Response("Please sign in.", { status: 401, headers });
  const asked = param(new URL(request.url).searchParams.get("show") ?? undefined);
  const show = SHOWS.includes(asked) ? asked : "all";
  const { data, problem } = await getSubscribers(admin, show, "", 5000);
  if (problem || !data) return new Response("The export could not be made. Please try again.", { status: 500, headers });
  const rows = data.rows.map((r) => ({ email: r.email, name: r.name, status: r.status, joined: r.joined, is_lead: r.lead_id ? "yes" : "no" }));
  return new Response(String.fromCharCode(0xfeff) + toCsv(COLUMNS, rows), {
    headers: { ...headers, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="walkflow-subscribers-${show}-${today()}.csv"` },
  });
}
