// The three AI calls. Each takes already-validated input and returns {data, usage, model}
// or throws AiFail with a friendly line for the user.
import {
  MODELS, INPUT_CAPS, MAX_TOKENS, EFFORT, LINES,
} from './config.js';
import {
  PERSONA, CLASSIFY_SYSTEM, CLASSIFY_SCHEMA, OUTLINE_SYSTEM, PLAN_SYSTEM,
} from './prompts.js';
import { toolDefs, CHAT_TOOLS, PLAN_TOOLS } from './tools.js';

export class AiFail extends Error {
  constructor(code, line, detail) { super(code); this.code = code; this.line = line; this.detail = detail; }
}

const cache = { type: 'ephemeral' };
const clip = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

// A short look at what the model actually said, for the error log.
const snip = (res) => clip(((res.content || []).find((b) => b.type === 'text') || {}).text, 200);

// Always check stop_reason before reading content.
function readText(res) {
  if (res.stop_reason === 'refusal') throw new AiFail('refused', LINES.refused);
  if (res.stop_reason === 'max_tokens') throw new AiFail('truncated', LINES.upstream, `hit max_tokens: ${snip(res)}`);
  const t = (res.content || []).find((b) => b.type === 'text');
  if (!t || !t.text) throw new AiFail('empty', LINES.upstream, `no text in reply, stop_reason=${res.stop_reason}`);
  return t.text;
}

function readJson(res) {
  try { return JSON.parse(readText(res)); } catch (e) {
    if (e instanceof AiFail) throw e;
    throw new AiFail('bad_json', LINES.upstream, `not JSON: ${snip(res)}`);
  }
}

export async function classify(client, input) {
  const task = clip(input.task, INPUT_CAPS.task);
  const url = clip(input.url, INPUT_CAPS.url);
  const title = clip(input.title, INPUT_CAPS.title);
  const excerpt = clip(input.excerpt, INPUT_CAPS.excerpt);
  if (!task || !url) throw new AiFail('bad_input', LINES.badInput);
  const text = `Task: ${task}\nURL: ${url}\nTitle: ${title}\nPage text: ${excerpt}`;
  // A small screenshot, only when the extension asked for one and the budget allowed it.
  const image = typeof input.image === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(input.image) && input.image.length <= 300000 ? input.image : '';
  const model = image ? MODELS.vision : MODELS.fast;
  const res = await client.messages.create({
    model,
    max_tokens: MAX_TOKENS.classify,
    system: [{ type: 'text', text: CLASSIFY_SYSTEM, cache_control: cache }],
    output_config: { effort: EFFORT.classify, format: { type: 'json_schema', schema: CLASSIFY_SCHEMA } },
    messages: [{ role: 'user', content: image ? [{ type: 'text', text }, { type: 'image_url', image_url: { url: image } }] : text }],
  });
  const j = readJson(res);
  if (typeof j.on_task !== 'boolean') throw new AiFail('bad_json', LINES.upstream);
  return { data: { on_task: j.on_task, why: clip(j.why, 60), unsure: !!j.unsure && !image }, usage: res.usage, model };
}

