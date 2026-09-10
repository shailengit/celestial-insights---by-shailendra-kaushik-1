import React from 'react';
import { CompatibilityData } from '@/types';
import { HeartIcon } from '@/components/icons/HeartIcon';

interface CompatibilityDisplayProps {
    data: CompatibilityData;
    isVedic: boolean;
}

export const CompatibilityDisplay: React.FC<CompatibilityDisplayProps> = ({ data, isVedic }) => {
    const theme = {
        bg: 'glass-strong',
        text: 'text-slate-100',
        borderColor: isVedic ? 'border-amber-500/20' : 'border-indigo-500/20',
        accent: isVedic ? 'text-amber-300' : 'text-pink-300',
        progressBg: isVedic ? 'bg-amber-500/20' : 'bg-slate-700',
        meterGradient: isVedic
            ? 'from-amber-400 via-orange-500 to-pink-500'
            : 'from-indigo-400 via-purple-500 to-pink-500',
        meterGlow: isVedic ? 'shadow-amber-500/30' : 'shadow-pink-500/30',
    };

    // Calculate color based on score
    const getScoreColor = (score: number) => {
        if (score >= 80) return isVedic ? 'text-green-400' : 'text-green-400';
        if (score >= 60) return isVedic ? 'text-amber-400' : 'text-amber-400';
        if (score >= 40) return isVedic ? 'text-orange-400' : 'text-orange-400';
        return isVedic ? 'text-red-400' : 'text-red-400';
    };

    const getScoreLabel = (score: number) => {
        if (score >= 85) return '💫 Exceptional';
        if (score >= 70) return '✨ Strong';
        if (score >= 55) return '🌙 Promising';
        if (score >= 40) return '⚡ Challenging';
        return '🔥 Complex';
    };

    return (
        <div className={`w-full max-w-4xl mx-auto ${theme.bg} ${theme.borderColor} border rounded-xl shadow-2xl overflow-hidden backdrop-blur-xl animate-fade-in`}>
            {/* Header / Score Section */}
            <div className="p-8 text-center border-b border-inherit pdf-section">
                <div className="flex justify-center items-center gap-4 mb-4">
                    <HeartIcon className={`w-12 h-12 ${theme.accent} animate-pulse`} />
                    <h2 className="text-3xl font-bold bg-gradient-to-r from-red-500 to-pink-500 bg-clip-text text-transparent">
                        Compatibility Match
                    </h2>
                </div>

                {/* Person Names */}
                <div className="flex justify-center items-center gap-8 mb-8">
                    <div className="text-center">
                        <p className={`text-2xl font-bold ${theme.accent}`}>{data.person1.name}</p>
                        <p className="text-sm opacity-70">{data.person1.sunSign} Sun • {data.person1.moonSign} Moon</p>
                    </div>
                    <div className="text-4xl font-light opacity-30">&</div>
                    <div className="text-center">
                        <p className={`text-2xl font-bold ${theme.accent}`}>{data.person2.name}</p>
                        <p className="text-sm opacity-70">{data.person2.sunSign} Sun • {data.person2.moonSign} Moon</p>
                    </div>
                </div>

                {/* Premium Score Meter */}
                <div id="compatibility-score-ring" className="relative inline-flex flex-col items-center justify-center">
                    {/* Outer glow */}
                    <div className={`absolute w-44 h-44 rounded-full bg-gradient-to-br ${theme.meterGradient} opacity-20 blur-xl`} />

                    {/* Main ring */}
                    <div className="relative">
                        <svg className="w-40 h-40 transform -rotate-90">
                            {/* Background track */}
                            <circle
                                className={isVedic ? 'text-amber-100' : 'text-slate-700'}
                                strokeWidth="10"
                                stroke="currentColor"
                                fill="transparent"
                                r="70"
                                cx="80"
                                cy="80"
                            />
                            {/* Gradient definition */}
                            <defs>
                                <linearGradient id="scoreGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                                    <stop offset="0%" stopColor={isVedic ? '#f59e0b' : '#818cf8'} />
                                    <stop offset="50%" stopColor={isVedic ? '#ef4444' : '#a855f7'} />
                                    <stop offset="100%" stopColor={isVedic ? '#ec4899' : '#ec4899'} />
                                </linearGradient>
                            </defs>
                            {/* Progress arc */}
                            <circle
                                stroke="url(#scoreGradient)"
                                strokeWidth="10"
                                strokeDasharray={440}
                                strokeDashoffset={440 - (440 * data.overallScore) / 100}
                                strokeLinecap="round"
                                fill="transparent"
                                r="70"
                                cx="80"
                                cy="80"
                                className="drop-shadow-lg"
                                style={{
                                    transition: 'stroke-dashoffset 1.5s ease-out',
                                    filter: 'drop-shadow(0 0 8px rgba(236, 72, 153, 0.4))'
                                }}
                            />
                        </svg>

                        {/* Score display */}
                        <div className="absolute inset-0 flex flex-col items-center justify-center">
                            <span className={`text-5xl font-bold ${getScoreColor(data.overallScore)}`}>
                                {data.overallScore}
                            </span>
                            <span className="text-xs uppercase tracking-widest opacity-60 mt-1">Match Score</span>
                        </div>
                    </div>

                    {/* Score label */}
                    <div className={`mt-4 px-4 py-1.5 rounded-full bg-gradient-to-r ${theme.meterGradient} text-white text-sm font-semibold shadow-lg ${theme.meterGlow}`}>
                        {getScoreLabel(data.overallScore)}
                    </div>
                </div>

                {/* Gun Milan for Vedic */}
                {isVedic && data.vedicSpecifics && (
                    <div className="mt-6">
                        <span className="inline-block px-5 py-2 rounded-full bg-gradient-to-r from-amber-500/20 to-orange-500/20 text-amber-200 font-semibold border border-amber-500/30 shadow-sm">
                            🕉️ Gun Milan: {data.vedicSpecifics.gunMilanScore}
                        </span>
                    </div>
                )}
            </div>

            {/* Analysis Areas - Improved cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 p-8">
                {Object.entries(data.compatibilityAreas).map(([key, area]) => (
                    <div key={key} className={`p-5 rounded-xl ${isVedic ? 'bg-gradient-to-br from-amber-500/10 to-orange-500/5' : 'bg-gradient-to-br from-slate-700/30 to-slate-800/30'} border ${theme.borderColor} pdf-section shadow-sm hover:shadow-md transition-shadow`}>
                        <div className="flex justify-between items-center mb-3">
                            <h3 className="capitalize font-bold text-lg">
                                {key.replace(/([A-Z])/g, ' $1')
                                    .replace(/^./, (str) => str.toUpperCase())
                                    .replace("Physical And Romantic", "Chemistry & Romance")
                                    .replace("Dynamic Synergy", "Synergy & Energy")
                                }
                            </h3>
                            <span className={`text-xl font-bold ${getScoreColor(area.score)}`}>{area.score}%</span>
                        </div>
                        {/* Progress bar with gradient */}
                        <div className={`w-full h-2 ${theme.progressBg} rounded-full mb-4 overflow-hidden`}>
                            <div
                                className={`h-full rounded-full bg-gradient-to-r ${theme.meterGradient}`}
                                style={{ width: `${area.score}%`, transition: 'width 1s ease-out' }}
                            />
                        </div>
                        <p className="text-sm opacity-80 leading-relaxed">{area.analysis}</p>
                    </div>
                ))}
            </div>

            {/* Strengths & Challenges */}
            <div className="grid grid-cols-1 md:grid-cols-2 border-t border-inherit pdf-section">
                <div className={`p-8 ${isVedic ? 'border-r' : 'md:border-r'} border-inherit`}>
                    <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
                        <span className="w-6 h-6 rounded-full bg-green-500/20 text-green-300 flex items-center justify-center text-sm">✓</span>
                        Strengths
                    </h3>
                    <ul className="space-y-3">
                        {data.strengths.map((s, i) => (
                            <li key={i} className="text-sm flex gap-3 items-start">
                                <span className="text-green-500 mt-0.5">•</span>
                                <span>{s}</span>
                            </li>
                        ))}
                    </ul>
                </div>
                <div className="p-8">
                    <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
                        <span className="w-6 h-6 rounded-full bg-red-500/20 text-red-300 flex items-center justify-center text-sm">!</span>
                        Challenges
                    </h3>
                    <ul className="space-y-3">
                        {data.challenges.map((c, i) => (
                            <li key={i} className="text-sm flex gap-3 items-start">
                                <span className="text-red-500 mt-0.5">•</span>
                                <span>{c}</span>
                            </li>
                        ))}
                    </ul>
                </div>
            </div>

            {/* Verdict - Enhanced */}
            <div className={`p-8 bg-gradient-to-r ${isVedic ? 'from-amber-900/30 via-orange-900/20 to-pink-900/20' : 'from-indigo-900/30 via-purple-900/30 to-pink-900/30'} text-center pdf-section`}>
                <h3 className="text-xl font-bold mb-3 flex items-center justify-center gap-2">
                    ✨ The Celestial Verdict
                </h3>
                <p className={`italic text-lg ${isVedic ? 'text-amber-100' : 'text-slate-200'} leading-relaxed max-w-2xl mx-auto`}>
                    "{data.verdict}"
                </p>
            </div>

            {/* Details (Doshas / Aspects) */}
            {/* Details (Doshas / Aspects) */}
            {(data.vedicSpecifics?.keyDoshas?.length || data.westernSpecifics?.keyAspects?.length) ? (
                <div className="p-6 text-center border-t border-inherit bg-black/5 pdf-section">
                    <p className="text-xs uppercase tracking-widest opacity-50 mb-4">Key Influences</p>
                    <div className="flex flex-wrap justify-center gap-2">
                        {data.vedicSpecifics?.keyDoshas?.map((d, i) => (
                            <span key={i} className="text-xs px-3 py-1.5 rounded-full border border-red-500/30 bg-red-500/10 text-red-300 font-medium">{d}</span>
                        ))}
                        {data.westernSpecifics?.keyAspects?.map((a, i) => (
                            <span key={i} className="text-xs px-3 py-1.5 rounded-full border border-indigo-500/30 bg-indigo-500/10 text-indigo-300 font-medium">{a}</span>
                        ))}
                    </div>
                </div>
            ) : null}

            <div className="p-4 text-center opacity-40 text-[10px]">
                {data.disclaimer}
            </div>
        </div>
    );
};
