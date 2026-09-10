import React, { useEffect, useRef, useState } from 'react';
import { captureLead, startCheckout } from '../services/subscriptionService';
import { AstrologyIcon } from './icons/AstrologyIcon';
import { SparklesIcon } from './icons/SparklesIcon';
import { MoonIcon } from './icons/MoonIcon';
import { SunIcon } from './icons/SunIcon';
import { HeartIcon } from './icons/HeartIcon';
import { NakshatraIcon } from './icons/NakshatraIcon';

interface LandingPageProps {
    onEnter: () => void;
}

// ---------------------------------------------------------------------------
// Animated cosmic background (canvas): twinkling stars, shooting stars, nebula
// ---------------------------------------------------------------------------
const CosmicCanvas: React.FC = () => {
    const canvasRef = useRef<HTMLCanvasElement>(null);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        let width = canvas.width = window.innerWidth;
        let height = canvas.height = window.innerHeight;

        const stars = Array.from({ length: 220 }).map(() => ({
            x: Math.random() * width,
            y: Math.random() * height,
            r: Math.random() * 1.6 + 0.3,
            phase: Math.random() * Math.PI * 2,
            speed: Math.random() * 0.02 + 0.004,
            hue: Math.random() > 0.85 ? 45 : (Math.random() > 0.5 ? 230 : 0), // gold / indigo / white
        }));

        const shootingStars = Array.from({ length: 4 }).map(() => ({
            x: Math.random() * width,
            y: Math.random() * height * 0.4,
            vx: (Math.random() * 5 + 3) * (Math.random() > 0.5 ? 1 : -1),
            vy: Math.random() * 2 + 1,
            life: 0,
            maxLife: 90 + Math.random() * 120,
        }));

        let raf = 0;
        const draw = () => {
            ctx.clearRect(0, 0, width, height);

            // Nebula glows
            const nebula = ctx.createRadialGradient(width * 0.2, height * 0.1, 0, width * 0.2, height * 0.1, width * 0.5);
            nebula.addColorStop(0, 'rgba(99,102,241,0.10)');
            nebula.addColorStop(1, 'transparent');
            ctx.fillStyle = nebula;
            ctx.fillRect(0, 0, width, height);

            const nebula2 = ctx.createRadialGradient(width * 0.85, height * 0.3, 0, width * 0.85, height * 0.3, width * 0.45);
            nebula2.addColorStop(0, 'rgba(168,85,247,0.08)');
            nebula2.addColorStop(1, 'transparent');
            ctx.fillStyle = nebula2;
            ctx.fillRect(0, 0, width, height);

            // Stars
            for (const s of stars) {
                const alpha = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(s.phase));
                ctx.beginPath();
                ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
                ctx.fillStyle = s.hue === 45 ? `rgba(212,175,55,${alpha})` : s.hue === 230 ? `rgba(165,180,252,${alpha})` : `rgba(255,255,255,${alpha})`;
                ctx.fill();
                s.phase += s.speed;
            }

            // Shooting stars
            for (const ss of shootingStars) {
                ss.life++;
                if (ss.life > ss.maxLife) {
                    ss.x = Math.random() * width;
                    ss.y = Math.random() * height * 0.4;
                    ss.life = 0;
                    ss.vx = (Math.random() * 5 + 3) * (Math.random() > 0.5 ? 1 : -1);
                }
                const t = ss.life / ss.maxLife;
                const alpha = Math.sin(t * Math.PI);
                const tail = 20;
                ctx.beginPath();
                ctx.moveTo(ss.x, ss.y);
                ctx.lineTo(ss.x - ss.vx * tail, ss.y - ss.vy * tail);
                ctx.strokeStyle = `rgba(255,255,255,${alpha * 0.8})`;
                ctx.lineWidth = 1.5;
                ctx.stroke();
                ss.x += ss.vx;
                ss.y += ss.vy;
            }

            raf = requestAnimationFrame(draw);
        };
        draw();

        const onResize = () => {
            width = canvas.width = window.innerWidth;
            height = canvas.height = window.innerHeight;
        };
        window.addEventListener('resize', onResize);
        return () => {
            cancelAnimationFrame(raf);
            window.removeEventListener('resize', onResize);
        };
    }, []);

    return <canvas ref={canvasRef} className="fixed inset-0 z-0 pointer-events-none" />;
};