export async function chat(client, input) {
  const deep = !!input.deep;
  const turns = (Array.isArray(input.messages) ? input.messages : [])
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .slice(-INPUT_CAPS.chatTurns)
    .map((m) => ({ role: m.role, content: clip(m.content, INPUT_CAPS.chatTurn) }));
  while (turns.length && turns[0].role !== 'user') turns.shift();
  if (!turns.length || turns[turns.length - 1].role !== 'user') throw new AiFail('bad_input', LINES.badInput);

  // Volatile context goes in the last user turn, after every cache breakpoint.
  const left = Number.isFinite(+input.minLeft) ? `${Math.max(0, Math.round(+input.minLeft))} minutes left` : 'no block running';
  const ctx = `<context>\nTask: ${clip(input.task, INPUT_CAPS.task) || 'not set'}\nTime: ${left}\nPage title: ${clip(input.pageTitle, INPUT_CAPS.pageTitle) || 'unknown'}${input.activity ? `\nActivity: ${clip(input.activity, 300)}` : ''}\n</context>\n\n`;
  const last = turns[turns.length - 1];
  turns[turns.length - 1] = { role: 'user', content: ctx + last.content };

  const system = [{ type: 'text', text: PERSONA, cache_control: cache }];
  const memory = clip(input.memory, INPUT_CAPS.memory);
  if (memory) system.push({ type: 'text', text: `What you remember about this user:\n${memory}`, cache_control: cache });

  const model = deep ? MODELS.smart : MODELS.fast;
  const params = {
    model,
    max_tokens: MAX_TOKENS.chat,
    system,
    output_config: { effort: deep ? EFFORT.deepChat : EFFORT.chat },
    messages: turns,
  };
  // The model may ask the extension to do something. It only ever names a tool and fills in arguments.
  // tool_choice stays auto: forcing a tool is rejected on these models.
  if (input.actions) { params.tools = toolDefs(CHAT_TOOLS); params.tool_choice = { type: 'auto' }; }
  const res = await client.messages.create(params);
  if (input.actions && res.stop_reason === 'tool_use') {
    const call = (res.content || []).find((b) => b.type === 'tool_use' && CHAT_TOOLS.includes(b.name));
    const said = (res.content || []).find((b) => b.type === 'text');
    if (call) return { data: { reply: ((said && said.text) || 'On it.').trim(), action: { name: call.name, args: call.input } }, usage: res.usage, model };
    throw new AiFail('empty', LINES.upstream);
  }
  return { data: { reply: readText(res).trim() }, usage: res.usage, model };
}

export async function outline(client, input) {
  const prompt = clip(input.prompt, INPUT_CAPS.outlinePrompt);
  if (prompt.length < 20) throw new AiFail('bad_input', LINES.badInput);
  const sources = (Array.isArray(input.sources) ? input.sources : []).slice(0, INPUT_CAPS.sources)
    .map((s, i) => `${i + 1}. ${clip(s && s.title, INPUT_CAPS.sourceTitle) || 'Untitled'} (${clip(s && s.url, INPUT_CAPS.sourceUrl)})`);
  const res = await client.messages.create({
    model: MODELS.smart,
    max_tokens: MAX_TOKENS.outline,
    system: [{ type: 'text', text: OUTLINE_SYSTEM, cache_control: cache }],
    tools: toolDefs(['insert_outline']),
    tool_choice: { type: 'tool', name: 'insert_outline' }, // Groq honours forced tool choice
    output_config: { effort: EFFORT.outline },
    messages: [{ role: 'user', content: `Assignment prompt or rubric:\n${prompt}\n\nSources:\n${sources.join('\n') || 'None given.'}` }],
  });
  if (res.stop_reason === 'refusal') throw new AiFail('refused', LINES.refused);
  if (res.stop_reason === 'max_tokens') throw new AiFail('truncated', LINES.upstream);
  const call = (res.content || []).find((b) => b.type === 'tool_use' && b.name === 'insert_outline');
  const o = call && call.input;
  if (!o || !o.thesis || !Array.isArray(o.sections) || !o.sections.length) throw new AiFail('bad_json', LINES.upstream);
  return { data: { ...o, action: { name: 'insert_outline', args: o } }, usage: res.usage, model: MODELS.smart };
}

const STEP_SCHEMA = { type: 'object', required: ['name', 'args'], properties: { name: { type: 'string', enum: PLAN_TOOLS }, args: { type: 'object' } } };
const PLAN_JSON_SCHEMA = {
  type: 'object', required: ['title', 'matched', 'reply', 'ask', 'steps'],
  properties: {
    nothing: { type: 'boolean' },
    title: { type: 'string' }, matched: { type: 'string' }, reply: { type: 'string' }, ask: { type: 'string' },
    steps: { type: 'array', items: STEP_SCHEMA },
  },
};
const planSystem = () => `${PLAN_SYSTEM}

Answer with one JSON object and nothing else: {"nothing": false, "title": ..., "matched": ..., "reply": ..., "ask": ..., "steps": [{"name": a step name, "args": that step's arguments}]}.
The steps and the arguments each takes (JSON Schema):
${JSON.stringify(toolDefs(PLAN_TOOLS).map((t) => ({ name: t.name, description: t.description, args: t.input_schema })))}`;

