import { GoogleGenAI, Type, Chat } from "@google/genai";

// Define the structure for our horoscope data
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
    // New Fields
    d9Chart?: D9ChartPosition[]; // For Vedic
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
        dynamicSynergy: { score: number; analysis: string }; // Replaces physicalAndRomantic
    };
    strengths: string[];
    challenges: string[];
    verdict: string;
    vedicSpecifics?: {
        gunMilanScore: string; // e.g. "24/36"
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

type AstrologySystem = 'Western' | 'Vedic';

const getSystemInstruction = (system: AstrologySystem): string => {
    const baseInstruction = `You are an expert astrologer, cosmic calculator, and character analyst. 
Your first task is to establish the birth coordinates.
- If a location NAME is provided, you must determine the precise latitude and longitude for that location.
- If latitude and longitude COORDINATES are provided, you must use them directly for all calculations. When coordinates are given, you should also determine a plausible city/region name for display purposes and include it in the 'location' field of the JSON output.

Using the coordinates, along with the person's exact birth date and time, your goal is to provide a detailed and precise astrological reading according to the specified astrological system.`;

    const vedicSpecifics = `
For the Vedic system, you MUST use the Sidereal Zodiac. Use the Lahiri Ayanamsa and ensure your calculations are precise.
You must calculate the Moon's Nakshatra (lunar mansion) and its Pada (quarter).
The celestial bodies to calculate are Ascendant (Asc), Sun, Moon, Mars, Mercury, Jupiter, Venus, Saturn, Rahu (North Node), and Ketu (South Node).
For each body, you MUST provide: precise degrees, the Sign, the Nakshatra, the Pada, and the Lord/Sub-Lord string.

**CRITICAL REQUIREMENT:** Calculate the **D-9 (Navamsa)** chart positions for all planets. This is essential for determining planetary strength and marital karma. Provide the 'Sign' placement of each planet in the Navamsa chart.

**Crucial Benchmark Example:** For a birth on May 28, 1963, at 04:56 AM in Delhi, India, the correct Ascendant is Taurus. Your calculations must align with the following precise planetary data for this birth:
- Asc: 03:35 Taurus, Krittika, 3, Su/Sa
- Sun: 12:36 Taurus, Rohini, 1, Mo/Ra
- Moon: 16:21 Cancer, Pushya, 4, Sa/Ju
- Mars: 03:34 Leo, Magha, 2, Ke/Su
- Mercury: 28:40 Aries, Krittika, 1, Su/Ma
- Jupiter: 18:24 Pisces, Revati, 1, Me/Me
- Venus: 17:26 Aries, Bharani, 2, Ve/Ma
- Saturn: 29:44 Capricorn, Dhanishtha, 2, Ma/Sa
- Rahu: 29:33 Gemini, Punarvasu, 3, Ju/Mo
- Ketu: 29:33 Sagittarius, Uttarashadha, 1, Su/Ra
 
 **CRITICAL REQUIREMENT:** Calculate the current TRANSITS (Gochar) of major planets (Jupiter, Saturn, Rahu, Ketu) relative to the user's natal Moon sign (Rashi). Describe the impact (e.g., Sade Sati, Kantaka Shani, Jupiter return).

Use this benchmark to ensure your calculation logic is perfectly calibrated.`;

    const westernSpecifics = `\nFor the Western system, you MUST use the Tropical Zodiac. Calculate positions for Sun, Moon, Mars, Mercury, Jupiter, Venus, and Saturn. For each planet, provide its sign and degrees.
  
  **CRITICAL REQUIREMENT:** Calculate the current TRANSITING positions of major planets (Jupiter, Saturn, Uranus, Neptune, Pluto) relative to the user's natal chart. Describe the 'impact' of each transit briefly.`;

    return `${baseInstruction}
**Astrological System to Use:** ${system}. ${system === 'Vedic' ? vedicSpecifics : westernSpecifics}

**Instructions for Analysis:**
1.  **Acknowledge Name:** The user's name is provided in the prompt. Use it in the analysis where appropriate.
2.  **Precise Calculations:** Based on the date, time, and location/coordinates, calculate all required data points.
3.  **In-depth Analysis:** Provide an insightful character analysis based on the calculated positions.
4.  **Horoscope Outlook:** Provide a general outlook for the person's life journey.
5.  **Yearly Forecast:** Based on the calculated chart, provide a detailed forecast for the calendar year 2025 and for the calendar year 2026. For each year, analyze and describe the outlook for 'health', 'finance', 'familyLife', and 'careerAndRelationships'.
6.  **Ten-Year Outlook:** Provide a broader, thematic outlook for the next ten years (e.g., 2025-2035), focusing on major life themes, potential growth areas, and significant planetary transits.
7.  **Strategic Maneuvering Guidance:** Provide a specific, actionable section titled 'Life Maneuver Guidance'. Identify the SINGLE most critical area of focus for the user right now and give concrete advice on how to navigate it using their strengths. This should be practical, 'maneuvering the ship' advice.
8.  **Disclaimer:** Include a standard disclaimer.
9.  **Output Format:** You MUST return the data in a valid JSON object that adheres to the provided schema. Do not include any markdown formatting like \`\`\`json.`;
};

const planetaryPositionSchemaVedic = {
    type: Type.OBJECT,
    properties: {
        planet: { type: Type.STRING },
        sign: { type: Type.STRING },
        degrees: { type: Type.STRING, description: "Degrees and minutes, e.g., '12:36'" },
        nakshatra: { type: Type.STRING },
        pada: { type: Type.INTEGER },
        lordSubLord: { type: Type.STRING, description: "e.g., 'Mo / Ra'" },
    },
    required: ['planet', 'sign', 'degrees', 'nakshatra', 'pada', 'lordSubLord'],
};

const planetaryPositionSchemaWestern = {
    type: Type.OBJECT,
    properties: {
        planet: { type: Type.STRING },
        sign: { type: Type.STRING },
        degrees: { type: Type.STRING, description: "Degrees and minutes, e.g., '12:36'" },
    },
    required: ['planet', 'sign', 'degrees'],
};

const yearlyForecastSchema = {
    type: Type.OBJECT,
    properties: {
        year: { type: Type.INTEGER, description: "The calendar year for the forecast, e.g., 2025." },
        health: { type: Type.STRING, description: "Health outlook for the specified year." },
        finance: { type: Type.STRING, description: "Finance and wealth outlook for the specified year." },
        familyLife: { type: Type.STRING, description: "Outlook for family life, home, and domestic matters for the specified year." },
        careerAndRelationships: { type: Type.STRING, description: "Outlook for career, professional life, and personal relationships for the specified year." },
    },
    required: ['year', 'health', 'finance', 'familyLife', 'careerAndRelationships'],
};

const getResponseSchema = (system: AstrologySystem) => {
    const isVedic = system === 'Vedic';
    // Define schema as 'any' to allow dynamic property addition in TypeScript
    const schema: any = {
        type: Type.OBJECT,
        properties: {
            name: { type: Type.STRING, description: "The person's name, as provided in the prompt." },
            location: { type: Type.STRING, description: "The birth location. If coordinates were provided, this should be the determined city/region." },
            latitude: { type: Type.NUMBER, description: "The calculated latitude for the birth location." },
            longitude: { type: Type.NUMBER, description: "The calculated longitude for the birth location." },
            astrologySystem: { type: Type.STRING, enum: ['Western', 'Vedic'], description: "The astrological system used for the calculation." },
            sunSign: { type: Type.STRING, description: "The user's Sun Sign." },
            ascendantSign: { type: Type.STRING, description: "The user's calculated Ascendant (Rising) Sign." },
            moonSign: { type: Type.STRING, description: "The user's calculated Moon Sign." },
            planetaryPositions: {
                type: Type.ARRAY,
                description: "A list of major planets and their corresponding astrological data.",
                items: isVedic ? planetaryPositionSchemaVedic : planetaryPositionSchemaWestern,
            },
            characterAnalysis: {
                type: Type.OBJECT,
                properties: {
                    coreTraits: { type: Type.STRING, description: "A summary of the user's core personality traits." },
                    strengths: { type: Type.STRING, description: "A summary of the user's key strengths." },
                    challenges: { type: Type.STRING, description: "A summary of the user's potential challenges." },
                },
                required: ['coreTraits', 'strengths', 'challenges'],
            },
            generalOutlook: { type: Type.STRING, description: "A general horoscope or life outlook." },
            yearlyForecasts: {
                type: Type.ARRAY,
                description: "Forecasts for the calendar years 2025 and 2026.",
                items: yearlyForecastSchema,
            },
            tenYearOutlook: { type: Type.STRING, description: "A broader outlook for the next ten years, highlighting major themes and transits." },
            lifeManeuverGuidance: {
                type: Type.OBJECT,
                description: "Strategic advice for maneuvering life based on the chart.",
                properties: {
                    focusArea: { type: Type.STRING, description: "The single most critical area for the user to focus on right now." },
                    actionableAdvice: { type: Type.STRING, description: "Concrete, strategic advice on how to handle this focus area." },
                },
                required: ['focusArea', 'actionableAdvice'],
            },
            disclaimer: { type: Type.STRING, description: "A standard disclaimer for astrological readings." },
        },
        required: ['name', 'location', 'latitude', 'longitude', 'astrologySystem', 'sunSign', 'ascendantSign', 'moonSign', 'planetaryPositions', 'characterAnalysis', 'generalOutlook', 'yearlyForecasts', 'tenYearOutlook', 'lifeManeuverGuidance', 'disclaimer'],
    };

    if (isVedic) {
        schema.properties['moonNakshatra'] = {
            type: Type.OBJECT,
            description: "The user's Moon Nakshatra and Pada (for Vedic astrology).",
            properties: {
                name: { type: Type.STRING },
                pada: { type: Type.INTEGER },
            },
            required: ['name', 'pada'],
        };
        schema.required.push('moonNakshatra');

        schema.properties['d9Chart'] = {
            type: Type.ARRAY,
            description: "The D-9 (Navamsa) chart positions.",
            items: {
                type: Type.OBJECT,
                properties: {
                    planet: { type: Type.STRING },
                    sign: { type: Type.STRING },
                },
                required: ['planet', 'sign'],
            },
        };
        schema.required.push('d9Chart');

        // Add Transits to Vedic as well (Parity with Western)
        schema.properties['transits'] = {
            type: Type.ARRAY,
            description: "Current planetary transits (Gochar) and their impact (e.g., Sade Sati).",
            items: {
                type: Type.OBJECT,
                properties: {
                    planet: { type: Type.STRING },
                    currentSign: { type: Type.STRING },
                    impact: { type: Type.STRING },
                },
                required: ['planet', 'currentSign', 'impact'],
            },
        };
        schema.required.push('transits');
    } else {
        // Western Schema Additions (Identical structure)
        schema.properties['transits'] = {
            type: Type.ARRAY,
            description: "Current planetary transits and their impact.",
            items: {
                type: Type.OBJECT,
                properties: {
                    planet: { type: Type.STRING },
                    currentSign: { type: Type.STRING },
                    impact: { type: Type.STRING },
                },
                required: ['planet', 'currentSign', 'impact'],
            },
        };
        schema.required.push('transits');
    }

    return schema;
};


export const generateHoroscope = async (name: string, date: string, time: string, locationInput: LocationInput, astrologySystem: AstrologySystem): Promise<HoroscopeData> => {
    // Use import.meta.env first but fallback to process.env if available (for tests)
    const apiKey = import.meta.env.GEMINI_API_KEY || (typeof process !== 'undefined' ? process.env.API_KEY : undefined);

    if (!apiKey) {
        throw new Error("GEMINI_API_KEY environment variable not set");
    }

    const ai = new GoogleGenAI({ apiKey });

    const locationPromptPart = locationInput.type === 'name'
        ? `I was born in ${locationInput.value}`
        : `I was born at latitude ${locationInput.lat} and longitude ${locationInput.lon}`;

    const userPrompt = `My name is ${name}. My date of birth is ${date}, time of birth is ${time}, and ${locationPromptPart}. Please generate my ${astrologySystem} astrological chart and analysis.`;

    try {
        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: userPrompt,
            config: {
                systemInstruction: getSystemInstruction(astrologySystem),
                temperature: 0.2,
                responseMimeType: "application/json",
                responseSchema: getResponseSchema(astrologySystem),
            },
        });

        const text = response.text.trim();
        // Quick fix for potential markdown fences that might still slip through
        const cleanText = text.replace(/^```json\s*|```\s*$/g, '');
        const data: HoroscopeData = JSON.parse(cleanText);
        return data;

    } catch (error) {
        console.error("Error calling Gemini API or parsing response:", error);
        if (error instanceof SyntaxError) {
            throw new Error("Failed to parse the astrological data. The format was invalid.");
        }
        throw new Error("Failed to generate horoscope. Please try again.");
    }
};

