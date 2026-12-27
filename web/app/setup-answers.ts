"use client";
// What you told Bodi while setting up. The rules live in Chrome, so answers given before Chrome is connected wait in this
// browser and are handed over the first time the extension is seen. Nothing here goes to the server.
import { useEffect } from "react";
import { askExtension, useExtensionInstalled } from "./app-client";

export type Limit = "nudge" | "redirect" | "lock";
export type Work = "own" | "job" | "school" | "mix";
export interface Answers { work?: Work; limit?: Limit; /** Sites to keep off, and usual ones they said are fine. */ traps?: { on: string[]; off: string[] } }

const KEY = "bodi.setup", WAITING = "bodi.setup.waiting";
export function readAnswers(): Answers {
  try { return JSON.parse(localStorage.getItem(KEY) || "{}") as Answers; } catch { return {}; }
}
export function saveAnswers(patch: Answers) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...readAnswers(), ...patch })); localStorage.setItem(WAITING, "1"); } catch { /* storage off */ }
}
/** Hands waiting answers to the extension. An older one doesn't know them, so they keep waiting for the update. */
export async function sendAnswers() {
  try { if (localStorage.getItem(WAITING) !== "1") return; } catch { return; }
  const r = await askExtension("set_settings", { settings: readAnswers() }, 5000);
  if (r.ok && (r.data as { limit?: string } | undefined)?.limit) localStorage.removeItem(WAITING);
}
export function useSendAnswers() {
  const installed = useExtensionInstalled();
  useEffect(() => { if (installed) void sendAnswers(); }, [installed]);
}