// ---------------------------------------------------------------------------
// Small building blocks
// ---------------------------------------------------------------------------
const SectionTitle: React.FC<{ eyebrow: string; title: string; sub?: string }> = ({ eyebrow, title, sub }) => (
    <div className="text-center mb-12">
        <p className="text-amber-400/80 uppercase tracking-[0.3em] text-xs font-semibold mb-3">{eyebrow}</p>
        <h2 className="font-display text-3xl md:text-4xl font-semibold text-transparent bg-clip-text bg-gradient-to-r from-indigo-200 via-violet-200 to-fuchsia-200">{title}</h2>
        {sub && <p className="text-slate-400 mt-4 max-w-2xl mx-auto font-serif italic text-lg">{sub}</p>}
    </div>
);

const FeatureCard: React.FC<{ icon: React.ReactNode; title: string; desc: string }> = ({ icon, title, desc }) => (
    <div className="glass rounded-2xl p-6 border border-white/10 hover:border-amber-400/30 transition-all hover:-translate-y-1 hover:shadow-[0_0_30px_rgba(212,175,55,0.15)]">
        <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-indigo-500/20 to-fuchsia-500/20 flex items-center justify-center text-amber-300 mb-4">{icon}</div>
        <h3 className="font-serif text-xl font-semibold text-white mb-2">{title}</h3>
        <p className="text-slate-400 text-sm leading-relaxed">{desc}</p>
    </div>
);

