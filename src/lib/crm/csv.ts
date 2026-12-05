/** Builds a spreadsheet file. No imports on purpose, so scripts/test-crm.mjs can run this file directly. */
const cell = (value: unknown): string => {
  if (value === null || value === undefined) return "";
  let text = String(value);
  // A cell starting like this would be run as a formula by Excel or Sheets; the apostrophe keeps it as plain text.
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

export function toCsv(columns: readonly string[], rows: Record<string, unknown>[]): string {
  return [columns, ...rows.map((r) => columns.map((c) => r[c]))].map((line) => line.map(cell).join(",")).join("\r\n") + "\r\n";
}
