import React from 'react';
import type { SystemComparison } from '../types';

interface SystemComparisonDisplayProps {
  comparison: SystemComparison;
}

/**
 * How closely the two readings agree, with the evidence behind the number.
 * The meter is a real progressbar so the value is announced, not just drawn.
 */
export const SystemComparisonDisplay: React.FC<SystemComparisonDisplayProps> = ({ comparison }) => {
  const percentage = comparison.matchPercentage;

  return (
    <section
      id="system-comparison"
      className="glass-strong border border-violet-500/25 rounded-2xl shadow-2xl p-6 md:p-8"
    >
      <div className="text-center mb-8">
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-violet-300">
          Western vs Vedic
        </p>
        <h2 className="font-serif text-3xl md:text-4xl mt-2 text-transparent bg-clip-text bg-gradient-to-r from-indigo-200 via-violet-200 to-fuchsia-200">
          How closely the readings match
        </h2>
      </div>

      <div className="flex items-center gap-4 mb-4">
        <div
          role="progressbar"
          aria-label="How closely the two readings match"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percentage}
          className="flex-1 h-3 rounded-full bg-white/[0.08] overflow-hidden"
        >
          <div
            className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-violet-500 to-fuchsia-500 transition-all duration-700"
            style={{ width: `${percentage}%` }}
          />
        </div>
        <span className="text-2xl font-bold text-white tabular-nums">{percentage}%</span>
      </div>

      {comparison.summary && (
        <p className="text-slate-300 text-center mb-8 max-w-2xl mx-auto">{comparison.summary}</p>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] p-5">
          <h3 className="font-semibold text-emerald-200 mb-3">Shared conclusions</h3>
          {comparison.similarities.length > 0 ? (
            <ul className="space-y-2 text-sm text-slate-200">
              {comparison.similarities.map((item, index) => (
                <li key={index} className="flex gap-2">
                  <span className="text-emerald-400 mt-0.5">•</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-400">No shared conclusions were identified.</p>
          )}
        </div>

        <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.06] p-5">
          <h3 className="font-semibold text-amber-200 mb-3">Where they differ</h3>
          {comparison.differences.length > 0 ? (
            <ul className="space-y-2 text-sm text-slate-200">
              {comparison.differences.map((item, index) => (
                <li key={index} className="flex gap-2">
                  <span className="text-amber-400 mt-0.5">•</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-400">No meaningful differences were identified.</p>
          )}
        </div>
      </div>
    </section>
  );
};
