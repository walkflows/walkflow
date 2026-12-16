import { redirect } from "next/navigation";
import { confirmPortalLink } from "@/app/portal/auth/confirm/actions";
import { BrandMark } from "@/components/admin/BrandMark";

export const dynamic = "force-dynamic";

export default async function PortalConfirmPage({ searchParams }: { searchParams: Promise<{ token_hash?: string; type?: string }> }) {
  const { token_hash: tokenHash, type } = await searchParams;
  if (!tokenHash || !type) redirect("/portal/login?error=link");
  return (
    <div className="flex min-h-screen items-center justify-center px-5 py-12">
      <div className="w-full max-w-md rounded-[var(--radius-lg)] border border-border bg-white p-8 shadow-[var(--shadow-card)]">
        <p className="flex items-center gap-3 font-heading text-xl font-bold">
          <BrandMark />
          <span>
            <span className="text-orange-dark">WALK</span>FLOW
          </span>
        </p>
        <h1 className="mt-4 text-2xl text-ink">Client portal</h1>
        <p className="mt-2 text-sm text-muted">Press the button to finish signing in.</p>
        <form action={confirmPortalLink} className="mt-5">
          <input type="hidden" name="token_hash" value={tokenHash} />
          <input type="hidden" name="type" value={type} />
          <button type="submit" className="inline-flex min-h-11 w-full items-center justify-center rounded-full bg-orange px-5 text-sm font-semibold text-ink transition-colors hover:bg-orange-hover">
            Sign in
          </button>
        </form>
      </div>
    </div>
  );
}
