"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { setStill, useStill } from "../alpine/environment";
import { AppShell, PageSkeleton } from "../app-shell";
import { Button, Dialog, PageHeader, SwitchRow } from "../ui";
import { askExtension, extensionVersion, useLive } from "../app-client";
import { api, ApiError } from "../lib-client";
import { planKey } from "../planner/plans";
import Devices from "../devices/devices";
import ServiceConnections from "./service-connections";
import GoogleDrivePanel from "./google-drive";
import AiUsagePanel from "./ai-usage";
import PersonalityPanel from "./personality";
import { AgentsPanel } from "./agents-panel";
import { PlanPanel } from "./plan-panel";
import { You } from "./you";
import { BodiPetPanel, ExtensionSettings } from "./extension-settings";

const TABS = [
  { id: "you", label: "You", holds: [] }, { id: "bodi", label: "Bodi", holds: ["persona-title", "on-screen"] }, { id: "focus", label: "Focus", holds: ["blocking"] },
  { id: "plan", label: "Plan", holds: [] },
  { id: "connections", label: "Connections", holds: ["devices", "google-drive", "work-connections", "agents"] }, { id: "data", label: "Your data", holds: ["usage", "download", "delete"] },
] as const;
type Tab = typeof TABS[number]["id"];
/** Links into Settings name a tab or something in one. Coming back from connecting a service lands on Connections. */
function tabFromUrl(): Tab {
  const id = location.hash.slice(1);
  const q = new URLSearchParams(location.search);
  return TABS.find((t) => t.id === id || (t.holds as readonly string[]).includes(id))?.id ?? (q.has("paid") ? "plan" : q.has("drive") || q.has("connection") ? "connections" : "you");
}
function useTab() {
  const [tab, setTab] = useState<Tab>("you");
  useEffect(() => {
    const read = () => setTab(tabFromUrl());
    read();
    addEventListener("hashchange", read);
    return () => removeEventListener("hashchange", read);
  }, []);
  return [tab, (t: Tab) => { history.replaceState(history.state, "", `#${t}`); setTab(t); }] as const;
}
function Tabs({ shown, onPick }: { shown: Tab; onPick: (t: Tab) => void }) {
  // On a phone the row is wider than the screen: keep the open tab in sight.
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = row.current, tab = document.getElementById(`tab-${shown}`);
    if (el && tab) el.scrollLeft = tab.offsetLeft - (el.clientWidth - tab.offsetWidth) / 2;
  }, [shown]);
  return <div ref={row} className="tabs glass" role="tablist" aria-label="Settings" onKeyDown={(e) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    const next = TABS[(TABS.findIndex((t) => t.id === shown) + step + TABS.length) % TABS.length].id;
    onPick(next); document.getElementById(`tab-${next}`)?.focus();
  }}>{TABS.map((t) => <button key={t.id} id={`tab-${t.id}`} type="button" role="tab" aria-selected={t.id === shown} tabIndex={t.id === shown ? 0 : -1} onClick={() => onPick(t.id)}>{t.label}</button>)}</div>;
}

export default function Account() {
  const { me, live, reload } = useLive(5000);
  const [busy, setBusy] = useState<string | null>(null);
  const [delErr, setDelErr] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const still = useStill();
  const [shown, pick] = useTab();
  if (!me || !live) return <AppShell me={me} active="account"><div className="page is-settings"><PageSkeleton kind="settings" label="Loading settings" /></div></AppShell>;
  const owner = me.id;
  const what = me.account ? "Delete my account" : "Delete my data";
  const warning = `This permanently deletes ${me.account ? "your account, " : ""}your session history, local plan and settings, ${me.plan?.billing === "month" || me.plan?.billing === "year" ? "cancels Pro straight away, " : ""}and disconnects your integrations and Chrome. It can’t be undone.`;

  const del = async () => {
    setBusy("delete"); setDelErr(null);
    try {
      await api("/api/me", { method: "DELETE", body: { confirm: "delete" } });
      try { localStorage.removeItem(planKey(owner)); } catch { /* Storage disabled */ }
      if (extensionVersion()) await askExtension("planner", { request: { op: "forget" } }, 3000);
      location.replace("/");
    } catch (err) {
      setDelErr(err instanceof ApiError && err.status === 502 ? "Your subscription couldn’t be cancelled just now, so nothing was deleted. Let’s try again." : err instanceof ApiError && err.status === 429 ? "Too many tries. Wait a little and try again." : "That didn’t go through, and nothing was deleted. Let’s try again.");
      setBusy(null);
    }
  };
  return (
    <AppShell me={me} active="account">
      <div className="page is-settings">
        <PageHeader title="Settings" />
        <Tabs shown={shown} onPick={pick} />
        <div className="sheet" role="tabpanel" aria-label={TABS.find((t) => t.id === shown)!.label}>
          {shown === "you" && <You me={me} reload={reload} />}
          {shown === "bodi" && <>
            <PersonalityPanel saved={me.personality ?? ""} onSaved={reload} />
            <BodiPetPanel />
            <SwitchRow title="Keep the background still" note="Stops the lanterns drifting. Your device’s reduced motion setting does this too." checked={still} onChange={(e) => setStill(e.target.checked)} />
          </>}
          {shown === "focus" && <ExtensionSettings pro={me.plan?.pro !== false} />}
          {shown === "plan" && <PlanPanel reload={reload} />}
          {shown === "connections" && <>
            <Devices c={live.connections} reload={reload} />
            <GoogleDrivePanel />
            <ServiceConnections />
            <AgentsPanel />
          </>}
          {shown === "data" && <>
            <section className="settings-group" id="data" aria-labelledby="data-title">
              <h2 id="data-title">Your data</h2>
              <p className="start-hint">{me.account ? "Your sessions are saved to your account, so you can log in from any browser." : "Your sessions are linked to this browser by a private cookie, so clearing this site’s cookies starts you fresh."} You agreed to the <Link className="link" href="/terms">Terms of Service</Link> and <Link className="link" href="/privacy">Privacy Policy</Link> when you started.</p>
            </section>
            <section className="settings-group" id="download" aria-labelledby="download-title">
              <h2 id="download-title">Download it</h2>
              <p className="start-hint">One file with your sessions, tasks, groups and everything else this site keeps about you.</p>
              <div><a className="btn-quiet" href="/api/me/export" download>Download my data</a></div>
            </section>
            <AiUsagePanel />
            <section className="settings-group" id="delete" aria-labelledby="delete-title">
              <h2 id="delete-title">{what}</h2>
              <p className="start-hint">{warning}</p>
              <div><Button variant="danger" onClick={() => setConfirmDel(true)}>{what}…</Button></div>
            </section>
          </>}
        </div>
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
