import React, { useEffect, useState } from 'react';
import { generateInterviewQuestions, InterviewQuestion } from '../services/ollamaService';
import { LifeContext, LocationInput } from '../types';
import { SparklesIcon } from './icons/SparklesIcon';

interface InterviewStepProps {
    personLabel: string;
    name: string;
    date: string;
    time: string;
    locationInput: LocationInput;
    astrologySystem: 'Western' | 'Vedic';
    lifeContext?: LifeContext;
    onComplete: (answers: { question: string; answer: string }[]) => void;
    onSkip: () => void;
}

interface AnswerState {
    choice: 'Yes' | 'No' | '';
    detail: string;
}

export const InterviewStep: React.FC<InterviewStepProps> = ({
    personLabel, name, date, time, locationInput, astrologySystem, lifeContext, onComplete, onSkip,
}) => {
    const [questions, setQuestions] = useState<InterviewQuestion[]>([]);
    const [answers, setAnswers] = useState<Record<number, AnswerState>>({});
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const qs = await generateInterviewQuestions(name, date, time, locationInput, astrologySystem, lifeContext);
                if (!cancelled) setQuestions(qs);
            } catch (e) {
                if (!cancelled) setError('Could not generate questions. Please try again or skip.');
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => { cancelled = true; };
    }, []);

    const setChoice = (i: number, choice: 'Yes' | 'No') => {
        setAnswers(prev => ({ ...prev, [i]: { choice, detail: prev[i]?.detail || '' } }));
    };
    const setDetail = (i: number, detail: string) => {
        setAnswers(prev => ({ ...prev, [i]: { choice: prev[i]?.choice || '', detail } }));
    };

    const handleSubmit = () => {
        const filled = questions
            .map((q, i) => {
                const a = answers[i];
                if (!a || !a.choice) return null;
                const answer = a.detail.trim() ? `${a.choice} — ${a.detail.trim()}` : a.choice;
                return { question: q.question, answer };
            })
            .filter((a): a is { question: string; answer: string } => a !== null);
        onComplete(filled);
    };

    const answeredCount = questions.filter((_, i) => answers[i]?.choice).length;

    return (
        <div className="glass-strong rounded-2xl border border-amber-400/20 p-6 space-y-5">
            <div className="flex items-center gap-3">
                <div className="p-2 rounded-full bg-amber-500/20 text-amber-300">
                    <SparklesIcon className="w-5 h-5" />
                </div>
                <div>
                    <h3 className="font-serif text-xl font-semibold text-white">Enhance Accuracy — {personLabel}</h3>
                    <p className="text-sm text-slate-400">Answer a few quick questions to ground your reading in real life events.</p>
                </div>
            </div>

            {loading && (
                <div className="text-center py-6 text-slate-300">
                    <div className="inline-block w-8 h-8 border-2 border-amber-400/40 border-t-amber-400 rounded-full animate-spin mb-3"></div>
                    <p>Consulting the stars to craft your questions...</p>
                </div>
            )}

            {error && !loading && (
                <div className="text-center py-4">
                    <p className="text-red-300 text-sm mb-3">{error}</p>
                    <button onClick={onSkip} className="px-4 py-2 rounded-full glass border border-white/15 text-slate-200 text-sm">Skip</button>
                </div>
            )}

            {!loading && !error && (
                <>
                    <div className="space-y-4">
                        {questions.map((q, i) => (
                            <div key={i} className="bg-white/[0.03] border border-white/10 rounded-xl p-4">
                                <p className="text-slate-200 font-medium mb-3">{i + 1}. {q.question}</p>
                                <div className="flex gap-2 mb-3">
                                    {(['Yes', 'No'] as const).map(choice => (
                                        <button
                                            key={choice}
                                            type="button"
                                            onClick={() => setChoice(i, choice)}
                                            className={`px-4 py-1.5 rounded-full text-sm font-semibold border transition-all ${
                                                answers[i]?.choice === choice
                                                    ? 'bg-amber-500 text-white border-amber-400'
                                                    : 'bg-white/[0.05] text-slate-300 border-white/15 hover:bg-white/[0.09]'
                                            }`}
                                        >
                                            {choice}
                                        </button>
                                    ))}
                                </div>
                                {q.followUp && answers[i]?.choice && (
                                    <input
                                        type="text"
                                        value={answers[i]?.detail || ''}
                                        onChange={(e) => setDetail(i, e.target.value)}
                                        placeholder={q.followUp}
                                        className="w-full px-3 py-2 rounded-lg bg-white/[0.05] border border-white/15 text-slate-100 placeholder-slate-500 text-sm focus:outline-none focus:border-amber-400/50"
                                    />
                                )}
                            </div>
                        ))}
                    </div>

                    <div className="flex flex-col sm:flex-row gap-3 pt-2">
                        <button
                            onClick={handleSubmit}
                            disabled={answeredCount === 0}
                            className="flex-1 py-3 rounded-full bg-gradient-to-r from-amber-500 to-orange-500 text-white font-semibold hover:from-amber-400 hover:to-orange-400 transition-all disabled:opacity-50"
                        >
                            Use Answers ({answeredCount}/{questions.length})
                        </button>
                        <button
                            onClick={onSkip}
                            className="px-6 py-3 rounded-full glass border border-white/15 text-slate-300 hover:border-amber-400/40 transition-all"
                        >
                            Skip
                        </button>
                    </div>
                </>
            )}
        </div>
    );
};
