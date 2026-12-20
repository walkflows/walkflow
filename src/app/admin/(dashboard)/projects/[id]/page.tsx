import Link from "next/link";
import { notFound } from "next/navigation";
import {
  addCost,
  addPhase,
  addProjectFile,
  addProjectNote,
  addTask,
  archiveProject,
  convertClient,
  planPhase,
  removeCost,
  removeTask,
  savePhase,
  saveStep,
  setPhase,
  setReview,
  setTaskDone,
  tickStep,
  emailReviewRequest,
  updateProject,
} from "@/app/admin/(dashboard)/crm-actions";
import { AdminPage } from "@/components/admin/AdminPage";
import { AddCarePlan, CarePlanList, dayAfter } from "@/components/admin/crm/care";
import { AddMeeting } from "@/components/admin/crm/meetings";
import { OrderPanel } from "@/components/admin/crm/order";
import { PortalSharing } from "@/components/admin/crm/portal";
import {
  ActionButton,
  ActionForm,
  Checkbox,
  control,
  Field,
} from "@/components/admin/crm/ActionForm";
import {
  AddPayment,
  currencyOptions,
  DocumentList,
  NewDocumentLinks,
  PaymentList,
} from "@/components/admin/crm/money";
import {
  Badge,
  Card,
  MeetingList,
  Notes,
  Problem,
  Timeline,
} from "@/components/admin/crm/parts";
import { adminBtn, adminCard } from "@/components/admin/styles";
import { RemoveButton, SelectList } from "@/components/admin/crm/remove";
import { requireAdmin } from "@/lib/admin/auth";
import { isUuid } from "@/lib/blog/validate";
import {
  getCare,
  getClientWork,
  getLists,
  getPortalItems,
  getProject,
  getProjectMoney,
  getProjectPhases,
} from "@/lib/crm/data";
import { dateValue, day, money, plainDay, today } from "@/lib/crm/format";
import { orderName, orderState } from "@/lib/crm/order";
import type {
  DocumentRow,
  Payment,
  Phase,
  PhaseStatus,
  Stage,
  Step,
} from "@/lib/crm/types";
import { cx } from "@/lib/utils";

export const dynamic = "force-dynamic";

/** Draft wording for the review request. You send it yourself (email or WhatsApp); the CRM sends nothing. */
const reviewMessage = (projectName: string) =>
  `Hi [first name],

Thank you for working with WALKFLOW on ${projectName}. If you are happy with the result, would you share a short review of your experience? It only takes a couple of minutes: [link to where you would like the review posted].

If anything is not right, tell me first and I will fix it.

Thank you,
Joshua`;

const reviewState = (
  p: {
    review_asked_on: string | null;
    review_result: string | null;
    review_on: string | null;
  },
  now: string,
) => {
  if (p.review_result === "received")
    return `Review received${p.review_on ? ` on ${plainDay(p.review_on)}` : ""}.`;
  if (p.review_result === "declined")
    return `No review given${p.review_on ? ` (recorded ${plainDay(p.review_on)})` : ""}.`;
  if (p.review_asked_on)
    return p.review_asked_on < now
      ? `Asked on ${plainDay(p.review_asked_on)}. No answer recorded yet; you get one reminder 7 days after asking.`
      : `Asked on ${plainDay(p.review_asked_on)}.`;
  return "Not asked yet. Press “Email the review request” to send it from here, or send your own and press “I have sent the request”.";
};

const statusName = {
  active: "Active",
  on_hold: "On hold",
  completed: "Completed",
  cancelled: "Cancelled",
};

function StepRow({
  projectId,
  step,
  next,
  now,
  number,
}: {
  projectId: string;
  step: Step;
  next: boolean;
  now: string;
  number: number;
}) {
  const done = step.done_at !== null;
  const late = !done && step.due_on !== null && step.due_on < now;
  const facts = [
    done ? `done ${day(step.done_at)}` : null,
    step.meeting_mode
      ? step.meeting_mode === "chat"
        ? "chat update"
        : "call"
      : null,
    !done && step.due_on
      ? `${late ? "overdue" : "due"} ${plainDay(step.due_on)}`
      : null,
  ];
  return (
    <li>
      <details
        className={cx(
          "rounded-xl border bg-white",
          next ? "border-orange" : "border-border",
        )}
      >
        <summary className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2.5">
          <span
            aria-hidden="true"
            className={cx(
              "grid h-6 w-6 flex-none place-items-center rounded-full text-xs font-bold",
              done
                ? "bg-green-700 text-white"
                : "border border-border text-muted",
            )}
          >
            {done ? "✓" : number}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block break-words text-sm font-semibold text-ink">
              {step.title}
              <span className="sr-only">
                {done ? " (done)" : " (not done)"}
              </span>
            </span>
            <span
              className={cx(
                "block break-words text-xs",
                late ? "font-semibold text-red-700" : "text-muted",
              )}
            >
              {[next ? "next step" : null, ...facts]
                .filter(Boolean)
                .join(" · ")}
            </span>
            {step.note && (
              <span className="block whitespace-pre-line break-words text-xs text-ink">
                {step.note}
              </span>
            )}
          </span>
        </summary>
        <ActionForm
          key={JSON.stringify(step)}
          action={saveStep.bind(
            null,
            projectId,
            step.id,
            step.meeting_mode !== null,
          )}
          submitLabel="Save step"
          tone="dark"
          className="grid gap-3 border-t border-border p-3 sm:grid-cols-2"
        >
          <Checkbox name="done" label="Done" defaultChecked={done} />
          <Field
            name="done_on"
            label="Done on"
            type="date"
            defaultValue={dateValue(step.done_at)}
            help="Leave empty for today."
          />
          <Field
            name="due_on"
            label="Due date (optional)"
            type="date"
            defaultValue={step.due_on}
          />
          {step.meeting_mode && (
            <Field
              name="meeting_mode"
              label="Call or chat"
              defaultValue={step.meeting_mode}
              options={[
                { value: "call", label: "Call" },
                { value: "chat", label: "Chat update (needs a note)" },
              ]}
            />
          )}
          <Field
            name="note"
            label="Note (optional)"
            rows={2}
            maxLength={2000}
            defaultValue={step.note}
            wide
          />
        </ActionForm>
      </details>
    </li>
  );
}

