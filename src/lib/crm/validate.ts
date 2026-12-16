/**
 * Checks and cleans CRM form input on the server before it reaches the database (which has its own limits too).
 * No imports on purpose, so scripts/test-crm.mjs can run this file directly.
 */
export type Values = Record<string, string>;
export type Checked = { ok: true; clean: Values } | { ok: false; fieldErrors: Values };

type Rule = {
  label: string;
  max: number;
  required?: boolean;
  multiline?: boolean;
  type?: "email" | "date" | "amount" | "signed" | "url" | "https" | "code";
  options?: readonly string[];
};

const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const AMOUNT = /^\d{1,10}(\.\d{1,2})?$/;
const SIGNED = /^-?\d{1,9}(\.\d{1,2})?$/;
const CODE = /^[A-Za-z0-9_-]{2,120}$/;

function tidy(value: unknown, multiline: boolean): string {
  if (typeof value !== "string") return "";
  const unified = value.replace(/\r\n?/g, "\n");
  const noControls = Array.from(unified, (ch) => {
    const c = ch.charCodeAt(0);
    return c === 127 || (c < 32 && !(multiline && ch === "\n")) ? " " : ch;
  }).join("");
  return (multiline ? noControls : noControls.replace(/\s+/g, " ")).trim();
}

const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v);

const isWebUrl = (v: string, httpsOnly: boolean) => {
  try {
    const u = new URL(v);
    return !u.username && !u.password && (u.protocol === "https:" || (!httpsOnly && u.protocol === "http:"));
  } catch {
    return false;
  }
};

/** Only the listed fields come through; anything else the browser sends is dropped. */
export function check(input: Record<string, unknown>, rules: Record<string, Rule>): Checked {
  const clean: Values = {};
  const fieldErrors: Values = {};
  for (const [key, rule] of Object.entries(rules)) {
    let value = tidy(input[key], rule.multiline ?? false);
    if (!value) {
      if (rule.required) fieldErrors[key] = `${rule.label} is required.`;
      clean[key] = "";
      continue;
    }
    if (rule.type === "amount" || rule.type === "signed") value = value.replace(/,/g, "");
    if (rule.type === "email") value = value.toLowerCase();
    if (value.length > rule.max) fieldErrors[key] = `${rule.label} must be ${rule.max} characters or fewer.`;
    else if (rule.options && !rule.options.includes(value)) fieldErrors[key] = `Choose ${rule.label.toLowerCase()} from the list.`;
    else if (rule.type === "email" && !EMAIL.test(value)) fieldErrors[key] = "Enter a valid email address.";
    else if (rule.type === "date" && !isDate(value)) fieldErrors[key] = "Enter a valid date.";
    else if (rule.type === "amount" && !AMOUNT.test(value)) fieldErrors[key] = "Enter a number, for example 1500 or 1500.50.";
    else if (rule.type === "signed" && !SIGNED.test(value)) fieldErrors[key] = "Enter a number, for example 250 or -50 for a discount.";
    else if (rule.type === "url" && !isWebUrl(value, false)) fieldErrors[key] = "Enter a full web address starting with https://";
    else if (rule.type === "https" && !isWebUrl(value, true)) fieldErrors[key] = "Enter a full link starting with https://";
    else if (rule.type === "code" && !CODE.test(value)) fieldErrors[key] = `${rule.label} is not valid.`;
    clean[key] = value;
  }
  return Object.keys(fieldErrors).length ? { ok: false, fieldErrors } : { ok: true, clean };
}

const person = {
  name: { label: "Name", max: 300, required: true },
  email: { label: "Email", max: 254, type: "email" },
  whatsapp: { label: "WhatsApp number", max: 40 },
  job_role: { label: "Role", max: 300 },
  preferred_method: { label: "Contact method", max: 10, options: ["email", "whatsapp"] },
} satisfies Record<string, Rule>;

const work = {
  service: { label: "Service", max: 80 },
  value_amount: { label: "Value", max: 13, type: "amount" },
  currency: { label: "Currency", max: 3, type: "code" },
  next_action: { label: "Next action", max: 300 },
  follow_up_on: { label: "Follow-up date", max: 10, type: "date" },
} satisfies Record<string, Rule>;

