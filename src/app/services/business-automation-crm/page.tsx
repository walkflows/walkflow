import type { Metadata } from "next";
import { servicePages } from "@/content/services";
import { ServiceJsonLd } from "@/components/seo/ServiceJsonLd";
import { ServiceAddOns } from "@/components/sections/services/ServiceAddOns";
import { ServiceHero } from "@/components/sections/services/ServiceHero";
import { ServiceProjects } from "@/components/sections/services/ServiceProjects";
import { ServiceWhatWeDo } from "@/components/sections/services/ServiceWhatWeDo";
import { ServiceWhyWalkflow } from "@/components/sections/services/ServiceWhyWalkflow";
import { ServiceProcess } from "@/components/sections/services/ServiceProcess";
import { ServicePlatforms } from "@/components/sections/services/ServicePlatforms";
import { ServiceFAQ } from "@/components/sections/services/ServiceFAQ";
import { ServiceFinalCta } from "@/components/sections/services/ServiceFinalCta";

const content = servicePages["business-automation-crm"];
const automationToolIds = ["gohighlevel", "make", "n8n", "chatgpt", "claude"];

export const metadata: Metadata = {
  title: content.seo.searchTitle ?? content.seo.title,
  description: content.seo.description,
};

/**
 * Session 29: unified section order across all four service pages — Hero,
 * Showcase, What We Can Automate, Why WALKFLOW, How We Work, Platforms &
 * Tools, FAQs, Final CTA. The old separate Benefits section is gone
 * (merged into Why WALKFLOW) and Reviews is gone (always empty, not part
 * of the required order). The showcase lists the six WALKFLOW automation
 * demos (LEADFLOW, SERVICEDESK, BIZFLOW, ESTATEHELP, VOICE AGENT, MAILROUTE),
 * each with its own page built from the supplied thumbnails and videos.
 */
export default function BusinessAutomationCrmPage() {
  return (
    <>
      <ServiceJsonLd slug="business-automation-crm" />
      <ServiceHero {...content.hero} />
      <ServiceProjects {...content.projects} serviceSlug={content.slug} tileAspect="16/9" showcase />
      <ServiceAddOns slug="business-automation-crm" />
      <ServiceWhatWeDo {...content.whatWeDo} />
      <ServiceWhyWalkflow {...content.whyWalkflow} />
      <ServiceProcess {...content.process} />
      <ServicePlatforms heading="Business Automation Platforms We Work With" toolIds={automationToolIds} />
      <ServiceFAQ items={content.faqs} />
      <ServiceFinalCta {...content.finalCta} />
    </>
  );
}