const phaseStatusName: Record<PhaseStatus, string> = {
  planned: "Planned",
  proposal: "Proposal sent",
  approved: "Approved",
  building: "Building",
  review: "Client review",
  delivered: "Delivered",
  cancelled: "Cancelled",
};
const phaseTone = (s: PhaseStatus): Stage["outcome"] =>
  s === "delivered" ? "won" : s === "cancelled" ? "lost" : "open";
/** An amount with its currency; a dash when nothing is set yet. */
const show = (value: number, currency: string | null) =>
  currency
    ? money(Number(value), currency)
    : Number(value) === 0
      ? "—"
      : String(value);
const closed = (s: PhaseStatus) => s === "delivered" || s === "cancelled";

const planLabel = (percent: number) =>
  percent === 0
    ? "Add the payment from the price (no deposit)"
    : percent === 100
      ? "Add the full payment (100% upfront)"
      : `Add a ${percent}% deposit and the final payment`;

/** A thin bar with the same figure written out, so the bar itself is decoration only. */
function Progress({
  done,
  total,
  className,
}: {
  done: number;
  total: number;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        "block h-1.5 overflow-hidden rounded-full bg-surface",
        className,
      )}
    >
      <span
        className="block h-full rounded-full bg-orange"
        style={{ width: `${total ? (100 * done) / total : 0}%` }}
      />
    </span>
  );
}

/** What to do for each step, and where to do it. Steps marked "ticks itself" are also ticked by the money records. */
const stepGuide: Record<
  string,
  { hint: string; link?: "proposal" | "contract" | "phase" | "review" | "care" }
> = {
  discovery: {
    hint: "Have the discovery call. If it was a chat instead, open the step in the checklist and add a short note first.",
  },
  proposal_sent: {
    hint: "Write the proposal and mark it sent: this step then ticks itself.",
    link: "proposal",
  },
  accepted: {
    hint: "When the client says yes, mark the proposal accepted on its page: this step then ticks itself.",
    link: "phase",
  },
  contract: {
    hint: "Send the contract. Marking it signed ticks this step.",
    link: "contract",
  },
  deposit: {
    hint: "When the deposit arrives, record it as paid in this order’s payments: this step then ticks itself.",
    link: "phase",
  },
  access_files: {
    hint: "Collect the access and files you need. Never store passwords in the CRM.",
  },
  build: { hint: "Build the work for this order." },
  review: { hint: "Walk the client through the work on a call." },
  changes: { hint: "Make the changes agreed in the review." },
  final_approval: { hint: "Get the client’s final OK for this order." },
  final_payment: {
    hint: "When the final payment arrives, record it as paid in this order’s payments: this step then ticks itself.",
    link: "phase",
  },
  handover: {
    hint: "Hand the work over. Ticking this sets the handover date and starts the care period.",
  },
  ask_review: {
    hint: "Send your review request (draft wording in the Review card), then press “I have sent the request” there.",
    link: "review",
  },
  care_plan: {
    hint: "Offer the care plan before the care period ends. Starting a plan in the Care card ticks this step.",
    link: "care",
  },
  referral: {
    hint: "Tell the client about the referral programme and ask about future work.",
  },
};

