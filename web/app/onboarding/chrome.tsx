"use client";
// Connecting Bodi in Chrome: he is spotted and connected with one press, or a code from his popup is pasted in.
import { useCallback, useState, useSyncExternalStore, type FormEvent } from "react";
import { MIN_EXTENSION_VERSION, isExtensionOutdated } from "../../lib/extension-version";
import { askExtension, useExtensionInstalled, useNow } from "../app-client";
import { ArrowRight } from "../icons";
import { api, ApiError, type Conns } from "../lib-client";
import { Button } from "../ui";
import { Ask, Foot } from "./ask";

const ZIP = "/bodi-extension.zip";
const PEEK = { src: "/bodi/mood/mood-peek.webp", w: 512, h: 512 };
interface Code { pairingCode: string; pairingExpiresAt: string }

const PHONE = "(pointer:coarse) and (max-width:899px)";
const usePhone = () => useSyncExternalStore((f) => { const m = matchMedia(PHONE); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, () => matchMedia(PHONE).matches, () => false);

export function ChromeStep({ conns, done, onNext, onBack }: { conns: Conns | null; done: boolean; onNext: () => void; onBack?: () => void }) {
  const version = useExtensionInstalled();
  const phone = usePhone();
  const [adding, setAdding] = useState(false);
  const [code, setCode] = useState<Code | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const now = useNow();
  const connect = useCallback(async () => {
    setBusy(true); setError(null);
    try {
      const c = code && Date.parse(code.pairingExpiresAt) > now ? code : await api<Code>("/api/pair/code", { method: "POST" });
      setCode(c);
      const r = await askExtension("pair", { code: c.pairingCode });
      if (!r.ok) setError(r.error ?? "Chrome didn’t connect. Try again.");
    } catch (e) { setError(e instanceof ApiError ? e.message : "That didn’t reach Bodi. Try again."); }
    setBusy(false);
  }, [code, now]);

  if (done) return <>
    <Ask art={{ src: "/bodi/mood/mood-celebrate.webp", w: 512, h: 512 }} title="I’m in.">One last thing: pin me, so I’m one click away.</Ask>
    <PinHint />
    <Foot><Button variant="primary" size="lg" onClick={onNext}>{onBack ? "Continue" : "Done"}</Button></Foot>
  </>;
  if (phone) return <>
    <Ask art={PEEK} title="I do my best work on your computer.">Open usebodi.com in Chrome there to let me set up your work and keep the distractions out. The timer, your plan and your groups work here.</Ask>
    <Foot onBack={onBack}><Button variant="primary" size="lg" onClick={onNext}>{onBack ? "Continue" : "Okay"}</Button></Foot>
  </>;
  const old = !!version && isExtensionOutdated(version);
  return <>
    <Ask art={PEEK} title={version && !old ? "Found me. Shall we connect?" : "Let me into Chrome."}>
      {old ? `You have Bodi ${version}. Connecting needs ${MIN_EXTENSION_VERSION} or newer.` : version ? "Then I can open what you need and keep the distractions out." : "That’s where I open your work, do the first steps and close what pulls you away. Without it you still get the timer here."}</Ask>
    {version && !old ? <>
      {error && <p className="form-error" role="alert">{error}</p>}
      {conns?.extensionPaired && !conns.extensionConnected && <p className="onb-wait" role="status"><span className="spin" aria-hidden="true" />Connected. Waiting for Chrome to check in.</p>}
      <Foot onBack={onBack}><Button variant="primary" size="lg" busy={busy} onClick={() => void connect()}>{busy ? "Connecting" : "Connect this browser"}</Button></Foot>
      <details className="onb-more"><summary>Didn’t work? Use a code</summary><PasteCode /></details>
    </> : adding || old ? <div className="onb-install glass">
      <ol>
        <li><span><b>Download me</b> and unzip the folder.</span><a className="btn-main" data-size="sm" href={ZIP} download>Download</a></li>
        <li><span>Open <code>chrome://extensions</code> and switch on <b>Developer mode</b>, top right.</span></li>
        <li><span>{old ? <>Remove the old Bodi, press <b>Load unpacked</b> and pick the new <code>bodi-extension</code> folder.</> : <>Press <b>Load unpacked</b> and pick the <code>bodi-extension</code> folder. Keep it where it is: Chrome runs me from there.</>}</span></li>
      </ol>
      <p className="onb-wait" role="status"><span className="spin" aria-hidden="true" />{old ? "Reload this page once that’s done." : "I’ll pop up here by myself. If I don’t, click me in the toolbar and paste my code."}</p>
      {!old && <PasteCode />}
      <Foot onBack={() => (old ? onBack?.() : setAdding(false))}><Button variant="ghost" size="lg" onClick={onNext}>Continue without Chrome</Button></Foot>
    </div> : <Foot onBack={onBack}><Button variant="ghost" size="lg" onClick={onNext}>Not now</Button><Button variant="primary" size="lg" onClick={() => setAdding(true)}>Add me to Chrome<ArrowRight size={18} strokeWidth={2} aria-hidden="true" /></Button></Foot>}
  </>;
}

/** Chrome's own toolbar, drawn: the puzzle piece, then the pin. */
function PinHint() {
  return <ol className="onb-pin">
    <li><span aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M20 13h1.500a2 2 0 0 0 0-4H20V6.500A1.500 1.500 0 0 0 18.500 5H15V4a2.200 2.200 0 0 0-4.400 0v1H6.500A1.500 1.500 0 0 0 5 6.500V10h1a2.300 2.300 0 0 1 0 4.600H5v3.900A1.500 1.500 0 0 0 6.500 20h12a1.500 1.500 0 0 0 1.500-1.500z" /></svg></span>Click the puzzle piece in Chrome’s toolbar</li>
    <li><span aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round"><path d="M9 3h6M10 3v6l-3 4v2h10v-2l-3-4V3M12 15v6" /></svg></span>Press the pin next to Bodi</li>
  </ol>;
}

function PasteCode() {
  const [code, setCode] = useState("");
  const [claimedAt, setClaimedAt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const now = useNow();
  const late = claimedAt !== null && now - claimedAt > 25_000;
  const claim = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (code.replace(/[^a-z0-9]/gi, "").length !== 26) return setError("That’s not the whole code. Copy it from Bodi again.");
    setBusy(true); setError(null);
    try { await api("/api/pair/claim", { method: "POST", body: { pairingCode: code } }); setClaimedAt(Date.now()); }
    catch (err) { setError(err instanceof ApiError && err.status === 429 ? "Too many tries. Wait a few minutes." : "That didn’t reach Bodi. Try again."); }
    setBusy(false);
  };
  return <form className="paste-code" onSubmit={claim}>
    <label className="sr-only" htmlFor="paste-code">The code from Bodi’s popup</label>
    <input id="paste-code" className="inset" value={code} onChange={(e) => { setCode(e.target.value); setClaimedAt(null); setError(null); }} maxLength={64} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="Code from Bodi’s popup" />
    <Button type="submit" busy={busy} disabled={!code.trim()}>Connect</Button>
    {error && <p className="form-error" role="alert">{error}</p>}
    {claimedAt !== null && <p className="onb-wait" role="status">{late ? "Chrome hasn’t picked it up. Open Bodi from the toolbar, copy the code again and paste it here." : <><span className="spin" aria-hidden="true" />Connecting to Chrome…</>}</p>}
  </form>;
}
