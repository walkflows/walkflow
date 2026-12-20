import type { Metadata } from "next";
import Image from "next/image";
import { ConfirmUnsubscribe } from "./ConfirmUnsubscribe";

// Private page behind a one-lead link in the email footer. Opening it changes nothing: only the Confirm button records the opt-out (so email scanners that open links cannot unsubscribe anyone). Never indexed, no analytics (the public header, footer,
// chat, pop-up and analytics are switched off for /unsubscribe in PublicOnly), and the link code never leaves the page.
export const metadata: Metadata = {
  title: "Unsubscribe | WALKFLOW",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function UnsubscribePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <div className="flex min-h-screen flex-col bg-surface">
      <header className="bg-navy-deep">
        <div className="mx-auto flex max-w-xl items-center gap-3 px-6 py-5">
          <Image src="/brand/logo-mark.png" alt="" width={40} height={40} className="rounded-lg" priority />
          <span className="font-heading text-lg tracking-wide text-white">WALKFLOW</span>
        </div>
        <div aria-hidden className="h-1 bg-orange" />
      </header>
      <main className="mx-auto flex w-full max-w-xl flex-1 items-start px-6 py-12 sm:py-20">
        <div className="w-full rounded-xl bg-white p-8 shadow-sm sm:p-10">
          <ConfirmUnsubscribe token={token} validLink={/^[0-9a-f]{64}$/.test(token)} />
        </div>
      </main>
      <footer className="bg-navy-deep px-6 py-5 text-center text-sm text-white">Take the steps. Build the flow.</footer>
    </div>
  );
}