function NextStep({
  projectId,
  step,
  phase,
  done,
  total,
  now,
}: {
  projectId: string;
  step: Step | undefined;
  phase: Phase | undefined;
  done: number;
  total: number;
  now: string;
}) {
  const guide = step ? stepGuide[step.step_key] : undefined;
  const late = step?.due_on != null && step.due_on < now;
  const link =
    guide?.link === "proposal" || guide?.link === "contract"
      ? {
          href: `/admin/money/documents/new?kind=${guide.link}&project=${projectId}${phase ? `&phase=${phase.id}` : ""}`,
          label: `New ${guide.link}`,
        }
      : guide?.link === "phase" && phase
        ? { href: `#phase-${phase.id}`, label: `Open ${orderName(phase)}` }
        : guide?.link === "review"
          ? { href: "#review", label: "Open the Review card" }
          : guide?.link === "care"
            ? { href: "#care", label: "Open the Care card" }
            : null;
  return (
    <section
      aria-labelledby="next-step-title"
      className={cx(adminCard, "mb-5 border-orange p-5")}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2
          id="next-step-title"
          className="text-xs font-semibold uppercase tracking-wide text-muted"
        >
          Next step
        </h2>
        <p className="text-xs text-muted">
          {done} of {total} steps done
        </p>
      </div>
      <Progress done={done} total={total} className="mt-2" />
      {step ? (
        <>
          <p className="mt-4 break-words text-lg font-semibold text-ink">
            {step.title}
            {phase && (
              <span className="font-normal text-muted"> · {phase.name}</span>
            )}
          </p>
          {step.due_on && (
            <p
              className={cx(
                "text-sm",
                late ? "font-semibold text-red-700" : "text-muted",
              )}
            >
              {late ? "Overdue since" : "Due"} {plainDay(step.due_on)}
            </p>
          )}
          {guide && <p className="mt-2 text-sm text-ink">{guide.hint}</p>}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <ActionButton
              action={tickStep.bind(null, projectId, step.id)}
              label={`Mark “${step.title}” done`}
              className={adminBtn.primary}
            />
            {link && (
              <Link href={link.href} className={adminBtn.outline}>
                {link.label}
              </Link>
            )}
          </div>
        </>
      ) : (
        <p className="mt-4 text-sm font-semibold text-ink">
          All steps are done.
        </p>
      )}
    </section>
  );
}

function Checklist({
  projectId,
  steps,
  now,
}: {
  projectId: string;
  steps: Step[];
  now: string;
}) {
  const next = steps.find((s) => !s.done_at)?.id;
  return (
    <ol className="space-y-2">
      {steps.map((s, i) => (
        <StepRow
          key={s.id}
          projectId={projectId}
          step={s}
          next={s.id === next}
          now={now}
          number={i + 1}
        />
      ))}
    </ol>
  );
}

