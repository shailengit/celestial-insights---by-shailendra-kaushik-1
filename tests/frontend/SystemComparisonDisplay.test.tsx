import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SystemComparisonDisplay } from '../../components/SystemComparisonDisplay';

describe('SystemComparisonDisplay', () => {
  it('shows the match percentage, meter and both lists', () => {
    render(
      <SystemComparisonDisplay
        comparison={{
          matchPercentage: 72,
          similarities: ['Both emphasise communication'],
          differences: ['Career direction differs'],
          summary: 'Mostly aligned.',
        }}
      />
    );

    expect(screen.getByText('72%')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '72');
    expect(screen.getByText('Both emphasise communication')).toBeInTheDocument();
    expect(screen.getByText('Career direction differs')).toBeInTheDocument();
    expect(screen.getByText('Mostly aligned.')).toBeInTheDocument();
  });
});
