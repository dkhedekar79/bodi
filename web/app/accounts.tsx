"use client";
// Log-in state for the app's pages. ACCOUNTS is fixed at build time, so the Clerk hooks below are only ever
// used where <ClerkProvider> is on the page.
import { useAuth, useClerk, useUser } from "@clerk/nextjs";
import { useEffect, type ReactNode } from "react";
import { api } from "./lib-client";

export const ACCOUNTS = !!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;

/** Carry a group invite through logging in. */
export const withChallenge = (path: string, code: string | null) => (code ? `${path}?challenge=${code}` : path);

/** Logging out of Clerk elsewhere, or its session ending, logs this browser out of Bodi too. */
export function AccountWatch() {
  const { isLoaded, isSignedIn } = useAuth();
  useEffect(() => {
    if (!isLoaded || isSignedIn) return;
    void api("/api/account", { method: "DELETE" }).then(() => location.replace("/login"), () => undefined);
  }, [isLoaded, isSignedIn]);
  return null;
}

/** The account's photo, or the children while there isn't one. */
export function AccountPhoto({ children }: { children: ReactNode }) {
  const { user } = useUser();
  // Clerk serves photos already sized, from its own domain.
  // eslint-disable-next-line @next/next/no-img-element
  return user?.hasImage ? <img src={user.imageUrl} alt="" /> : children;
}

export function LogOutButton({ className, role }: { className?: string; role?: string }) {
  const { signOut } = useClerk();
  const leave = async () => {
    // Bodi first: if this fails you are still fully logged in and can try again.
    await api("/api/account", { method: "DELETE" });
    await signOut({ redirectUrl: "/login" });
  };
  return <button type="button" className={className} role={role} onClick={() => void leave().catch(() => undefined)}>Log out</button>;
}
