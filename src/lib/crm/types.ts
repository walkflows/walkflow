/** Shapes returned by the CRM database functions (supabase/migrations/0010_crm_leads_clients.sql). */
export type Source = { key: string; name: string };
export type Stage = { key: string; name: string; outcome: "open" | "won" | "lost" };
export type Lists = { sources: Source[]; stages: Stage[]; currencies: string[] };

export type LeadRow = {
  /** Advert or email campaign the lead came from, when known. */
  campaign?: string | null;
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
  /** Step 9 (0019_crm_reviews.sql) */
  review_asked_on: string | null;
  review_result: "received" | "declined" | null;
  review_on: string | null;
  review_link: string | null;
  /** Step 11C (0024_crm_project_merge.sql): set when this project was merged into another one. */
  merged_into?: string | null;
  merged_at?: string | null;
};
export type Step = { id: string; phase_id: string | null; step_key: string; position: number; title: string; meeting_mode: "call" | "chat" | null; note: string | null; due_on: string | null; done_at: string | null };
export type Task = { id: string; title: string; due_at: string | null; done_at: string | null };
export type Meeting = { id: string; client_id: string | null; client_name?: string | null; lead_id: string | null; kind: string; status: "scheduled" | "rescheduled" | "cancelled" | "completed"; starts_at: string | null; ends_at: string | null; meet_link: string | null };
export type ProjectDetail = { project: Project; client: Client; steps: Step[]; tasks: Task[]; files: FileLink[]; meetings: Meeting[]; notes: Note[]; activities: Activity[] };
export type ClientWork = { projects: Project[]; meetings: Meeting[] };

/** Step 5 (supabase/migrations/0013_crm_reminders.sql). */
export type DueItem = { key: string; kind: "lead_new" | "followup" | "meeting" | "deadline" | "care" | "payment"; title: string; detail: string | null; due_on: string; client_id: string | null; lead_id: string | null; project_id: string | null };
export type TodayView = { today: string; items: DueItem[]; telegram_on: boolean; last_sent_at: string | null; failed_arrivals: number };

/** Step 6 (supabase/migrations/0016_crm_money.sql). Records only: nothing here moves money. */
export type DocumentKind = "proposal" | "contract" | "invoice";
export type DocumentStatus = "draft" | "sent" | "accepted" | "declined" | "signed" | "paid" | "void";
export type DocumentRow = { id: string; archived_at?: string | null; project_id?: string | null; phase_id?: string | null; kind: DocumentKind; number: string; version: number; status: DocumentStatus; title: string; currency: string; total: number; client_id: string; client_name: string; due_on: string | null; created_at: string };
export type Payment = {
  id: string;
  client_id: string;
  project_id: string | null;
  phase_id?: string | null;
  document_id: string | null;
  /** Step G: "care" payments belong to a care plan (care_plan_id) and to the client, never to a project phase. */
  kind: "deposit" | "final" | "extra" | "other" | "care";
  care_plan_id?: string | null;
  /** Orders and milestones (0035): a payment is a milestone of its order. Empty on payments made before. */
  milestone_name?: string | null;
  milestone_due?: "acceptance" | "halfway" | "delivery" | "date" | null;
  milestone_pos?: number | null;
  work_done_at?: string | null;
  created_at?: string;
  archived_at?: string | null;
  amount: number;
  currency: string;
  method: "upwork" | "bank_transfer" | "payoneer" | "wise" | "other" | null;
  fee_amount: number | null;
  due_on: string | null;
  paid_on: string | null;
  client_name?: string;
  project_name?: string | null;
  document_number?: string | null;
};
export type DocumentDetail = {
  document: {
    id: string;
    client_id: string;
    project_id: string | null;
    kind: DocumentKind;
    number: string;
    version: number;
    status: DocumentStatus;
    title: string;
    currency: string;
    total: number;
    content: { intro?: string; terms?: string; payment_note?: string; payment_kind?: Payment["kind"] };
    valid_until: string | null;
    due_on: string | null;
    sent_at: string | null;
    accepted_at: string | null;
    signed_at: string | null;
    created_at: string;
  };
  client: { id: string; name: string; country: string | null };
  contact: { name: string; email: string | null } | null;
  project: { id: string; name: string } | null;
  lines: { id: string; description: string; quantity: number; unit_price: number }[];
  payments: Payment[];
  versions: { id: string; version: number; status: DocumentStatus }[];
};
export type MoneyView = {
  today: string;
  totals: { currency: string; due: number; overdue: number; paid_month: number; paid_year: number; fees_year: number }[];
  due: Payment[];
  paid: Payment[];
  documents: DocumentRow[];
};
export type ProjectMoney = {
  today: string;
  project: { id: string; name: string; client_id: string; client_name: string; price_amount: number | null; currency: string | null };
  payments: Payment[];
  documents: DocumentRow[];
  costs: { id: string; description: string; amount: number; currency: string; spent_on: string | null }[];
  summary: { currency: string; due: number; received: number; fees: number; costs: number; left_over: number }[];
};
export type ClientMoney = {
  today: string;
  client: { id: string; name: string; currency: string | null };
  payments: Payment[];
  documents: DocumentRow[];
  credits: { id: string; referral_id: string | null; entry: "earned" | "used"; amount: number; currency: string; created_at: string }[];
  balances: { currency: string; amount: number }[];
};