// Steps from the outside (saved setups, the previous plan): keep only known steps, as short compact JSON.
function cleanSteps(list, max) {
  const out = [];
  for (const x of Array.isArray(list) ? list.slice(0, 8) : []) {
    if (!x || !PLAN_TOOLS.includes(x.name) || !x.args || typeof x.args !== 'object' || Array.isArray(x.args)) continue;
    out.push({ name: x.name, args: x.args });
    if (JSON.stringify(out).length > max) { out.pop(); break; }
  }
  return out;
}
function cleanHabits(list) {
  const seen = new Set();
  const out = [];
  for (const h of Array.isArray(list) ? list : []) {
    const id = clip(h && h.id, INPUT_CAPS.habitId);
    if (!/^[\w-]+$/.test(id) || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, title: clip(h.title, INPUT_CAPS.habitTitle), request: clip(h.request, INPUT_CAPS.habitRequest), how: clip(h.how, INPUT_CAPS.habitHow), steps: cleanSteps(h.steps, INPUT_CAPS.habitSteps) });
    if (out.length >= INPUT_CAPS.habits) break;
  }
  return out;
}

// "Set me up for anything", with memory. The model gets the person's saved setups (how they like things done), and either
// reuses the pattern for this kind of job (matched = a saved id) or says it's the first time and asks how they'd like it.
// Feedback + previous steps let them correct a plan; the extension saves the result as a new saved setup.
// "nothing", "idk", "just browsing": they need no setup. Say so, and don't spend a model call or build a workspace.
const NOTHING = /^(?:no+|nah+|nope|nothing|none|idk|i dont know|i don't know|not sure|n\/a|na|all good|im good|i'm good|i am good|never ?mind|nvm|just (?:browsing|looking|chilling|relaxing|vibing|here|checking)|not (?:much|doing anything|working on anything|right now|today))(?:\W+(?:really|much|rn|right now|today|atm|at the moment|for now|thanks|thank you|thx|actually|tbh|just yet|yet|at all))*\W*$/i;
export const NOTHING_REPLY = "Nothing to set up, then. Enjoy the break. I'll be here whenever you need me.";
const nothingPlan = (reply) => ({ reply: clip(reply, 300) || NOTHING_REPLY, steps: [], title: '', matched: '', ask: '', nothing: true });