/** Added alongside any other field errors, so everything wrong is shown at once. */
const valueNeedsCurrency = (input: Record<string, unknown>, result: Checked): Checked =>
  typeof input.value_amount === "string" && input.value_amount.trim() && !input.currency
    ? { ok: false, fieldErrors: { ...(result.ok ? {} : result.fieldErrors), currency: "Choose a currency for the value." } }
    : result;

const source = { source_key: { label: "Source", max: 40, required: true, type: "code" }, external_ref: { label: "Form number", max: 120, type: "code" } } satisfies Record<string, Rule>;

/** `existingClient`: the lead is added from a client profile, so no person details are asked for. */
export const checkNewLead = (input: Record<string, unknown>, existingClient: boolean): Checked =>
  valueNeedsCurrency(
    input,
    check(input, {
      ...source,
      ...(existingClient
        ? {}
        : { ...person, company: { label: "Business name", max: 300 }, country: { label: "Country", max: 80 }, website: { label: "Website", max: 500, type: "url" } }),
      ...work,
      message: { label: "What they need", max: 5000, multiline: true },
    }),
  );

export const checkLeadUpdate = (input: Record<string, unknown>): Checked =>
  valueNeedsCurrency(input, check(input, { stage_key: { label: "Stage", max: 40, required: true, type: "code" }, lost_reason: { label: "Reason", max: 300 }, ...work }));

export const checkClient = (input: Record<string, unknown>): Checked =>
  check(input, {
    name: { label: "Name", max: 300, required: true },
    status: { label: "Status", max: 10, required: true, options: ["prospect", "client", "past"] },
    country: { label: "Country", max: 80 },
    time_zone: { label: "Time zone", max: 60 },
    currency: { label: "Currency", max: 3, type: "code" },
    website: { label: "Website", max: 500, type: "url" },
  });

export const checkContact = (input: Record<string, unknown>): Checked => check(input, { ...person, is_primary: { label: "Main contact", max: 4, options: ["true"] } });

export const checkNote = (input: Record<string, unknown>): Checked => check(input, { body: { label: "Note", max: 8000, required: true, multiline: true } });

export const checkActivity = (input: Record<string, unknown>): Checked =>
  check(input, {
    kind: { label: "Type", max: 10, required: true, options: ["call", "chat", "email", "other"] },
    summary: { label: "What happened", max: 2000, required: true, multiline: true },
    on: { label: "Date", max: 10, type: "date" },
  });

export const checkFileLink = (input: Record<string, unknown>): Checked =>
  check(input, { label: { label: "Name", max: 200, required: true }, url: { label: "Link", max: 1000, required: true, type: "https" } });

const projectFields = {
  name: { label: "Project name", max: 200, required: true },
  service: { label: "Service", max: 80 },
  price_amount: { label: "Price", max: 13, type: "amount" },
  currency: { label: "Currency", max: 3, type: "code" },
  starts_on: { label: "Start date", max: 10, type: "date" },
  due_on: { label: "Deadline", max: 10, type: "date" },
} satisfies Record<string, Rule>;

const priceNeedsCurrency = (input: Record<string, unknown>, result: Checked): Checked =>
  typeof input.price_amount === "string" && input.price_amount.trim() && !input.currency
    ? { ok: false, fieldErrors: { ...(result.ok ? {} : result.fieldErrors), currency: "Choose a currency for the price." } }
    : result;

const approvalRule = { label: "Phase 1", max: 6, required: true, options: ["agreed", "online"] } satisfies Rule;
export const checkNewProject = (input: Record<string, unknown>): Checked => priceNeedsCurrency(input, check(input, { ...projectFields, approval: approvalRule }));

/** Project details. Price, currency and deadline belong to the phases (step 11), so they are not taken here. */
export const checkProject = (input: Record<string, unknown>): Checked =>
  check(input, {
    name: projectFields.name,
    service: projectFields.service,
    starts_on: projectFields.starts_on,
    status: { label: "Status", max: 10, required: true, options: ["active", "on_hold", "completed", "cancelled"] },
    handover_on: { label: "Handover date", max: 10, type: "date" },
    care_period: { label: "Care period", max: 8, options: ["1_week", "2_weeks", "1_month"] },
  });

