"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition, type ReactNode } from "react";
import { clearMoneyCare, clientHolds, deleteTestData, removeItems, setRealClientsIn } from "@/app/admin/(dashboard)/remove-actions";
import { IconTrash } from "@/components/admin/icons";
import { adminBtn } from "@/components/admin/styles";
import { clientHasRecords, type ClientHolds, type MoneyCareSummary, type RemoveAction, type RemoveKind, type RemoveResult, type TestItem } from "@/lib/crm/remove";
import { cx } from "@/lib/utils";

const words: Record<RemoveAction, string> = { delete: "Delete", archive: "Archive", unarchive: "Unarchive", void: "Void", restore: "Restore" };
const explain: Record<RemoveAction, string> = {
  delete: "This cannot be undone.",
  archive: "It is hidden from the lists but still counted in your totals. You can restore it from Money, Archived.",
  unarchive: "It goes back to the normal lists.",
  void: "For something entered by mistake. It stops counting in your totals. You can restore it from Money, Archived.",
  restore: "It counts in your totals again.",
};
const kindWord: Record<RemoveKind, string> = { payment: "payment", document: "document", order: "order", project: "project", client: "client", lead: "lead", meeting: "meeting", subscriber: "email list entry", file: "file link", note: "note", update: "timeline entry", voided: "voided record", care_plan: "care plan" };
const extra: Partial<Record<RemoveKind, string>> = {
  lead: "Its notes, history and calls go too, and so does the client profile if nothing else is on it.",
  project: "Its checklist, tasks, notes, saved links, drafts and unpaid payments go too.",
  order: "Its drafts, unpaid payments, tasks and checklist go too.",
  subscriber: "It is removed from this list only. Remove it in Brevo too if you no longer want to email them.",
  file: "The file itself stays in Drive.",
  meeting: "It is not removed from your Google Calendar.",
  payment: "The client, the project and the portal stay as they are.",
  document: "The client, the project and the portal stay as they are. Its payments go too.",
  care_plan: "The client, the project and the portal stay as they are. Its payments go too.",
};
/** Money and care records get the plain question "Delete this record?". */
const plainQuestion = (kind: RemoveKind, action: RemoveAction) => action === "delete" && (kind === "payment" || kind === "document" || kind === "care_plan");
const plural = (n: number, word: string) => `${n} ${n === 1 ? word : `${word.replace(/y$/, "ie")}s`}`;
const box = "h-5 w-5 flex-none accent-[#A85700]";

/** The pop-up. `children` is the question; `buttons` are the choices besides Cancel. */
function useDialog() {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [report, setReport] = useState<RemoveResult | null>(null);

  const open = () => {
    setReport(null);
    ref.current?.showModal();
  };
  const close = () => ref.current?.close();

  function run(work: () => Promise<RemoveResult>, after?: () => void, href?: string) {
    startTransition(async () => {
      try {
        const outcome = await work();
        setReport(outcome);
        if (!outcome.ok) return;
        after?.();
        if (outcome.kept.length === 0) {
          close();
          if (href) router.push(href);
          else router.refresh();
        } else router.refresh();
      } catch {
        setReport({ ok: false, error: "The connection was interrupted. Refresh the page to see what changed." });
      }
    });
  }

  const render = (children: ReactNode, buttons: ReactNode, title = "Are you sure?") => (
    <dialog ref={ref} aria-labelledby={titleId} className="m-auto max-h-[85dvh] w-[min(30rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-border bg-white p-5 text-left text-ink backdrop:bg-black/50">
      <h2 id={titleId} className="text-lg font-bold">
        {report?.ok && report.kept.length > 0 ? "Done, with some kept" : title}
      </h2>
      {report?.ok && report.kept.length > 0 ? (
        <>
          <p className="mt-2 text-sm">{report.done} done. Kept:</p>
          <ul className="mt-2 space-y-1.5 text-sm">
            {report.kept.map((k, i) => (
              <li key={i} className="break-words">
                <span className="font-semibold">{k.name}:</span> {k.why}
              </li>
            ))}
          </ul>
          <button type="button" onClick={close} className={cx(adminBtn.dark, "mt-4")}>
            Close
          </button>
        </>
      ) : (
        <>
          <div className="mt-2 space-y-2 text-sm font-normal">{children}</div>
          {report && !report.ok && (
            <p role="alert" className="mt-3 text-sm font-medium text-red-700">
              {report.error}
            </p>
          )}
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <button type="button" onClick={close} className={adminBtn.outline} autoFocus>
              Cancel
            </button>
            {buttons}
          </div>
        </>
      )}
    </dialog>
  );

  return { open, run, render, pending };
}

