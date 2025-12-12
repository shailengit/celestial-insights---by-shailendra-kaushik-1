import { HoroscopeData } from './services/geminiService';

export type AstrologySystem = 'Western' | 'Vedic';

export interface SavedProfile {
    // Metadata
    name: string;
    date: string; // Creation date ISO string
    uid?: string;

    // Inputs (Birth Details)
    dob: string;
    time: string;
    location: string;
    lat?: string | number;
    lon?: string | number;
    locationType: 'location' | 'latlon';

    // Output
    data: HoroscopeData;
}
