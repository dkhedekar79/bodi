"use client";
// Where Clerk sends people after logging in: opens their workspace, or makes one once they agree to the Terms.
import { useAuth, useUser } from "@clerk/nextjs";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { normalizeChallengeCode } from "../../lib/challenges";
import { ACCOUNTS, withChallenge } from "../accounts";
import type { Me } from "../app-client";
import { AuthFrame } from "../auth-page";
import { takeComeBack } from "../come-back";
import { api, ApiError } from "../lib-client";
import { Ask } from "../onboarding/ask";
import { Button, Checkbox, Field } from "../ui";

export default function Welcome() {
  const code = normalizeChallengeCode(useSearchParams().get("challenge"));
  const router = useRouter();
  useEffect(() => { if (!ACCOUNTS) router.replace(withChallenge("/onboarding", code)); }, [router, code]);
  return <AuthFrame>{ACCOUNTS && <Enter code={code} />}</AuthFrame>;
}

function Enter({ code }: { code: string | null }) {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const { user } = useUser();
  const router = useRouter();
  const [state, setState] = useState<"opening" | "terms" | "failed">("opening");
  const [error, setError] = useState<string | null>(null);
  const [nameEdit, setName] = useState<string | null>(null);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const name = nameEdit ?? user?.firstName ?? "";

  const open = useCallback(async (body: Record<string, unknown> = {}) => {
    try {
      const token = await getToken();
      const { user: me } = await api<{ user: Me }>("/api/account", { method: "POST", token: token ?? undefined, body });
      router.replace(takeComeBack() ?? (!me.onboarded ? withChallenge("/onboarding", code) : code ? `/challenges?invite=${code}` : "/dashboard"));
    } catch (e) {
      setBusy(false);
      if (e instanceof ApiError && e.code === "terms_required") return setState("terms");
      setError(e instanceof ApiError && e.status === 429 ? "Too many tries. Wait a little and try again."
        : e instanceof ApiError && e.code === "accounts_unavailable" ? e.message : "Your account didn’t open. Check your connection and let’s try again.");
      setState((s) => (s === "terms" ? s : "failed"));
    }
  }, [getToken, router, code]);

  useEffect(() => {
    if (!isLoaded) return;
    if (!isSignedIn) return router.replace(withChallenge("/login", code));
    // State is set after the response arrives.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void open();
  }, [isLoaded, isSignedIn, open, router, code]);

  const begin = (e: FormEvent) => {
    e.preventDefault();
    if (!agree || busy) return;
    setBusy(true); setError(null);
    void open({ name, acceptTerms: true });
  };

  if (state === "terms") return (
    <>
      <Ask art={{ src: "/bodi/mood/mood-encourage.webp", w: 512, h: 512 }} title="Good, you’re here.">Two quick things before we start.</Ask>
      <form className="onb-start" onSubmit={begin}>
        <Field id="welcome-name" label="What should Bodi call you?" optional>
          <input id="welcome-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="given-name" placeholder="Your first name" />
        </Field>
        <label className="agree">
          <Checkbox checked={agree} onChange={(e) => setAgree(e.target.checked)} required />
          <span>I agree to Bodi’s <Link href="/terms" target="_blank">Terms of Service</Link> and <Link href="/privacy" target="_blank">Privacy Policy</Link>, and I’m 13 or older (or have a parent or guardian’s permission).</span>
        </label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <Button type="submit" variant="primary" size="lg" disabled={!agree} busy={busy}>{busy ? "Starting" : "Agree and continue"}</Button>
      </form>
    </>
  );
  if (state === "failed") return (
    <>
      <h1>That didn’t work.</h1>
      <p className="form-error" role="alert">{error}</p>
      <Button variant="primary" onClick={() => { setState("opening"); setError(null); void open(); }}>Try again</Button>
    </>
  );
  return <div className="app-loading" role="status"><i aria-hidden="true" /><span>Opening your workspace…</span></div>;
}