/** One trash icon (or a labelled button) that asks first. */
export function RemoveButton({ action = "delete", kind, id, name, label, href, className }: { action?: RemoveAction; kind: RemoveKind; id: string; name: string; label?: string; href?: string; className?: string }) {
  const dialog = useDialog();
  const icon = action === "delete" && !label;
  return (
    <>
      <button
        type="button"
        onClick={dialog.open}
        aria-label={`${words[action]} ${name}`}
        title={icon ? "Delete" : undefined}
        className={className ?? (icon ? "grid h-10 w-10 flex-none place-items-center rounded-lg border border-transparent text-red-700 hover:border-red-200 hover:bg-red-50" : adminBtn.outline)}
      >
        {icon ? <IconTrash /> : (label ?? words[action])}
      </button>
      {dialog.render(
        <>
          <p className="break-words">
            {plainQuestion(kind, action) ? (
              <>
                Delete this record? <strong className="block">{name}</strong>
              </>
            ) : (
              <>
                {words[action]} <strong>{name}</strong>?
              </>
            )}
          </p>
          <p className="text-muted">
            {action === "delete" ? extra[kind] : null} {explain[action]}
          </p>
        </>,
        <button type="button" disabled={dialog.pending} onClick={() => dialog.run(() => removeItems(action, kind, [id]), undefined, href)} className={action === "delete" || action === "void" ? adminBtn.danger : adminBtn.dark}>
          {dialog.pending ? "Working…" : words[action]}
        </button>,
      )}
    </>
  );
}

/** Deleting clients: archive (keeps everything) or delete with unpaid items. Paid records are never removed here. */
function ClientDialog({ dialog, ids, holds, href, after }: { dialog: ReturnType<typeof useDialog>; ids: string[]; holds: ClientHolds[] | null | undefined; href?: string; after?: () => void }) {
  const removable = holds?.filter((h) => !clientHasRecords(h)) ?? [];
  return dialog.render(
    holds === undefined ? (
      <p>Checking their records…</p>
    ) : holds === null ? (
      <p role="alert">Their records could not be checked, so nothing can be deleted. Close this and try again.</p>
    ) : (
      <>
        <p>What should happen to their orders and invoices?</p>
        <ul className="space-y-2">
          {holds.map((h) => (
            <li key={h.id} className="break-words rounded-xl bg-surface p-3">
              <p className="font-semibold">{h.name}</p>
              <p className="text-muted">
                {[plural(h.leads, "lead"), plural(h.projects, "project"), plural(h.documents, "open document"), plural(h.unpaid, "unpaid payment")].join(", ")}
              </p>
              {clientHasRecords(h) && (
                <p className="font-medium">
                  Has {[h.paid ? plural(h.paid, "paid payment") : null, h.signed ? plural(h.signed, "agreed or paid document") : null, h.voided ? plural(h.voided, "voided record") : null, h.referrals ? "referral records" : null].filter(Boolean).join(", ")}. It can only be archived.
                </p>
              )}
            </li>
          ))}
        </ul>
        <p className="text-muted">
          <strong>Archive</strong> hides the client and keeps everything. <strong>Delete</strong> removes the client with their leads, projects, drafts and unpaid items, for good.
        </p>
      </>
    ),
    holds ? (
      <>
        <button type="button" disabled={dialog.pending} onClick={() => dialog.run(() => removeItems("archive", "client", ids), after)} className={adminBtn.dark}>
          Archive {ids.length > 1 ? "all" : ""}
        </button>
        {removable.length > 0 && (
          <button type="button" disabled={dialog.pending} onClick={() => dialog.run(() => removeItems("delete", "client", removable.map((h) => h.id)), after, href)} className={adminBtn.danger}>
            {removable.length === holds.length ? "Delete with unpaid items" : `Delete the ${removable.length} without paid records`}
          </button>
        )}
      </>
    ) : null,
  );
}

export function RemoveClientButton({ id, label = "Delete client", href }: { id: string; label?: string; href?: string }) {
  const dialog = useDialog();
  const [holds, setHolds] = useState<ClientHolds[] | null | undefined>(undefined);
  return (
    <>
      <button
        type="button"
        className={adminBtn.danger}
        onClick={() => {
          setHolds(undefined);
          dialog.open();
          clientHolds([id]).then(setHolds, () => setHolds(null));
        }}
      >
        {label}
      </button>
      <ClientDialog dialog={dialog} ids={[id]} holds={holds} href={href} />
    </>
  );
}

