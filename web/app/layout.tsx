import type { Metadata, Viewport } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";
import "./site.css";

export const metadata: Metadata = {
  title: "Bodi · The focus tool that sets up your work",
  description: "Bodi opens what you need, starts the timer and keeps you on the job.",
  icons: { icon: "/favicon.ico", apple: "/apple-touch-icon.png" },
};
export const viewport: Viewport = { themeColor: "#f4f8fc", width: "device-width", initialScale: 1 };

// Clerk's forms in Bodi's colours. Deleting an account goes through Bodi's Settings, which removes its data too.
const appearance = {
  variables: {
    colorBackground: "#ffffff", colorForeground: "#0e1b2e", colorMutedForeground: "#56667d", colorMuted: "#f3f7fc",
    colorPrimary: "#1668f0", colorPrimaryForeground: "#ffffff", colorNeutral: "#0e1b2e", colorInput: "#ffffff",
    colorInputForeground: "#0e1b2e", colorDanger: "#b3352b", colorSuccess: "#17704e", colorWarning: "#8a5a10",
    borderRadius: "12px", fontFamily: "inherit",
  },
  elements: { profileSection__danger: { display: "none" } },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // Without a key, accounts are off and Clerk stays off the page (see lib/clerk.ts).
  const key = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  return (
    <html lang="en" suppressHydrationWarning className="h-full antialiased">
      <body className="min-h-full">
        {key ? <ClerkProvider publishableKey={key} signInUrl="/login" signUpUrl="/signup" afterSignOutUrl="/login" appearance={appearance}>{children}</ClerkProvider> : children}
        <Analytics />
      </body>
    </html>
  );
}
