import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { absolute: "WALKFLOW Client Portal" },
  robots: { index: false, follow: false, nocache: true },
};

export default function PortalRootLayout({ children }: { children: React.ReactNode }) {
  return <div className="admin-ui min-h-screen bg-surface text-ink">{children}</div>;
}
