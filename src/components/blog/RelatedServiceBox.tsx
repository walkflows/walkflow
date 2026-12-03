import Link from "next/link";
import { authorText } from "@/content/author";
import type { RelatedService } from "@/content/related-services";

/** The service page the author picked for this article. */
export function RelatedServiceBox({ service }: { service: RelatedService }) {
  return (
    <aside aria-labelledby="related-service-name" className="group relative overflow-hidden rounded-[var(--radius-lg)] border border-orange/40 bg-[radial-gradient(ellipse_90%_120%_at_100%_0%,rgba(255,153,28,0.18),transparent)] bg-navy p-6 transition-[transform,box-shadow,border-color] duration-300 hover:-translate-y-1 hover:border-orange hover:shadow-[0_24px_60px_-24px_rgba(255,153,28,0.5)] motion-reduce:hover:translate-y-0 sm:p-7">
      <p className="text-xs font-semibold uppercase tracking-wide text-orange-light">{authorText.serviceEyebrow}</p>
      <h2 id="related-service-name" className="mt-2 text-xl leading-snug text-white">
        <Link href={service.href} className="after:absolute after:inset-0 after:content-['']">
          {service.name}
        </Link>
      </h2>
      <p className="mt-3 text-sm leading-relaxed text-white/75">{service.description}</p>
      <p aria-hidden="true" className="mt-5 inline-flex rounded-full bg-orange px-5 py-2.5 text-sm font-semibold text-navy">
        {authorText.serviceCta} →
      </p>
    </aside>
  );
}
