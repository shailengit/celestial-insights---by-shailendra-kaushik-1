import type { HoroscopeData, SystemComparison } from '../types';

/**
 * Model output is untrusted: the score may be out of range, a string, or
 * missing, and the lists may not be arrays at all. Normalise once, here, so
 * the UI and the report never have to defend against it.
 */
export function normalizeSystemComparison(raw: unknown): SystemComparison {
  const data = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  // Models occasionally answer "72%" or "72 percent"; keep the numeric part.
  const rawScore = data.matchPercentage;
  const score =
    typeof rawScore === 'number'
      ? rawScore
      : Number.parseFloat(String(rawScore ?? '').replace(/[^0-9.-]+/g, ''));

  const strings = (value: unknown): string[] =>
    Array.isArray(value)
      ? value.map((item) => String(item ?? '').trim()).filter(Boolean)
      : [];

  return {
    matchPercentage: Number.isFinite(score)
      ? Math.min(100, Math.max(0, Math.round(score)))
      : 0,
    similarities: strings(data.similarities),
    differences: strings(data.differences),
    summary: String(data.summary ?? '').trim(),
  };
}

export interface ComparisonPrompt {
  systemInstruction: string;
  userPrompt: string;
}

/** A readable digest of one reading - enough to compare conclusions. */
export function readingDigest(data: HoroscopeData): string {
  const years = (data.yearlyForecasts || [])
    .slice(0, 3)
    .map(
      (forecast) =>
        `  ${forecast.year}: health=${forecast.health}; finance=${forecast.finance}; ` +
        `family=${forecast.familyLife}; career/relationships=${forecast.careerAndRelationships}`
    )
    .join('\n');

  return [
    `System: ${data.astrologySystem}`,
    `Sun: ${data.sunSign}; Moon: ${data.moonSign}; Ascendant: ${data.ascendantSign}`,
    `Core traits: ${data.characterAnalysis?.coreTraits || ''}`,
    `Strengths: ${data.characterAnalysis?.strengths || ''}`,
    `Challenges: ${data.characterAnalysis?.challenges || ''}`,
    `General outlook: ${data.generalOutlook || ''}`,
    years ? `Early yearly forecasts:\n${years}` : '',
    `Ten-year outlook: ${data.tenYearOutlook || ''}`,
    `Strategic focus: ${data.lifeManeuverGuidance?.focusArea || ''}`,
    `Actionable advice: ${data.lifeManeuverGuidance?.actionableAdvice || ''}`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildComparisonPrompt(
  western: HoroscopeData,
  vedic: HoroscopeData
): ComparisonPrompt {
  const systemInstruction = `You are an expert astrology editor.
You are given two finished natal readings of the SAME person and birth data:
one produced with Western (tropical) astrology and one with Vedic (sidereal)
astrology. The charts genuinely differ, so judge the READINGS, not the charts.

Measure how closely the two readings agree in their conclusions. Anchor the
percentage:
- 80-100: they reach the same core conclusions about character, strengths,
  challenges and direction.
- 50-79: substantial overlap, but meaningful differences in emphasis or
  prediction.
- 20-49: some shared themes, but the main conclusions diverge.
- 0-19: the readings contradict each other.

Return ONLY a valid JSON object (no markdown, no code fences) with EXACTLY:
{
  "matchPercentage": number (0-100),
  "similarities": [ string ],
  "differences": [ string ],
  "summary": string
}
Give 3-6 concrete similarities and 3-6 concrete differences. Each item must
cite what the readings actually say, not a generic astrological platitude.`;

  const userPrompt = `Compare these two readings for ${western.name}.

=== WESTERN READING ===
${readingDigest(western)}

=== VEDIC READING ===
${readingDigest(vedic)}

How closely do these two readings match?`;

  return { systemInstruction, userPrompt };
}

export interface CombinedChatContext {
  systemInstruction: string;
  contextSummary: string;
}

/**
 * The astrologer chat in combined mode answers from both systems and the
 * comparison, so it can discuss where they agree and disagree.
 */
export function buildCombinedChatContext(
  western: HoroscopeData,
  vedic: HoroscopeData,
  comparison: SystemComparison
): CombinedChatContext {
  const systemInstruction = `You are a wise astrologer discussing TWO readings of the same natal chart:
a Western (tropical) reading and a Vedic (sidereal) reading. The user sees both.
Answer from both systems together, and be explicit when the two disagree about
which system says what. Use the comparison section to explain the percentage.
TODAY'S DATE: ${new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })}. Use it as the reference point for anything "current" or "future".`;

  const contextSummary = `This is a combined Western + Vedic report for ${western.name}.

=== WESTERN READING ===
${readingDigest(western)}

=== VEDIC READING ===
${readingDigest(vedic)}

=== COMPARISON ===
Match percentage: ${comparison.matchPercentage}%
Summary: ${comparison.summary}
Similarities:
${comparison.similarities.map((item) => `- ${item}`).join('\n')}
Differences:
${comparison.differences.map((item) => `- ${item}`).join('\n')}`;

  return { systemInstruction, contextSummary };
}
