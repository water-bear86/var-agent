import type { Metadata } from "next";
import { Geist, Geist_Mono, Roboto_Condensed } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const robotoCondensed = Roboto_Condensed({
  variable: "--font-roboto-condensed",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://var-agent.vercel.app"),
  title: "BreakMaker — Robinhood Chain anomaly signals",
  description:
    "An autonomous Robinhood Chain monitor for continuous crypto and tokenized-equity dislocations with agent-readable risk packets.",
  icons: {
    icon: "/breakmaker-logo.png",
    shortcut: "/breakmaker-logo.png",
  },
  openGraph: {
    title: "BreakMaker",
    description:
      "Catch the token gap before the market closes it. Live Robinhood Chain telemetry and x402 risk packets.",
    images: ["/breakmaker-logo.png"],
  },
  twitter: {
    card: "summary_large_image",
    title: "BreakMaker",
    description:
      "Continuous Robinhood Chain anomaly signals for autonomous agents.",
    images: ["/breakmaker-logo.png"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${robotoCondensed.variable} antialiased`}
      >
        {children}
      </body>
    </html>
  );
}
