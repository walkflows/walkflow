import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { FreeCheckForm } from "@/components/free-check/FreeCheckForm";
import { Container } from "@/components/ui/Container";
import { aboutHero } from "@/content/about";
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

        </Container>
      </section>

      <section className="border-t border-border bg-white py-14 sm:py-20">
        <Container>
          <div className="grid items-center gap-8 lg:grid-cols-2">
            <div>
              <span className="inline-flex rounded-full bg-orange/15 px-3 py-1 text-xs font-bold uppercase tracking-wide text-orange-dark">
                {copy.demo.badge}
              </span>
              <h2 className="mt-4 text-[clamp(1.5rem,3vw,2.25rem)] leading-tight text-ink">{copy.demo.heading}</h2>
              <p className="mt-4 leading-relaxed text-muted">{copy.demo.body}</p>
              <Link href={copy.demo.href} className="mt-5 inline-flex min-h-11 items-center font-bold text-orange-dark underline underline-offset-4">
                {copy.demo.label}
              </Link>
            </div>
            <Image
              src={copy.demo.image}
              alt={copy.demo.alt}
              width={copy.demo.width}
              height={copy.demo.height}
              sizes="(min-width: 1024px) 34rem, 100vw"
              className="h-auto w-full rounded-2xl border border-border shadow-[var(--shadow-card)]"
            />
          </div>
        </Container>
      </section>

      <section className="bg-cream py-14 sm:py-20">
        <Container>
          <div className="grid gap-12 lg:grid-cols-2">
            <div>
              <h2 className="text-[clamp(1.5rem,3vw,2.25rem)] leading-tight text-ink">{copy.founder.heading}</h2>
              <div className="mt-6 flex flex-col items-start gap-5 sm:flex-row">
                <Image
                  src={aboutHero.photo.src}
                  alt={aboutHero.photo.alt}
                  width={144}
                  height={144}
                  className="h-36 w-36 shrink-0 rounded-2xl object-cover"
                />
                <div>
                  <p className="text-lg font-bold text-ink">{aboutHero.name}</p>
                  <p className="mt-1 text-sm font-semibold text-orange-dark">{aboutHero.tags.join(" · ")}</p>
                  <p className="mt-3 leading-relaxed text-muted">{copy.founder.body}</p>
                </div>
              </div>
            </div>
            <div>
              <h2 className="text-[clamp(1.5rem,3vw,2.25rem)] leading-tight text-ink">{copy.faqHeading}</h2>
              <dl className="mt-6 flex flex-col gap-4">
                {copy.faqs.map((faq) => (
                  <div key={faq.question} className="rounded-2xl border border-border bg-white p-5">
                    <dt className="font-bold text-ink">{faq.question}</dt>
                    <dd className="mt-2 leading-relaxed text-muted">{faq.answer}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </Container>
      </section>
    </>
  );
}
