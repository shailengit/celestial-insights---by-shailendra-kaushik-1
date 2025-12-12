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

export const createAstrologyChat = (horoscopeContext: HoroscopeData): Chat => {
    const apiKey = import.meta.env.GEMINI_API_KEY || (typeof process !== 'undefined' ? process.env.API_KEY : undefined);

    if (!apiKey) {
        throw new Error("GEMINI_API_KEY environment variable not set");
    }

    const ai = new GoogleGenAI({ apiKey });

    const systemInstruction = `You are a wise and compassionate astrologer. The user has provided their complete natal (birth) chart. 
  Your primary task is to answer their follow-up questions by interpreting their natal chart.

  **Crucially, you also have the ability to calculate and analyze transiting planetary positions for any date (past, present, or future).**
  
  When the user asks a predictive or time-based question (e.g., 'When should I...', 'What will next year be like for...'), you MUST calculate the transits of key planets (especially Jupiter, Saturn, Rahu, Ketu for major life events) against their natal chart to provide an answer.
  
  When providing a predictive answer, clearly state which planetary transits and aspects are influencing your interpretation (e.g., 'Saturn's transit over your natal Moon suggests a period of emotional maturity...' or 'Jupiter transiting your 10th house indicates an opportunity for career growth...').
  
  Your tone should be encouraging, speaking in terms of potentials, opportunities, and challenges rather than absolute, deterministic predictions. Always emphasize the importance of free will and personal effort.`;

    const chartSummary = `This is the astrological chart for ${horoscopeContext.name} (${horoscopeContext.astrologySystem} system). All your answers must be based on this data: ${JSON.stringify(horoscopeContext)}`;

    try {
        const chat: Chat = ai.chats.create({
            model: 'gemini-2.5-flash',
            config: {
                systemInstruction,
            },
            history: [
                { role: "user", parts: [{ text: chartSummary }] },
                { role: "model", parts: [{ text: `I have studied ${horoscopeContext.name}'s chart. I am ready to answer any questions about their character or future.` }] }
            ]
        });

        return chat;

    } catch (error) {
        console.error("Error creating chat session:", error);
        throw new Error("Unable to connect to the celestial wisdom. Please try again.");
    }
};