export async function plan(client, input) {
  const request = clip(input.request, 400);
  if (!input.feedback && NOTHING.test(request)) return { data: nothingPlan(NOTHING_REPLY), usage: { input_tokens: 0, output_tokens: 0 }, model: MODELS.smart };
  if (request.length < 3) throw new AiFail('bad_input', LINES.badInput);
  const tabs = (Array.isArray(input.tabs) ? input.tabs : []).slice(0, 15)
    .map((t) => `- ${clip(t && t.title, 80)} (${clip(t && t.host, 60)})`).join('\n') || 'None';
  const habits = cleanHabits(input.habits);
  const feedback = clip(input.feedback, INPUT_CAPS.feedback);
  const previous = cleanSteps(input.previous, INPUT_CAPS.previous);
  const saved = habits.length
    ? habits.map((h) => `- id: ${h.id}\n  title: ${h.title}\n  they asked: ${h.request}\n  how they want it: ${h.how || '(they accepted the suggestion as it was)'}\n  steps: ${JSON.stringify(h.steps)}`).join('\n')
    : 'None yet. This is their first setup.';
  const userMsg = `What they need to get done: ${request}\n\nTabs they have open (titles and sites only):\n${tabs}\n\nToday is ${clip(input.today, 40) || 'today'}.\n\nSAVED SETUPS:\n${saved}`
    + (feedback ? `\n\nPREVIOUS PLAN: ${JSON.stringify(previous)}\n\nFEEDBACK (what they want changed, and how they want this kind of job done): ${feedback}` : '');
  const usage = { input_tokens: 0, output_tokens: 0 };
  const whys = [];
  let said = null; // what the model did say when it gave no steps (a question, say), so the fallback can keep it
  for (let attempt = 0; attempt < 2; attempt++) {
    let res;
    try {
      res = await client.messages.create({
        model: MODELS.smart,
        max_tokens: MAX_TOKENS.plan,
        system: [{ type: 'text', text: planSystem() }],
        output_config: { effort: EFFORT.outline, format: { type: 'json_schema', schema: PLAN_JSON_SCHEMA } },
        messages: [{ role: 'user', content: attempt ? `${userMsg}\n\nYour last answer had no steps. Answer again with the JSON object and at least 3 steps. If the request is vague, make a sensible general setup and put your question in "ask".` : userMsg }],
      });
    } catch (e) {
      // A refusal-free upstream hiccup (400, 5xx, timeout) is worth one more go, then the fallback plan. Rate limits are not.
      if (e && (e.status === 429 || e.status === 529)) throw e;
      whys.push(`upstream ${(e && e.status) || ''}: ${clip((e && (e.detail || e.message)) || '', 150)}`);
      continue;
    }
    usage.input_tokens += (res.usage && res.usage.input_tokens) || 0;
    usage.output_tokens += (res.usage && res.usage.output_tokens) || 0;
    if (res.stop_reason === 'refusal') throw new AiFail('refused', LINES.refused);
    if (res.stop_reason === 'max_tokens') { whys.push(`plan hit max_tokens: ${snip(res)}`); continue; }
    let j = null;
    try { j = JSON.parse(readText(res)); } catch (e) { whys.push(e instanceof AiFail ? e.detail || e.code : `not JSON: ${snip(res)}`); continue; }
    const steps = cleanSteps(j && j.steps, 6000);
    if (!steps.length && j && j.nothing === true && !input.feedback) return { data: nothingPlan(j.reply), usage, model: MODELS.smart };
    if (!steps.length) { whys.push(`no usable steps: ${clip(JSON.stringify(j), 200)}`); if (j && typeof j === 'object') said = j; continue; }
    return { data: shapePlan(j, steps, habits), usage, model: MODELS.smart };
  }
  // The model gave nothing usable twice. Don't leave the person stuck: set up a sensible general workspace instead,
  // keeping the model's own words and question if it had any. The reasons are logged by the caller.
  const q = said && typeof said.ask === 'string' ? clip(said.ask, 240) : '';
  return {
    data: {
      reply: clip(said && said.reply, 300) || "Not sure exactly what you need yet, so here's a plain setup. Tell me what to change.",
      steps: fallbackSteps(request),
      title: clip(said && said.title, 40) || 'Get it done',
      matched: '',
      ask: q || 'What are you working on? Tell me and I will tailor this.',
      fallback: true,
    },
    usage, model: MODELS.smart, note: `plan fallback used. ${whys.join(' || ')}`,
  };
}

function shapePlan(j, steps, habits) {
  const matched = habits.some((h) => h.id === j.matched) ? j.matched : '';
  const found = habits.find((h) => h.id === matched);
  return {
    reply: clip(j.reply, 300) || "Here's how I'd set it up.",
    steps,
    title: clip(found ? found.title : j.title, 40) || 'This kind of job',
    matched,
    ask: matched ? '' : clip(j.ask, 240),
  };
}

// A safe plan for any request: a scratch doc, a search for it, the usual distractions blocked, then a 25 minute block.
// Every step passes the extension's checks, so it never depends on the model.
export function fallbackSteps(request) {
  const what = clip(request, 60) || 'My task';
  return [
    { name: 'create_file', args: { kind: 'doc', title: clip(what, 80), starter: `${what}\n- [ ] Write down what done looks like\n- [ ] Do the first small piece\n- [ ] Check it and finish` } },
    { name: 'open_tabs', args: { urls: [`https://www.google.com/search?q=${encodeURIComponent(clip(what, 100))}`], group_title: clip(what, 40) } },
    { name: 'block_sites', args: { sites: ['youtube.com', 'tiktok.com', 'instagram.com', 'reddit.com', 'x.com'], minutes: 25 } },
    { name: 'start_block', args: { task: what, minutes: 25 } },
  ];
}
