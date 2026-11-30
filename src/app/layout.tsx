import type { Metadata } from "next";
import { Be_Vietnam_Pro } from "next/font/google";
import { Sidebar } from "@/components/sidebar";
import "./globals.css";

const beVietnam = Be_Vietnam_Pro({
  subsets: ["vietnamese", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-be-vietnam",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "HOMIES AI Design Studio", template: "%s · HOMIES" },
  description: "Phát triển Master Artwork cho HOMIES",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="vi" className={beVietnam.variable}>
      <body className="min-h-screen md:flex">
        <Sidebar />
        <main className="min-w-0 flex-1 md:ml-64">
          <div className="mx-auto max-w-7xl px-5 py-8 md:px-10">{children}</div>
        </main>
      </body>
    </html>
  );
}
