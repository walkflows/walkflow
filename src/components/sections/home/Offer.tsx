import Link from "next/link";
import { offer, bookFreeCallCta } from "@/content/more-services";
import { Button } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { Reveal } from "@/components/ui/Reveal";
import { IconArrowRight } from "@/components/ui/icons";

/** A plain divided list, deliberately unlike the service cards above it. */
export function Offer() {
  return (
    <section id="what-we-offer" className="scroll-mt-24 border-t border-white/10 bg-navy py-20 sm:py-28">
      <Container className="grid gap-12 lg:grid-cols-[1fr_1.6fr]">
        <Reveal>
          <div className="lg:sticky lg:top-28">
            <p className="inline-block rounded-full bg-white/[0.06] px-3 py-1 text-xs font-bold uppercase tracking-wide text-orange">
              {offer.eyebrow}
            </p>
            <h2 className="mt-4 text-[clamp(2rem,4.2vw,3rem)] leading-[1.15] text-white">{offer.heading}</h2>
            <p className="mt-4 max-w-md leading-relaxed text-white/65">{offer.body}</p>
            <div className="mt-8">
              <Button href={bookFreeCallCta.href}>
                {bookFreeCallCta.label}
                <IconArrowRight />
              </Button>
            </div>
          </div>
        </Reveal>

        <Reveal delay={0.08}>
          <ul className="grid gap-x-10 sm:grid-cols-2">
            {offer.items.map((item) => (
              <li key={item.title} className="border-t border-white/10">
                <Link href={item.href} className="group block h-full py-5 focus-visible:outline-2 focus-visible:outline-orange">
                  <h3 className="text-base text-white group-hover:text-orange">{item.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-white/60">{item.body}</p>
                </Link>
              </li>
            ))}
          </ul>
        </Reveal>
      </Container>
    </section>
  );
}