/** Step 7 (supabase/migrations/0017_crm_referrals_reports.sql). */
export type Referral = {
  id: string;
  status: "pending" | "qualified" | "rewarded" | "void";
  created_at: string;
  referrer_id: string;
  referrer_name: string;
  lead_id: string | null;
  referred_name: string | null;
  credit: { amount: number; currency: string } | null;
};
export type Named = { id: string; name: string };
export type ReferralView = {
  percent: number;
  welcome: number;
  referrals: Referral[];
  referrers: { client_id: string; name: string; successful: number; tier: string | null; free_month_on?: string | null; balances: { currency: string; amount: number }[] }[];
  clients: Named[];
  leads: (Named & { received_at: string })[];
};
export type LeadReferral = { welcome: number; referral: Referral | null; taken: boolean; clients: Named[] };
export type Report = {
  today: string;
  sources: { name: string; leads: number; won: number; lost: number; open: number }[];
  money: { currency: string; received: number; fees: number; costs: number; left_over: number }[];
  months: { currency: string; month: string; received: number }[];
  referrals: { recorded: number; successful: number };
  overdue: DueItem[];
};

/** Step 8: automatic emails (supabase/migrations/0018_crm_automation.sql). */
export type EmailRow = {
  id: string;
  purpose: "enquiry_confirmation" | "alert_enquiry" | "enquiry_followup" | "proposal_followup" | "alert_booking" | "review_request";
  status: "waiting" | "sending" | "sent" | "failed" | "needs_checking" | "cancelled";
  send_at: string;
  sent_at: string | null;
  problem: string | null;
  is_test: boolean;
  lead_id: string | null;
  to: string | null;
  name: string | null;
  will_stop: string | null;
};
export type AutomationSettings = Record<
  "business_name" | "booking_page_link" | "notification_email" | "test_email" | "followup_hours_after_enquiry" | "followup_hours_after_proposal" | "calendar_id" | "appointment_title",
  string
>;
export type AutomationView = {
  emails_on: boolean;
  test_mode: boolean;
  notify_address: string | null;
  test_address: string | null;
  settings: AutomationSettings;
  seen_mail: string | null;
  seen_bookings: string | null;
  problems: EmailRow[];
  waiting: EmailRow[];
  recent: EmailRow[];
  arrivals: { id: string; source: string; ref: string | null; problem: string | null; at: string; lead_id: string | null }[];
};
export type LeadEmails = { paused: boolean; replied_at: string | null; emails_on: boolean; emails: EmailRow[] };

/** Step 10 (supabase/migrations/0020_crm_brevo_sync.sql). Brevo -> CRM only. */
export type SubscriberStatus = "subscribed" | "unsubscribed" | "blocked";
export type SubscriberRow = { id: string; email: string; name: string | null; status: SubscriberStatus; joined: string | null; client_id: string | null; lead_id: string | null };
export type SubscriberView = {
  seen: string | null;
  synced: string | null;
  counts: { subscribed: number; unsubscribed: number; blocked: number; leads: number; all: number };
  rows: SubscriberRow[];
};
export type LeadSubscription = { asked: boolean | null; status: SubscriberStatus | null; since: string | null; synced: boolean };
export type BrevoSeen = { seen: string | null; synced: string | null };

/** Step 11 (supabase/migrations/0022_crm_phases.sql, 0023_crm_phase_pages.sql). One job = one project with phases. */
export type PhaseStatus = "planned" | "proposal" | "approved" | "building" | "review" | "delivered" | "cancelled";
export type Phase = {
  id: string;
  project_id: string;
  number: number;
  name: string;
  scope: string | null;
  status: PhaseStatus;
  price_amount: number | null;
  currency: string | null;
  deposit_percent: number;
  starts_on: string | null;
  due_on: string | null;
  approved_on: string | null;
  delivered_on: string | null;
  /** Received in this phase, and what is still owed for it (price minus received, or more if extra payments are listed). */
  paid: number;
  due: number;
};
export type ProjectPhases = {
  phases: Phase[];
  totals: { currency: string | null; value: number; paid: number; due: number; unlinked_paid: number };
};
export type MergePreview = {
  problem: string | null;
  keep: { id: string; name: string; phases: number };
  other: { id: string; name: string; status: ProjectStatus; price_amount: number | null; currency: string | null } | null;
  phases: { name: string; becomes: string; status: PhaseStatus; price_amount: number | null; currency: string | null }[];
  counts: Record<"documents" | "payments" | "costs" | "ticked_steps" | "tasks" | "files" | "notes" | "timeline" | "meetings" | "reminders", number> & { paid: number };
};

