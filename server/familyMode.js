const TRUE_FLAGS = new Set(['1', 'true', 'yes', 'on']);

/**
 * Private deployments (family-only) can set FAMILY_MODE=1 to treat every
 * visitor as Premium. Billing is not involved: this only overrides the
 * subscription view used by the UI and by the voice token check.
 */
export function familyModeEnabled(value) {
  return TRUE_FLAGS.has(String(value ?? '').trim().toLowerCase());
}

export function effectiveSubscription(subscription, flag) {
  if (familyModeEnabled(flag)) {
    return { plan: 'premium', status: 'active' };
  }
  if (subscription && subscription.plan && subscription.status) {
    return subscription;
  }
  return { plan: 'free', status: 'inactive' };
}
