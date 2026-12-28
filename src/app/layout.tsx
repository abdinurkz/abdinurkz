import type { Metadata, Viewport } from "next";
import { Rubik } from "next/font/google";
import type { ReactNode } from "react";
import { person } from "@/content/story";
import "./globals.css";

// The extended set carries the sign of the tenge, which one of the pictures uses.
const rubik = Rubik({ subsets: ["latin", "latin-ext"], variable: "--font-rubik", display: "swap" });

const site = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(site),
  title: person.title,
  description: person.description,
  alternates: { canonical: "/" },
  openGraph: { type: "website", url: "/", siteName: person.name, title: person.title, description: person.description },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  themeColor: "#2a1740",
  colorScheme: "dark",
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={rubik.variable} suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
