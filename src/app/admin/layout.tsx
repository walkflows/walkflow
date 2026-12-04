import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { absolute: "WALKFLOW Admin" },
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminRootLayout({ children }: { children: React.ReactNode }) {
  return <div className="admin-ui min-h-screen bg-surface text-ink">{children}</div>;
}
