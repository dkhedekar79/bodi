import test from 'node:test';
import assert from 'node:assert/strict';
import { relevant, learn, forget, edit, mergeHow, sane, score, forWire, sameSteps, MAX_SETUPS, HOW_MAX } from '../lib/setups.js';

const open = (u) => ({ name: 'open_tabs', args: { urls: [u], group_title: 'x' } });
const physics = { id: 's1', title: 'Revise a subject', request: 'revise physics', how: 'open my AQA spec and mathsgenie.co.uk', steps: [open('https://mathsgenie.co.uk')], uses: 2, updatedAt: 5 };
const essay = { id: 's2', title: 'Write an essay', request: 'econ essay on inflation', how: '', steps: [open('https://scholar.google.com')], uses: 1, updatedAt: 9 };

test('relevant: same kind of job first, then the most used so a new kind still sees your habits', () => {
  assert.equal(relevant([essay, physics], 'revise chemistry for Friday')[0].id, 's1');
  assert.equal(relevant([essay, physics], 'calc problem set 4')[0].id, 's1', 'nothing related: most used first');
  assert.equal(relevant([], 'anything').length, 0);
  assert.ok(score(physics, 'revise biology') > 0 && score(physics, 'dentist') === 0);
  assert.equal(relevant(Array.from({ length: 20 }, (_, i) => ({ ...physics, id: 'a' + i })), 'revise physics').length, 6);
});

test('learn: a first time creates a setup with what you said; the same kind of job later updates it', () => {
  const r1 = learn([], { matchId: '', title: 'Revise a subject', request: 'revise physics', how: 'open my AQA spec and mathsgenie.co.uk', steps: physics.steps }, 100, () => 'new1');
  assert.equal(r1.isNew, true); assert.equal(r1.setup.id, 'new1'); assert.equal(r1.setup.uses, 1); assert.equal(r1.setup.how, 'open my AQA spec and mathsgenie.co.uk');
  const r2 = learn(r1.list, { matchId: 'new1', title: 'Revise a subject', request: 'revise chemistry', how: '', steps: [open('https://x.com')] }, 200);
  assert.equal(r2.isNew, false); assert.equal(r2.list.length, 1); assert.equal(r2.setup.uses, 2); assert.equal(r2.setup.request, 'revise chemistry', 'the latest run is the freshest example');
  assert.equal(r2.setup.how, 'open my AQA spec and mathsgenie.co.uk', 'no new words, how is unchanged');
  const r3 = learn(r2.list, { matchId: '', title: 'revise a SUBJECT', request: 'revise maths', how: 'also open the formula sheet', steps: [] }, 300, () => 'nope');
  assert.equal(r3.list.length, 1, 'same title under a different case is the same kind of job'); assert.match(r3.setup.how, /mathsgenie.*formula sheet$/);
});

test('mergeHow appends the newest last, skips repeats and stays short', () => {
  assert.equal(mergeHow('open my spec', 'and mathsgenie.co.uk'), 'open my spec. and mathsgenie.co.uk');
  assert.equal(mergeHow('Open my spec and mathsgenie', 'open my spec'), 'Open my spec and mathsgenie');
  const long = mergeHow('word '.repeat(90), 'the newest thing');
  assert.ok(long.length <= HOW_MAX && long.endsWith('the newest thing'));
});

test('learn: never keeps more than the cap, newest first', () => {
  let list = [];
  for (let i = 0; i < MAX_SETUPS + 5; i++) list = learn(list, { matchId: '', title: 'Job ' + i, request: 'r', how: '', steps: [] }, i, () => 'id' + i).list;
  assert.equal(list.length, MAX_SETUPS); assert.equal(list[0].id, 'id' + (MAX_SETUPS + 4));
});

test('forget, edit and sane', () => {
  assert.deepEqual(forget([physics, essay], 's1').map((s) => s.id), ['s2']);
  assert.equal(edit([physics], 's1', { how: '  just the spec ' })[0].how, 'just the spec');
  assert.equal(edit([physics], 's1', { title: '   ' })[0].title, 'Revise a subject', 'a blank title is ignored');
  assert.deepEqual(sane([{ id: 'bad id!', title: 'x', steps: [] }, null, 'x', { id: 'ok', title: 'T', steps: [] }]).map((s) => s.id), ['ok']);
  assert.deepEqual(Object.keys(forWire(physics)).sort(), ['how', 'id', 'request', 'steps', 'title']);
  assert.ok(sameSteps(physics.steps, [open('https://mathsgenie.co.uk')]) && !sameSteps(physics.steps, essay.steps));
});
