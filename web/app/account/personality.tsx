"use client";
import Image from "next/image";
import { type ReactNode, useState } from "react";
import { api, ApiError } from "../lib-client";
import { Button, Field } from "../ui";

const MAX = 300;
const SAVED_FLASH_MS = 2000;

interface Preset { id: string; name: string; mood: string; text: string; sample: string }

// The stored value is the description itself, so the model reads plain words. "" is Bodi's default voice.
const PRESETS: Preset[] = [
  { id: "chill", name: "Chill friend", mood: "encourage", text: "", sample: "opened your draft, you’ve got this" },
  { id: "hype", name: "Hype coach", mood: "celebrate", text: "An upbeat hype coach: energetic, celebrates every win and keeps me moving.", sample: "LET’S GO! Draft open, 25 minutes on the clock." },
  { id: "calm", name: "Calm & minimal", mood: "sleepy", text: "Calm and minimal: as few words as possible, no emoji, just what happened.", sample: "Draft open. Timer: 25 min." },
  { id: "strict", name: "Strict coach", mood: "unimpressed", text: "A strict but fair coach: direct, no excuses, holds me to my plan.", sample: "Your draft is open. Phone down. 25 minutes, starting now." },
  { id: "playful", name: "Playful", mood: "amused", text: "Playful and witty: light jokes and banter, but still helpful and short.", sample: "Draft summoned. Your readers await." },
];

interface FormProps {
  saved: string;
  onSaved: () => void | Promise<void>;
  /** Onboarding: the button always continues, and only saves when something changed. */
  continueLabel?: string;
  /** Extra controls after the main button, e.g. "Skip for now". */
  extra?: ReactNode;
}

/** The preset cards, free-text box and save button, shared by Settings and onboarding. */
export function PersonalityForm({ saved, onSaved, continueLabel, extra }: FormProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);
  const text = draft ?? saved;
  const chosen = PRESETS.find((p) => p.text === text.trim());
  const dirty = text.trim() !== saved.trim();

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dirty && continueLabel) { await onSaved(); return; }
    setState("saving"); setError(null);
    try {
      await api("/api/me", { method: "PATCH", body: { personality: text } });
      await onSaved();
      setDraft(null); setState("saved");
      setTimeout(() => setState("idle"), SAVED_FLASH_MS);
    } catch (err) {
      setState("idle");
      setError(err instanceof ApiError && err.message !== err.code ? err.message : "That didn’t save. Let’s try again.");
    }
  };

  const label = state === "saving" ? "Saving" : continueLabel ?? (state === "saved" ? "Saved" : "Save personality");
  return (
    <form onSubmit={save} className="persona">
      <div className="persona-grid" role="radiogroup" aria-label="Personality">
        {PRESETS.map((p) => (
          <button key={p.id} type="button" role="radio" aria-checked={chosen?.id === p.id} className="persona-card" onClick={() => setDraft(p.text)}>
            <Image src={`/bodi/personality/${p.mood}.svg`} width={72} height={72} alt="" unoptimized />
            <strong>{p.name}</strong>
          </button>
        ))}
      </div>
      {chosen && <p className="persona-sample" aria-live="polite">“{chosen.sample}”</p>}
      <Field id="persona-text" label={chosen ? "Or describe your own" : "Your own personality"} hint={chosen?.id === "chill" ? "Bodi’s usual voice." : `${text.length}/${MAX}. Changes how Bodi sounds, not what it can do.`}>
        <textarea id="persona-text" rows={3} maxLength={MAX} value={text} onChange={(e) => setDraft(e.target.value)}
          placeholder="Talks like a football commentator, short texts, roots for me like it’s the cup final" />
      </Field>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="onb-actions">
        <Button type="submit" variant="primary" busy={state === "saving"} disabled={!continueLabel && !dirty}>{label}</Button>
        {extra}
      </div>
    </form>
  );
}

/** Settings → how Bodi sounds in texts and the lock-in chat. */
export default function PersonalityPanel({ saved, onSaved }: { saved: string; onSaved: () => Promise<void> }) {
  return (
    <section className="settings-group" aria-labelledby="persona-title">
      <h2 id="persona-title">Bodi’s personality</h2><p className="start-hint">How Bodi sounds when you chat.</p>
      <PersonalityForm saved={saved} onSaved={onSaved} />
    </section>
  );
}
