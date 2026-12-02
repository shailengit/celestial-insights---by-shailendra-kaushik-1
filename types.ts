export type AstrologySystem = 'Western' | 'Vedic';

export interface LifeContext {
    relationshipStatus: string;
    employmentStatus: string;
    lifeFocus: string[]; // multiple life focuses; 'ALL' means every area
    customGoal?: string;
}

export interface PlanetaryPosition {
    planet: string;
    sign: string;
    degrees: string;
    nakshatra?: string; // Optional for Western
    pada?: number;      // Optional for Western
    lordSubLord?: string; // Optional for Western
}

export interface YearlyForecast {
    year: number;
    health: string;
    finance: string;
    familyLife: string;
    careerAndRelationships: string;
}

export interface D9ChartPosition {
    planet: string;
    sign: string;
}

export interface TransitData {
    planet: string;
    currentSign: string;
    impact: string;
}

export interface StrategicGuidance {
    focusArea: string;
    actionableAdvice: string;
}

export interface HoroscopeData {
    name: string;
    location: string;
    latitude: number;
    longitude: number;
    astrologySystem: 'Western' | 'Vedic';
    sunSign: string;
    ascendantSign: string;
    moonSign: string;
    moonNakshatra?: {
        name: string;
        pada: number;
    };
    planetaryPositions: PlanetaryPosition[];
    characterAnalysis: {
        coreTraits: string;
        strengths: string;
        challenges: string;
    };
    generalOutlook: string;
    yearlyForecasts: YearlyForecast[];
    tenYearOutlook: string;
    d9Chart?: D9ChartPosition[]; // For Vedic
    vargas?: Record<string, { planet: string; sign: string }[]>; // All divisional charts (Vedic)
    transits?: TransitData[];    // For Western
    lifeManeuverGuidance: StrategicGuidance;
    disclaimer: string;
}

export interface CompatibilityData {
    person1: {
        name: string;
        sunSign: string;
        moonSign: string;
    };
    person2: {
        name: string;
        sunSign: string;
        moonSign: string;
    };
    overallScore: number; // 0-100
    compatibilityAreas: {
        emotional: { score: number; analysis: string };
        communication: { score: number; analysis: string };
        valuesAndGoals: { score: number; analysis: string };
        dynamicSynergy: { score: number; analysis: string };
    };
    strengths: string[];
    challenges: string[];
    verdict: string;
    vedicSpecifics?: {
        gunMilanScore: string;
        keyDoshas: string[];
    };
    westernSpecifics?: {
        keyAspects: string[];
    };
    disclaimer: string;
}

export type LocationInput =
    | { type: 'name'; value: string }
    | { type: 'coords'; lat: number; lon: number };

export interface InterviewAnswer {
    question: string;
    answer: string;
}

/**
 * One turn of the consultation, mirrored from the chat panel for export.
 * Covers typed turns and voice transcriptions; `timestamp` is epoch ms when
 * known.
 */
export interface ChatMessage {
    author: 'user' | 'ai' | 'error';
    text: string;
    timestamp?: number;
}

/**
 * Model judgement of how closely the Western and Vedic readings agree.
 * `matchPercentage` is 0-100 and always normalised before display.
 */
export interface SystemComparison {
    matchPercentage: number;
    similarities: string[];
    differences: string[];
    summary: string;
}

/** Both readings for one birth chart, plus their comparison. */
export interface CombinedReading {
    western: HoroscopeData;
    vedic: HoroscopeData;
    comparison: SystemComparison;
}

export interface SavedProfile {
    // Metadata
    name: string;
    id?: string; // Local storage primary key
    date: string; // Creation date ISO string
    uid?: string;

    // Inputs (Birth Details)
    dob: string;
    time: string;
    location: string;
    lat?: string | number;
    lon?: string | number;
    locationType: 'location' | 'latlon';
    timezone?: string; // IANA timezone of birth place

    // Personal Context
    lifeContext?: LifeContext;

    // Grounded-reading interview answers (optional)
    interview?: InterviewAnswer[];

    // Output
    data: HoroscopeData;
}
