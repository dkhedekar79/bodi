"use client";
import { CalendarDays, ChartColumn, Ellipsis, FileText, House, ListChecks, MessageSquareWarning, Settings, Shield, Timer, User, UserPlus, Users } from "./icons";
import { Brand } from "./brand";
import Image from "next/image";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { pendingOf, useAgents, useAgentSync } from "./agents";
import { ACCOUNTS, AccountPhoto, AccountWatch, LogOutButton } from "./accounts";
import { type Me } from "./app-client";
import BodiPet from "./bodi-pet";
import { usePlanSync } from "./planner/plans";
import { Backdrop } from "./scenery";
import { useSendAnswers } from "./setup-answers";
import { Dialog, Menu, Skeleton, Toasts } from "./ui";
import "./app.css";
import "./pages.css";
import "./auth.css";

const pages = [
  ["dashboard", "Home", House], ["planner", "Planner", CalendarDays], ["lockin", "Focus", Timer], ["progress", "Progress", ChartColumn], ["challenges", "Groups", Users],
] as const;
type View = typeof pages[number][0] | "account";
/** These paint the valley themselves, with something in it. Everywhere else it is the view behind the page. */
const OWN_SCENE = new Set<View | undefined>(["dashboard", "lockin"]);
const ICON = { size: 19, strokeWidth: 1.7, "aria-hidden": true } as const;

/** The frame around every app page. `bare` takes everything but the page away, for deep focus. */
export function AppShell({ me, active, children, bare = false }: { me: Me | null; active?: View; children: ReactNode; bare?: boolean }) {
  usePlanSync(me?.id);
  useSendAnswers();
  useAgentSync(me?.onboarded ? me.id : undefined);
  const { waiting, fresh } = pendingOf(useAgents());
  const news = waiting.length + fresh.length;
  const mark = (id: string) => (id === "planner" && news > 0 ? <em className="nav-mark"><span className="sr-only">, {news} from your agents</span></em> : null);
  const [more, setMore] = useState(false);
  const initials = me?.name ? me.name.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase() : "";
  const face = initials || <Image src="/bodi/mood/mood-watch-256.webp" width={32} height={32} alt="" />;
  const avatar = <span className="avatar">{ACCOUNTS && me?.account ? <AccountPhoto>{face}</AccountPhoto> : face}</span>;
  const links = (role: "menuitem" | undefined, close: () => void) => <>
    <Link role={role} href="/account#you" onClick={close}><User {...ICON} />Your account</Link>
    <Link role={role} href="/account#bodi" onClick={close}><Settings {...ICON} />Settings</Link>
    <Link role={role} href="/onboarding" onClick={close}><ListChecks {...ICON} />Run the welcome again</Link>
    <Link role={role} href="/feedback" onClick={close}><MessageSquareWarning {...ICON} />Tell Bodi what went wrong</Link>
    <hr />
    <Link role={role} href="/terms" onClick={close}><FileText {...ICON} />Terms</Link>
    <Link role={role} href="/privacy" onClick={close}><Shield {...ICON} />Privacy</Link>
    {ACCOUNTS && me && (me.account ? <LogOutButton role={role} /> : <Link role={role} href="/signup" onClick={close}><UserPlus {...ICON} />Create account</Link>)}
  </>;
  return (
    <div className="app" data-view={active} data-bare={bare || undefined}>
      {!OWN_SCENE.has(active) && <Backdrop />}
      <a className="skip-link" href="#main">Skip to the page</a>
      <aside className="sidebar" inert={bare}>
        <Link className="app-brand" href="/dashboard" aria-label="Bodi home"><Brand /></Link>
        <nav className="side-nav" aria-label="App">
          {pages.map(([id, title, Icon]) => <Link key={id} href={`/${id}`} aria-current={active === id ? "page" : undefined}><Icon {...ICON} /><span>{title}</span>{mark(id)}</Link>)}
        </nav>
        <div className="side-nav side-foot">
          <Link href="/account" aria-current={active === "account" ? "page" : undefined}><Settings {...ICON} /><span>Settings</span></Link>
          <Menu side="top" trigger={(p) => <button type="button" className="side-me" aria-label="Your menu" {...p}>
            {avatar}<span>You</span></button>}>
            {(close) => links("menuitem", close)}
          </Menu>
        </div>
      </aside>
      <header className="topbar" inert={bare}><Link className="app-brand" href="/dashboard" aria-label="Bodi home"><Brand /></Link></header>
      <main className="app-main" id="main" tabIndex={-1}>{children}</main>
      <nav className="tabbar" aria-label="App" inert={bare}>
        {pages.slice(0, 4).map(([id, title, Icon]) => <Link key={id} href={`/${id}`} aria-current={active === id ? "page" : undefined}><Icon {...ICON} size={21} /><span>{title}</span>{mark(id)}</Link>)}
        <button type="button" aria-haspopup="dialog" data-current={active === "challenges" || active === "account" || undefined} onClick={() => setMore(true)}><Ellipsis {...ICON} size={21} /><span>More</span></button>
      </nav>
      {more && <Dialog title={me?.name || "More"} onClose={() => setMore(false)}><div className="menu-list more-list">
        <Link href="/challenges" onClick={() => setMore(false)}><Users {...ICON} />Groups</Link>{links(undefined, () => setMore(false))}</div></Dialog>}
      {me?.onboarded && <BodiPet seat={active === "dashboard" || active === "lockin"} />}
      <Toasts />
      {ACCOUNTS && me?.account && <AccountWatch />}
    </div>
  );
}

export function Spinner({ label = "Loading" }: { label?: string }) {
  return <div className="app-loading" role="status"><i aria-hidden="true" /><span>{label}…</span></div>;
}

/** The shape of the page that is on its way, so nothing jumps when it arrives. */
export function PageSkeleton({ kind, label }: { kind: "home" | "focus" | "list" | "settings"; label: string }) {
  return (
    <div className={`page-skeleton is-${kind}`} role="status">
      <span className="sr-only">{label}…</span>
      {kind === "home" ? <>
        <Skeleton width="min(300px,70%)" /><Skeleton shape="title" width="min(640px,90%)" /><Skeleton shape="title" width="min(420px,70%)" /><Skeleton shape="block" width="min(480px,100%)" height={56} /></> : kind === "focus" ? <><Skeleton shape="block" width="min(420px,80%)" height={120} /><Skeleton shape="block" width="min(560px,100%)" height={190} /></> : <>
        <Skeleton shape="title" width="min(320px,70%)" /><Skeleton width="min(420px,90%)" />
        <Skeleton shape="block" height={64} />
        {[0, 1, 2].map((i) => <Skeleton key={i} shape="block" height={52} />)}</>}
    </div>
  );
}

export function DeviceChips({ conns }: { conns: { extensionConnected: boolean; extensionPaired: boolean; } | null }) {
  if (!conns) return null;
  const chrome = conns.extensionPaired && conns.extensionConnected;
  return <p className="device-chip" data-on={chrome}>{chrome ? "Chrome connected" : conns.extensionPaired ? "Chrome offline" : "Chrome not set up"}</p>;
}
