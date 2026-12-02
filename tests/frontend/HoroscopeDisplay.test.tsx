import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { HoroscopeDisplay } from '../../components/HoroscopeDisplay';
import type { HoroscopeData } from '../../types';

const vedic: HoroscopeData = {
  name: 'Jana',
  location: 'Baltimore, Maryland, USA',
  latitude: 39.29,
  longitude: -76.62,
  astrologySystem: 'Vedic',
  sunSign: 'Aries',
  ascendantSign: 'Leo',
  moonSign: 'Libra',
  planetaryPositions: [{ planet: 'Sun', sign: 'Aries', degrees: '13:00' }],
  characterAnalysis: { coreTraits: 'Intuitive.', strengths: 'Warm.', challenges: 'Scattered.' },
  generalOutlook: 'Outlook.',
  yearlyForecasts: [],
  tenYearOutlook: 'Ten years.',
  lifeManeuverGuidance: { focusArea: 'Focus.', actionableAdvice: 'Advice.' },
  disclaimer: 'For reflection.',
};

describe('HoroscopeDisplay chart ids', () => {
  it('prefixes the chart ids when asked, so two readings can coexist', () => {
    render(<HoroscopeDisplay horoscopeData={vedic} chartIdPrefix="vedic-" />);

    expect(document.getElementById('vedic-chart-main-visual')).not.toBeNull();
    expect(document.getElementById('chart-main-visual')).toBeNull();
  });

  it('keeps the original ids by default', () => {
    render(<HoroscopeDisplay horoscopeData={vedic} />);

    expect(document.getElementById('chart-main-visual')).not.toBeNull();
  });
});
