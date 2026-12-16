/** Extra services, shown as an "Also available" block on the service page each one fits best. No prices, no client names. */
import type { ServiceSlug } from "@/content/services";

export type AddOn = { title: string; body: string; includes: string[] };

const seo: AddOn = {
  title: "SEO",
  body: "Be found by people already looking for what you offer. We don't promise rankings.",
  includes: ["Page titles, headings and content structure", "Technical fixes such as sitemap, indexing and speed", "Google Search Console and Analytics setup", "Local SEO for the areas you serve"],
};
const webApps: AddOn = {
  title: "AI web apps and SaaS MVPs",
  body: "Test your idea with a working first version that real people can try.",
  includes: ["A short scope of what version one must do", "Sign-in, database and the core screens", "AI features where they genuinely help", "Launch and handover"],
};
const portals: AddOn = {
  title: "Dashboards and client portals",
  body: "One place for the work, and a clear, private view for your clients.",
  includes: ["A dashboard shaped around your process", "Leads, projects, invoices and reminders", "A portal showing only what you choose to share", "Access rules so each person sees their own data"],
};
const integrations: AddOn = {
  title: "API and tool integrations",
  body: "Connect the tools you already use and stop copying the same details twice.",
  includes: ["Connections between your forms, calendar, CRM and email", "Automated hand-offs and notifications", "Alerts when something fails", "Plain instructions for your team"],
};
const carePlans: AddOn = {
  title: "Automation care plans",
  body: "Tools change and connections expire. We keep your automated emails and workflows working.",
  includes: ["Monitoring of your automations", "Fixes when something breaks", "Small changes as your process changes", "Monthly support with an agreed scope"],
};

export const addOns: Record<ServiceSlug, AddOn[]> = {
  "web-design": [seo],
  "mobile-app-development": [webApps],
  "business-automation-crm": [portals, integrations, carePlans],
  "email-marketing": [carePlans],
};