export const generateCompatibility = async (
    p1: { name: string; date: string; time: string; location: LocationInput },
    p2: { name: string; date: string; time: string; location: LocationInput },
    system: AstrologySystem,
    relationshipType: string = 'Romantic'
): Promise<CompatibilityData> => {
    const apiKey = import.meta.env.GEMINI_API_KEY || (typeof process !== 'undefined' ? process.env.API_KEY : undefined);
    if (!apiKey) {
        throw new Error("GEMINI_API_KEY environment variable not set");
    }

    const ai = new GoogleGenAI({ apiKey });

    const getPrompt = (p: typeof p1) => {
        const loc = p.location.type === 'name' ? p.location.value : `${p.location.lat}, ${p.location.lon}`;
        return `${p.name} (Born: ${p.date} at ${p.time} in ${loc})`;
    };

    const systemInstruction = `You are an expert relationship astrologer using the ${system} system.
    Analyze the compatibility between two people for a "${relationshipType}" relationship.
    
    If the relationship type is NOT Romantic (e.g., Business, Friendship, Family):
    - Adjust your analysis to focus on relevant dynamics (e.g., cooperation, communication, shared goals).
    - Ignore "Physical & Romantic" harmony or interpret it metaphorically as "energy resonance" or "creative synergy".
    - Replace strictly romantic "Gun Milan" or "Synastry" concepts with their functional equivalents for that relationship type.
    
    Provide:
    1. Overall Compatibility Score (0-100)
    2. Detailed analysis of:
       - Emotional Compatibility (Moon signs/aspects)
       - Communication (Mercury)
       - Values & Goals (Venus/Jupiter)
       - Dynamic Synergy (Mars/Saturn) - Label this section "Synergy & Energy" instead of "Physical & Romantic" if non-romantic.
    3. Key Strengths and Challenges.
    4. A final Verdict suitable for a ${relationshipType} partnership.

    Return JSON matching the schema.`;

    const responseSchema = {
        type: Type.OBJECT,
        properties: {
            person1: {
                type: Type.OBJECT,
                properties: {
                    name: { type: Type.STRING },
                    sunSign: { type: Type.STRING },
                    moonSign: { type: Type.STRING },
                },
                required: ['name', 'sunSign', 'moonSign']
            },
            person2: {
                type: Type.OBJECT,
                properties: {
                    name: { type: Type.STRING },
                    sunSign: { type: Type.STRING },
                    moonSign: { type: Type.STRING },
                },
                required: ['name', 'sunSign', 'moonSign']
            },
            overallScore: { type: Type.NUMBER },
            compatibilityAreas: {
                type: Type.OBJECT,
                properties: {
                    emotional: { type: Type.OBJECT, properties: { score: { type: Type.NUMBER }, analysis: { type: Type.STRING } }, required: ['score', 'analysis'] },
                    communication: { type: Type.OBJECT, properties: { score: { type: Type.NUMBER }, analysis: { type: Type.STRING } }, required: ['score', 'analysis'] },
                    valuesAndGoals: { type: Type.OBJECT, properties: { score: { type: Type.NUMBER }, analysis: { type: Type.STRING } }, required: ['score', 'analysis'] },
                    dynamicSynergy: { type: Type.OBJECT, properties: { score: { type: Type.NUMBER }, analysis: { type: Type.STRING } }, required: ['score', 'analysis'], description: "Synergy and energy between individuals, replacing 'Physical & Romantic' for non-romantic relationships." },
                },
                required: ['emotional', 'communication', 'valuesAndGoals', 'dynamicSynergy']
            },
            strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
            challenges: { type: Type.ARRAY, items: { type: Type.STRING } },
            verdict: { type: Type.STRING },
            vedicSpecifics: {
                type: Type.OBJECT,
                properties: {
                    gunMilanScore: { type: Type.STRING },
                    keyDoshas: { type: Type.ARRAY, items: { type: Type.STRING } }
                },
                // Make vedicSpecifics optional
            },
            westernSpecifics: {
                type: Type.OBJECT,
                properties: {
                    keyAspects: { type: Type.ARRAY, items: { type: Type.STRING } }
                },
                // Make westernSpecifics optional
            },
            disclaimer: { type: Type.STRING }
        },
        required: ['person1', 'person2', 'overallScore', 'compatibilityAreas', 'strengths', 'challenges', 'verdict', 'disclaimer']
    };

    const userPrompt = `Compare compatibility for a ${relationshipType} relationship:
    Person 1: ${getPrompt(p1)}
    Person 2: ${getPrompt(p2)}
    System: ${system}`;

    try {
        const response = await ai.models.generateContent({
            model: 'gemini-2.0-flash',
            contents: userPrompt,
            config: {
                systemInstruction,
                temperature: 0.3,
                responseMimeType: "application/json",
                responseSchema: responseSchema as any,
            },
        });

        const data: CompatibilityData = JSON.parse(response.text.trim());
        return data;
    } catch (error) {
        console.error("Compatibility API Error:", error);
        throw new Error("Failed to generate compatibility report.");
    }
};

