import type { MetadataRoute } from "next";
import { servicePages } from "@/content/services";
import { privacyOpenItems } from "@/content/privacy";
import { webDesignProjects } from "@/content/web-design-projects";
import { getPublishedPosts } from "@/lib/blog/data";

const BASE = "https://walkflow.tech";

// Re-read the blog posts at least every few minutes (publishing also refreshes it at once).
export const revalidate = 300;

const staticRoutes = [
  "/",
  "/about",
  "/contact",
  "/blog",
  "/author/joshua-ayomide",
  "/industries",
  "/industries/real-estate",
  "/industries/home-services",
  "/industries/clinics",
  "/industries/consulting",
  "/demos/real-estate",
  "/demos/home-services",
  "/demos/clinics",
  "/demos/consulting",
  "/services/business-automation-crm",
  "/services/email-marketing",
  "/services/web-design",
  "/services/mobile-app-development",
  "/services/more-services",
];

/**
 * Only service project pages WITHOUT a `devNote` ("PLACEHOLDER — REPLACE
 * BEFORE PUBLISHING" in content/services.ts) are listed — those still need
 * real assets before it makes sense to ask Google to index them (the same
 * pages are also marked noindex, see the project page's generateMetadata).
 * Web design has its own route and its own content file; every case study
 * there is a finished page, so all are listed.
 */
function projectRoutes(): string[] {
  const generic = Object.values(servicePages)
    .filter((service) => service.slug !== "web-design")
    .flatMap((service) => service.projects.items.filter((item) => !item.devNote).map((item) => `/services/${service.slug}/projects/${item.slug}`));
  const webDesign = webDesignProjects.map((project) => `/services/web-design/projects/${project.slug}`);
  return [...generic, ...webDesign];
}

/** Published blog posts, with their real last-edited date. If the database cannot be read, the rest of the sitemap is still served. */
async function blogEntries(): Promise<MetadataRoute.Sitemap> {
  try {
    return (await getPublishedPosts()).map((post) => ({ url: `${BASE}/blog/${post.slug}`, lastModified: new Date(post.updated_at) }));
  } catch {
    return [];
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const routes = [...staticRoutes, ...projectRoutes()];
  // /privacy is included only once its draft review banner is cleared —
  // the page sets its own noindex until then (src/app/privacy/page.tsx), so
  // this keeps the sitemap consistent with that rather than contradicting it.
  if (privacyOpenItems.length === 0) routes.push("/privacy");

  // No lastModified on purpose: a build-time timestamp on every URL is not a real
  // "last changed" date and search engines learn to ignore it.
  return [...routes.map((path) => ({ url: `${BASE}${path}` })), ...(await blogEntries())];
}
