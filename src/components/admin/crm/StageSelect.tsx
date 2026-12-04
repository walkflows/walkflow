"use client";

import type { CrmResult } from "@/app/admin/(dashboard)/crm-actions";
import { ActionForm, Field } from "@/components/admin/crm/ActionForm";
import type { Stage } from "@/lib/crm/types";

/** The "move to" list on a pipeline card. A button confirms the move, so arrowing through the list changes nothing. */
export function StageSelect({ action, stages, current, name }: { action: (form: FormData) => Promise<CrmResult>; stages: Stage[]; current: string; name: string }) {
  return (
    <ActionForm key={current} action={action} submitLabel="Move" tone="outline" className="mt-2 grid gap-2">
      <Field name="stage_key" label={<>Move <span className="sr-only">{name} </span>to</>} defaultValue={current} options={stages.map((s) => ({ value: s.key, label: s.name }))} />
    </ActionForm>
  );
}
