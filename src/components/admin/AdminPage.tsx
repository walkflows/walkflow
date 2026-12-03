import type { ReactNode } from "react";
import { Greeting } from "@/components/admin/Greeting";
import { adminDisplayName } from "@/content/admin-nav";
import { cx } from "@/lib/utils";

/** Standard page frame: header bar (greeting, title, actions) then the padded content. */
export function AdminPage({ title, description, actions, narrow, children }: { title: string; description?: ReactNode; actions?: ReactNode; narrow?: boolean; children: ReactNode }) {
  return (
    <>
      <header className="border-b border-border bg-white">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 px-5 py-5 sm:px-8 lg:px-10 lg:py-6">
          <div className="min-w-0">
            <p className="text-sm font-medium text-muted">
              <Greeting name={adminDisplayName} />
            </p>
            <h1 className="mt-0.5 text-xl font-bold text-ink sm:text-2xl">{title}</h1>
            {description && <p className="mt-1 text-sm text-muted">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
        </div>
      </header>
      <div className={cx("px-5 py-6 sm:px-8 lg:px-10 lg:py-8", narrow && "max-w-3xl lg:max-w-4xl")}>{children}</div>
    </>
  );
}
