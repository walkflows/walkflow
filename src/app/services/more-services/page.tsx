import type { Metadata } from "next";
import { moreServices } from "@/content/more-services";
import { ServiceFAQ } from "@/components/sections/services/ServiceFAQ";
import { ServiceFinalCta } from "@/components/sections/services/ServiceFinalCta";
import { ServiceHero } from "@/components/sections/services/ServiceHero";
import { Button } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { ExploreLink } from "@/components/ui/ExploreLink";
import { Reveal } from "@/components/ui/Reveal";

export const metadata: Metadata = {
  title: moreServices.seo.title,
  description: moreServices.seo.description,
  alternates: { canonical: "/services/more-services" },
};

export default function MoreServicesPage() {
  return (
    <>
      <ServiceHero {...moreServices.hero} />
      {moreServices.sections.map((section, i) => (
        <section
          key={section.id}
          id={section.id}
          className={`scroll-mt-24 border-t border-white/10 py-16 sm:py-24 ${i % 2 === 0 ? "bg-navy" : "bg-navy-deep"}`}
        >
          <Container className="grid gap-10 lg:grid-cols-2">
            <Reveal>
              <p className="text-xs font-bold uppercase tracking-wide text-orange">{section.title}</p>
              <h2 className="mt-4 text-[clamp(1.75rem,3.4vw,2.5rem)] leading-[1.2] text-white">{section.headline}</h2>
              <p className="mt-4 max-w-md leading-relaxed text-white/65">{section.problem}</p>
              <p className="mt-4 max-w-md text-sm leading-relaxed text-white/65">
                <span className="font-semibold text-white">Who it&apos;s for: </span>
                {section.who}
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-6">
                <Button href={moreServices.hero.primaryCta.href}>{moreServices.hero.primaryCta.label}</Button>
                {section.link && <ExploreLink href={section.link.href}>{section.link.label}</ExploreLink>}
              </div>
            </Reveal>
            <Reveal delay={0.08}>
              <h3 className="text-sm text-white">What&apos;s included</h3>
              <ul className="mt-2">
                {section.includes.map((point) => (
                  <li key={point} className="flex gap-3 border-b border-white/10 py-4 text-white/70">
                    <span aria-hidden className="mt-2.5 h-1.5 w-1.5 flex-none rounded-full bg-orange" />
                    {point}
                  </li>
                ))}
              </ul>
            </Reveal>
          </Container>
        </section>
      ))}
      <ServiceFAQ items={moreServices.faqs} />
      <ServiceFinalCta {...moreServices.finalCta} />
    </>
  );
}
