import { getAdmin } from "@/lib/admin/auth";
import { toCsv } from "@/lib/crm/csv";
import { today } from "@/lib/crm/format";

export const dynamic = "force-dynamic";

const COLUMNS = ["received", "source", "stage", "business", "contact", "email", "whatsapp", "service", "industry", "start_timing", "value_amount", "currency", "next_action", "follow_up_at", "lost_reason", "marketing_consent", "archived", "message"] as const;

/** The owner's own copy of every lead. Never cached, never public. */
export async function GET(): Promise<Response> {
  const admin = await getAdmin();
  const headers = { "Cache-Control": "no-store" };
  if (!admin) return new Response("Please sign in.", { status: 401, headers });
  const { data, error } = await admin.db.rpc("crm_export_leads");
  if (error || !Array.isArray(data)) return new Response("The export could not be made. Please try again.", { status: 500, headers });
  // The first character tells Excel the file is UTF-8, so names and accents show correctly.
  return new Response(String.fromCharCode(0xfeff) + toCsv(COLUMNS, data), {
    headers: { ...headers, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="walkflow-leads-${today()}.csv"` },
  });
}
