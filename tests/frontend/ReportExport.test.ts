import { describe, expect, it } from 'vitest';
import { buildComparisonSection } from '../../services/ReportExport';
import type { SystemComparison } from '../../types';

const comparison: SystemComparison = {
  matchPercentage: 72,
  similarities: ['Both emphasise communication', 'Both value family'],
  differences: ['Career direction differs'],
  summary: 'Mostly aligned.',
};

describe('buildComparisonSection', () => {
  it('renders the meter, the percentage and both lists for the HTML report', () => {
    const html = buildComparisonSection(comparison);

    expect(html).toContain('72%');
    expect(html).toContain('width:72%');
    expect(html).toContain('Both emphasise communication');
    expect(html).toContain('Both value family');
    expect(html).toContain('Career direction differs');
    expect(html).toContain('Mostly aligned.');
    expect(html).toContain('Shared conclusions');
    expect(html).toContain('Where they differ');
  });
});
