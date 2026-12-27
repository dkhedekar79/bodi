"use client";
import Link from "next/link";
import { useState } from "react";
import type { Conns } from "../lib-client";
import { api } from "../lib-client";
import { Button, ButtonLink } from "../ui";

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
    <section className="settings-group" id="devices" aria-labelledby="devices-title">
      <h2 id="devices-title">Devices</h2>
      <div className="setting-row">
        <span><b>Chrome extension</b><small>{c.extensionPaired ? (c.extensionConnected ? "Connected and checking in." : "Paired, but Chrome looks closed.") : "Not connected."} <Link className="link" href="/onboarding?step=chrome">Set up Chrome</Link></small></span>
        {c.extensionPaired ? <Button variant="danger" size="sm" busy={busy} onClick={disconnect}>{busy ? "Disconnecting" : "Disconnect"}</Button>
          : <ButtonLink size="sm" href="/onboarding?step=chrome">Connect</ButtonLink>}
      </div>
      <div className="setting-row"><span><b>On your phone</b><small>Open usebodi.com in your phone’s browser, log in, then choose “Add to Home Screen” from the share or browser menu. The timer, your plan and your groups are all there.</small></span></div>
      {error && <p className="form-error" role="alert">That didn’t disconnect. Let’s try again.</p>}
    </section>
  );
}
