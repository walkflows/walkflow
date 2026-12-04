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

/** Step 4 (supabase/migrations/0012_crm_projects.sql). */
export type ProjectStatus = "active" | "on_hold" | "completed" | "cancelled";
export type ProjectRow = {
  id: string;
  name: string;
  client_id: string;
  client_name: string;
  status: ProjectStatus;
  due_on: string | null;
  care_ends_on: string | null;
  next_on: string | null;
  next_step: string | null;
  steps_done: number;
  steps_total: number;
  open_tasks: number;
};
export type Project = {
  id: string;
  client_id: string;
  lead_id: string | null;
  name: string;
  service: string | null;
  status: ProjectStatus;
  price_amount: number | null;
  currency: string | null;
  starts_on: string | null;
  due_on: string | null;
  handover_on: string | null;
  care_period: "1_week" | "2_weeks" | "1_month" | null;
  care_ends_on: string | null;
  archived_at: string | null;
};
export type Step = { id: string; step_key: string; position: number; title: string; meeting_mode: "call" | "chat" | null; note: string | null; due_on: string | null; done_at: string | null };
export type Task = { id: string; title: string; due_at: string | null; done_at: string | null };
export type Meeting = { id: string; client_id: string | null; client_name?: string | null; lead_id: string | null; kind: string; status: "scheduled" | "rescheduled" | "cancelled" | "completed"; starts_at: string | null; ends_at: string | null; meet_link: string | null };
export type ProjectDetail = { project: Project; client: Client; steps: Step[]; tasks: Task[]; files: FileLink[]; meetings: Meeting[]; notes: Note[]; activities: Activity[] };
export type ClientWork = { projects: Project[]; meetings: Meeting[] };

/** Step 5 (supabase/migrations/0013_crm_reminders.sql). */
export type DueItem = { key: string; kind: "lead_new" | "followup" | "meeting" | "deadline" | "care"; title: string; detail: string | null; due_on: string; client_id: string | null; lead_id: string | null; project_id: string | null };
export type TodayView = { today: string; items: DueItem[]; telegram_on: boolean; last_sent_at: string | null; failed_arrivals: number };