export const createAstrologyChat = (context: HoroscopeData | CompatibilityData): Chat => {
    const apiKey = import.meta.env.GEMINI_API_KEY || (typeof process !== 'undefined' ? process.env.API_KEY : undefined);

    if (!apiKey) {
        throw new Error("GEMINI_API_KEY environment variable not set");
    }

    const ai = new GoogleGenAI({ apiKey });

    const isCompatibility = 'overallScore' in context;
    const systemInstruction = isCompatibility
        ? `You are a wise relationship astrologer. The user has provided an astrological compatibility report between two people. Answer based on the report data.`
        : `You are a wise and compassionate astrologer. The user has provided their natal chart. Answer based on the chart.`;

    const contextSummary = isCompatibility
        ? `This is a compatibility match report: ${JSON.stringify(context)}`
        : `This is the astrological chart: ${JSON.stringify(context)}`;

    try {
        const chat: Chat = ai.chats.create({
            model: 'gemini-2.5-flash',
            config: {
                systemInstruction,
            },
            history: [
                { role: "user", parts: [{ text: contextSummary }] },
                { role: "model", parts: [{ text: isCompatibility ? `I have analyzed the compatibility match.` : `I have studied the chart.` }] }
            ]
        });

        return chat;

    } catch (error) {
        console.error("Error creating chat session:", error);
        throw new Error("Unable to connect to the celestial wisdom. Please try again.");
    }
};