export type SelectItem = { id: string; name: string; content: ReactNode; actions?: RemoveAction[] };

/**
 * A list with a tick box and a trash icon on every row, and buttons for everything ticked. Archive and Void appear as
 * words on the rows that allow them.
 */
export function SelectList({ kind, items, className, rowClassName }: { kind: RemoveKind; items: SelectItem[]; className?: string; rowClassName?: string }) {
  const [picked, setPicked] = useState<string[]>([]);
  const [asked, setAsked] = useState<RemoveAction>("delete");
  const [holds, setHolds] = useState<ClientHolds[] | null | undefined>(undefined);
  const dialog = useDialog();
  const clientDialog = useDialog();

  const actionsOf = (i: SelectItem) => i.actions ?? ["delete"];
  const pickable = items.filter((i) => actionsOf(i).length > 0);
  const chosen = pickable.filter((i) => picked.includes(i.id));
  const offered = (["delete", "archive", "void", "unarchive", "restore"] as const).filter((a) => chosen.some((i) => actionsOf(i).includes(a)));
  const targets = chosen.filter((i) => actionsOf(i).includes(asked)).map((i) => i.id);

  function ask(action: RemoveAction) {
    setAsked(action);
    if (kind === "client" && action === "delete") {
      setHolds(undefined);
      clientDialog.open();
      clientHolds(chosen.map((i) => i.id)).then(setHolds, () => setHolds(null));
    } else dialog.open();
  }

  return (
    <div className="min-w-0">
      {pickable.length > 1 && (
        <div className="mb-2 flex min-h-11 flex-wrap items-center gap-3">
          <label className="flex min-h-10 items-center gap-2.5 px-1 text-sm font-medium text-ink">
            <input type="checkbox" className={box} checked={chosen.length === pickable.length} onChange={(e) => setPicked(e.target.checked ? pickable.map((i) => i.id) : [])} />
            {chosen.length ? `${chosen.length} selected` : "Select all"}
          </label>
          {offered.map((a) => (
            <button key={a} type="button" onClick={() => ask(a)} className={a === "delete" || a === "void" ? adminBtn.danger : adminBtn.outline}>
              {words[a]} selected
            </button>
          ))}
        </div>
      )}
      <ul className={className}>
        {items.map((i) => (
          <li key={i.id} className={cx("flex min-w-0 items-start gap-1", rowClassName)}>
            {pickable.length > 1 && (
              <label className="grid h-10 w-9 flex-none place-items-center">
                <input
                  type="checkbox"
                  className={box}
                  disabled={actionsOf(i).length === 0}
                  checked={picked.includes(i.id)}
                  onChange={(e) => setPicked(e.target.checked ? [...picked, i.id] : picked.filter((p) => p !== i.id))}
                />
                <span className="sr-only">Select {i.name}</span>
              </label>
            )}
            <div className="min-w-0 flex-1">{i.content}</div>
            {actionsOf(i).length > 0 && (
              <span className="flex flex-none flex-col items-end gap-1 sm:flex-row sm:items-center">
                {actionsOf(i).map((a) =>
                  kind === "client" && a === "delete" ? (
                    <button
                      key={a}
                      type="button"
                      aria-label={`Delete ${i.name}`}
                      title="Delete"
                      className="grid h-10 w-10 place-items-center rounded-lg border border-transparent text-red-700 hover:border-red-200 hover:bg-red-50"
                      onClick={() => {
                        setPicked([i.id]);
                        setHolds(undefined);
                        clientDialog.open();
                        clientHolds([i.id]).then(setHolds, () => setHolds(null));
                      }}
                    >
                      <IconTrash />
                    </button>
                  ) : (
                    <RemoveButton
                      key={a}
                      action={a}
                      kind={kind}
                      id={i.id}
                      name={i.name}
                      className={a === "delete" ? undefined : "min-h-10 rounded-lg px-2 text-xs font-semibold text-muted underline-offset-2 hover:text-ink hover:underline"}
                    />
                  ),
                )}
              </span>
            )}
          </li>
        ))}
      </ul>
      {dialog.render(
        <>
          <p>
            {words[asked]} {plural(targets.length, kindWord[kind])}?
          </p>
          <ul className="max-h-40 overflow-y-auto rounded-xl bg-surface p-3">
            {chosen.filter((i) => targets.includes(i.id)).map((i) => (
              <li key={i.id} className="break-words">
                {i.name}
              </li>
            ))}
          </ul>
          <p className="text-muted">
            {asked === "delete" ? extra[kind] : null} {explain[asked]}
          </p>
        </>,
        <button type="button" disabled={dialog.pending} onClick={() => dialog.run(() => removeItems(asked, kind, targets), () => setPicked([]))} className={asked === "delete" || asked === "void" ? adminBtn.danger : adminBtn.dark}>
          {dialog.pending ? "Working…" : words[asked]}
        </button>,
      )}
      {kind === "client" && <ClientDialog dialog={clientDialog} ids={chosen.map((i) => i.id)} holds={holds} after={() => setPicked([])} />}
    </div>
  );
}

