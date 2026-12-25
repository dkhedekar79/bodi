"use client";
import Link from "next/link";
import { useState } from "react";
import { AppShell, PageSkeleton } from "../app-shell";
import { setStill, useStill } from "../alpine/environment";
import { Button, Dialog, PageHeader, SwitchRow } from "../ui";
import { askExtension, extensionVersion, useLive } from "../app-client";
import { api, ApiError } from "../lib-client";
import { planKey } from "../planner/plans";
import Devices from "../devices/devices";
import ServiceConnections from "./service-connections";
import GoogleDrivePanel from "./google-drive";
import AiUsagePanel from "./ai-usage";
import PersonalityPanel from "./personality";
import { BodiPetPanel, ExtensionSettings } from "./extension-settings";

export default function Account() {
  const { me, live, reload } = useLive(5000);
  const [busy, setBusy] = useState<string | null>(null);
  const [delErr, setDelErr] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const still = useStill();
  if (!me || !live) return <AppShell me={me} active="account"><div className="page is-settings"><PageSkeleton kind="settings" label="Loading settings" /></div></AppShell>;
  const owner = me.id;
  const what = me.account ? "Delete my account" : "Delete my data";
  const warning = `This permanently deletes ${me.account ? "your account, " : ""}your session history, local plan and settings, and disconnects your integrations and Chrome. It can’t be undone.`;

  const del = async () => {
    setBusy("delete"); setDelErr(null);
    try {
      await api("/api/me", { method: "DELETE", body: { confirm: "delete" } });
      try { localStorage.removeItem(planKey(owner)); } catch { /* Storage disabled */ }
      if (extensionVersion()) await askExtension("planner", { request: { op: "forget" } }, 3000);
      location.replace("/");
    } catch (err) {
      setDelErr(err instanceof ApiError && err.status === 429 ? "Too many tries. Wait a little and try again." : "That didn’t go through, and nothing was deleted. Let’s try again.");
      setBusy(null);
    }
  };
  const since = new Date(me.memberSince).toLocaleDateString(undefined, { month: "long", year: "numeric" });
  return (
    <AppShell me={me} active="account">
      <div className="page is-settings">
        <PageHeader title="Settings">Using Bodi since {since}.</PageHeader>
        <nav className="settings-nav" aria-label="Settings sections">
          <a href="#devices">Devices</a><a href="#google-drive">Connections</a><a href="#blocking">Blocking</a><a href="#bodi">Bodi</a>
          <a href="#screen">Background</a><a href="#persona-title">Personality</a><a href="#usage">AI usage</a><a href="#data">Your data</a>
        </nav>

        <Devices c={live.connections} reload={reload} />
        <GoogleDrivePanel />
        <ServiceConnections />
        <ExtensionSettings />
        <BodiPetPanel />
        <section className="settings-group" id="screen" aria-labelledby="screen-title">
          <h2 id="screen-title">Background</h2>
          <SwitchRow title="Keep the background still" note="Stops the slow drift of the clouds. Your device’s reduced motion setting does this too." checked={still} onChange={(e) => setStill(e.target.checked)} />
        </section>
        <PersonalityPanel saved={me.personality ?? ""} onSaved={reload} />

        <AiUsagePanel />

        <section className="settings-group" id="data" aria-labelledby="data-title">
          <h2 id="data-title">Your data</h2>
          <p className="start-hint">{me.account ? "Your sessions are saved to your account, so you can log in from any browser." : "Your sessions are linked to this browser by a private cookie, so clearing this site’s cookies starts you fresh."} You agreed to the <Link className="link" href="/terms">Terms of Service</Link> and <Link className="link" href="/privacy">Privacy Policy</Link> when you started. Your name, photo and log-in are on <Link className="link" href="/profile">your profile</Link>.</p>
        </section>

        <section className="settings-group" id="delete" aria-labelledby="delete-title">
          <h2 id="delete-title">{what}</h2>
          <div className="setting-row"><span><small>{warning}</small></span>
            <Button variant="danger" onClick={() => setConfirmDel(true)}>{what}…</Button></div>
        </section>
        {confirmDel && <Dialog title={`${what}?`} onClose={() => { if (!busy) { setConfirmDel(false); setDelErr(null); } }}>
          <p className="start-hint">{warning}</p>
          {delErr && <p className="form-error" role="alert">{delErr}</p>}
          <div className="dialog-actions">
            <Button disabled={!!busy} onClick={() => { setConfirmDel(false); setDelErr(null); }}>Keep everything</Button>
            <Button variant="solid-danger" busy={busy === "delete"} onClick={() => void del()}>{busy === "delete" ? "Deleting" : "Yes, delete everything"}</Button>
          </div>
        </Dialog>}
      </div>
    </AppShell>
  );
}
