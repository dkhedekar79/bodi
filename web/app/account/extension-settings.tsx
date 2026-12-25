"use client";
// Settings that live in the Chrome extension (blocking rules, AI page checks), edited here
// through the extension bridge. They stay in that browser; nothing here is sent to the Bodi server.
import Link from "next/link";
import { useEffect, useState } from "react";
import { askExtension, useExtensionInstalled } from "../app-client";
import { Button, Field, SwitchRow } from "../ui";
import { setPetHidden, usePetHidden } from "../bodi-pet";

interface ExtSettings { alwaysAllow: string[]; alwaysBlock: string[]; smartAI: boolean; petEnabled?: boolean; }

export function BodiPetPanel() {
  const siteHidden = usePetHidden();
  const installed = useExtensionInstalled();
  const [extOff, setExtOff] = useState(false);
  useEffect(() => {
    if (!installed) return;
    void askExtension("get_settings", {}, 5000).then((r) => setExtOff((r.data as ExtSettings | undefined)?.petEnabled === false));
  }, [installed]);
  const hidden = siteHidden || extOff;
  return (
    <section className="settings-group" id="bodi">
      <h2>Bodi on screen</h2>
      <SwitchRow title="Show Bodi on screen" note={<>{installed ? "On this site and on every tab in Chrome." : "On this site. Add the Chrome extension to have Bodi on every tab."} Drag him anywhere, click to chat, or hover to see today’s focus time.</>}
        checked={!hidden} onChange={(e) => { setPetHidden(!e.target.checked); setExtOff(!e.target.checked); }} />
    </section>
  );
}

export function ExtensionSettings() {
  const installed = useExtensionInstalled();
  const [s, setS] = useState<ExtSettings | null>(null);
  const [allow, setAllow] = useState("");
  const [block, setBlock] = useState("");
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!installed) return;
    let off = false;
    void askExtension("get_settings", {}, 5000).then((r) => {
      if (off) return;
      if (!r.ok || !r.data) return setLoadError(r.error || "Reload this page to reconnect the extension.");
      const d = r.data as ExtSettings;
      setS(d); setAllow(d.alwaysAllow.join("\n")); setBlock(d.alwaysBlock.join("\n"));
    });
    return () => { off = true; };
  }, [installed]);

  const save = async (patch: Partial<ExtSettings> & { allowText?: string; blockText?: string }) => {
    setState("saving");
    const r = await askExtension("set_settings", { settings: patch }, 5000);
    if (!r.ok || !r.data) return setState("error");
    const d = r.data as ExtSettings;
    setS(d); setAllow(d.alwaysAllow.join("\n")); setBlock(d.alwaysBlock.join("\n"));
    setState("saved"); setTimeout(() => setState("idle"), 1800);
  };

  return (
    <section className="settings-group" id="blocking">
      <h2>Blocking</h2>
      {!installed ? (
        <p className="start-hint">Blocking rules are kept by the Bodi Chrome extension. Open this page in Chrome with the extension installed to change them. <Link className="link" href="/onboarding?step=chrome">Set up Chrome</Link></p>
      ) : loadError ? <p className="form-error" role="alert">{loadError}</p> : !s ? <p className="start-hint">Loading your extension settings…</p> : <>
        <p className="start-hint">During a focus block Bodi reads what each page is about and how you’re using it, then blocks pages that pull you off task. YouTube Shorts is blocked by default; YouTube videos that fit your task stay open.</p>
        <SwitchRow title="Ask Bodi’s AI about unclear pages" note="Sends only the page title, search and channel for pages the local rules can’t decide." checked={s.smartAI} onChange={(e) => void save({ smartAI: e.target.checked })} />
        <div className="lists">
          <Field id="always-allow" label="Always allow">
            <textarea id="always-allow" rows={5} spellCheck={false} value={allow} onChange={(e) => setAllow(e.target.value)} placeholder="khanacademy.org" /></Field>
          <Field id="always-block" label="Always block">
            <textarea id="always-block" rows={5} spellCheck={false} value={block} onChange={(e) => setBlock(e.target.value)} placeholder={"tiktok.com\nyoutube.com/shorts"} /></Field>
        </div>
        <p className="start-hint">One site per line. Add a path to block part of a site, like youtube.com/shorts.</p>
        <div className="setting-actions">
          <Button busy={state === "saving"} onClick={() => void save({ allowText: allow, blockText: block })}>{state === "saving" ? "Saving" : state === "saved" ? "Saved" : "Save lists"}</Button>
          {state === "error" && <span className="form-error" role="alert">That didn’t save. Reload the page and let’s try again.</span>}
        </div>
      </>}
    </section>
  );
}
