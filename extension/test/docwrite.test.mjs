import test from 'node:test';
import assert from 'node:assert/strict';
import { docLines } from '../lib/docwrite.js';
const show = (...a) => docLines(...a).map((l) => `${l.level}|${l.text}`);

test('headings and paragraphs, with the title once at the top', () => {
  assert.deepEqual(show('# My Essay\n\n## Intro\nOne.\n\nTwo.', 'My essay'), ['1|My essay', '2|Intro', '0|One.', '0|', '0|Two.']);
  assert.deepEqual(show('# Intro\nOne.', 'Essay'), ['1|Essay', '2|Intro', '0|One.']);
});

test('unmarked and bold headings are still headings, sentences are not', () => {
  const long = 'A paragraph that is long enough to count as the body text of a section, well past eighty characters.';
  assert.deepEqual(show(`Major Events\n${long}\nShort line.\n${long}`), ['2|Major Events', `0|${long}`, '0|', '0|Short line.', '0|', `0|${long}`]);
  assert.deepEqual(show('**Causes**\nText with **bold** and 2 * 3.'), ['2|Causes', '0|Text with bold and 2 * 3.']);
});

test('bullets stay together', () => {
  assert.deepEqual(show('- one\n* two'), ['0|• one', '0|• two']);
  assert.deepEqual(show(''), []);
});
