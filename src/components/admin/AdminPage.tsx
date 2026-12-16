import { Suspense, type ReactNode } from "react";
import { AdminTabs } from "@/components/admin/AdminTabs";
import { Greeting } from "@/components/admin/Greeting";
import { SearchBox } from "@/components/admin/SearchBox";
import { adminDisplayName } from "@/content/admin-nav";
import { cx } from "@/lib/utils";

/** Standard page frame: title and actions, then the content. `greet` adds the greeting above the title. */
export function AdminPage({ title, description, actions, narrow, greet, children }: { title: string; description?: ReactNode; actions?: ReactNode; narrow?: boolean; greet?: boolean; children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-[90rem]">
      <Suspense>
        <SearchBox />
      </Suspense>
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4 px-5 pt-7 sm:px-8 lg:pt-9">
        <div className="min-w-0">
          {greet && (
            <p className="mb-1 text-sm text-muted">
              <Greeting name={adminDisplayName} />
            </p>
          )}
          <h1 className="break-words text-2xl text-ink">{title}</h1>
          {description && <p className="mt-1.5 max-w-2xl text-sm text-muted">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </header>
      <AdminTabs />
      <div className={cx("px-5 py-6 sm:px-8", narrow && "max-w-4xl")}>{children}</div>
    </div>
  );
}
