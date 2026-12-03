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

// "Set me up for anything": the model picks several tools in order. The extension checks and runs them.
export async function plan(client, input) {
  const request = clip(input.request, 400);
  if (request.length < 3) throw new AiFail('bad_input', LINES.badInput);
  const tabs = (Array.isArray(input.tabs) ? input.tabs : []).slice(0, 15)
    .map((t) => `- ${clip(t && t.title, 80)} (${clip(t && t.host, 60)})`).join('\n') || 'None';
  const ask = (tool_choice) => client.messages.create({
    model: MODELS.smart,
    max_tokens: MAX_TOKENS.plan,
    system: [{ type: 'text', text: PLAN_SYSTEM, cache_control: cache }],
    tools: toolDefs(PLAN_TOOLS),
    tool_choice,
    parallel_tools: true,
    messages: [{ role: 'user', content: `What they need to get done: ${request}\n\nTabs they have open (titles and sites only):\n${tabs}\n\nToday is ${clip(input.today, 40) || 'today'}.` }],
  });
  const pick = (r) => (r.content || []).filter((b) => b.type === 'tool_use' && PLAN_TOOLS.includes(b.name)).slice(0, 8).map((b) => ({ name: b.name, args: b.input }));
  let res = await ask({ type: 'auto' });
  if (res.stop_reason === 'refusal') throw new AiFail('refused', LINES.refused);
  if (res.stop_reason === 'max_tokens') throw new AiFail('truncated', LINES.upstream, `hit max_tokens: ${snip(res)}`);
  let steps = pick(res);
  // The model sometimes answers in words and calls nothing. Ask once more and make it call a tool.
  if (!steps.length) {
    const first = res;
    res = await ask({ type: 'any' });
    if (res.stop_reason === 'refusal') throw new AiFail('refused', LINES.refused);
    steps = pick(res);
    res = { ...res, usage: { input_tokens: (first.usage.input_tokens || 0) + (res.usage.input_tokens || 0), output_tokens: (first.usage.output_tokens || 0) + (res.usage.output_tokens || 0) }, _first: first };
  }
  const said = (res.content || []).find((b) => b.type === 'text') || ((res._first && res._first.content) || []).find((b) => b.type === 'text');
  if (!steps.length) {
    const seen = (r) => (r.content || []).map((b) => (b.type === 'tool_use' ? `call:${b.name}` : b.type === 'tool_error' ? `badargs:${b.name}:${b.raw}` : `text:${clip(b.text, 80)}`)).join(' | ');
    throw new AiFail('empty', LINES.upstream, `no usable tool calls, stop=${res.stop_reason}. try1: ${seen(res._first || res)}. try2: ${seen(res)}`);
  }
  return { data: { reply: ((said && said.text) || "Here's how I'd set it up.").trim(), steps }, usage: res.usage, model: MODELS.smart };
}
