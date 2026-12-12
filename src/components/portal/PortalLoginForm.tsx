"use client";

import { useActionState } from "react";
import { requestPortalLink, type PortalLoginState } from "@/app/portal/login/actions";

const initial: PortalLoginState = { status: "idle", message: "" };

export function PortalLoginForm() {
  const [state, action, pending] = useActionState(requestPortalLink, initial);
  return (
    <form action={action} className="mt-6 space-y-4" noValidate>
      <div>
        <label htmlFor="portal-email" className="block text-sm font-semibold text-ink">
          Email address
        </label>
        <input
          id="portal-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          maxLength={254}
          aria-describedby={state.status !== "idle" ? "portal-login-message" : undefined}
          className="mt-1.5 w-full rounded-lg border border-border bg-white px-4 py-3 text-base text-ink"
        />
      </div>
      <button
        type="submit"
        disabled={pending}
        className="inline-flex min-h-12 w-full items-center justify-center rounded-full bg-orange px-6 py-3 text-[0.95rem] font-semibold text-navy transition-colors hover:bg-orange-hover disabled:pointer-events-none disabled:opacity-60"
      >
        {pending ? "Sending…" : "Email me a sign-in link"}
      </button>
      {state.status !== "idle" && (
        <p
          id="portal-login-message"
          role={state.status === "error" ? "alert" : "status"}
          className={state.status === "error" ? "rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" : "rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-900"}
        >
          {state.message}
        </p>
      )}
    </form>
  );
}
