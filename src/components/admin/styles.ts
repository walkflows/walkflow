/** Shared button looks so every admin page matches. */
const base = "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors disabled:pointer-events-none disabled:opacity-60";
export const adminBtn = {
  primary: `${base} bg-orange text-navy-deep hover:bg-orange-hover`,
  dark: `${base} bg-navy-deep text-white hover:bg-navy-light`,
  outline: `${base} border border-border bg-white text-ink hover:border-ink/30 hover:bg-surface`,
  danger: `${base} border border-red-200 bg-white text-red-700 hover:bg-red-50`,
};
export const adminCard = "rounded-2xl border border-border bg-white";
