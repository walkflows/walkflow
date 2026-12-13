import { Icon, PortalCard, PortalShell } from "@/components/portal/parts";
import { day } from "@/lib/crm/format";
import { requirePortal } from "@/lib/portal/auth";
import { safeLink } from "@/lib/portal/links";
import type { PortalFile } from "@/lib/portal/types";

export const dynamic = "force-dynamic";

const host = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

export default async function PortalFilesPage() {
  const { db, me } = await requirePortal();
  const result = await db.rpc("portal_files");
  const files = result.error ? null : ((result.data ?? []) as PortalFile[]);

  return (
    <PortalShell me={me} active="files">
      <h1 className="text-2xl text-ink sm:text-3xl">Files</h1>
      <p className="mt-1 text-sm text-muted">Documents and links we have shared with you: designs, guides and handover material.</p>

      {!files ? (
        <p role="alert" className="mt-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          We could not load your files just now. Please refresh in a moment. If it keeps happening, contact Joshua.
        </p>
      ) : files.length === 0 ? (
        <PortalCard title="Nothing shared yet" icon="folder" className="mt-6">
          <p className="text-muted">When we share a file or folder with you, it will appear here.</p>
        </PortalCard>
      ) : (
        <ul className="mt-6 grid gap-3 sm:grid-cols-2">
          {files.map((f, i) => {
            const link = safeLink(f.url);
            return (
              <li key={i} className="flex flex-col justify-between gap-4 rounded-[var(--radius-xl)] border border-border bg-white p-5 shadow-[var(--shadow-soft)]">
                <div className="flex gap-3">
                  <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-orange/15 text-orange-dark">
                    <Icon name="folder" />
                  </span>
                  <div className="min-w-0">
                    <p className="break-words font-semibold text-ink">{f.label}</p>
                    <p className="mt-0.5 text-xs text-muted">
                      {link ? `Opens ${host(link)}` : "Link not available"}
                      {f.added_at ? ` · Shared ${day(f.added_at)}` : ""}
                    </p>
                  </div>
                </div>
                {link && (
                  <a
                    href={link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center justify-center rounded-full bg-orange px-5 text-sm font-semibold text-ink transition-colors hover:bg-orange-hover"
                  >
                    Open <span className="sr-only">{f.label} (opens in a new tab)</span>
                  </a>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </PortalShell>
  );
}