const percentOptions = Array.from({ length: 101 }, (_, i) => String(i));

/** One phase of a project: its own scope, price, deposit % (0 = no deposit, 100 = all upfront) and dates. */
export const checkPhase = (input: Record<string, unknown>, isNew = false): Checked => {
  const result = priceNeedsCurrency(
    input,
    check(input, {
      name: { label: "Phase name", max: 200, required: !isNew },
      scope: { label: "Scope", max: 5000, multiline: true },
      price_amount: { label: "Price", max: 13, type: "amount" },
      currency: { label: "Currency", max: 3, type: "code" },
      deposit_percent: { label: "Deposit %", max: 3, required: true, options: percentOptions },
      starts_on: { label: "Start date", max: 10, type: "date" },
      due_on: { label: "Deadline", max: 10, type: "date" },
    }),
  );
  if (result.ok && result.clean.starts_on && result.clean.due_on && result.clean.due_on < result.clean.starts_on) return { ok: false, fieldErrors: { due_on: "The deadline is before the start date." } };
  return result;
};

/**
 * Step 11E: "Add client from off-site": lead, client, project and Phase 1 in one form.
 * `existingClient`: started from a client profile, so no person details are asked for.
 */
export const checkQuickAdd = (input: Record<string, unknown>, existingClient: boolean): Checked => {
  const result = priceNeedsCurrency(
    input,
    check(input, {
      ...source,
      ...(existingClient
        ? {}
        : { ...person, company: { label: "Business name", max: 300 }, country: { label: "Country", max: 80 }, website: { label: "Website", max: 500, type: "url" } }),
      status: { label: "Status", max: 10, required: true, options: ["prospect", "client"] },
      project_name: { label: "Project name", max: 200, required: true },
      service: projectFields.service,
      price_amount: projectFields.price_amount,
      currency: projectFields.currency,
      deposit_percent: { label: "Deposit %", max: 3, required: true, options: percentOptions },
      approval: approvalRule,
      starts_on: projectFields.starts_on,
      due_on: projectFields.due_on,
      scope: { label: "Scope", max: 5000, multiline: true },
    }),
  );
  if (result.ok && result.clean.starts_on && result.clean.due_on && result.clean.due_on < result.clean.starts_on) return { ok: false, fieldErrors: { due_on: "The deadline is before the start date." } };
  return result;
};

/** Step 11F: a meeting added by hand. Date and time are Lagos time; a past meeting is recorded as done. */
export const checkMeeting = (input: Record<string, unknown>): Checked => {
  const result = check(input, {
    kind: { label: "Kind", max: 10, required: true, options: ["discovery", "review", "handover", "other"] },
    mode: { label: "Call or chat", max: 5, required: true, options: ["call", "chat"] },
    on: { label: "Date", max: 10, required: true, type: "date" },
    at: { label: "Time", max: 5, required: true },
    minutes: { label: "Length", max: 3, required: true, options: ["15", "30", "45", "60", "90", "120"] },
    meet_link: { label: "Meeting link", max: 500, type: "https" },
    note: { label: "Note", max: 4000, multiline: true },
  });
  if (result.ok && !/^([01]\d|2[0-3]):[0-5]\d$/.test(result.clean.at)) return { ok: false, fieldErrors: { at: "Enter a time, for example 14:30." } };
  return result;
};

/** `meeting`: the step is a call or chat. A chat needs a short note before it can be ticked off. */
export const checkStep = (input: Record<string, unknown>, meeting: boolean): Checked => {
  const rules: Record<string, Rule> = {
    done: { label: "Done", max: 4, options: ["true"] },
    done_on: { label: "Done on", max: 10, type: "date" },
    due_on: { label: "Due date", max: 10, type: "date" },
    note: { label: "Note", max: 2000, multiline: true },
  };
  if (meeting) rules.meeting_mode = { label: "Call or chat", max: 4, required: true, options: ["call", "chat"] };
  const result = check(input, rules);
  if (meeting && input.done === "true" && input.meeting_mode === "chat" && !(typeof input.note === "string" && input.note.trim()))
    return { ok: false, fieldErrors: { ...(result.ok ? {} : result.fieldErrors), note: "Add a short note about the chat before ticking it off." } };
  return result;
};