// ---------------------------------------------------------------------------
// Landing page
// ---------------------------------------------------------------------------
export const LandingPage: React.FC<LandingPageProps> = ({ onEnter }) => {
    const [email, setEmail] = useState('');
    const [emailMsg, setEmailMsg] = useState<string | null>(null);
    const [emailLoading, setEmailLoading] = useState(false);

    const scrollTo = (id: string) => {
        document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
    };

    const handleEmailSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!email.trim()) return;
        setEmailLoading(true);
        setEmailMsg(null);
        try {
            await captureLead(email.trim());
            setEmailMsg('Thanks! You are on the list. ✦');
            setEmail('');
        } catch (err) {
            setEmailMsg(err instanceof Error ? err.message : 'Something went wrong.');
        } finally {
            setEmailLoading(false);
        }
    };

    const handleCheckout = async (plan: 'pro' | 'premium') => {
        try {
            const url = await startCheckout(plan, email.trim() || undefined);
            window.location.href = url;
        } catch (err) {
            alert(err instanceof Error ? err.message : 'Checkout failed');
        }
    };

    return (
        <div className="relative min-h-screen cosmic-bg text-slate-100 overflow-x-hidden">
            <CosmicCanvas />

            {/* Nav */}
            <nav className="relative z-10 flex items-center justify-between px-6 md:px-12 py-5">
                <div className="flex items-center gap-2">
                    <AstrologyIcon className="w-7 h-7 text-amber-400" />
                    <span className="font-display text-lg tracking-wide text-white">Celestial Insights</span>
                </div>
                <div className="hidden md:flex items-center gap-8 text-sm text-slate-300">
                    <button onClick={() => scrollTo('features')} className="hover:text-amber-300 transition-colors">Features</button>
                    <button onClick={() => scrollTo('how')} className="hover:text-amber-300 transition-colors">How it works</button>
                    <button onClick={() => scrollTo('pricing')} className="hover:text-amber-300 transition-colors">Pricing</button>
                    <button onClick={() => scrollTo('testimonials')} className="hover:text-amber-300 transition-colors">Stories</button>
                </div>
                <button
                    onClick={onEnter}
                    className="px-5 py-2 rounded-full bg-gradient-to-r from-amber-500 to-orange-500 text-white text-sm font-semibold hover:from-amber-400 hover:to-orange-400 transition-all shadow-[0_0_20px_rgba(212,175,55,0.3)]"
                >
                    Enter App
                </button>
            </nav>

            {/* Hero */}
            <section className="relative z-10 flex flex-col items-center text-center px-6 pt-16 md:pt-24 pb-20">
                <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full glass border border-amber-400/30 text-amber-200 text-xs uppercase tracking-widest mb-8">
                    <SparklesIcon className="w-3.5 h-3.5" /> AI-Powered Astrology
                </div>
                <h1 className="font-display text-5xl md:text-7xl font-semibold leading-tight max-w-4xl text-transparent bg-clip-text bg-gradient-to-r from-indigo-200 via-violet-200 to-fuchsia-200">
                    Unlock Your Cosmic Blueprint
                </h1>
                <p className="mt-6 text-lg md:text-xl text-slate-300 max-w-2xl font-serif italic">
                    A deeply personal horoscope, compatibility analysis, and life guidance — crafted by advanced AI and ancient astrological wisdom.
                </p>
                <div className="mt-10 flex flex-col sm:flex-row gap-4">
                    <button
                        onClick={onEnter}
                        className="px-8 py-4 rounded-full bg-gradient-to-r from-amber-500 to-orange-500 text-white font-semibold text-lg hover:from-amber-400 hover:to-orange-400 transition-all shadow-[0_0_40px_rgba(212,175,55,0.35)] hover:scale-105"
                    >
                        Generate My Chart — Free
                    </button>
                    <button
                        onClick={() => scrollTo('how')}
                        className="px-8 py-4 rounded-full glass border border-white/15 text-slate-200 font-semibold text-lg hover:border-amber-400/40 transition-all"
                    >
                        See How It Works
                    </button>
                </div>
                <div className="mt-12 flex flex-wrap justify-center gap-6 text-sm text-slate-400">
                    <span className="flex items-center gap-2"><SunIcon className="w-4 h-4 text-amber-400" /> Western &amp; Vedic</span>
                    <span className="flex items-center gap-2"><MoonIcon className="w-4 h-4 text-indigo-300" /> Instant AI Reports</span>
                    <span className="flex items-center gap-2"><HeartIcon className="w-4 h-4 text-pink-300" /> Compatibility Match</span>
                </div>

                {/* Email capture */}
                <div className="mt-12 max-w-md mx-auto">
                    <form onSubmit={handleEmailSubmit} className="flex flex-col sm:flex-row gap-3">
                        <input
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="Enter your email for a free reading"
                            className="flex-1 px-4 py-3 rounded-full bg-white/[0.06] border border-white/15 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-400/50"
                            required
                        />
                        <button
                            type="submit"
                            disabled={emailLoading}
                            className="px-6 py-3 rounded-full glass border border-amber-400/40 text-amber-200 font-semibold hover:bg-amber-500/10 transition-all disabled:opacity-50"
                        >
                            {emailLoading ? 'Sending...' : 'Get Free Reading'}
                        </button>
                    </form>
                    {emailMsg && <p className="mt-3 text-sm text-amber-300">{emailMsg}</p>}
                    <p className="mt-3 text-xs text-slate-500">No spam. Unsubscribe anytime.</p>
                </div>
            </section>

            {/* Features */}
            <section id="features" className="relative z-10 px-6 py-20">
                <SectionTitle
                    eyebrow="What you get"
                    title="A Complete Cosmic Reading"
                    sub="Every chart is calculated with precision and interpreted with deep, human insight."
                />
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 max-w-6xl mx-auto">
                    <FeatureCard icon={<SunIcon className="w-6 h-6" />} title="Natal Chart Analysis" desc="Your sun, moon, rising, and every planetary placement — decoded into a rich character portrait." />
                    <FeatureCard icon={<HeartIcon className="w-6 h-6" />} title="Compatibility Match" desc="See how two charts align across emotion, communication, values, and synergy." />
                    <FeatureCard icon={<SparklesIcon className="w-6 h-6" />} title="AI Astrologer Chat" desc="Ask anything about your chart and get thoughtful, context-aware answers in real time." />
                    <FeatureCard icon={<MoonIcon className="w-6 h-6" />} title="Yearly Forecasts" desc="Health, finance, family, and career outlooks for the year ahead — and the next decade." />
                    <FeatureCard icon={<NakshatraIcon className="w-6 h-6" />} title="Vedic Depth" desc="Nakshatras, D-9 Navamsa chart, transits, and Gun Milan for the full Jyotish experience." />
                    <FeatureCard icon={<AstrologyIcon className="w-6 h-6" />} title="Beautiful PDF Reports" desc="Export your full reading as an elegant, shareable PDF you can keep forever." />
                </div>
            </section>

            {/* How it works */}
            <section id="how" className="relative z-10 px-6 py-20">
                <SectionTitle eyebrow="Simple" title="Three Steps to Your Reading" />
                <div className="grid grid-cols-1 md:grid-cols-3 gap-8 max-w-5xl mx-auto">
                    {[
                        { n: '01', t: 'Enter Birth Details', d: 'Name, date, time, and place of birth. That is all we need.' },
                        { n: '02', t: 'AI Calculates Your Chart', d: 'Our engine computes your exact planetary positions in seconds.' },
                        { n: '03', t: 'Receive Your Reading', d: 'A rich, personal horoscope with forecasts, guidance, and more.' },
                    ].map(s => (
                        <div key={s.n} className="text-center">
                            <div className="font-display text-5xl text-amber-400/40 mb-4">{s.n}</div>
                            <h3 className="font-serif text-xl font-semibold text-white mb-2">{s.t}</h3>
                            <p className="text-slate-400 text-sm">{s.d}</p>
                        </div>
                    ))}
                </div>
            </section>

            {/* Pricing */}
            <section id="pricing" className="relative z-10 px-6 py-20">
                <SectionTitle eyebrow="Pricing" title="Choose Your Path" sub="Start free. Upgrade when you're ready to go deeper." />
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-5xl mx-auto">
                    {[
                        { name: 'Free', price: '$0', tag: 'Forever', features: ['Basic natal chart', 'Sun / Moon / Rising', '1 AI question / day'], cta: 'Start Free', popular: false },
                        { name: 'Pro', price: '$9', tag: '/month', features: ['Full natal report', 'Compatibility match', 'Unlimited AI chat', 'Yearly forecasts', 'PDF export'], cta: 'Go Pro', popular: true },
                        { name: 'Premium', price: '$19', tag: '/month', features: ['Everything in Pro', 'Advanced Vedic (D9, Nakshatra)', 'Transit alerts', 'Priority support'], cta: 'Go Premium', popular: false },
                    ].map(p => (
                        <div key={p.name} className={`relative rounded-2xl p-7 ${p.popular ? 'bg-gradient-to-b from-amber-500/15 to-orange-500/5 border border-amber-400/40 shadow-[0_0_40px_rgba(212,175,55,0.15)]' : 'glass border border-white/10'}`}>
                            {p.popular && <span className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-full bg-amber-500 text-white text-xs font-bold uppercase tracking-wider">Most Popular</span>}
                            <h3 className="font-display text-xl text-white mb-1">{p.name}</h3>
                            <div className="mb-5">
                                <span className="text-4xl font-bold text-white">{p.price}</span>
                                <span className="text-slate-400 text-sm ml-1">{p.tag}</span>
                            </div>
                            <ul className="space-y-2.5 mb-7 text-sm text-slate-300">
                                {p.features.map(f => <li key={f} className="flex items-start gap-2"><span className="text-amber-400 mt-0.5">✦</span>{f}</li>)}
                            </ul>
                            <button onClick={() => p.name === 'Free' ? onEnter() : handleCheckout(p.name === 'Pro' ? 'pro' : 'premium')} className={`w-full py-3 rounded-full font-semibold transition-all ${p.popular ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white hover:from-amber-400 hover:to-orange-400' : 'glass border border-white/15 text-slate-200 hover:border-amber-400/40'}`}>{p.cta}</button>
                        </div>
                    ))}
                </div>
            </section>

            {/* Testimonials */}
            <section id="testimonials" className="relative z-10 px-6 py-20">
                <SectionTitle eyebrow="Stories" title="Loved by Seekers" />
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-5xl mx-auto">
                    {[
                        { q: 'The compatibility reading was eerily accurate. It described exactly how we communicate.', n: 'Priya, 34' },
                        { q: 'I was skeptical, but the yearly forecast gave me real clarity about my career move.', n: 'Marcus, 41' },
                        { q: 'The Vedic chart with Nakshatras is the most detailed I have ever seen. Beautiful.', n: 'Ananya, 28' },
                    ].map(t => (
                        <div key={t.n} className="glass rounded-2xl p-6 border border-white/10">
                            <div className="text-amber-400 mb-3">★★★★★</div>
                            <p className="text-slate-300 font-serif italic mb-4">"{t.q}"</p>
                            <p className="text-sm text-slate-500">{t.n}</p>
                        </div>
                    ))}
                </div>
            </section>

            {/* Final CTA */}
            <section className="relative z-10 px-6 py-24 text-center">
                <div className="max-w-3xl mx-auto">
                    <h2 className="font-display text-4xl md:text-5xl font-semibold text-transparent bg-clip-text bg-gradient-to-r from-amber-200 via-yellow-200 to-orange-200">
                        Ready to Discover Your Cosmic Blueprint?
                    </h2>
                    <p className="mt-5 text-slate-300 font-serif italic text-lg">Your stars are waiting. It takes less than a minute.</p>
                    <button
                        onClick={onEnter}
                        className="mt-9 px-10 py-4 rounded-full bg-gradient-to-r from-amber-500 to-orange-500 text-white font-semibold text-lg hover:from-amber-400 hover:to-orange-400 transition-all shadow-[0_0_50px_rgba(212,175,55,0.4)] hover:scale-105"
                    >
                        Get Started Free
                    </button>
                </div>
            </section>

            {/* Footer */}
            <footer className="relative z-10 border-t border-white/10 px-6 py-8 text-center text-xs text-slate-500">
                <p className="mb-2">Celestial Insights — for entertainment and self-reflection. Not a substitute for professional advice.</p>
                <p>© {new Date().getFullYear()} Celestial Insights. Crafted under the stars. ✦</p>
            </footer>
        </div>
    );
};
