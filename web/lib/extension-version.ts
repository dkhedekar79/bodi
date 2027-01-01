// Oldest extension that can pair with this site and run the agent's tools.
export const MIN_EXTENSION_VERSION = "0.2.0";
/** First extension that can hold calendars and the planner. */
export const PLANNER_EXTENSION = "0.4.0";
/** First extension that can count up. An older one would run a stopwatch as a 90-minute timer. */
export const STOPWATCH_EXTENSION = "0.10.0";

function parts(version: string): number[] | null {
  if (!/^\d+(\.\d+)*$/.test(version)) return null;
  return version.split(".").map(Number);
}

/** True when the installed extension is too old for onboarding. Unreadable versions are allowed. */
export function isExtensionOutdated(version: string, min: string = MIN_EXTENSION_VERSION): boolean {
  const have = parts(version), need = parts(min);
  if (!have || !need) return false;
  for (let i = 0; i < Math.max(have.length, need.length); i++) {
    const a = have[i] ?? 0, b = need[i] ?? 0;
    if (a !== b) return a < b;
  }
  return false;
}
