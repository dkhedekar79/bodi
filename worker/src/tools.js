// The actions Bodi can take. The model picks one and fills in the arguments; the extension validates them against
// the same schema (extension/lib/actions.js, kept in sync by a test) and runs the real API call. The model runs nothing.
const str = (description, maxLength = 120) => ({ type: 'string', description, maxLength });
const list = (item, description, maxItems = 8) => ({ type: 'array', items: item, description, maxItems });

export const TOOLS = {
  open_tabs: {
    description: 'Open web pages in new tabs, optionally in a named tab group.',
    input_schema: {
      type: 'object', additionalProperties: false, required: ['urls', 'group_title'],
      properties: { urls: list(str('Full https URL', 300), 'Pages to open'), group_title: str('Tab group name, or an empty string for none', 40) },
    },
  },
  close_tabs_except: {
    description: 'Close every open tab in this window except the ones matching these keywords. Pinned tabs and the work tab are always kept.',
    input_schema: {
      type: 'object', additionalProperties: false, required: ['keep'],
      properties: { keep: list(str('A site or word to keep, like "docs" or "canvas"', 40), 'Tabs to keep', 6) },
    },
  },
  group_tabs: {
    description: 'Put open tabs matching these keywords into one named tab group.',
    input_schema: {
      type: 'object', additionalProperties: false, required: ['title', 'match'],
      properties: { title: str('Tab group name', 40), match: list(str('A site or word', 40), 'Tabs to group', 6) },
    },
  },
  block_sites: {
    description: 'Block distracting sites for a number of minutes. They are unblocked automatically afterwards.',
    input_schema: {
      type: 'object', additionalProperties: false, required: ['sites', 'minutes'],
      properties: { sites: list(str('Domain like youtube.com', 60), 'Sites to block', 8), minutes: { type: 'integer', minimum: 5, maximum: 240 } },
    },
  },
  create_doc: {
    description: 'Create a new Google Doc in the user\'s Drive, named after the task.',
    input_schema: {
      type: 'object', additionalProperties: false, required: ['title', 'style'],
      properties: { title: str('Document title', 80), style: { type: 'string', enum: ['MLA', 'APA'] } },
    },
  },
  format_doc: {
    description: 'Format the Bodi-created Google Doc: header block, Times New Roman 12, double spacing.',
    input_schema: {
      type: 'object', additionalProperties: false, required: ['style', 'author', 'instructor', 'course'],
      properties: { style: { type: 'string', enum: ['MLA', 'APA'] }, author: str('Student name', 60), instructor: str('Instructor name', 60), course: str('Course', 60) },
    },
  },
  insert_outline: {
    description: 'Insert the essay outline into the Google Doc as headings and bullet points.',
    input_schema: {
      type: 'object', additionalProperties: false, required: ['thesis', 'sections', 'first_step'],
      properties: {
        thesis: str('One-sentence working thesis', 400),
        sections: {
          type: 'array', minItems: 1, maxItems: 8,
          items: {
            type: 'object', additionalProperties: false, required: ['heading', 'points'],
            properties: { heading: str('Section heading', 120), points: list(str('A short bullet', 200), 'Bullets for this section', 6) },
          },
        },
        first_step: str('One small action to start in five minutes', 200),
      },
    },
  },
  create_file: {
    description: 'Create a new Google Doc, Sheet or Slides file in the user\'s Drive for this task and open it. Optionally start it with a few lines of notes (docs only).',
    input_schema: {
      type: 'object', additionalProperties: false, required: ['kind', 'title', 'starter'],
      properties: {
        kind: { type: 'string', enum: ['doc', 'sheet', 'slides'] },
        title: str('File name', 80),
        starter: str('A few lines to put at the top of a doc, like a checklist, or an empty string', 1200),
      },
    },
  },
  start_block: {
    description: 'Start a focus block.',
    input_schema: {
      type: 'object', additionalProperties: false, required: ['task', 'minutes'],
      properties: { task: str('What the user is getting done', 60), minutes: { type: 'integer', enum: [25, 45, 90] } },
    },
  },
};

// Strict tool definitions in the shape the Messages API wants.
export const toolDefs = (names) => names.map((n) => ({ name: n, description: TOOLS[n].description, input_schema: forWire(TOOLS[n].input_schema), strict: true }));
export const CHAT_TOOLS = ['open_tabs', 'close_tabs_except', 'group_tabs', 'block_sites', 'start_block'];
// What the planner may use to set up anything: files, tabs, groups, blocks, a focus block.
export const PLAN_TOOLS = ['create_file', 'open_tabs', 'group_tabs', 'close_tabs_except', 'block_sites', 'start_block'];

// Strict mode rejects length and range keywords, so they stay out of what we send. The extension checks them anyway.
const UNSUPPORTED = ['maxLength', 'minLength', 'maxItems', 'minItems', 'minimum', 'maximum'];
export function forWire(schema) {
  if (Array.isArray(schema)) return schema.map(forWire);
  if (schema && typeof schema === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(schema)) if (!UNSUPPORTED.includes(k)) out[k] = forWire(v);
    return out;
  }
  return schema;
}
