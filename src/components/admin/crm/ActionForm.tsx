"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useId, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import type { CrmResult } from "@/app/admin/(dashboard)/crm-actions";
import { adminBtn } from "@/components/admin/styles";
import { cx } from "@/lib/utils";

const FormState = createContext<{ errors: Record<string, string>; prefix: string }>({ errors: {}, prefix: "f" });

/**
 * A form that calls one CRM action. Typed values stay in place when saving fails, a second click is ignored while
 * saving, and success is only shown after the database confirms the change.
 */
export function ActionForm({
  action,
  submitLabel,
  children,
  className,
  resetOnSuccess,
  tone = "primary",
}: {
  action: (form: FormData) => Promise<CrmResult>;
  submitLabel: string;
  children: ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
  tone?: "primary" | "dark" | "outline";
}) {
  const router = useRouter();
  const prefix = useId();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<CrmResult | null>(null);
  const busy = useRef(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    busy.current = true;
    const form = event.currentTarget;
    const data = new FormData(form);
    setResult(null);
    startTransition(async () => {
      try {
        const outcome = await action(data);
        setResult(outcome);
        if (!outcome.ok) return;
        if (outcome.href) router.push(outcome.href);
        else {
          if (resetOnSuccess) form.reset();
          router.refresh();
        }
      } catch {
        setResult({ ok: false, error: "The connection was interrupted. Refresh the page to see whether it was saved." });
      } finally {
        busy.current = false;
      }
    });
  }

  const errors = result && !result.ok ? (result.fieldErrors ?? {}) : {};
  return (
    <FormState.Provider value={{ errors, prefix }}>
      <form onSubmit={submit} noValidate className={className}>
        {children}
        <div className="col-span-full flex flex-wrap items-center gap-3">
          <button type="submit" disabled={pending} className={adminBtn[tone]}>
            {pending ? "Saving…" : submitLabel}
          </button>
          <p role="status" className="text-sm font-medium text-green-800">
            {!pending && result?.ok && !result.href ? "Saved." : ""}
          </p>
        </div>
        {result && !result.ok && (
          <p role="alert" className="col-span-full text-sm font-medium text-red-700">
            {result.error}
          </p>
        )}
      </form>
    </FormState.Provider>
  );
}

export const control = "mt-1.5 w-full rounded-xl border border-border bg-white px-3.5 py-2.5 text-base text-ink focus:border-orange focus:outline-none focus:ring-2 focus:ring-orange/30 aria-[invalid=true]:border-red-600";

type FieldProps = {
  name: string;
  label: ReactNode;
  defaultValue?: string | number | null;
  type?: "text" | "email" | "url" | "date" | "tel" | "time";
  required?: boolean;
  rows?: number;
  options?: { value: string; label: string }[];
  help?: string;
  maxLength?: number;
  inputMode?: "decimal";
  wide?: boolean;
};

/** A labelled input, text area or list. The server's message for this field appears beside it. */
export function Field({ name, label, defaultValue, type = "text", required, rows, options, help, maxLength, inputMode, wide }: FieldProps) {
  const { errors, prefix } = useContext(FormState);
  const id = `${prefix}-${name}`;
  const error = errors[name];
  const shared = {
    id,
    name,
    defaultValue: defaultValue ?? "",
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error || help ? `${id}-note` : undefined,
    "aria-required": required || undefined,
    className: control,
  };
  return (
    <div className={cx("min-w-0", wide && "col-span-full")}>
      <label htmlFor={id} className="block text-sm font-semibold text-ink">
        {label}
        {required ? <span aria-hidden="true"> *</span> : null}
      </label>
      {options ? (
        <select {...shared}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      ) : rows ? (
        <textarea {...shared} rows={rows} maxLength={maxLength} />
      ) : (
        <input {...shared} type={type} maxLength={maxLength} inputMode={inputMode} />
      )}
      {(error || help) && (
        <p id={`${id}-note`} className={cx("mt-1 text-xs", error ? "font-medium text-red-700" : "text-muted")}>
          {error ? `⚠ ${error}` : help}
        </p>
      )}
    </div>
  );
}

export function Checkbox({ name, label, defaultChecked }: { name: string; label: string; defaultChecked?: boolean }) {
  return (
    <label className="col-span-full flex min-h-10 items-center gap-2.5 text-sm font-medium text-ink">
      <input type="checkbox" name={name} value="true" defaultChecked={defaultChecked} className="h-5 w-5 accent-[#A85700]" />
      {label}
    </label>
  );
}

/** One button that runs an action straight away. With `confirm`, it asks a second time first. */
export function ActionButton({ action, label, confirm, className, ariaLabel, disabled }: { action: () => Promise<CrmResult>; label: ReactNode; confirm?: string; className?: string; ariaLabel?: string; disabled?: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState("");

  function run() {
    setError("");
    startTransition(async () => {
      try {
        const outcome = await action();
        if (outcome.ok) {
          setAsking(false);
          if (outcome.href) router.push(outcome.href);
          else router.refresh();
        } else setError(outcome.error);
      } catch {
        setError("The connection was interrupted. Please refresh the page.");
      }
    });
  }

  const style = className ?? adminBtn.outline;
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      {asking ? (
        <>
          <span className="text-sm font-medium text-ink">{confirm}</span>
          <button type="button" onClick={run} disabled={pending} className={adminBtn.dark}>
            Yes
          </button>
          <button type="button" onClick={() => { setAsking(false); setError(""); }} className={adminBtn.outline}>
            No
          </button>
        </>
      ) : (
        <button type="button" onClick={confirm ? () => setAsking(true) : run} disabled={pending || disabled} aria-label={ariaLabel} className={style}>
          {label}
        </button>
      )}
      {error && (
        <span role="alert" className="text-sm font-medium text-red-700">
          {error}
        </span>
      )}
    </span>
  );
}
