"use client";
import { Pause, Settings } from "lucide-react";
import { useState } from "react";
import { ChatComposer } from "../chat";
import { FocusTimer } from "../focus-timer";
import { Button, Checkbox, Dialog, EmptyState, ErrorState, Field, IconButton, Menu, PageHeader, ProgressBar, Segmented, Skeleton, SwitchRow, toast, Toasts } from "../ui";
import "../app.css";

const COLOURS = ["background-deep", "background-primary", "surface-base", "surface-raised", "surface-elevated", "surface-selected", "text-primary", "text-secondary", "text-tertiary", "brand-primary", "brand-muted", "warm-primary", "success", "warning", "error"];

export default function Kit() {
  const [length, setLength] = useState(25);
  const [on, setOn] = useState(true);
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  return (
    <main className="page" style={{ padding: "48px 24px 96px" }}>
      <PageHeader title="UI kit" actions={<Button variant="ghost">An action</Button>}>What pages are built from. Rules for each part are in DESIGN.md.</PageHeader>
      <section className="settings-group"><h2>Colour</h2>
        <ul style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(150px,1fr))", gap: 12 }}>{COLOURS.map((c) => <li key={c} style={{ fontSize: 13 }}><i style={{ display: "block", height: 48, borderRadius: 12, background: `var(--${c})`, border: "1px solid var(--border-default)" }} />{c}</li>)}</ul></section>
      <section className="settings-group"><h2>Buttons</h2>
        <div className="setting-actions"><Button variant="primary">Primary</Button><Button>Secondary</Button><Button variant="ghost">Ghost</Button><Button variant="danger">Danger</Button><Button variant="solid-danger">Confirm danger</Button></div>
        <div className="setting-actions"><Button variant="primary" size="lg">Large</Button><Button size="sm">Small</Button><Button variant="primary" disabled>Not yet</Button><Button busy>Saving</Button><IconButton label="Pause"><Pause size={19} strokeWidth={1.7} aria-hidden="true" /></IconButton></div></section>
      <section className="settings-group"><h2>Fields and choices</h2>
        <Field id="kit-a" label="A label that stays" hint="A hint, when it helps."><input id="kit-a" placeholder="Write the first paragraph" /></Field>
        <Field id="kit-b" label="With a problem" error="That code has expired. Ask for a new one."><input id="kit-b" defaultValue="ABCD-1234" /></Field>
        <div className="setting-actions"><Segmented label="Length" value={length} onChange={setLength} options={[25, 45, 60].map((m) => ({ id: m, label: `${m} min` }))} /><Checkbox aria-label="Square" defaultChecked /><Checkbox round aria-label="Round, for tasks" defaultChecked /></div>
        <SwitchRow title="A setting" note="What it changes, in a sentence." checked={on} onChange={(e) => setOn(e.target.checked)} /></section>
      <section className="settings-group"><h2>Overlays</h2>
        <div className="setting-actions"><Button onClick={() => setOpen(true)}>Dialog</Button>
          <Menu trigger={(p) => <Button {...p}><Settings size={17} aria-hidden="true" />Menu</Button>}>{(close) => ["First", "Second"].map((x) => <button key={x} type="button" role="menuitem" onClick={close}>{x}</button>)}</Menu>
          <Button onClick={() => toast("That’s one less thing to think about.", { label: "Undo", run: () => undefined })}>Toast</Button></div>
        {open && <Dialog title="Delete this group?" onClose={() => setOpen(false)}><p className="start-hint">Says what goes, and that it can’t be undone.</p><div className="dialog-actions"><Button onClick={() => setOpen(false)}>Keep it</Button><Button variant="solid-danger" onClick={() => setOpen(false)}>Delete it</Button></div></Dialog>}</section>
      <section className="settings-group"><h2>Timer and progress</h2><FocusTimer time="24:59" done={.35} /><ProgressBar value={.6} label="Example" /></section>
      <section className="settings-group"><h2>Chat</h2><p className="msg bodi">Bodi’s words sit on the page.</p><ChatComposer id="kit-chat" label="Message" placeholder="Ask Bodi" send="Send" value={text} onChange={setText} onSend={() => setText("")} max={500} /></section>
      <section className="settings-group"><h2>Loading, empty, error</h2><div className="page-skeleton"><Skeleton shape="title" width="40%" /><Skeleton /><Skeleton shape="block" height={52} /></div>
        <EmptyState title="Nothing here yet">Says what will appear, and the way to start.</EmptyState><ErrorState title="That didn’t load." onRetry={() => undefined}>Check your connection and let’s try again.</ErrorState></section>
      <Toasts />
    </main>
  );
}
