import React, { useState } from 'react';
import { SparklesIcon } from './icons/SparklesIcon';

interface UpgradeModalProps {
    open: boolean;
    onClose: () => void;
    onUpgrade: (plan: 'pro' | 'premium') => void;
    onAdminUnlock: (passcode: string) => Promise<boolean>;
    feature?: string;
}

export const UpgradeModal: React.FC<UpgradeModalProps> = ({ open, onClose, onUpgrade, onAdminUnlock, feature }) => {
    const [passcode, setPasscode] = useState('');
    const [showAdmin, setShowAdmin] = useState(false);
    const [adminMsg, setAdminMsg] = useState<string | null>(null);
    const [adminLoading, setAdminLoading] = useState(false);

    if (!open) return null;

    const handleAdminVerify = async () => {
        if (!passcode.trim()) return;
        setAdminLoading(true);
        setAdminMsg(null);
        const ok = await onAdminUnlock(passcode.trim());
        setAdminLoading(false);
        if (ok) {
            setShowAdmin(false);
            setPasscode('');
            onClose();
        } else {
            setAdminMsg('Incorrect passcode');
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
            <div className="relative glass-strong rounded-2xl border border-amber-400/30 p-8 max-w-md w-full text-center shadow-[0_0_60px_rgba(212,175,55,0.2)]">
                <div className="w-14 h-14 mx-auto rounded-full bg-gradient-to-br from-amber-500/20 to-orange-500/20 flex items-center justify-center text-amber-300 mb-4">
                    <SparklesIcon className="w-7 h-7" />
                </div>
                <h3 className="font-display text-2xl font-semibold text-white mb-2">Unlock {feature || 'This Feature'}</h3>
                <p className="text-slate-400 text-sm mb-6">
                    Upgrade to Pro for full reports, compatibility, AI chat, and PDF export — or Premium for the complete Vedic experience.
                </p>

                {!showAdmin ? (
                    <div className="space-y-3">
                        <button
                            onClick={() => onUpgrade('pro')}
                            className="w-full py-3 rounded-full bg-gradient-to-r from-amber-500 to-orange-500 text-white font-semibold hover:from-amber-400 hover:to-orange-400 transition-all"
                        >
                            Go Pro — $9/mo
                        </button>
                        <button
                            onClick={() => onUpgrade('premium')}
                            className="w-full py-3 rounded-full glass border border-white/15 text-slate-200 font-semibold hover:border-amber-400/40 transition-all"
                        >
                            Go Premium — $19/mo
                        </button>
                        <button onClick={onClose} className="w-full py-2 text-sm text-slate-500 hover:text-slate-300 transition-colors">
                            Maybe later
                        </button>
                        <div className="pt-3 border-t border-white/10">
                            <button onClick={() => setShowAdmin(true)} className="text-xs text-slate-500 hover:text-amber-300 transition-colors">
                                I'm the developer — unlock for free
                            </button>
                        </div>
                    </div>
                ) : (
                    <div className="space-y-3">
                        <p className="text-slate-400 text-sm">Enter your admin passcode to unlock all features.</p>
                        <input
                            type="password"
                            value={passcode}
                            onChange={(e) => setPasscode(e.target.value)}
                            placeholder="Admin passcode"
                            className="w-full px-4 py-3 rounded-xl bg-white/[0.06] border border-white/15 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-400/50"
                            onKeyDown={(e) => e.key === 'Enter' && handleAdminVerify()}
                        />
                        {adminMsg && <p className="text-sm text-red-300">{adminMsg}</p>}
                        <button
                            onClick={handleAdminVerify}
                            disabled={adminLoading || !passcode.trim()}
                            className="w-full py-3 rounded-full bg-gradient-to-r from-amber-500 to-orange-500 text-white font-semibold hover:from-amber-400 hover:to-orange-400 transition-all disabled:opacity-50"
                        >
                            {adminLoading ? 'Verifying...' : 'Unlock All Features'}
                        </button>
                        <button onClick={() => setShowAdmin(false)} className="w-full py-2 text-sm text-slate-500 hover:text-slate-300 transition-colors">
                            Back
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
};
