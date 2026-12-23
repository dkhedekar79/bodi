"use client";
import Link from "next/link";
import { useState } from "react";
import type { Conns } from "../lib-client";
import { api } from "../lib-client";

export default function Devices({ c, reload }: { c: Conns; reload: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const disconnect = async () => {
    setBusy(true); setError(false);
    try {
      await api("/api/disconnect", { method: "POST", body: {} });
      await reload();
    } catch { setError(true); } finally { setBusy(false); }
  };
  return (
    <section className="panel" id="devices">
      <div className="panel-head">
        <h2>Devices</h2>
        <Link className="link" href="/onboarding">Setup checklist</Link>
      </div>
      {error && <p role="alert">Couldn’t disconnect. Please try again.</p>}
      <div className="device-row">
        <div><strong>Chrome extension</strong><span>{c.extensionPaired ? (c.extensionConnected ? "Connected and checking in" : "Paired, but Chrome looks closed") : "Not connected"}</span></div>
        {c.extensionPaired ? <button className="btn-quiet btn-danger" disabled={busy} onClick={disconnect}>{busy ? "Disconnecting…" : "Disconnect"}</button>
          : <Link className="btn-quiet" href="/onboarding?step=chrome">Connect</Link>}
      </div>
    </section>
  );
}
