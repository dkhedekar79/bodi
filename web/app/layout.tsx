import type { Metadata, Viewport } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";
import "./site.css";

export const metadata: Metadata = {
  title: "Bodi · Make room for focus",
  description: "Set a focus timer, make a plan, and get gentle nudges back to your work.",
  icons: { icon: "/favicon.ico", apple: "/apple-touch-icon.png" },
};
export const viewport: Viewport = { themeColor: "#020610", width: "device-width", initialScale: 1 };

// Clerk's forms in Bodi's colours. Deleting an account goes through Bodi's Settings, which removes its data too.
const appearance = {
  variables: {
    colorBackground: "#111429", colorForeground: "#f8f9ff", colorMutedForeground: "#a9b2cc", colorMuted: "#1a1e38",
    colorPrimary: "#c8c2ff", colorPrimaryForeground: "#10122a", colorNeutral: "#d6e6ff", colorInput: "#1a1e38",
    colorInputForeground: "#f8f9ff", colorDanger: "#ffb3aa", colorSuccess: "#94f1d5", colorWarning: "#ffda9c",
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
