import Image from "next/image";
import { cx } from "@/lib/utils";

/** The WALKFLOW mark, as used in the website header. Decorative: the name is always written beside it. */
export function BrandMark({ className }: { className?: string }) {
  return <Image src="/brand/logo-mark.png" alt="" width={40} height={40} priority className={cx("h-10 w-10 flex-none rounded-xl", className)} />;
}
