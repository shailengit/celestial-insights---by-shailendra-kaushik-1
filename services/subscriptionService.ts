export interface SubscriptionStatus {
    plan: 'free' | 'pro' | 'premium';
    status: 'active' | 'inactive' | 'trialing';
}

export async function getSubscriptionStatus(): Promise<SubscriptionStatus> {
    try {
        const res = await fetch('/api/subscription/status');
        if (res.ok) return await res.json();
    } catch (e) {
        console.warn('Could not fetch subscription status:', e);
    }
    return { plan: 'free', status: 'inactive' };
}

export async function startCheckout(plan: 'pro' | 'premium', email?: string): Promise<string> {
    const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan, email }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Checkout failed');
    return data.url;
}

export async function verifyAdminPasscode(passcode: string): Promise<void> {
    const res = await fetch('/api/admin/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Verification failed');
}

export async function captureLead(email: string, name?: string): Promise<void> {
    const res = await fetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, name }),
    });
    if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to save email');
    }
}