const testWord: Record<TestItem["kind"], string> = { client: "Client", lead: "Lead", project: "Project", document: "Document", file: "File link", subscriber: "Email list entry" };

/** Shows everything that counts as TEST data, then removes exactly that list. */
export function TestDataDelete({ items }: { items: TestItem[] }) {
  const dialog = useDialog();
  return (
    <>
      <ul className="divide-y divide-border">
        {items.map((i) => (
          <li key={`${i.kind}-${i.id}`} className="py-2.5 first:pt-0">
            <p className="break-words text-sm font-semibold text-ink">
              {testWord[i.kind]}: {i.name}
            </p>
            {i.detail && <p className="break-words text-sm text-muted">{i.detail}</p>}
          </li>
        ))}
      </ul>
      <button type="button" onClick={dialog.open} className={cx(adminBtn.danger, "mt-4")}>
        Delete all TEST data ({items.length})
      </button>
      {dialog.render(
        <>
          <p>Delete the {plural(items.length, "item")} listed on this page, including any paid amounts shown beside them?</p>
          <p className="text-muted">This cannot be undone.</p>
        </>,
        <button type="button" disabled={dialog.pending} onClick={() => dialog.run(() => deleteTestData(items.map((i) => i.id)))} className={adminBtn.danger}>
          {dialog.pending ? "Deleting…" : "Delete all TEST data"}
        </button>,
      )}
    </>
  );
}

/** Settings, Test data: the "Real clients are in the CRM" switch and the one-go clear of money and care plan records. */
export function MoneyCareControls({ summary }: { summary: MoneyCareSummary }) {
  const clear = useDialog();
  const sw = useDialog();
  const total = summary.documents + summary.payments + summary.care_plans + summary.voided;
  const on = summary.real_clients_in;
  return (
    <>
      <p className="text-sm text-ink">
        Real clients are in the CRM: <strong>{on ? "Yes" : "No"}</strong>
      </p>
      <p className="mt-1 text-sm text-muted">
        {on
          ? "Paid and sent records are protected. They can only be archived or voided, and nothing is deleted in bulk."
          : "While this is No, every money record and care plan can be deleted for good, one at a time or all together. Switch it to Yes before the first real client is added."}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {!on && (
          <button type="button" onClick={clear.open} disabled={total === 0} className={adminBtn.danger}>
            {total === 0 ? "No money or care plan records" : "Delete all money and care plan records"}
          </button>
        )}
        <button type="button" onClick={sw.open} className={adminBtn.outline}>
          {on ? "Switch to No (test data only)" : "Real clients are now in the CRM"}
        </button>
      </div>
      {clear.render(
        <>
          <p>
            Delete <strong>{plural(summary.documents, "offer, contract or invoice")}</strong>, <strong>{plural(summary.payments, "payment")}</strong> ({summary.paid_payments} recorded as paid), <strong>{plural(summary.care_plans, "care plan")}</strong>
            {summary.voided ? ` and ${plural(summary.voided, "voided record")}` : ""}, across {plural(summary.clients, "client")}?
          </p>
          <p className="text-muted">The clients, leads, projects and portal logins stay. Order cards go back to their starting state. This cannot be undone.</p>
        </>,
        <button type="button" disabled={clear.pending} onClick={() => clear.run(() => clearMoneyCare())} className={adminBtn.danger}>
          {clear.pending ? "Deleting…" : "Delete all money and care plan records"}
        </button>,
        "Delete this record? This cannot be undone.",
      )}
      {sw.render(
        on ? (
          <p>Switch back to No? Paid and sent money records and care plans can then be deleted for good again.</p>
        ) : (
          <>
            <p>Confirm that real clients are now in the CRM?</p>
            <p className="text-muted">From then on paid and sent records can only be archived or voided, and the bulk delete is switched off.</p>
          </>
        ),
        <button type="button" disabled={sw.pending} onClick={() => sw.run(() => setRealClientsIn(!on))} className={adminBtn.dark}>
          {sw.pending ? "Saving…" : on ? "Switch to No" : "Yes, real clients are in"}
        </button>,
      )}
    </>
  );
}
