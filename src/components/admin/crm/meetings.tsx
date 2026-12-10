import { addMeeting } from "@/app/admin/(dashboard)/crm-actions";
import { ActionForm, Field } from "@/components/admin/crm/ActionForm";

/**
 * Step 11F: record a call or chat agreed outside the booking page (WhatsApp, phone, a meeting link sent by hand).
 * A future one shows on Today the day before; a past one is recorded as done. Times are Lagos time.
 */
export function AddMeeting({ to }: { to: { leadId?: string; clientId?: string; projectId?: string } }) {
  return (
    <details className="mt-4 rounded-xl border border-dashed border-border">
      <summary className="min-h-11 cursor-pointer px-3 py-3 text-sm font-semibold text-ink">+ Add a meeting by hand</summary>
      <div className="border-t border-border p-3">
        <ActionForm action={addMeeting.bind(null, to)} submitLabel="Save meeting" tone="dark" resetOnSuccess className="grid gap-3 sm:grid-cols-2">
          <Field
            name="kind"
            label="Kind"
            required
            defaultValue="discovery"
            options={[
              { value: "discovery", label: "Discovery" },
              { value: "review", label: "Review" },
              { value: "handover", label: "Handover" },
              { value: "other", label: "Other" },
            ]}
          />
          <Field
            name="mode"
            label="Call or chat"
            required
            defaultValue="call"
            options={[
              { value: "call", label: "Call" },
              { value: "chat", label: "Chat" },
            ]}
          />
          <Field name="on" label="Date" type="date" required />
          <Field name="at" label="Time (Lagos)" type="time" required />
          <Field
            name="minutes"
            label="Length"
            required
            defaultValue="30"
            options={["15", "30", "45", "60", "90", "120"].map((m) => ({ value: m, label: `${m} minutes` }))}
          />
          <Field name="meet_link" label="Meeting link (optional)" type="url" maxLength={500} />
          <Field name="note" label="Note (optional)" rows={2} maxLength={4000} wide />
        </ActionForm>
        <p className="mt-2 text-xs text-muted">A meeting in the past is saved as done. A future one appears on Today the day before.</p>
      </div>
    </details>
  );
}
