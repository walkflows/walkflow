import type { Metadata } from "next";
import { AnalyticsProvider } from "@/components/analytics/AnalyticsProvider";
import { FloatingWidgets } from "@/components/chat/FloatingWidgets";
import { FreeCheckPopup } from "@/components/free-check/FreeCheckPopup";
import { Footer } from "@/components/layout/Footer";
import { Header } from "@/components/layout/Header";
import { PublicOnly } from "@/components/layout/PublicOnly";
import { ScrollRestoration } from "@/components/layout/ScrollRestoration";
import { unbounded, manrope, caveat } from "@/lib/fonts";
import "./globals.css";

export const metadata: Metadata = {
  // https://walkflow.tech is the preferred address (www redirects to it at the
  // web server). Every page's canonical and social-sharing URL is built from this.
  metadataBase: new URL("https://walkflow.tech"),
  // "./" = the canonical URL of the page being rendered (https://walkflow.tech/<path>),
  // so each indexable page names itself as the preferred version.
  alternates: { canonical: "./" },
  openGraph: { type: "website", siteName: "WALKFLOW", locale: "en_GB", url: "./" },
  twitter: { card: "summary_large_image" },
  title: {
    default: "WALKFLOW | Web Design & AI Automation",
    template: "%s | WALKFLOW",
  },
  description:
    "Make it easier for customers to choose you. Explore custom websites and practical automation for enquiries, appointments and everyday business tasks.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      className={`${unbounded.variable} ${manrope.variable} ${caveat.variable}`}
    >
      <body className="flex min-h-screen flex-col">
        <ScrollRestoration />
        <PublicOnly>
          <Header />
        </PublicOnly>
        <main id="main-content" className="flex-1">
          {children}
        </main>
        <PublicOnly>
          <Footer />
          <FloatingWidgets />
          <FreeCheckPopup />
          <AnalyticsProvider />
        </PublicOnly>
      </body>
    </html>
  );
}
