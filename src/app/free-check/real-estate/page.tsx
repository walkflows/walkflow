import type { Metadata } from "next";
import Link from "next/link";
import { FreeCheckForm } from "@/components/free-check/FreeCheckForm";
import { Container } from "@/components/ui/Container";
import { realEstateCheck as copy } from "@/content/free-check";

export const metadata: Metadata = {
  title: copy.seoTitle,
  description: copy.seoDescription,
  // For ad visitors only: kept out of search so it does not compete with /industries/real-estate.
  robots: { index: false, follow: true },
};

export default function RealEstateFreeCheckPage() {
  return (
    <>
      <section className="relative isolate overflow-hidden bg-navy-deep py-12 text-white sm:py-20">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[22rem] bg-[radial-gradient(ellipse_60%_60%_at_50%_0%,rgba(255,153,28,0.14),transparent)]"
        />
        <Container>
          <div className="grid items-start gap-10 lg:grid-cols-[1.2fr_1fr]">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-orange">{copy.eyebrow}</p>
              <h1 className="mt-4 text-balance text-[clamp(2rem,5vw,3.5rem)] leading-[1.1]">{copy.heading}</h1>
              <p className="mt-5 max-w-xl text-lg leading-relaxed text-white/70">{copy.summary}</p>
            </div>
            <div className="rounded-2xl border border-orange/40 bg-white/[0.04] p-5 shadow-[var(--shadow-card)] sm:p-7">
              <h2 className="text-xl leading-snug">{copy.formHeading}</h2>
              <FreeCheckForm source="real-estate" />
            </div>
          </div>
        </Container>
      </section>

      <section className="bg-cream py-14 sm:py-20">
        <Container>
          <h2 className="text-[clamp(1.5rem,3vw,2.25rem)] leading-tight text-ink">{copy.pointsHeading}</h2>
          <ul className="mt-8 grid gap-5 sm:grid-cols-3">
            {copy.points.map((point) => (
              <li key={point.title} className="rounded-2xl border border-border bg-white p-6">
                <h3 className="text-lg leading-snug text-ink">{point.title}</h3>
                <p className="mt-3 leading-relaxed text-muted">{point.body}</p>
              </li>
            ))}
          </ul>

          <h2 className="mt-14 text-[clamp(1.5rem,3vw,2.25rem)] leading-tight text-ink">{copy.nextHeading}</h2>
          <ol className="mt-6 flex list-decimal flex-col gap-3 pl-5 text-ink marker:font-bold marker:text-orange-dark">
            {copy.next.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>

          <p className="mt-10 text-muted">
            {copy.demoText}{" "}
            <Link href="/demos/real-estate" className="font-bold text-orange-dark underline underline-offset-4">
              {copy.demoLabel}
            </Link>
          </p>
        </Container>
      </section>
    </>
  );
}