/** Step 9: how a review request ended. An empty result reopens it. */
export const checkReview = (input: Record<string, unknown>): Checked => {
  const result = check(input, {
    result: { label: "Result", max: 8, options: ["received", "declined"] },
    on: { label: "Date", max: 10, type: "date" },
    link: { label: "Link to the review", max: 1000, type: "https" },
  });
  if (result.ok && result.clean.link && result.clean.result !== "received") return { ok: false, fieldErrors: { link: "A link only belongs with a received review." } };
  return result;
};

export const checkTask = (input: Record<string, unknown>): Checked => check(input, { title: { label: "Task", max: 300, required: true }, due_on: { label: "Deadline", max: 10, type: "date" } });

export const checkStageName = (input: Record<string, unknown>): Checked => check(input, { name: { label: "Stage name", max: 40, required: true } });

/** Step 6: money records. */
const currency = { label: "Currency", max: 3, required: true, type: "code" } satisfies Rule;
const payKind = ["deposit", "final", "extra", "other"] as const;
const payMethods = ["upwork", "bank_transfer", "payoneer", "wise", "other"] as const;

/** A number that must be above zero. */
const positive = (key: string, label: string, result: Checked): Checked =>
  result.ok && result.clean[key] && Number(result.clean[key]) <= 0 ? { ok: false, fieldErrors: { [key]: `${label} must be more than zero.` } } : result;

export const checkNewDocument = (input: Record<string, unknown>): Checked =>
  check(input, {
    kind: { label: "Type", max: 10, required: true, options: ["proposal", "contract", "invoice"] },
    client_id: { label: "Client", max: 36, type: "code" },
    title: { label: "Title", max: 200, required: true },
    currency,
  });

export const checkDocument = (input: Record<string, unknown>): Checked =>
  check(input, {
    title: { label: "Title", max: 200, required: true },
    currency,
    valid_until: { label: "Valid until", max: 10, type: "date" },
    due_on: { label: "Due date", max: 10, type: "date" },
    payment_kind: { label: "This invoice is for", max: 8, options: payKind },
    intro: { label: "Text above the lines", max: 8000, multiline: true },
    terms: { label: "Terms", max: 20000, multiline: true },
    payment_note: { label: "How to pay", max: 2000, multiline: true },
  });

export const checkLine = (input: Record<string, unknown>): Checked =>
  positive(
    "quantity",
    "Quantity",
    check(input, {
      description: { label: "Description", max: 1000, required: true },
      quantity: { label: "Quantity", max: 11, required: true, type: "amount" },
      unit_price: { label: "Price each", max: 13, required: true, type: "signed" },
    }),
  );

export const checkPayment = (input: Record<string, unknown>): Checked =>
  positive(
    "amount",
    "Amount",
    check(input, { kind: { label: "Type", max: 8, required: true, options: payKind }, amount: { label: "Amount", max: 13, required: true, type: "amount" }, currency, due_on: { label: "Due date", max: 10, type: "date" } }),
  );

export const checkPaid = (input: Record<string, unknown>): Checked =>
  check(input, { paid_on: { label: "Date paid", max: 10, required: true, type: "date" }, method: { label: "How you were paid", max: 13, required: true, options: payMethods }, fee_amount: { label: "Fee", max: 13, type: "amount" } });

export const checkCost = (input: Record<string, unknown>): Checked =>
  check(input, { description: { label: "What it was", max: 300, required: true }, amount: { label: "Amount", max: 13, required: true, type: "amount" }, currency, spent_on: { label: "Date", max: 10, type: "date" } });

export const checkCredit = (input: Record<string, unknown>): Checked =>
  positive("amount", "Amount", check(input, { entry: { label: "Type", max: 6, required: true, options: ["earned", "used"] }, amount: { label: "Amount", max: 13, required: true, type: "amount" }, currency }));

