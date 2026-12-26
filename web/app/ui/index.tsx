"use client";
// Bodi's shared interface parts. What each one is for, and when not to use it, is in DESIGN.md; /ui-kit shows them all in development.
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ButtonHTMLAttributes, type ComponentProps, type InputHTMLAttributes, type KeyboardEvent, type ReactNode } from "react";
import "./ui.css";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "solid-danger";
type Size = "sm" | "md" | "lg";
const VARIANTS: Record<Variant, string> = {
  primary: "btn-main", secondary: "btn-quiet", ghost: "btn-ghost", danger: "btn-quiet btn-danger", "solid-danger": "btn-main btn-solid-danger",
};
const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(" ");

interface Look { variant?: Variant; size?: Size }
export function Button({ variant = "secondary", size = "md", busy, className, children, disabled, type = "button", ...rest }: Look & { /** Working on it: shows a spinner and blocks a second press. */ busy?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type={type} className={cx(VARIANTS[variant], className)} data-size={size} disabled={disabled || busy} aria-busy={busy || undefined} {...rest}>{busy && <span className="spin" aria-hidden="true" />}{children}</button>;
}
export function ButtonLink({ variant = "secondary", size = "md", className, ...rest }: Look & ComponentProps<typeof Link>) {
  return <Link className={cx(VARIANTS[variant], className)} data-size={size} {...rest} />;
}
export function IconButton({ label, side, className, type = "button", ...rest }: { label: string; side?: "right" | "left" } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type={type} className={cx("icon-btn", className)} aria-label={label} data-tip={label} data-side={side} {...rest} />;
}

export function Field({ id, label, optional, hint, error, children }: { id: string; label: ReactNode; optional?: boolean; hint?: ReactNode; error?: ReactNode; children: ReactNode }) {
  return <div className="field"><label htmlFor={id}>{label}{optional && <span className="optional"> (optional)</span>}</label>{children}{hint && <small>{hint}</small>}{error && <p className="form-error" role="alert">{error}</p>}</div>;
}
export function Checkbox({ round, className, ...rest }: { round?: boolean } & Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  return <input type="checkbox" className={cx("check", className)} data-round={round || undefined} {...rest} />;
}
/** A settings row with its switch on the right. */
export function SwitchRow({ title, note, ...rest }: { title: ReactNode; note?: ReactNode } & Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "title">) {
  return <label className="setting-row"><span><b>{title}</b>{note && <small>{note}</small>}</span><input type="checkbox" role="switch" className="switch" {...rest} /></label>;
}
export function Segmented<T extends string | number>({ label, options, value, onChange }: { label: string; options: { id: T; label: string }[]; value: T; onChange: (id: T) => void }) {
  return <div className="seg" role="group" aria-label={label}>{options.map((o) => <button key={o.id} type="button" aria-pressed={o.id === value} onClick={() => onChange(o.id)}>{o.label}</button>)}</div>;
}

/** A button that opens a short list. Arrow keys move, Escape closes and gives focus back. */
export function Menu({ trigger, side = "bottom", children, className }: { trigger: (p: { "aria-haspopup": "menu"; "aria-expanded": boolean; onClick: () => void }) => ReactNode; side?: "top" | "bottom" | "end"; children: (close: () => void) => ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const items = () => [...root.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? []];
  useEffect(() => {
    if (!open) return;
    items()[0]?.focus({ preventScroll: true });
    const away = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    addEventListener("mousedown", away);
    return () => removeEventListener("mousedown", away);
  }, [open]);
  const keys = (e: KeyboardEvent) => {
    if (!open) return;
    if (e.key === "Escape") { e.stopPropagation(); setOpen(false); root.current?.querySelector("button")?.focus(); return; }
    if (e.key === "Tab") return setOpen(false);
    const list = items(), at = list.indexOf(document.activeElement as HTMLElement);
    const to = e.key === "ArrowDown" ? at + 1 : e.key === "ArrowUp" ? at - 1 : e.key === "Home" ? 0 : e.key === "End" ? list.length - 1 : null;
    if (to === null) return;
    e.preventDefault(); list[(to + list.length) % list.length]?.focus();
  };
  return <div className={cx("menu", className)} ref={root} onKeyDown={keys}>
    {trigger({ "aria-haspopup": "menu", "aria-expanded": open, onClick: () => setOpen((o) => !o) })}
    {open && <div className="menu-list" role="menu" data-side={side}>{children(() => setOpen(false))}</div>}
  </div>;
}

/** The browser's own modal: it holds focus and closes on Escape. Focus goes back to where it was. A sheet on phones. */
export function Dialog({ title, onClose, width, className, heading = true, children }: { title: string; onClose: () => void; width?: number; className?: string; /** Off when the contents bring their own heading. */ heading?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current, before = document.activeElement as HTMLElement | null;
    if (d && !d.open) { d.showModal(); d.querySelector<HTMLElement>("[data-first]")?.focus(); }
    return () => { d?.close(); before?.focus?.({ preventScroll: true }); };
  }, []);
  return <dialog ref={ref} className={cx("dialog", className)} aria-label={title} style={width ? { "--w": `${width}px` } as React.CSSProperties : undefined}
    onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>{heading && <h2>{title}</h2>}{children}</dialog>;
}

// ---------- toasts: short confirmations, with Undo where a change can be taken back ----------
interface ToastItem { id: number; text: string; action?: { label: string; run: () => void } }
let toasts: ToastItem[] = [];
let lastToast = 0;
const none: ToastItem[] = [];
const toastSubs = new Set<() => void>();
const setToasts = (next: ToastItem[]) => { toasts = next; toastSubs.forEach((f) => f()); };
export function toast(text: string, action?: ToastItem["action"]) {
  setToasts([...toasts.slice(-1), { id: ++lastToast, text, action }]);
}
const watchToasts = (f: () => void) => { toastSubs.add(f); return () => { toastSubs.delete(f); }; };
export function Toasts() {
  const list = useSyncExternalStore(watchToasts, () => toasts, () => none);
  return <div className="toasts" role="status" aria-live="polite">{list.map((t) => <Toast key={t.id} t={t} />)}</div>;
}
function Toast({ t }: { t: ToastItem }) {
  const [held, setHeld] = useState(false);
  const drop = useCallback(() => setToasts(toasts.filter((x) => x.id !== t.id)), [t.id]);
  useEffect(() => {
    if (held) return; // someone is reading it or about to press Undo
    const timer = setTimeout(drop, t.action ? 8000 : 4000);
    return () => clearTimeout(timer);
  }, [held, drop, t.action]);
  return <div className="toast" onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
    <span>{t.text}</span>{t.action ? <Button variant="ghost" size="sm" onClick={() => { t.action!.run(); drop(); }}>{t.action.label}</Button> : <span aria-hidden="true" />}</div>;
}

export function PageHeader({ title, children, actions }: { title: ReactNode; children?: ReactNode; actions?: ReactNode }) {
  return <header className="page-head"><div><h1>{title}</h1>{children && <p className="lede">{children}</p>}</div>{actions && <div className="page-actions">{actions}</div>}</header>;
}
export function Skeleton({ shape = "line", width = "100%", height }: { shape?: "line" | "title" | "block"; width?: string | number; height?: number }) {
  return <span className="skeleton" data-shape={shape} style={{ width, height }} />;
}
export function ProgressBar({ value, label }: { /** 0 to 1 */ value: number; label: string }) {
  return <div className="bar" role="progressbar" aria-label={label} aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${Math.min(1, Math.max(0, value)) * 100}%` }} /></div>;
}
export function EmptyState({ title, children, action, image }: { title: string; children?: ReactNode; action?: ReactNode; image?: ReactNode }) {
  return <div className="empty">{image}<strong>{title}</strong>{children && <span>{children}</span>}{action}</div>;
}
export function ErrorState({ title, children, onRetry }: { title: string; children?: ReactNode; onRetry?: () => void }) {
  return <div className="empty" role="alert"><strong>{title}</strong>{children && <span>{children}</span>}{onRetry && <Button onClick={onRetry}>Try again</Button>}</div>;
}
