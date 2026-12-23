// Some models (seen with the ElevenLabs agent) answer with XML-style tool calls,
//   <invoke name="open_workspace"><parameter name="urls">["https://…"]</parameter></invoke>
// instead of the JSON object Bodi asks for. Rewrite that markup as {"actions":[…]} so the turn goes
// through the same validation as JSON, instead of failing and waiting on the next provider.
const INVOKE = /<invoke\s+name\s*=\s*"([^"]{1,60})"\s*>([\s\S]*?)<\/invoke>/g;
const PARAM = /<parameter\s+name\s*=\s*"([^"]{1,60})"\s*>([\s\S]*?)<\/parameter>/g;
const MAX_CALLS = 12;

function value(raw: string): unknown {
  const text = raw.trim();
  if (/^(?:[[{"]|-?\d|true$|false$|null$)/.test(text)) {
    try { return JSON.parse(text); } catch { /* plain text */ }
  }
  return text;
}

/** The markup as a JSON actions string, or null when the text has no tool calls. */
export function toolMarkupToJson(text: string): string | null {
  if (!text.includes("<invoke")) return null;
  const actions: { name: string; args: Record<string, unknown> }[] = [];
  for (const [, name, body] of text.matchAll(INVOKE)) {
    const args: Record<string, unknown> = {};
    for (const [, key, raw] of body.matchAll(PARAM)) args[key] = value(raw);
    actions.push({ name: name.trim(), args });
    if (actions.length >= MAX_CALLS) break;
  }
  return actions.length ? JSON.stringify({ actions }) : null;
}

/**
 * The first complete JSON object in a reply. Models sometimes carry on after it with stray words or a second
 * answer ("{…}I set up a doc"); those claim things that haven't happened yet, so they are dropped.
 */
export function firstJsonObject(text: string): string | null {
  const start = text.indexOf("{");
  if (start < 0) return null;
  let depth = 0, quoted = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === "\\") i++; else if (c === '"') quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return text.slice(start, i + 1);
  }
  return null;
}
