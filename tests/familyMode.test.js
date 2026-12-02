// FAMILY_MODE lets a private deployment treat every visitor as Premium.
// It must be opt-in, and it must never invent a subscription when off.

import test from 'node:test';
import assert from 'node:assert/strict';
import { effectiveSubscription, familyModeEnabled } from '../server/familyMode.js';

test('family mode grants Premium to everyone', () => {
  for (const flag of ['1', 'true', 'TRUE', 'yes', 'on']) {
    assert.equal(familyModeEnabled(flag), true);
    assert.deepEqual(
      effectiveSubscription({ plan: 'free', status: 'inactive' }, flag),
      { plan: 'premium', status: 'active' }
    );
  }
});

test('family mode is off unless explicitly enabled', () => {
  for (const flag of [undefined, null, '', '0', 'false', 'no']) {
    assert.equal(familyModeEnabled(flag), false);
  }
});

test('without family mode the stored subscription is returned unchanged', () => {
  const stored = { plan: 'pro', status: 'active', stripe_customer_id: 'cus_1' };
  assert.equal(effectiveSubscription(stored, '0'), stored);
});

test('a missing subscription falls back to free', () => {
  assert.deepEqual(effectiveSubscription(null, undefined), {
    plan: 'free',
    status: 'inactive',
  });
});
