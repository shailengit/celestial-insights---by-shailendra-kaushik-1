import type {
  CombinedReading,
  HoroscopeData,
  InterviewAnswer,
  LifeContext,
  LocationInput,
  SystemComparison,
} from '../types';

export type CombinedStage = 'western' | 'vedic' | 'comparing';

export interface CombinedGenerationParams {
  name: string;
  date: string;
  time: string;
  location: LocationInput;
  lifeContext?: LifeContext;
  interview?: InterviewAnswer[];
  timezone?: string;
}

export interface CombinedGenerationDeps {
  generateHoroscope: (
    input: CombinedGenerationParams & { system: 'Western' | 'Vedic' }
  ) => Promise<HoroscopeData>;
  compare: (western: HoroscopeData, vedic: HoroscopeData) => Promise<SystemComparison>;
  onStage?: (stage: CombinedStage) => void;
}

/**
 * Produces both readings and their comparison, strictly in order.
 *
 * Sequencing is deliberate: the local model handles one long generation at a
 * time, and a failure part-way must stop the whole run rather than leave a
 * half-reading or a comparison against a missing chart.
 */
export async function generateCombinedReading(
  deps: CombinedGenerationDeps,
  params: CombinedGenerationParams
): Promise<CombinedReading> {
  deps.onStage?.('western');
  const western = await deps.generateHoroscope({ ...params, system: 'Western' });

  deps.onStage?.('vedic');
  const vedic = await deps.generateHoroscope({ ...params, system: 'Vedic' });

  deps.onStage?.('comparing');
  const comparison = await deps.compare(western, vedic);

  return { western, vedic, comparison };
}
