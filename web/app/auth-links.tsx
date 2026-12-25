"use client";
// Links for the public site that know whether this browser already has a Bodi workspace. The
// readable bodi_signed_in cookie only says "probably": app pages check for real and send a
// browser without one to /onboarding.
import { ArrowRight } from "lucide-react";
import { useSyncExternalStore } from "react";
import { ButtonLink } from "./ui";


const noSubscribe = () => () => {};
export function useSignedIn(): boolean | null {
  return useSyncExternalStore(noSubscribe, () => /(?:^|;\s*)bodi_signed_in=1(?:;|$)/.test(document.cookie), () => null);
}

/** Header: "Open dashboard" for a returning browser, otherwise "Get started". */
export function HeaderAuth() {
  const signedIn = useSignedIn();
  if (signedIn) return <ButtonLink size="sm" href="/dashboard">Open Bodi<ArrowRight size={16} strokeWidth={1.8} aria-hidden="true" /></ButtonLink>;
  return <ButtonLink variant="primary" size="sm" href="/onboarding">Get started</ButtonLink>;
}
