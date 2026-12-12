import { redirect } from "next/navigation";
import { BrandMark } from "@/components/admin/BrandMark";
import { PortalLoginForm } from "@/components/portal/PortalLoginForm";
import { checkPortal } from "@/lib/portal/auth";
import { supabaseConfigured } from "@/lib/blog/config";

export const dynamic = "force-dynamic";

const errors: Record<string, string> = {
  link: "That sign-in link did not work. It may have expired, been used already, or been opened in a different browser. Request a new one below and open it in this browser.",
  access: "This email does not have portal access right now. If you think it should, please contact Joshua.",
  config: "The portal is not connected yet. Please contact Joshua.",
};

export default async function PortalLoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if ((await checkPortal()).status === "ok") redirect("/portal");
  const { error } = await searchParams;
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
        <p className="mt-2 text-sm text-muted">See where your project is up to. We will email you a one-time sign-in link. There is no password to remember.</p>
        {error && errors[error] && (
          <p role="alert" className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {errors[error]}
          </p>
        )}
        {supabaseConfigured() ? (
          <PortalLoginForm />
        ) : (
          <p role="status" className="mt-5 rounded-lg border border-border bg-surface px-4 py-3 text-sm text-ink">
            The portal is not connected yet. Please contact Joshua.
          </p>
        )}
      </div>
    </div>
  );
}
