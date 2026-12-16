import { addOns } from "@/content/add-ons";
import type { ServiceSlug } from "@/content/services";
import { Button } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { Reveal } from "@/components/ui/Reveal";
import { IconArrowRight } from "@/components/ui/icons";
import { cx } from "@/lib/utils";

/** An orange-edged panel, so the extra services are hard to miss. */
export function ServiceAddOns({ slug }: { slug: ServiceSlug }) {
  const items = addOns[slug];
  return (
    <section id="add-ons" className="scroll-mt-24 border-t border-white/10 bg-navy-deep py-16 sm:py-24">
      <Container>
        <Reveal>
          <div className="rounded-[2rem] border-2 border-orange bg-orange/10 p-6 sm:p-10">
            <p className="inline-block rounded-full bg-orange px-3 py-1 text-xs font-bold uppercase tracking-wide text-navy-deep">Add-ons</p>
            <h2 className="mt-4 text-[clamp(1.75rem,3.6vw,2.5rem)] leading-[1.2] text-white">Also available</h2>
            <div className={cx("mt-8 grid gap-5", items.length > 1 && "lg:grid-cols-3")}>
              {items.map((item) => (
                <div key={item.title} className="rounded-2xl border border-white/10 bg-navy p-6">
                  <h3 className="text-xl text-white">{item.title}</h3>
                  <p className="mt-3 leading-relaxed text-white/70">{item.body}</p>
                  <ul className={cx("mt-4 grid gap-2.5", items.length === 1 && "sm:grid-cols-2")}>
                    {item.includes.map((point) => (
                      <li key={point} className="flex gap-3 text-sm leading-relaxed text-white/70">
                        <span aria-hidden className="mt-2 h-1.5 w-1.5 flex-none rounded-full bg-orange" />
                        {point}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            <div className="mt-8">
              <Button href={`/contact?service=${slug}`}>
                Book a free call
                <IconArrowRight />
              </Button>
            </div>
          </div>
        </Reveal>
      </Container>
    </section>
  );
}
