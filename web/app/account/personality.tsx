"use client";
import Image from "next/image";
import { useState } from "react";
import { api, ApiError } from "../lib-client";
import { Button, Field } from "../ui";

const MAX = 300;
const SAVED_FLASH_MS = 2000;

interface Preset { id: string; name: string; mood: string; text: string; sample: string }

// The stored value is the description itself, so the model reads plain words. "" is Bodi's default voice.
export const PRESETS: Preset[] = [
  { id: "chill", name: "Chill friend", mood: "encourage", text: "", sample: "opened your draft, you’ve got this" },
  { id: "hype", name: "Hype coach", mood: "celebrate", text: "An upbeat hype coach: energetic, celebrates every win and keeps me moving.", sample: "LET’S GO! Draft open, 25 minutes on the clock." },
  { id: "calm", name: "Calm & minimal", mood: "sleepy", text: "Calm and minimal: as few words as possible, no emoji, just what happened.", sample: "Draft open. Timer: 25 min." },
  { id: "strict", name: "Strict coach", mood: "unimpressed", text: "A strict but fair coach: direct, no excuses, holds me to my plan.", sample: "Your draft is open. Phone down. 25 minutes, starting now." },
  { id: "playful", name: "Playful", mood: "amused", text: "Playful and witty: light jokes and banter, but still helpful and short.", sample: "Draft summoned. Your readers await." },
];

/** Settings: how Bodi sounds in the chat. */
export default function PersonalityPanel({ saved, onSaved }: { saved: string; onSaved: () => Promise<void> }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);
  const text = draft ?? saved;
  const chosen = PRESETS.find((p) => p.text === text.trim());
  const own = writing || !chosen;

  const save = async (next: string) => {
    setDraft(next); setState("saving"); setError(null);
    try {
      await api("/api/me", { method: "PATCH", body: { personality: next } });
      await onSaved();
      setDraft(null); setState("saved");
      setTimeout(() => setState("idle"), SAVED_FLASH_MS);
    } catch (err) {
      setState("idle");
      setError(err instanceof ApiError && err.message !== err.code ? err.message : "That didn’t save. Try again.");
    }
  };
  return (
    <section className="settings-group persona" aria-labelledby="persona-title">
      <h2 id="persona-title">How Bodi talks to you</h2>
      <div className="voices" role="radiogroup" aria-label="Bodi’s voice">{PRESETS.map((p) => (
        <button key={p.id} type="button" role="radio" aria-checked={!writing && chosen?.id === p.id} onClick={() => { setWriting(false); void save(p.text); }}>
          <Image src={`/bodi/mood/mood-${p.mood}-256.webp`} width={256} height={256} alt="" /><b>{p.name}</b></button>))}</div>
      <p className="persona-said" aria-live="polite">{state === "saved" ? "Saved." : !own && chosen ? `“${chosen.sample}”` : ""}</p>
      {own ? <form className="persona" onSubmit={(e) => { e.preventDefault(); void save(text.trim()); }}>
        <Field id="persona-text" label="In your own words" hint={`${text.length}/${MAX}. Changes how Bodi sounds, not what he can do.`}>
          <textarea id="persona-text" rows={3} maxLength={MAX} value={text} onChange={(e) => setDraft(e.target.value)} placeholder="Talks like a football commentator, keeps it short, roots for me like it’s the cup final" /></Field>
        <div><Button type="submit" busy={state === "saving"} disabled={text.trim() === saved.trim()}>Save</Button></div>
      </form> : <div><Button variant="ghost" size="sm" onClick={() => setWriting(true)}>Describe your own</Button></div>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </section>
  );
}
