"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type DragEvent } from "react";
import { moveLead } from "@/app/admin/(dashboard)/crm-actions";
import { StageSelect } from "@/components/admin/crm/StageSelect";
import { adminBtn } from "@/components/admin/styles";
import { day, money } from "@/lib/crm/format";
import type { LeadRow, Source, Stage } from "@/lib/crm/types";
import { cx } from "@/lib/utils";

/** The pipeline: one column per stage. Cards move by dragging, by the "Move to next stage" button, or by the list under "Other stage". */
export function Board({ stages, sources, leads }: { stages: Stage[]; sources: Source[]; leads: LeadRow[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [moving, setMoving] = useState<{ id: string; stage: string } | null>(null);
  const [over, setOver] = useState("");
  const [error, setError] = useState("");

  function move(id: string, stage: string) {
    if (pending || leads.find((l) => l.id === id)?.stage_key === stage) return;
    setError("");
    setMoving({ id, stage });
    startTransition(async () => {
      const form = new FormData();
      form.set("stage_key", stage);
      try {
        const outcome = await moveLead(id, form);
        if (outcome.ok) router.refresh();
        else setError(outcome.error);
      } catch {
        setError("The connection was interrupted. Please refresh the page.");
      }
    });
  }

  function drop(event: DragEvent, stage: string) {
    event.preventDefault();
    setOver("");
    const id = event.dataTransfer.getData("text/plain");
    if (leads.some((l) => l.id === id)) move(id, stage);
  }

  // While a move is being saved the card already sits in its new column. If saving fails it goes back.
  const stageOf = (l: LeadRow) => (pending && moving?.id === l.id ? moving.stage : l.stage_key);
  const open = stages.filter((s) => s.outcome === "open");
  const won = stages.find((s) => s.outcome === "won");

  return (
    <>
      <p role="status" className="sr-only">
        {pending ? "Moving the lead" : ""}
      </p>
      {error && (
        <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
          {error}
        </p>
      )}
      {/* All stages in one row on wide screens; the row scrolls inside its own box when narrower; stacked on phones. */}
      <div className="relative flex flex-col gap-3 md:flex-row md:overflow-x-auto md:pb-3" role="list" aria-label="Pipeline stages">
        {stages.map((stage) => {
          const cards = leads.filter((l) => stageOf(l) === stage.key);
          return (
            <section
              key={stage.key}
              role="listitem"
              aria-label={stage.name}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(stage.key);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver("");
              }}
              onDrop={(e) => drop(e, stage.key)}
              className={cx(
                "min-w-0 rounded-2xl border p-2.5 md:min-h-96 md:min-w-40 md:flex-1 md:basis-0",
                over === stage.key ? "border-orange bg-orange/10" : "border-transparent bg-black/[0.035]",
              )}
            >
              <h2 className="flex items-center justify-between gap-2 px-1 text-sm font-bold text-ink">
                <span className="break-words">{stage.name}</span>
                <span className="rounded-full bg-white px-2 text-xs leading-5 text-muted ring-1 ring-border">{cards.length}</span>
              </h2>
              <ul className="mt-3 space-y-2.5">
                {cards.map((l) => {
                  const at = open.findIndex((s) => s.key === l.stage_key);
                  const next = at === -1 ? undefined : (open[at + 1] ?? won);
                  return (
                    <li
                      key={l.id}
                      draggable={!pending}
                      onDragStart={(e) => {
                        e.dataTransfer.setData("text/plain", l.id);
                        e.dataTransfer.effectAllowed = "move";
                      }}
                      onDragEnd={() => setOver("")}
                      className={cx("cursor-grab rounded-xl border border-border bg-white p-3 shadow-sm active:cursor-grabbing", pending && moving?.id === l.id && "opacity-60")}
                    >
                      <Link href={`/admin/leads/${l.id}`} draggable={false} className="break-words text-sm font-semibold text-ink underline-offset-2 hover:underline">
                        {l.client_name}
                      </Link>
                      <p className="mt-0.5 break-words text-xs text-muted">{[l.service, [sources.find((s) => s.key === l.source_key)?.name, l.campaign].filter(Boolean).join(": "), money(l.value_amount, l.currency)].filter(Boolean).join(" · ")}</p>
                      {(l.next_action || l.follow_up_at) && <p className="mt-1 break-words text-xs text-ink">Next: {[l.next_action, day(l.follow_up_at)].filter(Boolean).join(" · ")}</p>}
                      {next && (
                        <button type="button" onClick={() => move(l.id, next.key)} disabled={pending} aria-label={`Move ${l.client_name} to ${next.name}`} className={cx(adminBtn.outline, "mt-2 w-full text-xs")}>
                          Move to {next.name}
                        </button>
                      )}
                      {stage.outcome === "won" && (
                        <Link href={`/admin/projects/new?lead=${l.id}`} className={cx(adminBtn.outline, "mt-2 w-full text-xs")}>
                          Create project
                        </Link>
                      )}
                      <details className="mt-1.5">
                        <summary className="cursor-pointer py-1.5 text-xs font-semibold text-muted">Other stage</summary>
                        <StageSelect action={moveLead.bind(null, l.id)} stages={stages} current={l.stage_key} name={l.client_name} />
                      </details>
                    </li>
                  );
                })}
                {cards.length === 0 && <li className="rounded-xl border border-dashed border-border px-2 py-4 text-center text-xs text-muted">Drop a lead here</li>}
              </ul>
            </section>
          );
        })}
      </div>
    </>
  );
}
