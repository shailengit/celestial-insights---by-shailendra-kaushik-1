import { describe, expect, it, vi } from 'vitest';
import {
  buildCombinedChatContext,
  buildComparisonPrompt,
  normalizeSystemComparison,
} from '../../services/systemComparison';
import { generateCombinedReading } from '../../services/combinedReading';
import type { HoroscopeData, SystemComparison } from '../../types';

function makeHoroscope(system: 'Western' | 'Vedic', traits: string): HoroscopeData {
  return {
    name: 'Jana',
    location: 'Baltimore, Maryland, USA',
    latitude: 39.29,
    longitude: -76.62,
    astrologySystem: system,
    sunSign: system === 'Western' ? 'Taurus' : 'Aries',
    ascendantSign: 'Leo',
    moonSign: 'Libra',
    planetaryPositions: [{ planet: 'Sun', sign: 'Taurus', degrees: '13:00' }],
    characterAnalysis: {
      coreTraits: traits,
      strengths: `${system} strengths`,
      challenges: `${system} challenges`,
    },
    generalOutlook: `${system} outlook`,
    yearlyForecasts: [],
    tenYearOutlook: `${system} ten year outlook`,
    lifeManeuverGuidance: {
      focusArea: `${system} focus`,
      actionableAdvice: `${system} advice`,
    },
    disclaimer: 'For reflection.',
  };
}

const western = makeHoroscope('Western', 'Steady and methodical.');
const vedic = makeHoroscope('Vedic', 'Intuitive and relational.');

const comparison: SystemComparison = {
  matchPercentage: 72,
  similarities: ['Both emphasise communication'],
  differences: ['Career direction differs'],
  summary: 'Mostly aligned.',
};

describe('normalizeSystemComparison', () => {
  it('clamps the score to 0-100 and trims list entries', () => {
    expect(
      normalizeSystemComparison({
        matchPercentage: 140,
        similarities: [' shared theme ', ''],
        differences: 'not-a-list',
        summary: '  mostly aligned  ',
      })
    ).toEqual({
      matchPercentage: 100,
      similarities: ['shared theme'],
      differences: [],
      summary: 'mostly aligned',
    });
  });

  it('never returns a negative or non-numeric score', () => {
    expect(normalizeSystemComparison({ matchPercentage: -5 }).matchPercentage).toBe(0);
    expect(normalizeSystemComparison({ matchPercentage: 'high' }).matchPercentage).toBe(0);
    expect(normalizeSystemComparison(null).matchPercentage).toBe(0);
  });

  it('accepts a percentage written with a trailing percent sign', () => {
    expect(normalizeSystemComparison({ matchPercentage: '72%' }).matchPercentage).toBe(72);
  });
});

describe('buildComparisonPrompt', () => {
  it('asks for a percentage and carries both readings into the prompt', () => {
    const prompt = buildComparisonPrompt(western, vedic);
    const combined = `${prompt.systemInstruction}\n${prompt.userPrompt}`;

    expect(combined).toMatch(/matchPercentage/);
    expect(combined).toMatch(/Western/);
    expect(combined).toMatch(/Vedic/);
    expect(combined).toContain(western.characterAnalysis.coreTraits);
    expect(combined).toContain(vedic.characterAnalysis.coreTraits);
    expect(combined.toLowerCase()).toMatch(/percentage/);
  });
});

describe('buildCombinedChatContext', () => {
  it('describes both systems and the comparison score to the astrologer', () => {
    const context = buildCombinedChatContext(western, vedic, comparison);
    const combined = `${context.systemInstruction}\n${context.contextSummary}`;

    expect(combined).toContain('72');
    expect(combined).toContain('Both emphasise communication');
    expect(combined).toContain(western.characterAnalysis.coreTraits);
    expect(combined).toContain(vedic.characterAnalysis.coreTraits);
    expect(combined).toMatch(/Western/);
    expect(combined).toMatch(/Vedic/);
  });
});

describe('generateCombinedReading', () => {
  const params = {
    name: 'Jana',
    date: '2026-01-01',
    time: '10:00',
    location: { type: 'name' as const, value: 'Baltimore' },
    timezone: 'America/New_York',
  };

  it('runs Western, then Vedic, then the comparison', async () => {
    const stages: string[] = [];
    const generateHoroscope = vi.fn(
      async ({ system }: { system: 'Western' | 'Vedic' }) => makeHoroscope(system, `${system} traits`)
    );
    const compare = vi.fn(async () => comparison);

    const result = await generateCombinedReading(
      { generateHoroscope, compare, onStage: (stage) => stages.push(stage) },
      params
    );

    expect(generateHoroscope.mock.calls.map(([input]) => input.system)).toEqual(['Western', 'Vedic']);
    expect(compare).toHaveBeenCalledTimes(1);
    expect(stages).toEqual(['western', 'vedic', 'comparing']);
    expect(result.western.astrologySystem).toBe('Western');
    expect(result.vedic.astrologySystem).toBe('Vedic');
    expect(result.comparison).toEqual(comparison);
  });

  it('does not compare when the Vedic reading fails', async () => {
    const stages: string[] = [];
    const generateHoroscope = vi
      .fn()
      .mockResolvedValueOnce(western)
      .mockRejectedValueOnce(new Error('vedic failed'));
    const compare = vi.fn(async () => comparison);

    await expect(
      generateCombinedReading(
        { generateHoroscope, compare, onStage: (stage) => stages.push(stage) },
        params
      )
    ).rejects.toThrow('vedic failed');

    expect(compare).not.toHaveBeenCalled();
    expect(stages).toEqual(['western', 'vedic']);
  });

  it('does not start the Vedic reading when the Western reading fails', async () => {
    const generateHoroscope = vi.fn().mockRejectedValueOnce(new Error('western failed'));
    const compare = vi.fn(async () => comparison);

    await expect(
      generateCombinedReading({ generateHoroscope, compare }, params)
    ).rejects.toThrow('western failed');

    expect(generateHoroscope).toHaveBeenCalledTimes(1);
    expect(compare).not.toHaveBeenCalled();
  });
});
