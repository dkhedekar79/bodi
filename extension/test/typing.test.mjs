import test from 'node:test';
import assert from 'node:assert/strict';
import { typingPieces, TICK_MS, MAX_MS } from '../lib/typing.js';

test('short text is typed one character at a time, emoji whole', () => {
  assert.deepEqual(typingPieces('Hi 👩‍🎓!'), ['H', 'i', ' ', '👩‍🎓', '!']);
  assert.deepEqual(typingPieces(''), []);
});

test('long text speeds up instead of taking minutes, and nothing is lost', () => {
  const text = 'abcdefghij'.repeat(2000);
  const pieces = typingPieces(text);
  assert.equal(pieces.join(''), text);
  assert.ok(pieces.length * TICK_MS <= MAX_MS);
});
