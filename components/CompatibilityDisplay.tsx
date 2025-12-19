import React from 'react';
import { CompatibilityData } from '@/services/geminiService';
import { HeartIcon } from '@/components/icons/HeartIcon';

interface CompatibilityDisplayProps {
    data: CompatibilityData;
    isVedic: boolean;
}

export const CompatibilityDisplay: React.FC<CompatibilityDisplayProps> = ({ data, isVedic }) => {
    const theme = {
        bg: isVedic ? 'bg-white/80' : 'bg-slate-800/50',
        text: isVedic ? 'text-slate-900' : 'text-slate-100',
        borderColor: isVedic ? 'border-amber-200' : 'border-slate-700',
        accent: isVedic ? 'text-red-700' : 'text-pink-400',
        progressBg: isVedic ? 'bg-amber-100' : 'bg-slate-700',
        progressBar: isVedic ? 'bg-red-600' : 'bg-pink-500',
    };

    return (
        <div className={`w-full max-w-4xl mx-auto ${theme.bg} ${theme.borderColor} border rounded-xl shadow-2xl overflow-hidden backdrop-blur-xl animate-fade-in`}>
            {/* Header / Score Section */}
            <div className="p-8 text-center border-b border-inherit">
                <div className="flex justify-center items-center gap-4 mb-4">
                    <HeartIcon className={`w-12 h-12 ${theme.accent} animate-pulse`} />
                    <h2 className="text-3xl font-bold bg-gradient-to-r from-red-500 to-pink-500 bg-clip-text text-transparent">
                        Compatibility Match
                    </h2>
                </div>

                <div className="flex justify-center items-center gap-8 mb-6">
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

                <div className="relative inline-flex items-center justify-center">
                    <svg className="w-32 h-32">
                        <circle
                            className="text-slate-200"
                            strokeWidth="8"
                            stroke="currentColor"
                            fill="transparent"
                            r="58"
                            cx="64"
                            cy="64"
                        />
                        <circle
                            className={theme.progressBar.replace('bg-', 'text-')}
                            strokeWidth="8"
                            strokeDasharray={364.4}
                            strokeDashoffset={364.4 - (364.4 * data.overallScore) / 100}
                            strokeLinecap="round"
                            stroke="currentColor"
                            fill="transparent"
                            r="58"
                            cx="64"
                            cy="64"
                            style={{ transition: 'stroke-dashoffset 1s ease-in-out' }}
                        />
                    </svg>
                    <div className="absolute flex flex-col items-center">
                        <span className="text-3xl font-bold">{data.overallScore}%</span>
                        <span className="text-xs uppercase tracking-widest opacity-60">Match</span>
                    </div>
                </div>

                {data.vedicSpecifics && (
                    <div className="mt-4">
                        <span className="inline-block px-4 py-1 rounded-full bg-amber-100 text-amber-800 text-sm font-semibold border border-amber-200">
                            Gun Milan: {data.vedicSpecifics.gunMilanScore}
                        </span>
                    </div>
                )}
            </div>

            {/* Analysis Areas */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 p-8">
                {Object.entries(data.compatibilityAreas).map(([key, area]) => (
                    <div key={key} className={`p-4 rounded-lg bg-black/5 border ${theme.borderColor}`}>
                        <div className="flex justify-between items-center mb-2">
                            <h3 className="capitalize font-semibold">
                                {key.replace(/([A-Z])/g, ' $1')
                                    .replace(/^./, (str) => str.toUpperCase())
                                    .replace("Physical And Romantic", "Chemistry & Romance")
                                    .replace("Dynamic Synergy", "Synergy & Energy")
                                }
                            </h3>
                            <span className={`text-lg font-bold ${theme.accent}`}>{area.score}%</span>
                        </div>
                        <div className={`w-full h-1.5 ${theme.progressBg} rounded-full mb-3`}>
                            <div
                                className={`h-full ${theme.progressBar} rounded-full`}
                                style={{ width: `${area.score}%` }}
                            />
                        </div>
                        <p className="text-sm opacity-80 leading-relaxed">{area.analysis}</p>
                    </div>
                ))}
            </div>

            {/* Strengths & Challenges */}
            <div className="grid grid-cols-1 md:grid-cols-2 border-t border-inherit">
                <div className="p-8 border-r border-inherit">
                    <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
                        <span className="text-green-500">✓</span> Strengths
                    </h3>
                    <ul className="space-y-2">
                        {data.strengths.map((s, i) => (
                            <li key={i} className="text-sm flex gap-2">
                                <span className="text-green-500">•</span> {s}
                            </li>
                        ))}
                    </ul>
                </div>
                <div className="p-8">
                    <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
                        <span className="text-red-500">!</span> Challenges
                    </h3>
                    <ul className="space-y-2">
                        {data.challenges.map((c, i) => (
                            <li key={i} className="text-sm flex gap-2">
                                <span className="text-red-500">•</span> {c}
                            </li>
                        ))}
                    </ul>
                </div>
            </div>

            {/* Verdict */}
            <div className={`p-8 bg-gradient-to-r ${isVedic ? 'from-amber-50 to-red-50' : 'from-indigo-900/20 to-pink-900/20'} text-center`}>
                <h3 className="text-xl font-bold mb-2">The Celestial Verdict</h3>
                <p className="italic text-lg opacity-90">"{data.verdict}"</p>
            </div>

            {/* Details (Doshas / Aspects) */}
            {(data.vedicSpecifics?.keyDoshas.length || data.westernSpecifics?.keyAspects.length) && (
                <div className="p-6 text-center border-t border-inherit bg-black/5">
                    <p className="text-xs uppercase tracking-widest opacity-50 mb-3">Key Influences</p>
                    <div className="flex flex-wrap justify-center gap-2">
                        {data.vedicSpecifics?.keyDoshas.map((d, i) => (
                            <span key={i} className="text-xs px-2 py-1 rounded border border-red-200 bg-red-50 text-red-700">{d}</span>
                        ))}
                        {data.westernSpecifics?.keyAspects.map((a, i) => (
                            <span key={i} className="text-xs px-2 py-1 rounded border border-indigo-200 bg-indigo-50 text-indigo-700">{a}</span>
                        ))}
                    </div>
                </div>
            )}

            <div className="p-4 text-center opacity-40 text-[10px]">
                {data.disclaimer}
            </div>
        </div>
    );
};
