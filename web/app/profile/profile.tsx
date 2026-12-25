"use client";
import { useClerk, useUser } from "@clerk/nextjs";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ACCOUNTS, AccountPhoto, LogOutButton } from "../accounts";
import { AppShell, PageSkeleton } from "../app-shell";
import { minutesLabel, useLive, type Me, type Stats } from "../app-client";
import { api } from "../lib-client";
import "../auth.css";

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"];

export default function Profile() {
  const { me, reload } = useLive(10_000);
  const [stats, setStats] = useState<Stats | null>(null);
  const id = me?.id;
  useEffect(() => {
    if (!id) return;
    let stop = false;
    api<{ stats: Stats }>(`/api/history?tz=${new Date().getTimezoneOffset()}`).then((h) => { if (!stop) setStats(h.stats); }, () => undefined);
    return () => { stop = true; };
  }, [id]);
  if (!me) return <AppShell me={me} active="profile"><PageSkeleton kind="account" label="Loading profile" /></AppShell>;
  const since = new Date(me.memberSince).toLocaleDateString(undefined, { month: "long", year: "numeric" });
  const tiles = [
    ["Focus time", stats && minutesLabel(stats.totalMinutes), "past year"],
    ["Sessions", stats && String(stats.totalBlocks), "past year"],
    ["Streak", stats && `${stats.streakDays} day${stats.streakDays === 1 ? "" : "s"}`, "in a row"],
    ["This week", stats && minutesLabel(stats.weekMinutes), "last 7 days"],
  ] as const;
  return (
    <AppShell me={me} active="profile">
      <div className="logbook profile">
        <header className="profile-head">
          {ACCOUNTS && me.account ? <PhotoEditor name={me.name} /> : <Photo name={me.name} account={false} />}
          <div>
            <h1>{me.name || "Your profile"}</h1>
            <p className="start-hint">Using Bodi since {since}</p>
          </div>
        </header>
        <div className="stats">{tiles.map(([label, value, note]) => <div className="stat" key={label}><span>{label}</span><strong>{value ?? "–"}</strong><small>{note}</small></div>)}</div>
        <NameForm me={me} reload={reload} />
        {ACCOUNTS && (me.account ? <AccountPanel /> : (
          <section className="panel" aria-labelledby="save-title">
            <div className="panel-head"><h2 id="save-title">Save your progress</h2></div>
            <p className="start-hint">Your sessions only live in this browser. Create an account to keep them and open them anywhere.</p>
            <div className="profile-actions"><Link className="btn-main" href="/signup">Create account</Link><Link className="btn-quiet" href="/login">Log in</Link></div>
          </section>
        ))}
      </div>
    </AppShell>
  );
}

function Photo({ name, account }: { name: string; account: boolean }) {
  const initials = name.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  const face = initials || <Image src="/bodi/mood/mood-watch-256.webp" width={104} height={104} alt="" />;
  return <span className="profile-photo">{account ? <AccountPhoto>{face}</AccountPhoto> : face}</span>;
}

function PhotoEditor({ name }: { name: string }) {
  const { user } = useUser();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = async (file: File | null) => {
    if (!user) return;
    if (file && (!PHOTO_TYPES.includes(file.type) || file.size > 10_000_000)) return setError("Use a JPG, PNG, GIF or WebP under 10 MB.");
    setBusy(true); setError(null);
    try { await user.setProfileImage({ file }); await user.reload(); }
    catch { setError("Couldn’t update your photo. Try again."); }
    setBusy(false);
  };
  return (
    <div className="profile-photo-edit">
      <Photo name={name} account />
      <input ref={input} type="file" accept={PHOTO_TYPES.join()} hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void set(f); }} />
      <button type="button" className="link" disabled={!user || busy} onClick={() => input.current?.click()}>{busy ? "Saving…" : user?.hasImage ? "Change photo" : "Add photo"}</button>
      {user?.hasImage && !busy && <button type="button" className="link" onClick={() => void set(null)}>Remove</button>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  );
}

function NameForm({ me, reload }: { me: Me; reload: () => Promise<void> }) {
  const [edit, setEdit] = useState<string | null>(null);
  const [saved, setSaved] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const name = edit ?? me.name;
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setSaved("saving");
    try { await api("/api/me", { method: "PATCH", body: { name } }); await reload(); setEdit(null); setSaved("saved"); }
    catch { setSaved("failed"); }
  };
  return (
    <section className="panel" aria-labelledby="name-title">
      <div className="panel-head"><h2 id="name-title">Your name</h2></div>
      <form className="profile-name" onSubmit={save}>
        <div className="field"><label htmlFor="profile-name">What Bodi calls you</label>
          <input id="profile-name" value={name} onChange={(e) => { setEdit(e.target.value); setSaved("idle"); }} maxLength={80} autoComplete="given-name" placeholder="Optional" />
          <small>People in your groups see this too.</small></div>
        <button className="btn-main" disabled={saved === "saving" || name.trim() === me.name}>{saved === "saving" ? "Saving…" : saved === "saved" ? "Saved ✓" : "Save"}</button>
        {saved === "failed" && <p className="form-error" role="alert">Couldn’t save your name. Try again.</p>}
      </form>
    </section>
  );
}

function AccountPanel() {
  const { user } = useUser();
  const { openUserProfile } = useClerk();
  return (
    <section className="panel" aria-labelledby="login-title">
      <div className="panel-head"><h2 id="login-title">Your account</h2></div>
      <p className="start-hint">{user?.primaryEmailAddress ? <>Logged in as {user.primaryEmailAddress.emailAddress}</> : "Logged in"}</p>
      <div className="profile-actions">
        <button type="button" className="btn-quiet" disabled={!user} onClick={() => openUserProfile()}>Email, password and log-ins</button>
        <LogOutButton className="btn-quiet" />
      </div>
      <p className="start-hint">To delete your account and everything in it, go to <Link className="link" href="/account#delete">Settings</Link>.</p>
    </section>
  );
}
