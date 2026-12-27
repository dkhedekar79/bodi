import type { Metadata, Viewport } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import { Suspense } from "react";
import { AlpineEnvironment } from "./alpine/environment";
import { PageCounts } from "./page-counts";
import "./globals.css";
import "./site.css";

export const metadata: Metadata = {
  title: "Bodi · The focus tool that sets up your work",
  description: "Bodi opens what you need, starts the timer and keeps you on the job.",
  icons: { icon: "/favicon.ico", apple: "/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "Bodi", statusBarStyle: "black-translucent" },
};
export const viewport: Viewport = { themeColor: "#0D1420", viewportFit: "cover", width: "device-width", initialScale: 1 };

// Clerk's forms in Bodi's colours. Deleting an account goes through Bodi's Settings, which removes its data too.
const appearance = {
  variables: {
    colorBackground: "#131E2D", colorForeground: "#F2F5F9", colorMutedForeground: "#B2BFD0", colorMuted: "#192637",
    colorPrimary: "#8BE3F0", colorPrimaryForeground: "#0C1924", colorNeutral: "#F2F5F9", colorInput: "#0E1724",
    colorInputForeground: "#F2F5F9", colorDanger: "#F29B9B", colorSuccess: "#86D5B2", colorWarning: "#EDC581",
    borderRadius: "18px", fontFamily: "inherit",
  },
  elements: { profileSection__danger: { display: "none" } },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // Without a key, accounts are off and Clerk stays off the page (see lib/clerk.ts).
  const key = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  return (
    <html lang="en" suppressHydrationWarning className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body>
        <Suspense fallback={null}><AlpineEnvironment /></Suspense>
        {key ? <ClerkProvider publishableKey={key} signInUrl="/login" signUpUrl="/signup" afterSignOutUrl="/login" appearance={appearance}>{children}</ClerkProvider> : children}
        <PageCounts />
      </body>
    </html>
  );
}