/**
 * Step G: a care plan. `isNew`: starting one (billing and start date can only be chosen then).
 * The end date is the end of cover for a one-off plan, or the renewal date for a monthly one.
 */
export const checkCarePlan = (input: Record<string, unknown>, isNew: boolean): Checked => {
  const result = positive(
    "price",
    "Price",
    check(input, {
      covers: { label: "What it covers", max: 300, required: true },
      price: { label: "Price", max: 13, required: true, type: "amount" },
      currency,
      ...(isNew ? { billing: { label: "Billing", max: 7, required: true, options: ["one_off", "monthly"] }, starts_on: { label: "Start date", max: 10, required: true, type: "date" } } : {}),
      ends_on: { label: "End or renewal date", max: 10, type: "date" },
      notes: { label: "Notes", max: 2000, multiline: true },
    }),
  );
  if (result.ok && isNew && result.clean.ends_on && result.clean.ends_on < result.clean.starts_on) return { ok: false, fieldErrors: { ends_on: "The end date is before the start date." } };
  return result;
};

/** Step 7: referrals. */
export const checkReferral = (input: Record<string, unknown>): Checked =>
  check(input, { referrer_id: { label: "Referred by", max: 36, required: true, type: "code" }, lead_id: { label: "Referred lead", max: 36, required: true, type: "code" } });

export const checkWelcome = (input: Record<string, unknown>): Checked => {
  const result = check(input, { percent: { label: "Welcome discount", max: 2, required: true } });
  return result.ok && !(/^\d{1,2}$/.test(result.clean.percent) && Number(result.clean.percent) <= 50) ? { ok: false, fieldErrors: { percent: "Enter a whole number from 0 to 50." } } : result;
};

/** Step 8: the automation settings. The database checks the same rules again. */
export const checkAutomation = (input: Record<string, unknown>): Checked => {
  const result = check(input, {
    business_name: { label: "Business name", max: 100, required: true },
    booking_page_link: { label: "Booking page link", max: 300, type: "https" },
    notification_email: { label: "Your address", max: 254, type: "email" },
    test_email: { label: "Test address", max: 254, type: "email" },
    followup_hours_after_enquiry: { label: "Enquiry follow-up", max: 40 },
    followup_hours_after_proposal: { label: "Proposal follow-up", max: 40 },
    calendar_id: { label: "Calendar", max: 200 },
    appointment_title: { label: "Booking title", max: 100, required: true },
  });
  const errors: Values = result.ok ? {} : { ...result.fieldErrors };
  for (const key of ["followup_hours_after_enquiry", "followup_hours_after_proposal"]) {
    const v = typeof input[key] === "string" ? (input[key] as string).trim() : "";
    if (v && !/^\d{1,4}( *, *\d{1,4}){0,4}$/.test(v)) errors[key] = "Enter hours, for example 48 or 48, 120. Leave empty for none.";
  }
  const calendar = typeof input.calendar_id === "string" ? input.calendar_id.trim() : "";
  if (/[\s/]/.test(calendar)) errors.calendar_id = "Enter primary or a calendar address, not a web link.";
  return Object.keys(errors).length ? { ok: false, fieldErrors: errors } : result;
};

/** Step 11C: merging needs the "I have checked" box ticked. The phase name is optional. */
export const checkMerge = (input: Record<string, unknown>): Checked =>
  check(input, {
    name: { label: "Name for the moved phase", max: 200 },
    confirm: { label: "Confirmation", max: 4, required: true, options: ["true"] },
  });

export const checkPaymentSettings = (input: Record<string, unknown>) =>
  check(input, {
    how_to_pay: { label: "How to pay", max: 2000, multiline: true },
    how_to_pay_upwork: { label: "How to pay on Upwork", max: 2000, multiline: true },
    standard_terms: { label: "Standard terms", max: 4000, multiline: true },
  });

export const checkClientPays = (input: Record<string, unknown>) => check(input, { pays_via: { label: "How they pay", max: 10, options: ["direct", "upwork"] } });