/** Step G (supabase/migrations/0028_crm_care_plans.sql). */
export type CarePlanStatus = "active" | "paused" | "ended";
export type CarePlan = {
  id: string;
  client_id: string;
  project_id: string | null;
  covers: string;
  price: number;
  currency: string;
  billing: "one_off" | "monthly";
  starts_on: string;
  ends_on: string | null;
  status: CarePlanStatus;
  next_payment_on: string | null;
  notes: string | null;
  client_name: string;
  project_name: string | null;
  /** The care payment still waiting to be paid, if any. */
  waiting: { id: string; amount: number; currency: string; due_on: string | null } | null;
  paid_total: number;
  /** 5 or more successful referrals, and the day the one free month was used (null = not used). */
  ambassador: boolean;
  free_month_on: string | null;
};
export type CareView = { today: string; plans: CarePlan[]; monthly: { currency: string; amount: number; plans: number }[]; ending_soon: number };

/** Client portal P2: everything on a project that can be shared, and each switch's state. */
export type PortalItem = { id: string; shared: boolean };
export type PortalItems = {
  client_id: string;
  project: { id: string; name: string; shared: boolean };
  phases: (PortalItem & { number: number; name: string; status: string })[];
  steps: (PortalItem & { title: string; done: boolean })[];
  documents: (PortalItem & { kind: string; number: string; title: string; status: string })[];
  files: (PortalItem & { label: string })[];
  meetings: (PortalItem & { kind: string; status: string; starts_at: string | null })[];
  updates: (PortalItem & { summary: string; occurred_at: string })[];
  access: { email: string; active: boolean }[];
};
export type PortalAccessRow = { id: string; contact_id: string | null; email: string; name: string | null; active: boolean; invited_at: string; last_seen_at: string | null; last_invoice_open_at?: string | null; approvals: number };
/** What the client's portal returns (shape of the 0029 functions). */
export type PortalPreview = {
  home: {
    client_name: string;
    projects: { id: string; name: string; status: string; due_on: string | null }[];
    next_action: { kind: string; project_id: string; project_name: string; phase_id: string; phase_name: string; document_id: string } | null;
    next_meeting: { kind: string; mode: string; starts_at: string; meet_link: string | null } | null;
    invoices_due: number;
    updates: { summary: string; occurred_at: string }[];
  };
  projects: {
    project: { id: string; name: string; service: string | null; status: string; due_on: string | null };
    phases: { id: string; number: number; name: string; scope: string | null; status: string; price_amount: number | null; currency: string | null; deposit_percent: number; approval: { approved_by: string; approved_at: string } | null; milestones?: PortalMilestone[]; proposal: { id: string; number: string; title: string; status: string; valid_until: string | null; total: number; currency: string; terms?: string | null; lines: { description: string; quantity: number; unit_price: number }[] } | null }[];
    steps: { title: string; due_on: string | null; done: boolean }[];
  }[];
  invoices: { id: string; number: string; title: string; status: string; total: number; currency: string; due_on: string | null; paid_on: string | null }[];
  files: { label: string; url: string }[];
  meetings: { kind: string; mode: string; status: string; starts_at: string | null; meet_link: string | null }[];
  care: PortalCarePlan[];
  review: PortalReviewItem[];
  referrals: PortalReferrals;
};
export type PortalMilestone = { name: string; amount: number; currency: string; due: "acceptance" | "halfway" | "delivery" | "date"; due_on: string | null; state: "planned" | "invoiced" | "paid"; invoice_id: string | null; work: "waiting" | "started" | "done" };
export type PortalCarePlan = { covers: string; billing: "one_off" | "monthly"; price: number; currency: string; starts_on: string; ends_on: string | null; status: string; next_payment: { amount: number; currency: string; due_on: string | null } | null; project_name: string | null };
export type PortalReviewItem = { project_name: string; asked_on: string; result: "received" | "declined" | null; review_on: string | null };
export type PortalReferrals = { percent: number; welcome_percent: number; successful: number; pending: number; tier: string | null; next_tier: { name: string; at: number } | null; balances: { currency: string; amount: number }[] };

export type SearchHit = { id: string; title: string; detail: string; project_id?: string };
export type SearchResults = Record<"clients" | "leads" | "projects" | "orders" | "documents", SearchHit[]>;
