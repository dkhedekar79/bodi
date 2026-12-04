// A small client for Groq (OpenAI-compatible chat completions). It takes the request shape the rest of the Worker
// uses (system blocks, tools, tool_choice, output_config.format) and returns the same shape back, so ai.js
// doesn't care which provider is behind it. The API key comes from the GROQ_API_KEY secret and never leaves the Worker.
const BASE = 'https://api.groq.com/openai/v1/chat/completions';

export function toGroqRequest(p) {
  const system = (Array.isArray(p.system) ? p.system.map((b) => b.text).join('\n\n') : p.system) || '';
  const messages = [];
  let sys = system;
  const schema = p.output_config && p.output_config.format && p.output_config.format.schema;
  // JSON mode: Groq guarantees valid JSON, so the schema goes in the prompt. ai.js still validates the fields.
  if (schema) sys += `\n\nReply with a single JSON object that matches this JSON Schema, and nothing else:\n${JSON.stringify(schema)}`;
  if (sys) messages.push({ role: 'system', content: sys });
  for (const m of p.messages) messages.push({ role: m.role, content: m.content });
  const body = { model: p.model, messages, max_tokens: p.max_tokens, temperature: 0.3 };
  // gpt-oss models think before answering. Keep that short and out of the reply so max_tokens isn't eaten.
  if (/^openai\/gpt-oss/.test(p.model)) { body.reasoning_effort = 'low'; body.include_reasoning = false; }
  if (schema) body.response_format = { type: 'json_object' };
  if (p.tools && p.tools.length) {
    body.tools = p.tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.input_schema } }));
    const tc = p.tool_choice;
    body.tool_choice = tc && tc.type === 'tool' ? { type: 'function', function: { name: tc.name } } : tc && tc.type === 'any' ? 'required' : 'auto';
    body.parallel_tool_calls = !!p.parallel_tools;
  }
  return body;
}

export function fromGroqResponse(r) {
  const c = r.choices && r.choices[0];
  const msg = (c && c.message) || {};
  const content = [];
  if (msg.content) content.push({ type: 'text', text: msg.content });
  for (const tc of msg.tool_calls || []) {
    let input = null;
    try { input = JSON.parse(tc.function.arguments); } catch { input = null; }
    if (input && typeof input === 'object') content.push({ type: 'tool_use', id: tc.id, name: tc.function.name, input });
    else content.push({ type: 'tool_error', name: tc.function && tc.function.name, raw: String((tc.function && tc.function.arguments) || '').slice(0, 150) }); // kept so the error log can show it
  }
  const fr = c && c.finish_reason;
  const stop_reason = fr === 'length' ? 'max_tokens' : fr === 'content_filter' ? 'refusal' : content.some((b) => b.type === 'tool_use') ? 'tool_use' : 'end_turn';
  const u = r.usage || {};
  return { stop_reason, content, usage: { input_tokens: u.prompt_tokens || 0, output_tokens: u.completion_tokens || 0 } };
}

export class GroqClient {
  // fetch must be called as a plain function: a bare `fetch` stored on `this` throws "Illegal invocation" in Workers.
  constructor({ apiKey, fetchImpl = (...a) => fetch(...a), timeoutMs = 25000 }) { this.apiKey = apiKey; this.fetch = fetchImpl; this.timeoutMs = timeoutMs; this.messages = { create: (p) => this.create(p) }; }
  // Groq answers 400 tool_use_failed when a call forced a tool and the model wrote plain text instead. Ask once more
  // with tool_choice auto so the model can call the tool (or answer in text, which the callers already handle).
  async create(params) {
    try { return await this.send(params); } catch (e) {
      if (e && e.status === 400 && /tool_use_failed/.test(e.detail || '') && params.tool_choice && params.tool_choice.type !== 'auto') {
        return this.send({ ...params, tool_choice: { type: 'auto' } });
      }
      throw e;
    }
  }
  async send(params) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), this.timeoutMs);
    try {
      const res = await this.fetch(BASE, {
        method: 'POST', signal: ctl.signal,
        headers: { authorization: `Bearer ${this.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify(toGroqRequest(params)),
      });
      if (!res.ok) {
        const e = new Error(`groq ${res.status}`); e.status = res.status;
        let txt = ''; try { txt = await res.text(); } catch { /* no body */ }
        e.detail = txt.replace(/\s+/g, ' ').slice(0, 600); // Groq says why (bad model, bad key, bad JSON...)
        throw e;
      }
      return fromGroqResponse(await res.json());
    } catch (e) {
      if (e && e.name === 'AbortError') { e.status = 0; e.detail = `timed out after ${this.timeoutMs}ms`; }
      throw e;
    } finally { clearTimeout(t); }
  }
}
