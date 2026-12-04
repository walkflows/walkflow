/** Shapes returned by the CRM database functions (supabase/migrations/0010_crm_leads_clients.sql). */
export type Source = { key: string; name: string };
export type Stage = { key: string; name: string; outcome: "open" | "won" | "lost" };
export type Lists = { sources: Source[]; stages: Stage[]; currencies: string[] };

export type LeadRow = {
  id: string;
  client_id: string;
  client_name: string;
  contact_name: string | null;
  email: string | null;
  source_key: string;
  stage_key: string;
  service: string | null;
  value_amount: number | null;
  currency: string | null;
  next_action: string | null;
  follow_up_at: string | null;
  needs_review: boolean;
  received_at: string;
  archived_at: string | null;
};
export type LeadCounts = { active: number; review: number; overdue: number; archived: number };

export type Lead = Omit<LeadRow, "client_name" | "contact_name" | "email"> & {
  contact_id: string | null;
  message: string | null;
  industry: string | null;
  other_industry: string | null;
  start_timing: string | null;
  source_page: string | null;
  campaign: string | null;
  marketing_consent: boolean | null;
  lost_reason: string | null;
  last_contacted_at: string | null;
};

export type Client = {
  id: string;
  name: string;
  status: "prospect" | "client" | "past";
  country: string | null;
  time_zone: string | null;
  currency: string | null;
  website: string | null;
  archived_at: string | null;
};

export type Contact = {
  id: string;
  name: string;
  email: string | null;
  whatsapp: string | null;
  job_role: string | null;
  preferred_method: "email" | "whatsapp";
  is_primary: boolean;
};

export type Note = { id: string; body: string; lead_id: string | null; created_at: string };
export type Activity = { id: string; kind: string; summary: string; lead_id: string | null; occurred_at: string };
export type FileLink = { id: string; label: string; url: string };

export type ClientRow = { id: string; name: string; status: Client["status"]; country: string | null; contact_name: string | null; email: string | null; lead_count: number };
export type LeadDetail = { lead: Lead; client: Client; contact: Contact | null; notes: Note[]; activities: Activity[] };
export type ClientDetail = { client: Client; contacts: Contact[]; leads: Lead[]; files: FileLink[]; notes: Note[]; activities: Activity[] };
