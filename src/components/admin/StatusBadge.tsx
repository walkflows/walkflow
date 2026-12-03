import { cx } from "@/lib/utils";

export function StatusBadge({ status }: { status: "draft" | "published" }) {
  const live = status === "published";
  return (
    <span className={cx("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold", live ? "bg-green-100 text-green-900" : "bg-orange/15 text-orange-dark")}>
      <span aria-hidden="true" className={cx("h-1.5 w-1.5 rounded-full", live ? "bg-green-600" : "bg-orange")} />
      {live ? "Published" : "Draft"}
    </span>
  );
}
