import test from 'node:test';
import assert from 'node:assert/strict';
import { localAnswer, localFits, passFor, passRule, passUrl, nextLook } from '../lib/pass.js';

const ask = (want, minutes = 5, more = {}) => localAnswer({ want, minutes, task: 'fix the checkout bug', ...more });
test('without the AI: a named thing gets a short visit, boredom does not', () => {
  assert.equal(ask('the Stripe webhooks tutorial').answer, 'yes');
  assert.deepEqual([ask('the Stripe webhooks tutorial', 15).answer, ask('the Stripe webhooks tutorial', 15).minutes], ['less', 5]);
  assert.equal(ask('checkout walkthrough', 15).answer, 'yes');
  for (const w of ['im bored', 'just a minute', 'scrolling', 'pls']) assert.equal(ask(w).answer, 'no', w);
  assert.equal(ask('stuff').answer, 'question'); assert.equal(ask('stuff', 5, { asked: true }).answer, 'no');
  assert.equal(ask('the Stripe webhooks tutorial', 10, { strayed: 1 }).minutes, 3);
});
test('pages: what you asked for and the way there are fine, clips are not, the rest is a question', () => {
  const fits = (title, path, want = 'Stripe webhooks tutorial') => localFits({ want, task: 'fix the checkout bug', title, url: `https://www.youtube.com${path}` });
  assert.equal(fits('Stripe webhooks in 10 minutes', '/watch?v=1'), true);
  assert.equal(fits('YouTube', '/'), true); assert.equal(fits('cats - YouTube', '/results?search_query=x'), true);
  assert.equal(fits('Funny cat', '/shorts/abc'), false); assert.equal(fits('I ate 100 burgers', '/watch?v=2'), null);
});
test('a pass opens its own site and nothing else', () => {
  const passes = [{ entry: 'youtube.com' }];
  assert.ok(passFor(passes, 'https://m.youtube.com/watch?v=1')); assert.equal(passFor(passes, 'https://reddit.com/'), null);
  assert.deepEqual(passRule('youtube.com', 7000).condition.requestDomains, ['youtube.com']);
  assert.equal(passRule('youtube.com/shorts', 7000).condition.urlFilter, '||youtube.com/shorts');
  assert.equal(passUrl('https://evil.example/', 'youtube.com'), 'https://youtube.com');
  assert.equal(passUrl('javascript:alert(1)', 'youtube.com'), 'https://youtube.com');
  assert.equal(passUrl('https://www.youtube.com/watch?v=1', 'youtube.com'), 'https://www.youtube.com/watch?v=1');
});
test('he looks again a minute before the end, at the end, or when you should have left', () => {
  const p = { until: 600000, minutes: 5 };
  assert.equal(nextLook(p, 0), 540000); assert.equal(nextLook({ ...p, warned: true }, 0), 600000); assert.equal(nextLook({ ...p, leaveBy: 30000 }, 0), 30000);
});
