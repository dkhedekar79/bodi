"use client";
import { ArrowUp } from "lucide-react";
import Link from "next/link";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { chromeOnline, controls, useNow, type Live } from "./app-client";
import { ApiError } from "./lib-client";
import MessageText from "./lockin/message-text";

// ---------- chat ----------
interface Msg { id: string; from: "me" | "bodi" | "sys"; text: string; cmd?: string; at: number; }
const newMsg = (from: Msg["from"], text: string): Msg => ({ id: crypto.randomUUID(), from, text, at: Date.now() });

/** One quiet box to write in. Enter sends, Shift and Enter starts a new line, and it grows as you type. */
export function ChatComposer({ id, label, placeholder, send, value, onChange, onSend, max, disabled, busy, focus }: { id: string; label: string; placeholder: string; send: string; value: string; onChange: (v: string) => void; onSend: () => void; max: number; disabled?: boolean; busy?: boolean; focus?: boolean }) {
  const box = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => { const t = box.current; if (t) { t.style.height = "auto"; t.style.height = `${Math.min(t.scrollHeight, 144)}px`; } }, [value]);
  return (
    <form className="chat-form" onSubmit={(e) => { e.preventDefault(); onSend(); }}>
      <label className="sr-only" htmlFor={id}>{label}</label>
      <textarea id={id} ref={box} rows={1} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} disabled={disabled} maxLength={max} autoFocus={focus}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); onSend(); } }} />
      <button className="chat-send" aria-label={send} disabled={disabled || busy || !value.trim()}><ArrowUp size={18} strokeWidth={2} aria-hidden="true" /></button>
    </form>
  );
}

export default function Chat({ live }: { live: Live }) {
  const key = `bodi.chat.${live.session.id}`;
  // Mounted only in the browser (after the first data load), so storage is safe to read here.
  const [msgs, setMsgs] = useState<Msg[]>(() => { try { return JSON.parse(sessionStorage.getItem(key) || "[]"); } catch { return []; } });
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);
  const now = useNow();
  const online = chromeOnline(live.connections);
  const task = live.session.status === "active" || live.session.status === "break" ? live.session.task : "";
  // Bodi's replies (and failures) come from the live feed, matched to what we asked.
  const shown = useMemo(() => {
    const out: Msg[] = [];
    for (const m of msgs) {
      out.push(m);
      if (m.from !== "me" || !m.cmd || msgs.some((r) => r.from !== "me" && r.cmd === m.cmd)) continue;
      const reply = live.events.find((e) => e.type === "agent_reply" && e.data.commandId === m.cmd);
      const failed = live.events.find((e) => e.type === "command_acked" && e.data.id === m.cmd && e.data.status === "failed");
      if (reply) out.push({ id: reply.eventId, from: "bodi", text: String(reply.data.reply), cmd: m.cmd, at: Date.parse(reply.occurredAt) });
      else if (failed) out.push({ id: failed.eventId, from: "sys", text: "Bodi couldn’t finish that one. Try rephrasing it.", cmd: m.cmd, at: Date.parse(failed.occurredAt) });
      else if (now && now - m.at > 5 * 60_000) out.push({ id: `${m.cmd}-late`, from: "sys", text: "No answer from Chrome. Check it’s open and connected.", cmd: m.cmd, at: now });
    }
    return out;
  }, [msgs, live.events, now]);
  const waiting = shown.some((m) => m.from === "me" && m.cmd && !shown.some((r) => r.from !== "me" && r.cmd === m.cmd));
  useEffect(() => { if (shown.length) sessionStorage.setItem(key, JSON.stringify(shown.slice(-60))); }, [key, shown]);
  useEffect(() => { logRef.current?.scrollTo({ top: logRef.current.scrollHeight }); }, [shown.length, waiting]);

  const send = async (raw: string) => {
    const t = raw.replace(/\s+/g, " ").trim().slice(0, 500);
    if (!t || sending) return;
    const mine = newMsg("me", t);
    setMsgs((m) => [...m, mine]); setText(""); setSending(true);
    try {
      const { id } = await controls.ask(task ? `${t} (I'm working on: ${task})` : t);
      setMsgs((m) => m.map((x) => x.id === mine.id ? { ...x, cmd: id } : x));
    } catch (e) {
      const msg = e instanceof ApiError && e.status === 409 ? "Connect Chrome first so Bodi can do this for you." : e instanceof ApiError && e.status === 429 ? "That’s a lot of requests. Give it a minute." : "That didn’t send. Let’s try again.";
      setMsgs((m) => [...m, newMsg("sys", msg)]);
    } finally { setSending(false); }
  };
  const suggestions = task
    ? ["Open my notes for this", "Find a short video that explains this", "Close my distracting tabs", "Quiz me with one question"]
    : ["Open my notes", "Compare three tools for me", "What should I work on first?"];
  return (
    <section className="panel chat" aria-label="Chat with Bodi">
      <div className="chat-head">
        <div><strong>Bodi</strong><span>{online ? "Can open sites and find things for you" : "Offline: connect Chrome to chat"}</span></div>
      </div>
      <div className="chat-log" ref={logRef} aria-live="polite">
        {!shown.length && <p className="msg bodi">{online ? "What do you need? Try “Open my launch notes” or “Find a short video on pricing”." : "Connect the extension to ask me questions, open your work and set up your tabs."}</p>}
        {shown.map((m) => <p key={m.id} className={`msg ${m.from}`}>{m.from === "bodi" ? <MessageText text={m.text} /> : m.text}</p>)}
        {(waiting || sending) && <span className="typing" aria-label="Bodi is working"><i /><i /><i /></span>}
      </div>
      {online && !shown.length && <div className="chat-suggest">
        {suggestions.map((s) => <button key={s} type="button" onClick={() => void send(s)}>{s}</button>)}
      </div>}
      {!online && <p className="chat-off"><Link className="link" href="/onboarding?step=chrome">Connect Chrome</Link></p>}
      <ChatComposer id="chat-input" label="Message Bodi" placeholder={online ? "Ask Bodi, or tell him what to open" : "Connect Chrome to chat"} send="Send" value={text} onChange={setText} onSend={() => void send(text)} max={500} disabled={!online} busy={sending} />
    </section>
  );
}
