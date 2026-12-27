import type { Limit } from "../setup-answers";

/** How far Bodi may go when you drift, with him showing it. */
export const LIMITS: { id: Limit; title: string; note: string; art: string; w: number; h: number }[] = [
  { id: "nudge", title: "Just nudge me", note: "I say something. You decide.", art: "/scenes/bodi-lean.webp", w: 879, h: 715 },
  { id: "redirect", title: "Close it", note: "Second time, I shut the tab and take you back.", art: "/scenes/bodi-push.webp", w: 900, h: 825 },
  { id: "lock", title: "Lock it", note: "Third time, it’s shut until you’re done. You can still ask me.", art: "/scenes/bodi-lock.webp", w: 400, h: 620 },
];
