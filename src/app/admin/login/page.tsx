import { redirect } from "next/navigation";
import { BrandMark } from "@/components/admin/BrandMark";
import { LoginForm } from "@/components/admin/LoginForm";
import { getAdmin } from "@/lib/admin/auth";
import { supabaseConfigured } from "@/lib/blog/config";

export const dynamic = "force-dynamic";

const errors: Record<string, string> = {
  link: "That sign-in link did not work. It may have expired or been opened in a different browser. Request a new one below and open it in this browser.",
  denied: "That account is not allowed to use the dashboard.",
  config: "The dashboard is not connected to its database yet.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await getAdmin()) redirect("/admin/today");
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
        <h1 className="mt-4 text-2xl text-ink">Admin sign in</h1>
        <p className="mt-2 text-sm text-muted">Private area. We will email a one-time sign-in link to the allowed address.</p>
        {error && errors[error] && (
          <p role="alert" className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {errors[error]}
          </p>
        )}
        {supabaseConfigured() ? (
          <LoginForm />
        ) : (
          <p role="status" className="mt-5 rounded-lg border border-border bg-surface px-4 py-3 text-sm text-ink">
            The dashboard is not connected to its database yet. The Supabase settings are missing on this server.
          </p>
        )}
      </div>
    </div>
  );
}
