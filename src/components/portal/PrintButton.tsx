"use client";

/** Opens the browser's print box; from there the client can print the invoice or choose "Save as PDF". */
export function PrintButton({ label = "Print or save as PDF" }: { label?: string }) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex min-h-11 items-center rounded-full border border-border bg-white px-5 text-sm font-semibold text-ink transition-colors hover:bg-surface print:hidden"
    >
      {label}
    </button>
  );
}
