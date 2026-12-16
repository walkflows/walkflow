"use client";

import { canCreatePortalUsers } from "@/lib/supabase/portal-user";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { postPortalUpdate, setPortalAccess, sharePortalItem } from "@/app/admin/(dashboard)/crm-actions";
import { ActionButton, ActionForm, Field } from "@/components/admin/crm/ActionForm";
import { adminBtn } from "@/components/admin/styles";
import { day } from "@/lib/crm/format";
import type { Contact, PortalAccessRow, PortalItems } from "@/lib/crm/types";
import { cx } from "@/lib/utils";

type Kind = Parameters<typeof sharePortalItem>[0];

/** One on/off switch. It changes only after the database confirms, and says so in words, not colour alone. */
function ShareSwitch({ kind, id, shared, label }: { kind: Kind; id: string; shared: boolean; label: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");

  function flip() {
    setError("");
    startTransition(async () => {
      try {
        const outcome = await sharePortalItem(kind, id, !shared);
        if (outcome.ok) router.refresh();
        else setError(outcome.error);
      } catch {
        setError("The connection was interrupted. Please refresh.");
      }
    });
  }

  return (
    <span className="inline-flex shrink-0 flex-col items-end gap-1">
      <button
        type="button"
        role="switch"
        aria-checked={shared}
        aria-label={`Share with client: ${label}`}
        disabled={pending}
        onClick={flip}
        className={cx(
          "inline-flex min-h-10 min-w-[6.5rem] items-center justify-center gap-2 rounded-full border px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-dark disabled:opacity-60",
          shared ? "border-emerald-300 bg-emerald-50 text-emerald-900" : "border-border bg-white text-muted",
        )}
      >
        <span aria-hidden="true" className={cx("h-2.5 w-2.5 rounded-full", shared ? "bg-emerald-600" : "bg-neutral-400")} />
        {shared ? "Shared" : "Private"}
      </button>
      {error && (
        <span role="alert" className="text-xs font-medium text-red-700">
          {error}
        </span>
      )}
    </span>
  );
}

function Group({ title, empty, children, count }: { title: string; empty: string; children: ReactNode; count: number }) {
  return (
    <div className="border-t border-border pt-3 first:border-t-0 first:pt-0">
      <h3 className="mb-1 text-sm font-bold text-ink">{title}</h3>
      {count === 0 ? <p className="text-sm text-muted">{empty}</p> : <ul className="divide-y divide-border">{children}</ul>}
    </div>
  );
}

function Row({ kind, id, shared, text, note }: { kind: Kind; id: string; shared: boolean; text: string; note?: string }) {
  return (
    <li className="flex items-center justify-between gap-3 py-2">
      <span className="min-w-0 break-words text-sm text-ink">
        {text}
        {note && <span className="text-muted"> · {note}</span>}
      </span>
      <ShareSwitch kind={kind} id={id} shared={shared} label={text} />
    </li>
  );
}

/** One "Share" button for an item that is still private. */
function ShareNow({ kind, id, label }: { kind: Kind; id: string; label: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  return (
    <span className="inline-flex shrink-0 flex-col items-end gap-1">
      <button
        type="button"
        disabled={pending}
        aria-label={`Share with client: ${label}`}
        onClick={() => {
          setError("");
          startTransition(async () => {
            try {
              const outcome = await sharePortalItem(kind, id, true);
              if (outcome.ok) router.refresh();
              else setError(outcome.error);
            } catch {
              setError("The connection was interrupted. Please refresh.");
            }
          });
        }}
        className={cx(adminBtn.dark, "min-h-10 px-4 text-sm disabled:opacity-60")}
      >
        {pending ? "Sharing…" : "Share"}
      </button>
      {error && (
        <span role="alert" className="text-xs font-medium text-red-700">
          {error}
        </span>
      )}
    </span>
  );
}

/**
 * Project page: what the client sees. Offers, invoices and the progress list are shared automatically; this card lists only
 * what is still private (with a Share button) and keeps the item-by-item switches under Advanced.
 */
export function PortalSharing({ items, previewHref }: { items: PortalItems; previewHref: string }) {
  const active = items.access.filter((a) => a.active);
  const cap = (s: string) => `${s[0].toUpperCase()}${s.slice(1)}`;
  const notShared: { kind: Kind; id: string; text: string; note?: string }[] = [
    ...(items.project.shared ? [] : [{ kind: "project" as Kind, id: items.project.id, text: `Whole project: ${items.project.name}`, note: "the client sees nothing until this is shared" }]),
    ...items.documents.filter((d) => !d.shared && d.status !== "draft").map((d) => ({ kind: "document" as Kind, id: d.id, text: `${cap(d.kind)} ${d.number}: ${d.title}`, note: d.status })),
    ...items.files.filter((f) => !f.shared).map((f) => ({ kind: "file" as Kind, id: f.id, text: `File: ${f.label}` })),
    ...items.meetings.filter((m) => !m.shared && m.status !== "cancelled").map((m) => ({ kind: "meeting" as Kind, id: m.id, text: `${cap(m.kind)}${m.starts_at ? ` on ${day(m.starts_at)}` : ""}`, note: m.status })),
  ];
  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted">
        {active.length > 0 ? `${active.map((a) => a.email).join(", ")} can sign in.` : "Nobody has portal access yet (give access on the client page)."} Clients see only what is marked Shared. Internal notes, costs and fees are never shown.
      </p>
      <div className="rounded-xl bg-surface px-3 py-3">
        <h3 className="text-sm font-bold text-ink">Not shared with client</h3>
        {notShared.length === 0 ? (
          <p className="mt-1 text-sm text-muted">Nothing is waiting. The client sees everything that is ready.</p>
        ) : (
          <ul className="mt-1 divide-y divide-border">
            {notShared.map((n) => (
              <li key={`${n.kind}-${n.id}`} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0 break-words text-sm text-ink">
                  {n.text}
                  {n.note && <span className="text-muted"> · {n.note}</span>}
                </span>
                <ShareNow kind={n.kind} id={n.id} label={n.text} />
              </li>
            ))}
          </ul>
        )}
      </div>
      <details className="rounded-xl border border-border p-3">
        <summary className="cursor-pointer text-sm font-semibold text-ink">Advanced: every sharing switch</summary>
      <div className="mt-3 grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface px-3 py-2">
        <span className="min-w-0 break-words text-sm font-semibold text-ink">Whole project: {items.project.name}</span>
        <ShareSwitch kind="project" id={items.project.id} shared={items.project.shared} label={`project ${items.project.name}`} />
      </div>
      {!items.project.shared && <p className="text-sm text-muted">While the project is Private the client sees none of it, whatever is switched on below.</p>}
      <Group title="Orders" count={items.phases.length} empty="No orders.">
        {items.phases.map((p) => (
          <Row key={p.id} kind="phase" id={p.id} shared={p.shared} text={/^Phase \d+$/.test(p.name) ? `Order ${p.number}` : `Order ${p.number}: ${p.name}`} note={p.status} />
        ))}
      </Group>
      <Group title="Proposals and invoices" count={items.documents.length} empty="No documents yet. Drafts are never shown to the client.">
        {items.documents.map((d) => (
          <Row key={d.id} kind="document" id={d.id} shared={d.shared} text={`${d.kind[0].toUpperCase()}${d.kind.slice(1)} ${d.number}: ${d.title}`} note={d.status} />
        ))}
      </Group>
      <Group title="Steps (shown as a progress list)" count={items.steps.length} empty="No steps.">
        {items.steps.map((s) => (
          <Row key={s.id} kind="step" id={s.id} shared={s.shared} text={s.title} note={s.done ? "done" : "to do"} />
        ))}
      </Group>
      <Group title="Files" count={items.files.length} empty="No file links yet (add them under Files).">
        {items.files.map((f) => (
          <Row key={f.id} kind="file" id={f.id} shared={f.shared} text={f.label} />
        ))}
      </Group>
      <Group title="Calls and chats" count={items.meetings.length} empty="No meetings.">
        {items.meetings.map((m) => (
          <Row key={m.id} kind="meeting" id={m.id} shared={m.shared} text={`${m.kind[0].toUpperCase()}${m.kind.slice(1)}${m.starts_at ? ` on ${day(m.starts_at)}` : ""}`} note={m.status} />
        ))}
      </Group>
      <Group title="Timeline entries (you can read the wording first)" count={items.updates.length} empty="Nothing on the timeline yet.">
        {items.updates.map((u) => (
          <Row key={u.id} kind="update" id={u.id} shared={u.shared} text={u.summary} note={day(u.occurred_at)} />
        ))}
      </Group>
      </div>
      </details>
      <div className="border-t border-border pt-3">
        <h3 className="mb-2 text-sm font-bold text-ink">Post an update to the client</h3>
        <ActionForm action={postPortalUpdate.bind(null, items.project.id)} submitLabel="Post update" tone="dark" resetOnSuccess className="grid gap-3">
          <Field name="text" label="Short update (the client sees this as written)" rows={3} maxLength={1000} required />
        </ActionForm>
      </div>
      <Link href={previewHref} className={cx(adminBtn.outline, "justify-self-start")}>
        Preview as client
      </Link>
    </div>
  );
}

/** Client page: who can sign in to this client's portal. */
export function PortalAccess({ clientId, contacts, access }: { clientId: string; contacts: Contact[]; access: PortalAccessRow[] }) {
  return (
    <div className="grid gap-3">
      <p className="text-sm text-muted">Only people listed here can use the portal, and only for this client.{" "}
        {canCreatePortalUsers() ? "Giving access also creates their sign-in account. Send them portal.walkflow.tech; they sign in with this email." : "A person can sign in only when you have also added the same email under Supabase, Authentication, Users."}</p>
      <ul className="divide-y divide-border">
        {contacts.map((c) => {
          const a = access.find((x) => x.contact_id === c.id);
          return (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0">
              <span className="min-w-0 break-words text-sm text-ink">
                <span className="font-semibold">{c.name}</span>
                <span className="text-muted">
                  {" "}
                  · {c.email ?? "no email"}
                  {a ? (a.active ? " · access on" : " · access off") : ""}
                  {a?.last_seen_at ? ` · last seen ${day(a.last_seen_at)}` : ""}
                  {a?.last_invoice_open_at ? ` · opened an invoice ${day(a.last_invoice_open_at)}` : ""}
                  {a && a.approvals > 0 ? ` · ${a.approvals} approval${a.approvals === 1 ? "" : "s"}` : ""}
                </span>
              </span>
              {!c.email ? (
                <span className="text-sm text-muted">Add an email first</span>
              ) : a?.active ? (
                <ActionButton action={setPortalAccess.bind(null, c.id, "off")} label="Switch off" ariaLabel={`Switch off portal access for ${c.name}`} confirm={`Stop ${c.name} signing in?`} />
              ) : (
                <ActionButton action={setPortalAccess.bind(null, c.id, "invite")} label={a ? "Switch on again" : "Give portal access"} ariaLabel={`Give portal access to ${c.name}`} className={adminBtn.dark} />
              )}
            </li>
          );
        })}
      </ul>
      {contacts.length === 0 && <p className="text-sm text-muted">Add a contact first.</p>}
      <Link href={`/admin/clients/${clientId}/preview`} className={cx(adminBtn.outline, "justify-self-start")}>
        Preview as client
      </Link>
    </div>
  );
}