function Figures({ items }: { items: [string, string][] }) {
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {items.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-xs text-muted">{label}</dt>
          <dd className="mt-0.5 break-words text-sm font-semibold tabular-nums text-ink">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function PhaseFields({
  phase,
  currencies,
  currency,
}: {
  phase?: Phase;
  currencies: string[];
  currency: string | null;
}) {
  return (
    <>
      <Field
        name="name"
        label={phase ? "Order name" : "Order name (optional)"}
        required={!!phase}
        maxLength={200}
        defaultValue={phase?.name}
        help={
          phase ? undefined : "Leave empty for “Order 2”, “Order 3” and so on."
        }
      />
      <Field
        name="price_amount"
        label="Price (optional)"
        inputMode="decimal"
        maxLength={13}
        defaultValue={phase?.price_amount}
      />
      <Field
        name="currency"
        label="Currency"
        defaultValue={phase?.currency ?? currency}
        options={[
          { value: "", label: "Not set" },
          ...currencyOptions(currencies).slice(1),
        ]}
        help="All orders of a project use one currency."
      />
      <Field
        name="deposit_percent"
        label="Deposit %"
        required
        inputMode="decimal"
        maxLength={3}
        defaultValue={phase?.deposit_percent ?? 50}
        help="0 = no deposit, 100 = all upfront."
      />
      <Field
        name="starts_on"
        label="Start date (optional)"
        type="date"
        defaultValue={phase?.starts_on}
      />
      <Field
        name="due_on"
        label="Deadline (optional)"
        type="date"
        defaultValue={phase?.due_on}
      />
      <Field
        name="scope"
        label="What is included"
        rows={3}
        maxLength={5000}
        defaultValue={phase?.scope}
        wide
      />
    </>
  );
}

function PhaseCard(props: {
  projectId: string;
  phase: Phase;
  steps: Step[];
  payments: Payment[];
  documents: DocumentRow[];
  currencies: string[];
  now: string;
  newest: boolean;
  open: boolean;
}) {
  const {
    projectId,
    phase,
    steps,
    payments,
    documents,
    currencies,
    now,
    newest,
    open,
  } = props;
  const planned =
    (phase.deposit_percent === 0 ||
      payments.some((p) => p.kind === "deposit")) &&
    (phase.deposit_percent === 100 || payments.some((p) => p.kind === "final"));
  const late =
    !closed(phase.status) && phase.due_on !== null && phase.due_on < now;
  const stepsDone = steps.filter((s) => s.done_at).length;
  const summaryFacts = [
    phase.price_amount !== null
      ? money(phase.price_amount, phase.currency)
      : "no price yet",
    phase.due_on
      ? `${late ? "overdue since" : "due"} ${plainDay(phase.due_on)}`
      : null,
    Number(phase.due) > 0
      ? `${money(phase.due, phase.currency)} still due`
      : Number(phase.paid) > 0
        ? "paid"
        : null,
    `${stepsDone} of ${steps.length} steps`,
  ].filter(Boolean);
  return (
    <li id={`phase-${phase.id}`} className="scroll-mt-24">
      <details
        open={open}
        className={cx(
          "rounded-2xl border bg-white",
          open && !closed(phase.status) ? "border-orange" : "border-border",
        )}
      >
        <summary className="flex min-h-14 cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
          <span className="min-w-0 flex-1">
            <span className="block break-words font-semibold text-ink">
              {orderName(phase)}
              {phase.name !== `Phase ${phase.number}` && (
                <span className="font-normal text-muted">
                  {" "}
                  · Order {phase.number}
                </span>
              )}
            </span>
            <span
              className={cx(
                "block break-words text-xs",
                late ? "font-semibold text-red-700" : "text-muted",
              )}
            >
              {summaryFacts.join(" · ")}
            </span>
            {phase.status !== "cancelled" && (
              <Progress
                done={stepsDone}
                total={steps.length}
                className="mt-2 max-w-xs"
              />
            )}
          </span>
          <Badge tone={phaseTone(phase.status)}>
            {phaseStatusName[phase.status]}
          </Badge>
        </summary>
        <div className="grid gap-5 border-t border-border p-4">
          {phase.scope && orderState(phase, steps, payments, documents).stage >= 1 && (
            <p className="whitespace-pre-line break-words text-sm text-ink">
              {phase.scope}
            </p>
          )}
          <OrderPanel
            phase={phase}
            steps={steps}
            payments={payments}
            documents={documents}
            currencies={currencies}
            today={now}
          />

          <details className="rounded-xl border border-border">
            <summary className="min-h-12 cursor-pointer px-3 py-3 text-sm font-semibold text-orange-dark">
              Advanced: steps, payments, documents and settings for this order
            </summary>
            <div className="grid gap-5 border-t border-border p-3">
          <Figures
            items={[
              [
                "Price",
                phase.price_amount !== null
                  ? money(phase.price_amount, phase.currency)
                  : "Not set",
              ],
              ["Paid", show(phase.paid, phase.currency)],
              ["Still due", show(phase.due, phase.currency)],
              [
                "Deposit",
                phase.deposit_percent === 0
                  ? "None"
                  : phase.deposit_percent === 100
                    ? "All upfront"
                    : `${phase.deposit_percent}%`,
              ],
            ]}
          />

          <section aria-label={`${phase.name} checklist`}>
            <h3 className="mb-2 text-sm font-semibold text-ink">Steps</h3>
            <Checklist projectId={projectId} steps={steps} now={now} />
          </section>

          <section aria-label={`${phase.name} payments`}>
            <h3 className="mb-2 text-sm font-semibold text-ink">Payments</h3>
            <PaymentList
              payments={payments}
              today={now}
              currencies={currencies}
              empty="No payments listed for this order yet."
            />
            {!planned &&
              phase.price_amount !== null &&
              Number(phase.price_amount) > 0 && (
                <div className="mt-3">
                  <ActionButton
                    action={planPhase.bind(null, phase.id)}
                    label={planLabel(phase.deposit_percent)}
                    className={adminBtn.primary}
                  />
                  <p className="mt-2 text-xs text-muted">
                    The deposit is due in 7 days, the rest on this order’s
                    deadline. You can change both afterwards.
                  </p>
                </div>
              )}
            <AddPayment
              to={{ phaseId: phase.id }}
              currencies={currencies}
              currency={phase.currency}
            />
          </section>

          <section
            aria-label={`${phase.name} proposals, contracts and invoices`}
          >
            <h3 className="mb-2 text-sm font-semibold text-ink">
              Proposals, contracts and invoices
            </h3>
            <DocumentList
              documents={documents}
              empty="None for this order yet."
            />
            <details className="mt-3 rounded-xl border border-border">
              <summary className="min-h-12 cursor-pointer px-3 py-3 text-sm font-semibold text-orange-dark">
                Advanced: make a proposal, contract or invoice by hand
              </summary>
              <div className="border-t border-border p-3">
                <NewDocumentLinks
                  query={`project=${projectId}&phase=${phase.id}`}
                />
              </div>
            </details>
          </section>

          <details className="rounded-xl border border-border">
            <summary className="min-h-12 cursor-pointer px-3 py-3 text-sm font-semibold text-ink">
              Change this order
            </summary>
            <div className="border-t border-border p-3">
              <ActionForm
                key={JSON.stringify(phase)}
                action={savePhase.bind(null, phase.id)}
                submitLabel="Save order"
                tone="dark"
                className="grid gap-3 sm:grid-cols-2"
              >
                <PhaseFields
                  phase={phase}
                  currencies={currencies}
                  currency={phase.currency}
                />
              </ActionForm>
              <div className="mt-4 flex flex-wrap gap-3 border-t border-border pt-4">
                {closed(phase.status) ? (
                  <ActionButton
                    action={setPhase.bind(null, phase.id, "reopen")}
                    label="Reopen order"
                  />
                ) : (
                  <>
                    <ActionButton
                      action={setPhase.bind(null, phase.id, "delivered")}
                      label="Mark delivered"
                      className={adminBtn.primary}
                      confirm={`Mark ${phase.name} as delivered?`}
                    />
                    <ActionButton
                      action={setPhase.bind(null, phase.id, "cancelled")}
                      label="Cancel order"
                      confirm={`Cancel ${phase.name}? Its price leaves the project total. You can reopen it.`}
                    />
                  </>
                )}
                {phase.number > 1 && <RemoveButton kind="order" id={phase.id} name={phase.name} label="Delete order" className={adminBtn.danger} />}
              </div>
            </div>
          </details>
            </div>
          </details>
        </div>
      </details>
    </li>
  );
}

export default async function ProjectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const admin = await requireAdmin();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [lists, result, phaseResult, moneyResult, care, portal] = await Promise.all([
    getLists(admin),
    getProject(admin, id),
    getProjectPhases(admin, id),
    getProjectMoney(admin, id),
    // Step G: optional, so the page still opens before 0028 is run.
    getCare(admin, { projectId: id }),
    // Client portal P2: optional, so the page still opens before 0030 is run.
    getPortalItems(admin, id),
  ]);
  const work = result.data
    ? await getClientWork(admin, result.data.client.id)
    : null;
  const problem =
    result.problem ??
    lists.problem ??
    phaseResult.problem ??
    moneyResult.problem;
  if (problem || !lists.data) {
    return (
      <AdminPage title="Project">
        <Problem problem={problem ?? "load"} />
      </AdminPage>
    );
  }
  if (!result.data || !phaseResult.data || !moneyResult.data) notFound();
  const { project, client, steps, tasks, files, meetings, notes, activities } =
    result.data;
  const { phases, totals } = phaseResult.data;
  const { payments, documents, costs, summary } = moneyResult.data;
  const { currencies } = lists.data;
  const now = today();
  const jobSteps = steps.filter((s) => !s.phase_id);
  // The review request lives in the Review card only (not repeated in the checklist).
  const askStep = jobSteps.find((s) => s.step_key === "ask_review");
  const currency = totals.currency ?? project.currency;
  const current =
    phases.find((f) => !closed(f.status)) ?? phases[phases.length - 1];
  // The newest phase that is still open starts expanded, so its offer guide is the first thing you see.
  const focus =
    [...phases].reverse().find((f) => !closed(f.status)) ?? phases[phases.length - 1];
  const loose = {
    payments: payments.filter((p) => !p.phase_id),
    documents: documents.filter((d) => !d.phase_id),
  };
  const leftOver = summary.find((s) => s.currency === currency);
  // Progress and the next step, in the same order as the projects list: phase by phase (the early once-per-job
  // steps sit in Phase 1), then the after-delivery steps. Cancelled phases don't count; closed phases are skipped.
  const phaseOf = new Map(phases.map((f) => [f.id, f]));
  const counted = steps.filter(
    (s) => !s.phase_id || phaseOf.get(s.phase_id)?.status !== "cancelled",
  );
  const done = counted.filter((s) => s.done_at).length;
  const rank = (s: Step) =>
    s.phase_id
      ? (phaseOf.get(s.phase_id)?.number ?? 1)
      : s.position < 13
        ? 1
        : 1000;
  const nextStep = counted
    .filter(
      (s) =>
        !s.done_at &&
        (!s.phase_id || !closed(phaseOf.get(s.phase_id)?.status ?? "planned")),
    )
    .sort((a, b) => rank(a) - rank(b) || a.position - b.position)[0];
  const nextPhase = nextStep?.phase_id
    ? phaseOf.get(nextStep.phase_id)
    : undefined;
  // Other projects of the same client that could be merged into this one.
  const mergeable = project.merged_into
    ? []
    : (work?.data?.projects ?? []).filter(
        (p) => p.id !== project.id && !p.merged_into,
      );
  const mergedInto = project.merged_into
    ? (work?.data?.projects ?? []).find((p) => p.id === project.merged_into)
    : undefined;

  return (
    <AdminPage
      title={project.name}
      description={[
        client.name,
        phases.length === 1 ? "1 order" : `${phases.length} orders`,
        project.merged_into
          ? "merged"
          : current && !closed(current.status)
            ? `${current.name}: ${phaseStatusName[current.status].toLowerCase()}`
            : "all orders closed",
        `${done} of ${counted.length} steps done`,
        project.care_ends_on
          ? `care period ends ${plainDay(project.care_ends_on)}`
          : null,
      ]
        .filter(Boolean)
        .join(" · ")}
      actions={
        <>
          <Badge
            tone={
              project.status === "completed"
                ? "won"
                : project.status === "cancelled"
                  ? "lost"
                  : "open"
            }
          >
            {statusName[project.status]}
          </Badge>
          <Link href="/admin/projects" className={adminBtn.outline}>
            All projects
          </Link>
          <Link href={`/admin/clients/${client.id}`} className={adminBtn.dark}>
            Client profile
          </Link>
        </>
      }
    >
      {project.merged_into ? (
        <p className="mb-5 rounded-xl border border-orange bg-white px-4 py-3 text-sm font-medium text-ink">
          This project was merged into{" "}
          <Link
            href={`/admin/projects/${project.merged_into}`}
            className="font-semibold underline underline-offset-2"
          >
            {mergedInto?.name ?? "another project"}
          </Link>
          {project.merged_at ? ` on ${day(project.merged_at)}` : ""}. Its
          phases, money and history are there now.
        </p>
      ) : (
        project.archived_at && (
          <p className="mb-5 rounded-xl border border-border bg-white px-4 py-3 text-sm font-medium text-ink">
            This project is archived and hidden from the lists.
          </p>
        )
      )}

      {client.status !== "client" && !project.merged_into && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-white px-4 py-3">
          <p className="text-sm font-medium text-ink">
            {client.name} is{" "}
            {client.status === "past"
              ? "marked as a past client"
              : "still a prospect"}
            . Convert them when the work is agreed.
          </p>
          <ActionButton
            action={convertClient.bind(null, client.id)}
            label={
              client.status === "past"
                ? "Mark as client again"
                : "Convert to client"
            }
            className={adminBtn.dark}
          />
        </div>
      )}

      {!project.merged_into && project.status !== "cancelled" && (
        <NextStep
          projectId={project.id}
          step={nextStep}
          phase={nextPhase}
          done={done}
          total={counted.length}
          now={now}
        />
      )}

      <section
        id="money"
        aria-label="Project money"
        className={cx(adminCard, "mb-5 scroll-mt-24 p-5")}
      >
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {(
            [
              [
                "Total value",
                totals.value,
                "All orders that are not cancelled",
              ],
              ["Paid", totals.paid, "Recorded as received"],
              [
                "Still due",
                totals.due,
                "Price not yet received, plus any extra payments listed",
              ],
            ] as const
          ).map(([label, value, help]) => (
            <div key={label} className="min-w-0">
              <dt className="text-xs font-semibold text-muted">{label}</dt>
              <dd className="mt-1 break-words text-xl font-semibold tabular-nums text-ink">
                {currency ? show(value, currency) : "No price yet"}
              </dd>
              <dd className="text-xs text-muted">{help}</dd>
            </div>
          ))}
        </dl>
        {leftOver &&
          (Number(leftOver.fees) > 0 || Number(leftOver.costs) > 0) && (
            <p className="mt-4 border-t border-border pt-3 text-sm text-muted">
              Fees {money(leftOver.fees, leftOver.currency)} · your costs{" "}
              {money(leftOver.costs, leftOver.currency)} · left after fees and
              costs{" "}
              <span className="font-semibold text-ink">
                {money(leftOver.left_over, leftOver.currency)}
              </span>
            </p>
          )}
      </section>

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <div className="grid min-w-0 gap-5">
          <Card title="Orders">
            <p className="mb-3 text-sm text-muted">
              Each order is one thing the client buys, with its own price, payment
              plan and invoices. Add a new order when the client wants more work.
            </p>
            <ol className="space-y-3">
              {phases.map((f, i) => (
                <PhaseCard
                  key={f.id}
                  projectId={project.id}
                  phase={f}
                  steps={steps.filter((s) => s.phase_id === f.id)}
                  payments={payments.filter((p) => p.phase_id === f.id)}
                  documents={documents.filter((d) => d.phase_id === f.id)}
                  currencies={currencies}
                  now={now}
                  newest={i === phases.length - 1}
                  open={f.id === current?.id || f.id === focus?.id}
                />
              ))}
            </ol>
            {!project.merged_into && (
              <details className="mt-4 rounded-2xl border border-dashed border-border">
                <summary className="min-h-12 cursor-pointer px-4 py-3 text-sm font-semibold text-ink">
                  + Add new order
                </summary>
                <div className="border-t border-border p-4">
                  <ActionForm
                    action={addPhase.bind(null, project.id)}
                    submitLabel="Add order"
                    resetOnSuccess
                    className="grid gap-3 sm:grid-cols-2"
                  >
                    <PhaseFields currencies={currencies} currency={currency} />
                  </ActionForm>
                </div>
              </details>
            )}
          </Card>

          {(loose.payments.length > 0 || loose.documents.length > 0) && (
            <Card title="Not in an order">
              <p className="mb-3 text-sm text-muted">
                These money records belong to the project but to no phase.
              </p>
              <PaymentList
                payments={loose.payments}
                today={now}
                currencies={currencies}
                empty="No payments."
              />
              <div className="mt-3">
                <DocumentList
                  documents={loose.documents}
                  empty="No documents."
                />
              </div>
            </Card>
          )}

          <Card title="Once per job">
            <p className="mb-3 text-sm text-muted">
              Steps done once for the whole job, whatever the number of phases.
              Open a step to tick it off or add a note. Asking for a review is
              in the Review card.
            </p>
            <Checklist
              projectId={project.id}
              steps={jobSteps.filter((s) => s.step_key !== "ask_review")}
              now={now}
            />
          </Card>

          <Card title="Review" id="review">
            <p className="mb-3 text-sm text-ink">{reviewState(project, now)}</p>
            {askStep && !askStep.done_at && !project.review_asked_on && (
              <div className="mb-4">
                <div className="flex flex-wrap gap-3">
                  <ActionButton
                    action={emailReviewRequest.bind(null, project.id)}
                    label="Email the review request"
                    className={adminBtn.primary}
                    confirm="Queue the review request email to this client? It is sent within a few minutes, through Gmail, if automatic emails are on (in test mode it goes to your test address)."
                  />
                  <ActionButton
                    action={tickStep.bind(null, project.id, askStep.id)}
                    label="I have sent the request"
                  />
                </div>
                <p className="mt-2 text-xs text-muted">
                  The email is short and plain: it thanks them and asks for two or three sentences by reply. It also starts the 7-day reminder.
                </p>
              </div>
            )}
            <ActionForm
              key={JSON.stringify([
                project.review_result,
                project.review_on,
                project.review_link,
              ])}
              action={setReview.bind(null, project.id)}
              submitLabel="Save review result"
              tone="dark"
              className="grid gap-3 sm:grid-cols-2"
            >
              <Field
                name="result"
                label="What happened"
                defaultValue={project.review_result}
                options={[
                  { value: "", label: "Waiting for an answer" },
                  { value: "received", label: "Review received" },
                  { value: "declined", label: "Declined or not given" },
                ]}
              />
              <Field
                name="on"
                label="Date (empty means today)"
                type="date"
                defaultValue={project.review_on}
              />
              <Field
                name="link"
                label="Link to the review (optional)"
                type="url"
                maxLength={1000}
                defaultValue={project.review_link}
                help="Only with a received review. Links only."
                wide
              />
            </ActionForm>
            {project.review_link && (
              <p className="mt-3 text-sm">
                <a
                  href={project.review_link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="break-words font-semibold text-ink underline underline-offset-2"
                >
                  Open the review
                </a>
              </p>
            )}
            <details className="mt-4 rounded-xl border border-border bg-white">
              <summary className="min-h-12 cursor-pointer px-3 py-3 text-sm font-semibold text-ink">
                Draft wording to send (edit it first)
              </summary>
              <div className="border-t border-border p-3">
                <label htmlFor="review-draft" className="sr-only">
                  Draft review request
                </label>
                <textarea
                  id="review-draft"
                  readOnly
                  rows={9}
                  defaultValue={reviewMessage(project.name)}
                  className="w-full rounded-xl border border-border bg-surface p-3 text-sm text-ink"
                />
                <p className="mt-2 text-xs text-muted">
                  Select the text and copy it. Fill in the square brackets
                  before sending. Nothing is sent from here.
                </p>
              </div>
            </details>
          </Card>

          {care.data && (
            <Card title="Care" id="care">
              <p className="mb-3 text-sm text-ink">
                {project.care_ends_on
                  ? `Free support ${project.care_ends_on < now ? "ended" : "runs until"} ${plainDay(project.care_ends_on)}.`
                  : project.care_period
                    ? "Free support starts when you tick Handover."
                    : "No free support period set (see Details)."}
              </p>
              <CarePlanList
                plans={care.data.plans}
                today={care.data.today}
                currencies={currencies}
                empty="No paid care plan yet."
              />
              <AddCarePlan
                to={{ projectId: project.id }}
                currencies={currencies}
                currency={currency}
                startsOn={dayAfter(project.care_ends_on) ?? now}
              />
            </Card>
          )}

          {portal.data && (
            <Card title="Client portal" id="portal">
              <PortalSharing items={portal.data} previewHref={`/admin/clients/${portal.data.client_id}/preview`} />
            </Card>
          )}
        </div>

        <div className="grid min-w-0 gap-5">
          <Card title="Tasks and deadlines">
            {tasks.length > 0 && (
              <ul className="mb-4 divide-y divide-border">
                {tasks.map((t) => {
                  const due = dateValue(t.due_at);
                  const late = !t.done_at && due !== "" && due < now;
                  return (
                    <li
                      key={t.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0"
                    >
                      <div className="min-w-0">
                        <p
                          className={cx(
                            "break-words text-sm font-semibold text-ink",
                            t.done_at && "line-through opacity-60",
                          )}
                        >
                          {t.title}
                        </p>
                        <p
                          className={cx(
                            "text-xs",
                            late ? "font-semibold text-red-700" : "text-muted",
                          )}
                        >
                          {t.done_at
                            ? `Done ${day(t.done_at)}`
                            : t.due_at
                              ? `${late ? "Overdue" : "Due"} ${day(t.due_at)}`
                              : "No deadline"}
                        </p>
                      </div>
                      <span className="flex flex-wrap gap-2">
                        <ActionButton
                          action={setTaskDone.bind(
                            null,
                            project.id,
                            t.id,
                            !t.done_at,
                          )}
                          label={t.done_at ? "Reopen" : "Done"}
                          ariaLabel={`${t.done_at ? "Reopen" : "Finish"} task ${t.title}`}
                        />
                        <ActionButton
                          action={removeTask.bind(null, project.id, t.id)}
                          label="Remove"
                          ariaLabel={`Remove task ${t.title}`}
                          confirm="Remove this task?"
                        />
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
            <ActionForm
              action={addTask.bind(null, project.id)}
              submitLabel="Add task"
              tone="dark"
              resetOnSuccess
              className="grid gap-3 sm:grid-cols-2"
            >
              <Field name="title" label="New task" required maxLength={300} />
              <Field name="due_on" label="Deadline (optional)" type="date" />
            </ActionForm>
          </Card>

          <Card title="Details">
            <ActionForm
              key={JSON.stringify(project)}
              action={updateProject.bind(null, project.id)}
              submitLabel="Save details"
              tone="dark"
              className="grid gap-3 sm:grid-cols-2"
            >
              <Field
                name="name"
                label="Project name"
                required
                maxLength={200}
                defaultValue={project.name}
              />
              <Field
                name="status"
                label="Status"
                defaultValue={project.status}
                options={Object.entries(statusName).map(([value, label]) => ({
                  value,
                  label,
                }))}
              />
              <Field
                name="service"
                label="Service"
                defaultValue={project.service}
                maxLength={80}
              />
              <Field
                name="starts_on"
                label="Start date"
                type="date"
                defaultValue={project.starts_on}
              />
              <Field
                name="handover_on"
                label="Handover date"
                type="date"
                defaultValue={project.handover_on}
              />
              <Field
                name="care_period"
                label="Care period"
                defaultValue={project.care_period}
                help="Counted from the handover date."
                options={[
                  { value: "", label: "Not set" },
                  { value: "1_week", label: "1 week" },
                  { value: "2_weeks", label: "2 weeks" },
                  { value: "1_month", label: "1 month" },
                ]}
              />
            </ActionForm>
            <p className="mt-3 text-xs text-muted">
              Price and deadline come from the phases: the project price is
              their total (
              {project.price_amount !== null
                ? money(project.price_amount, project.currency)
                : "not set"}
              ), the deadline is the latest order deadline (
              {project.due_on ? plainDay(project.due_on) : "not set"}).
            </p>
            <div className="mt-5 flex flex-wrap gap-3 border-t border-border pt-4">
              <ActionButton
                action={archiveProject.bind(
                  null,
                  project.id,
                  !project.archived_at,
                )}
                label={
                  project.archived_at ? "Restore project" : "Archive project"
                }
                confirm={
                  project.archived_at
                    ? undefined
                    : "Hide this project? You can restore it."
                }
              />
              <RemoveButton kind="project" id={project.id} name={project.name} label="Delete project" className={adminBtn.danger} href="/admin/projects" />
            </div>
          </Card>

          <Card title="Your costs">
            {costs.length > 0 && (
              <ul className="mb-4 divide-y divide-border">
                {costs.map((k) => (
                  <li
                    key={k.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0"
                  >
                    <span className="min-w-0">
                      <span className="block break-words text-sm font-semibold text-ink">
                        {k.description}
                      </span>
                      <span className="block text-sm text-muted">
                        {[money(k.amount, k.currency), plainDay(k.spent_on)]
                          .filter(Boolean)
                          .join(", ")}
                      </span>
                    </span>
                    <ActionButton
                      action={removeCost.bind(null, project.id, k.id)}
                      label="Remove"
                      ariaLabel={`Remove cost ${k.description}`}
                      confirm="Remove this cost?"
                    />
                  </li>
                ))}
              </ul>
            )}
            <ActionForm
              action={addCost.bind(null, project.id)}
              submitLabel="Add cost"
              tone="dark"
              resetOnSuccess
              className="grid gap-3 sm:grid-cols-2"
            >
              <Field
                name="description"
                label="What it was"
                required
                maxLength={300}
                wide
              />
              <Field
                name="amount"
                label="Amount"
                required
                inputMode="decimal"
                maxLength={13}
              />
              <Field
                name="currency"
                label="Currency"
                required
                defaultValue={currency}
                options={currencyOptions(currencies)}
              />
              <Field name="spent_on" label="Date (optional)" type="date" />
            </ActionForm>
          </Card>

          {mergeable.length > 0 && (
            <Card title="Merge another project into this one">
              <p className="mb-3 text-sm text-muted">
                For one job that was split into two projects. The other
                project’s phases become the next phases here, with all their
                money and history. You see a preview first; nothing changes
                until you confirm.
              </p>
              <form
                method="get"
                action={`/admin/projects/${project.id}/merge`}
                className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end"
              >
                <div className="min-w-0">
                  <label
                    htmlFor="merge-from"
                    className="block text-sm font-semibold text-ink"
                  >
                    Project to merge in
                  </label>
                  <select
                    id="merge-from"
                    name="from"
                    required
                    className={control}
                  >
                    {mergeable.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <button type="submit" className={adminBtn.outline}>
                  Preview the merge
                </button>
              </form>
            </Card>
          )}

          <Card title="Files">
            {files.length > 0 && (
              <div className="mb-4">
                <SelectList
                  kind="file"
                  className="divide-y divide-border"
                  rowClassName="items-center"
                  items={files.map((f) => ({
                    id: f.id,
                    name: f.label,
                    content: (
                      <a href={f.url} target="_blank" rel="noopener noreferrer" className="block break-words py-2.5 text-sm font-semibold text-ink underline underline-offset-2">
                        {f.label}
                      </a>
                    ),
                  }))}
                />
              </div>
            )}
            <ActionForm
              action={addProjectFile.bind(null, project.id)}
              submitLabel="Add link"
              tone="dark"
              resetOnSuccess
              className="grid gap-3 sm:grid-cols-2"
            >
              <Field name="label" label="Name" maxLength={200} required />
              <Field
                name="url"
                label="Google Drive link"
                type="url"
                maxLength={1000}
                required
                help="Links only. Never save passwords here."
              />
              <Checkbox name="shared" label="For client (they can see this link in their portal)" defaultChecked />
            </ActionForm>
          </Card>

          <Card title="Meetings">
            <MeetingList
              meetings={meetings}
              empty="No meetings linked to this project."
            />
            <AddMeeting to={{ projectId: project.id }} />
          </Card>
          <Notes
            clientId={client.id}
            leadId={null}
            notes={notes}
            action={addProjectNote.bind(null, project.id)}
          />
          <Timeline
            clientId={client.id}
            leadId={null}
            activities={activities}
            readOnly
          />
        </div>
      </div>
    </AdminPage>
  );
}
