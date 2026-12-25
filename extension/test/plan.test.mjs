import test from 'node:test';
import assert from 'node:assert/strict';
import { isPro, effectiveSettings, trialDaysLeft, planLabel, fromAnswer, DEFAULT } from '../lib/plan.js';

test('pro plans unlock, free does not, unknown defaults to Pro', () => {
  for (const plan of ['trial', 'pro', 'founding', 'lifetime', 'pilot']) assert.equal(isPro({ plan }), true);
  assert.equal(isPro({ plan: 'free', pro: false }), false);
  assert.equal(isPro(DEFAULT), true);
});

test('free nudges only and has no scheduled blocks, without losing the saved choice', () => {
  const s = { limit: 'lock', schedules: [{ id: 'a' }], blocklist: ['x.com'] };
  assert.deepEqual(effectiveSettings(s, { plan: 'free' }), { limit: 'nudge', schedules: [], blocklist: ['x.com'] });
  assert.equal(effectiveSettings(s, { plan: 'pro' }), s);
  assert.equal(s.limit, 'lock');
});

test('trial days and labels', () => {
  const now = Date.UTC(2026, 11, 10);
  const p = { plan: 'trial', trialEndsAt: now + 2.5 * 86400000 };
  assert.equal(trialDaysLeft(p, now), 3);
  assert.equal(planLabel(p, now), 'Pro trial, 3 days left');
  assert.equal(planLabel({ plan: 'free' }), 'Free');
});

test('plan fields come out of any Worker answer', () => {
  assert.deepEqual(fromAnswer({ ok: false, code: 'budget', plan: 'free', pro: false }), { plan: 'free', pro: false });
  assert.equal(fromAnswer({ ok: true }), null);
});
