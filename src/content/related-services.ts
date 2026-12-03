import { servicePages, type ServiceSlug } from "@/content/services";

/** The service pages a blog post can point to. Names and text come from the service pages themselves. */
export type RelatedService = { slug: ServiceSlug; name: string; description: string; href: string };

export const relatedServices: RelatedService[] = (Object.keys(servicePages) as ServiceSlug[]).map((slug) => ({
  slug,
  name: servicePages[slug].seo.title,
  description: servicePages[slug].seo.description,
  href: `/services/${slug}`,
}));

export const findRelatedService = (slug: unknown): RelatedService | null => relatedServices.find((s) => s.slug === slug) ?? null;
