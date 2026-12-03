import type { Metadata } from "next";
import { aboutSeo } from "@/content/about";
import { AboutIntro } from "@/components/sections/about/AboutIntro";
import { AboutHero } from "@/components/sections/about/AboutHero";
import { AboutTeam } from "@/components/sections/about/AboutTeam";
import { AboutValues } from "@/components/sections/about/AboutValues";
import { AboutCta } from "@/components/sections/about/AboutCta";

// The "Read our latest insights" link appears once a post is published; refresh at least every 5 minutes.
export const revalidate = 300;

export const metadata: Metadata = {
  title: { absolute: aboutSeo.title },
  description: aboutSeo.description,
};

export default function AboutPage() {
  return (
    <>
      <AboutIntro />
      <AboutHero />
      <AboutTeam />
      <AboutValues />
      <AboutCta />
    </>
  );
}
