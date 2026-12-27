"use client";
import { ClerkFailed, ClerkLoading, SignIn, SignUp } from "@clerk/nextjs";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { normalizeChallengeCode } from "../lib/challenges";
import { ACCOUNTS, withChallenge } from "./accounts";
import { useSignedIn } from "./auth-links";
import { Brand } from "./brand";
import { Scenery } from "./scenery";
import { ButtonLink } from "./ui";
import "./app.css";
import "./auth.css";
import "./onboarding/onboarding.css";

/** The page around logging in: brand on top, one thing in the middle of the valley. */
export function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <div className="onb auth">
      <Scenery hour="night" />
      <div className="onb-top">
        <Link className="app-brand" href="/" aria-label="Bodi home"><Brand /></Link>
      </div>
      <main className="onb-stage auth-main">{children}</main>
    </div>
  );
}

export default function AuthPage({ mode }: { mode: "login" | "signup" }) {
  const code = normalizeChallengeCode(useSearchParams().get("challenge"));
  const hasWorkspace = useSignedIn();
  if (!ACCOUNTS) return (
    <AuthFrame><h1>Accounts aren’t switched on yet.</h1><p className="lede">You can still use Bodi in this browser.</p><ButtonLink variant="primary" href={code ? `/onboarding?challenge=${code}` : "/onboarding"}>Set up Bodi</ButtonLink></AuthFrame>
  );
  const after = withChallenge("/welcome", code);
  return (
    <AuthFrame>
      {hasWorkspace && <p className="lede">{mode === "login"
        ? "If your account already has its own history, you’ll see that instead of what’s in this browser."
        : "The sessions already in this browser will be saved to it."}</p>}
      <ClerkLoading><div className="app-loading" role="status"><i aria-hidden="true" /><span>Loading…</span></div></ClerkLoading>
      <ClerkFailed><p className="form-error" role="alert">The log-in form didn’t load. Check your connection or ad blocker, then reload.</p></ClerkFailed>
      {mode === "login"
        ? <SignIn path="/login" signUpUrl={withChallenge("/signup", code)} forceRedirectUrl={after} signUpForceRedirectUrl={after} />
        : <SignUp path="/signup" signInUrl={withChallenge("/login", code)} forceRedirectUrl={after} signInForceRedirectUrl={after} />}
    </AuthFrame>
  );
}
