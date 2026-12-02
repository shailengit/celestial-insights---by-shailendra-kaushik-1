import {
    LifeContext,
    HoroscopeData,
    CompatibilityData,
    LocationInput,
    AstrologySystem,
    InterviewAnswer,
    SystemComparison,
    CombinedReading,
} from "../types";
import {
    buildComparisonPrompt,
    buildCombinedChatContext,
    normalizeSystemComparison,
} from "./systemComparison";
import { computeBirthUtc as sharedComputeBirthUtc } from "../server/birthTime.js";

// ---------------------------------------------------------------------------
// Ollama configuration
// ---------------------------------------------------------------------------
// The browser talks to the Express backend (server/index.js), which proxies
// requests to Ollama. This keeps the Ollama API key server-side. The backend
// reads OLLAMA_BASE_URL / OLLAMA_MODEL / OLLAMA_API_KEY from .env.local.
const OLLAMA_API_BASE = '/api/ollama/chat';

interface OllamaMessage {
    role: 'system' | 'user' | 'assistant';
    content: string;
}

interface OllamaChatResponse {
    text: string;
}

// ---------------------------------------------------------------------------
// Low-level Ollama API call
// ---------------------------------------------------------------------------
async function callOllama(
    messages: OllamaMessage[],
    options: { temperature?: number; json?: boolean } = {}
): Promise<string> {
    const response = await fetch(OLLAMA_API_BASE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            messages,
            temperature: options.temperature,
            json: options.json,
        }),
    });

    if (!response.ok) {
        let message = `Ollama request failed (${response.status})`;
        try {
            const err = await response.json();
            if (err?.error) message = err.error;
        } catch { /* ignore */ }
        throw new Error(message);
    }

    const data = await response.json();
    return (data?.content || '').trim();
}

// Retry a few times: the reasoning model occasionally returns empty content
// when it spends its whole output budget on "thinking".
async function callOllamaWithRetry(
    messages: OllamaMessage[],
    options: { temperature?: number; json?: boolean } = {},
    retries = 3
): Promise<string> {
    let lastError: Error | null = null;
    for (let attempt = 0; attempt < retries; attempt++) {
        try {
            const content = await callOllama(messages, options);
            if (content) return content;
            lastError = new Error('Ollama returned empty content');
        } catch (err) {
            lastError = err instanceof Error ? err : new Error(String(err));
        }
        // Small backoff between retries
        await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
    }
    throw lastError || new Error('Ollama request failed');
}

// Robustly extract a JSON object from model output: strip markdown fences,
// keep the first {...} block, and remove trailing commas that break parsing.
function cleanJsonText(text: string): string {
    let t = String(text || '').replace(/^```(?:json)?\s*|```\s*$/gi, '').trim();
    const start = t.indexOf('{');
    const end = t.lastIndexOf('}');
    if (start !== -1 && end > start) t = t.slice(start, end + 1);
    // Remove trailing commas before } or ] (common model mistake)
    t = t.replace(/,([\s]*[}\]])/g, '$1');
    return t;
}

// 'ALL' (or an empty selection) means no single focus — the reading should
// account for every area of life. Otherwise, list the selected focuses.
function formatLifeFocus(focus: string | string[]): string {
    const arr = Array.isArray(focus) ? focus : (focus ? [focus] : []);
    if (arr.length === 0 || arr.includes('ALL')) {
        return 'All areas of life (no single focus — account for every aspect: career, health, relationships, finances, spiritual growth, travel/relocation)';
    }
    return arr.join(', ');
}

export interface InterviewQuestion {
    question: string;
    followUp?: string;
}

// ---------------------------------------------------------------------------
// Deterministic ephemeris helpers
// ---------------------------------------------------------------------------
export interface EcliRow {
    planet: string;
    sign: string;
    degrees: string;
    siderealSign: string;
    siderealDegrees: string;
    nakshatra?: string;
    pada?: number;
    tropicalLongitude?: number;
    siderealLongitude?: number;
}

export interface BirthEphemeris {
    ayanamsa: number;
    ascendant: EcliRow;
    midheaven: EcliRow;
    planets: EcliRow[];
    moonNakshatra: { name: string; pada: number };
    d9Chart?: { planet: string; sign: string }[];
    vargas?: Record<string, { planet: string; sign: string }[]>;
}

async function fetchBirthEphemeris(birthUtc: string, lat: number, lon: number): Promise<BirthEphemeris> {
    const res = await fetch('/api/ephemeris', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ birthUtc, lat, lon }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to compute ephemeris');
    return data;
}

async function geocodeLocation(locationName: string): Promise<{ lat: number; lon: number }> {
    const content = await callOllamaWithRetry(
        [
            { role: 'system', content: 'You are a geocoder. Given a location name (city, country), return its approximate latitude and longitude. East longitude and north latitude are positive. Return ONLY a valid JSON object (no markdown) with EXACTLY: { "lat": number, "lon": number }.' },
            { role: 'user', content: locationName },
        ],
        { temperature: 0, json: true }
    );
    const data = JSON.parse(cleanJsonText(content));
    const lat = Number(data.lat);
    const lon = Number(data.lon);
    if (Number.isNaN(lat) || Number.isNaN(lon)) throw new Error('Could not geocode location');
    return { lat, lon };
}

async function resolveCoordinates(locationInput: LocationInput): Promise<{ lat: number; lon: number }> {
    if (locationInput.type === 'coords') return { lat: locationInput.lat, lon: locationInput.lon };
    return geocodeLocation(locationInput.value);
}

// Convert local birth date/time in an IANA timezone to a UTC instant.
//
// The implementation lives in server/birthTime.js because the Express server
// needs the identical conversion for /api/forecast/daily. It was private here
// until then, and two copies of this function would eventually disagree - which
// would show up as a rising sign that differs between the HUD and the app.
// One implementation, imported by both.
function computeBirthUtc(date: string, time: string, timeZone?: string): string {
    return sharedComputeBirthUtc(date, time, timeZone);
}

// Build the exact positions block to inject into the LLM prompt.
function ephemerisPrompt(chart: BirthEphemeris, system: AstrologySystem): string {
    const pick = (row: EcliRow) => system === 'Vedic'
        ? `${row.siderealSign} ${row.siderealDegrees}`
        : `${row.sign} ${row.degrees}`;
    const asc = chart.ascendant;
    const lines = [`Ascendant (${system}): ${pick(asc)}`];
    if (system === 'Vedic' && chart.moonNakshatra) {
        lines.push(`Moon Nakshatra: ${chart.moonNakshatra.name}, Pada ${chart.moonNakshatra.pada}`);
    }
    for (const p of chart.planets) {
        let line = `${p.planet}: ${pick(p)}`;
        if (system === 'Vedic' && p.nakshatra) line += ` (Nakshatra ${p.nakshatra}, Pada ${p.pada})`;
        lines.push(line);
    }
    if (system === 'Vedic' && chart.d9Chart && chart.d9Chart.length) {
        lines.push('D-9 (Navamsa) chart: ' + chart.d9Chart.map(p => `${p.planet} in ${p.sign}`).join(', '));
    }
    return lines.join('\n');
}

// Build a block of the most useful divisional charts for the Vedic reading.
function vargasPrompt(chart: BirthEphemeris): string {
    if (!chart.vargas) return '';
    const labels: Record<string, string> = {
        'D-10': 'Career (D-10 Dashamsha)',
        'D-7': 'Children (D-7 Saptamamsa)',
        'D-12': 'Parents (D-12 Dwadashamsha)',
        'D-20': 'Spirituality (D-20 Vimshamsha)',
        'D-24': 'Education (D-24 Chaturvimshamsha)',
        'D-60': 'Past-life karma (D-60 Shashtyamsha)',
    };
    const keys = ['D-10', 'D-7', 'D-12', 'D-20', 'D-24', 'D-60'];
    const lines = keys
        .filter(k => chart.vargas![k])
        .map(k => `${labels[k]}: ${chart.vargas![k].map(p => `${p.planet} in ${p.sign}`).join(', ')}`);
    return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Grounded-reading interview: generate a yes/no questionnaire based on the
// user's birth details + life context, targeting key life-event periods.
// ---------------------------------------------------------------------------
export const generateInterviewQuestions = async (
    name: string,
    date: string,
    time: string,
    locationInput: LocationInput,
    astrologySystem: AstrologySystem,
    lifeContext?: LifeContext
): Promise<InterviewQuestion[]> => {
    const locationPromptPart = locationInput.type === 'name'
        ? `I was born in ${locationInput.value}`
        : `I was born at latitude ${locationInput.lat} and longitude ${locationInput.lon}`;

    const contextPart = lifeContext ? `
    CURRENT LIFE CONTEXT:
    - Relationship Status: ${lifeContext.relationshipStatus}
    - Employment Status: ${lifeContext.employmentStatus}
    - Primary Life Focus: ${formatLifeFocus(lifeContext.lifeFocus)}
    ${lifeContext.customGoal ? `- Specific Goal/Question: ${lifeContext.customGoal}` : ''}
    ` : '';

    const systemInstruction = `You are an expert astrologer conducting a pre-reading interview to ground the reading in the user's real life events.
You have the user's birth details and life context. Based on the ${astrologySystem} chart, identify key life-event periods (family/parents, marriage, children, career shifts, health, major moves) that the chart suggests should have occurred by now.
Generate 6-8 yes/no questions that probe these events so the reading can be validated against real life.
Each question must be answerable with Yes or No, and may include a short follow-up prompt (e.g., "If not, which parent?").
Be compassionate and non-judgmental. Do NOT reveal specific predictions — just ask about life events.
Return ONLY a valid JSON object (no markdown, no code fences) with EXACTLY this structure:
{ "questions": [ { "question": string, "followUp": string } ] }`;

    const userPrompt = `My name is ${name}. My date of birth is ${date}, time of birth is ${time}, and ${locationPromptPart}.
Astrology system: ${astrologySystem}.
${contextPart}
Please generate the interview questions.`;

    try {
        const content = await callOllamaWithRetry(
            [
                { role: 'system', content: systemInstruction },
                { role: 'user', content: userPrompt },
            ],
            { temperature: 0.4, json: true }
        );
        const data = JSON.parse(cleanJsonText(content));
        const questions = Array.isArray(data.questions) ? data.questions : [];
        return questions
            .map((q: any) => ({ question: String(q?.question || '').trim(), followUp: q?.followUp ? String(q.followUp) : undefined }))
            .filter(q => q.question);
    } catch (error) {
        console.error("Error generating interview questions:", error);
        // Fallback to a sensible default set
        return [
            { question: 'Are both of your parents still alive?', followUp: 'If not, which parent has passed?' },
            { question: 'Do you have children?' },
            { question: 'Have you been married more than once?' },
            { question: 'Did you experience a major career change in your 30s?' },
            { question: 'Have you had a significant health event?' },
            { question: 'Have you moved to a different city or country?' },
        ];
    }
};

// ---------------------------------------------------------------------------
// Prompt builders
// ---------------------------------------------------------------------------
const getSystemInstruction = (system: AstrologySystem, today: Date = new Date()): string => {
    const dateString = today.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    const timeString = today.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    const currentYear = today.getFullYear();
    const nextYear = currentYear + 1;

    const baseInstruction = `You are an expert astrologer, cosmic calculator, and character analyst.
TODAY'S DATE: ${dateString}, ${timeString}. Use this as the reference point for all "current" transits and future forecasts.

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

**CRITICAL REQUIREMENT:** Calculate the current TRANSITS (Gochar) of major planets (Jupiter, Saturn, Rahu, Ketu) relative to the user's natal Moon sign (Rashi) AS OF TODAY (${dateString}). Describe the impact (e.g., Sade Sati, Kantaka Shani, Jupiter return).

Use this benchmark to ensure your calculation logic is perfectly calibrated.`;

    const westernSpecifics = `
For the Western system, you MUST use the Tropical Zodiac. Calculate positions for Sun, Moon, Mars, Mercury, Jupiter, Venus, and Saturn. For each planet, provide its sign and degrees.

**CRITICAL REQUIREMENT:** Calculate the current TRANSITING positions of major planets (Jupiter, Saturn, Uranus, Neptune, Pluto) relative to the user's natal chart AS OF TODAY (${dateString}). Describe the 'impact' of each transit briefly.`;

    return `${baseInstruction}
**Astrological System to Use:** ${system}. ${system === 'Vedic' ? vedicSpecifics : westernSpecifics}

**Instructions for Analysis:**
1.  **Acknowledge Name:** The user's name is provided in the prompt. Use it in the analysis where appropriate.
2.  **Precise Calculations:** Based on the date, time, and location/coordinates, calculate all required data points.
3.  **In-depth Analysis:** Provide an insightful character analysis based on the calculated positions.
4.  **Horoscope Outlook:** Provide a general outlook for the person's life journey.
5.  **Yearly Forecast:** Based on the calculated chart, provide a detailed forecast for the current year ${currentYear} and for the next year ${nextYear}. For each year, analyze and describe the outlook for 'health', 'finance', 'familyLife', and 'careerAndRelationships'.
6.  **Ten-Year Outlook:** Provide a broader, thematic outlook for the next ten years (starting from ${currentYear}), focusing on major life themes, potential growth areas, and significant planetary transits.
7.  **Strategic Maneuvering Guidance:** Provide a specific, actionable section titled 'Life Maneuver Guidance'. Identify the SINGLE most critical area of focus for the user AS OF TODAY (${dateString}) and give concrete advice on how to navigate it using their strengths. This should be practical, 'maneuvering the ship' advice.
8.  **Disclaimer:** Include a standard disclaimer.
9.  **Output Format:** You MUST return the data in a valid JSON object that adheres to the provided schema. Do not include any markdown formatting or code fences.`;
};

// Describe the expected JSON structure so the model knows what to emit
// (Ollama does not enforce a response schema the way Gemini did).
const getHoroscopeJsonSchema = (system: AstrologySystem): string => {
    const isVedic = system === 'Vedic';
    const planetItem = isVedic
        ? `{ "planet": string, "sign": string, "degrees": string (e.g. "12:36"), "nakshatra": string, "pada": number, "lordSubLord": string (e.g. "Mo / Ra") }`
        : `{ "planet": string, "sign": string, "degrees": string (e.g. "12:36") }`;

    return `Return ONLY a single valid JSON object (no markdown, no code fences) with EXACTLY this structure:
{
  "name": string,
  "location": string,
  "latitude": number,
  "longitude": number,
  "astrologySystem": "${system}",
  "sunSign": string,
  "ascendantSign": string,
  "moonSign": string,
  ${isVedic ? '"moonNakshatra": { "name": string, "pada": number },' : ''}
  "planetaryPositions": [ ${planetItem} ],
  "characterAnalysis": { "coreTraits": string, "strengths": string, "challenges": string },
  "generalOutlook": string,
  "yearlyForecasts": [ { "year": number, "health": string, "finance": string, "familyLife": string, "careerAndRelationships": string } ],
  "tenYearOutlook": string,
  ${isVedic ? '"d9Chart": [ { "planet": string, "sign": string } ],' : ''}
  "transits": [ { "planet": string, "currentSign": string, "impact": string } ],
  "lifeManeuverGuidance": { "focusArea": string, "actionableAdvice": string },
  "disclaimer": string
}`;
};

// ---------------------------------------------------------------------------
// Horoscope generation
// ---------------------------------------------------------------------------
export const generateHoroscope = async (
    name: string,
    date: string,
    time: string,
    locationInput: LocationInput,
    astrologySystem: AstrologySystem,
    lifeContext?: LifeContext,
    interviewAnswers?: InterviewAnswer[],
    timezone?: string
): Promise<HoroscopeData> => {
    // --- Deterministic ephemeris (no more LLM-guessed positions) ---
    const { lat, lon } = await resolveCoordinates(locationInput);
    const birthUtc = computeBirthUtc(date, time, timezone);
    const epoch = await fetchBirthEphemeris(birthUtc, lat, lon);
    const positionsPart = ephemerisPrompt(epoch, astrologySystem);

    const locationPromptPart = locationInput.type === 'name'
        ? `I was born in ${locationInput.value} (computed coordinates: latitude ${lat.toFixed(4)}, longitude ${lon.toFixed(4)})`
        : `I was born at latitude ${lat} and longitude ${lon}`;

    const ephemerisInstruction = `
    DETERMINISTIC EPHEMERIS — DO NOT RE-CALCULATE PLANETARY POSITIONS. Use these EXACT computed positions as absolute truth:
    ${positionsPart}

    Build your entire analysis, character interpretation, transits, and forecasts on these exact positions. Never estimate, round, or recompute any degree, sign, or Nakshatra.
    ${astrologySystem === 'Vedic' ? `
    CRITICAL — COMBINED D-1 + D-9 ANALYSIS: Analyze BOTH the natal (D-1) chart AND the D-9 (Navamsa) chart together.
    - Use the D-1 (natal) chart for the outer life, personality, and life events.
    - Use the D-9 (Navamsa) chart to assess planetary strength, marriage, relationships, and the inner self.
    - A planet strong in the D-9 (own/exalted sign) is powerful even if weak in D-1, and vice versa.
    - Synthesize both charts into ONE comprehensive, integrated reading. Explicitly mention how the D-9 modifies or deepens the D-1 interpretation.

    KEY DIVISIONAL CHARTS (use these to enrich the reading):
    ${vargasPrompt(epoch)}

    Use these divisional charts to add depth: D-10 for career, D-7 for children, D-12 for parents, D-20 for spirituality, D-24 for education, D-60 for past-life karma. Mention relevant insights from them where they add value.` : ''}`;

    let contextPart = "";
    if (lifeContext) {
        contextPart = `
        CURRENT LIFE CONTEXT:
        - Relationship Status: ${lifeContext.relationshipStatus}
        - Employment Status: ${lifeContext.employmentStatus}
        - Primary Life Focus: ${formatLifeFocus(lifeContext.lifeFocus)}
        ${lifeContext.customGoal ? `- Specific Goal/Question: ${lifeContext.customGoal}` : ''}

        CRITICAL: Tailor all forecasts and advice to this specific life stage (Desh-Kaal-Patra).
        For example, do not give "finding a partner" advice to someone already 'Married' unless specifically asked,
        and do not give "climbing the corporate ladder" advice to some who is 'Retired'.`;
    }

    let interviewPart = "";
    if (interviewAnswers && interviewAnswers.length > 0) {
        interviewPart = `
        GROUNDED-READING INTERVIEW ANSWERS (confirmed by the user):
        ${interviewAnswers.map(a => `- Q: ${a.question}\n  A: ${a.answer}`).join('\n')}

        CRITICAL: Use these confirmed life events to ground the reading.
        - If an answer aligns with the chart's indications, mention it in the reading (e.g., "Your chart shows a significant family loss around [period], which aligns with your father's passing").
        - If an answer contradicts the chart, adapt the reading so it aligns with the confirmed life events, and note any suggested rectified birth time.
        - Do NOT fabricate events the user did not confirm.`;
    }

    const userPrompt = `My name is ${name}. My date of birth is ${date}, time of birth is ${time} (local), and ${locationPromptPart}.
    Please generate my ${astrologySystem} astrological chart and analysis.
    ${ephemerisInstruction}
    ${contextPart}
    ${interviewPart}`;

    const systemInstruction = getSystemInstruction(astrologySystem) + '\n\n' + getHoroscopeJsonSchema(astrologySystem);

    // Condensed fallback: if the full (very long) prompt makes the reasoning
    // model run out of output budget (empty content), retry with a lean prompt.
    const condensedSystem = `You are an expert astrologer. Use these EXACT computed positions (DO NOT re-calculate them):
${positionsPart}
${astrologySystem === 'Vedic' ? `
Analyze BOTH the natal (D-1) chart and the D-9 (Navamsa) chart together and synthesize them into one comprehensive reading.` : ''}

Return ONLY a valid JSON object (no markdown, no code fences) with EXACTLY this structure:
{
  "name": string,
  "location": string,
  "latitude": number,
  "longitude": number,
  "astrologySystem": "${astrologySystem}",
  "sunSign": string,
  "ascendantSign": string,
  "moonSign": string,
  "planetaryPositions": [ { "planet": string, "sign": string, "degrees": string } ],
  ${astrologySystem === 'Vedic' ? '"d9Chart": [ { "planet": string, "sign": string } ],' : ''}
  "characterAnalysis": { "coreTraits": string, "strengths": string, "challenges": string },
  "generalOutlook": string,
  "yearlyForecasts": [ { "year": number, "health": string, "finance": string, "familyLife": string, "careerAndRelationships": string } ],
  "tenYearOutlook": string,
  "transits": [ { "planet": string, "currentSign": string, "impact": string } ],
  "lifeManeuverGuidance": { "focusArea": string, "actionableAdvice": string },
  "disclaimer": string
}`;

    // Attempt a generation with a given system prompt; retries internally on
    // empty content (callOllamaWithRetry) and on JSON parse failure.
    const attemptGenerate = async (systemInstr: string): Promise<HoroscopeData> => {
        let lastErr: unknown;
        for (let i = 0; i < 2; i++) {
            try {
                const content = await callOllamaWithRetry(
                    [
                        { role: 'system', content: systemInstr },
                        { role: 'user', content: userPrompt },
                    ],
                    { temperature: 0.2, json: true },
                    5
                );
                return JSON.parse(cleanJsonText(content)) as HoroscopeData;
            } catch (err) {
                lastErr = err;
                console.warn('Horoscope generation attempt failed (' + (i + 1) + '):', (err as Error)?.message || err);
            }
        }
        throw lastErr instanceof Error ? lastErr : new Error('Failed to generate horoscope');
    };

    try {
        let data: HoroscopeData;
        try {
            data = await attemptGenerate(systemInstruction);
        } catch (fullError) {
            console.warn('Full horoscope prompt failed; retrying with condensed prompt:', (fullError as Error)?.message || fullError);
            data = await attemptGenerate(condensedSystem);
        }
        // Attach the deterministic divisional charts (Vargas) to the result.
        if (epoch.vargas) data.vargas = epoch.vargas;
        return data;
    } catch (error) {
        console.error("Error calling Ollama API or parsing response:", error);
        if (error instanceof SyntaxError) {
            throw new Error("Failed to parse the astrological data. The format was invalid.");
        }
        throw new Error("Failed to generate horoscope. Please try again.");
    }
};

// ---------------------------------------------------------------------------
// Compatibility generation
// ---------------------------------------------------------------------------
export const generateCompatibility = async (
    p1: { name: string; date: string; time: string; location: LocationInput; timezone?: string },
    p2: { name: string; date: string; time: string; location: LocationInput; timezone?: string },
    system: AstrologySystem,
    role1: string = 'Partner',
    role2: string = 'Partner',
    h1?: HoroscopeData,
    h2?: HoroscopeData,
    lc1?: LifeContext,
    lc2?: LifeContext,
    interview1?: InterviewAnswer[],
    interview2?: InterviewAnswer[]
): Promise<CompatibilityData> => {
    let specificInstruction = "";
    if (system === 'Vedic') {
        specificInstruction = `
        STRICTLY use Vedic Astrology (Jyotish) principles:
        - Use the Sidereal Zodiac (Lahiri Ayanamsa).
        - Calculate compatibility using the ASHTAKOOT MILAN system (Gun Milan).
        - Provide the exact Gun Milan score (out of 36) in the "vedicSpecifics" field.
        - Analyze Manglik Dosha and other vedic compatibility factors (Nadi, Bhakoot, Gana).
        - Terminology: Use terms like "Graha Maitri", "Yoni", "Varna", "Bhakoot".
        - DO NOT talk about "Sun Sign compatibility" as primary; focus on Moon Sign (Rashi) and Nakshatras.
        `;
    } else {
        specificInstruction = `
        STRICTLY use Western Astrology principles:
        - Use the Tropical Zodiac.
        - Analyze compatibility using SYNASTRY (Planetary Aspects).
        - Focus on Major Aspects (Conjunction, Trine, Square, Opposition, Sextile).
        - Analyze House Overlays (e.g., "Person A's Moon in Person B's 4th House").
        - Terminology: Use terms like "Synastry", "Aspects", "Elements" (Fire/Water/Air/Earth).
        - Focus on Sun, Moon, Ascendant, Venus, and Mars interactions.
        `;
    }

    const combinedRelationship = role1 === role2 ? role1 : `${role1} & ${role2}`;

    const isRomantic = ['Romantic', 'Partner', 'Husband', 'Wife', 'Boyfriend', 'Girlfriend', 'Spouse'].includes(role1) ||
        ['Romantic', 'Partner', 'Husband', 'Wife', 'Boyfriend', 'Girlfriend', 'Spouse'].includes(role2);

    const isFamily = ['Father', 'Mother', 'Brother', 'Sister', 'Son', 'Daughter', 'Parent', 'Child'].includes(role1) ||
        ['Father', 'Mother', 'Brother', 'Sister', 'Son', 'Daughter', 'Parent', 'Child'].includes(role2);

    let relationshipContext = "";
    if (isRomantic) {
        relationshipContext = `
        This is a ROMANTIC/MARITAL relationship where Person A is a ${role1} and Person B is a ${role2}.
        - Focus on emotional connection, physical chemistry, and long-term partnership potential.
        - Discuss romantic satisfaction and intense emotional bonding.
        `;
    } else if (isFamily) {
        relationshipContext = `
        This is a STRICTLY FAMILIAL relationship. Person A is the ${role1} and Person B is the ${role2}.
        - CRITICAL: NO ROMANTIC OR SEXUAL CONTENT ALLOWED.
        - Focus on domestic harmony, generational understanding, and family duty.
        - Interpret "Connection" as mutual support and shared heritage.
        - "Passion" translates to "Shared Enthusiasm" or "Protective Instincts".
        - The verdict MUST focus on family unity and support.
        `;
    } else {
        relationshipContext = `
        This is a PLATONIC/PROFESSIONAL relationship. Person A is the ${role1} and Person B is the ${role2}.
        - CRITICAL: NO ROMANTIC CONTENT ALLOWED.
        - Focus on cooperation, shared interests, and intellectual reliability.
        - "Chemistry" refers to "Working Synergy" or "Friendship Vibes".
        `;
    }

    if (!isRomantic) {
        specificInstruction += `
        OVERRIDE: Since this is a relationship between a ${role1} and ${role2}, ignore standard romantic interpretations.
        - For 'Gun Milan' (if Vedic), re-interpret marriage metrics metaphorically for familial/platonic harmony.
        - For 'Venus/Mars' aspects (if Western), interpret them as values and collaborative energy, NOT romance/sex.
        `;
    }

    const now = new Date();
    const dateString = now.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

    const systemInstruction = `You are a world-class relationship astrologer and life coach specializing in the ${system} system.
    TODAY'S DATE: ${dateString}. Use this as the reference point for any temporal analysis.
    Analyze the compatibility between Person A (a ${role1}) and Person B (a ${role2}).

    ${specificInstruction}

    ${relationshipContext}

    CRITICAL: YOU MUST PROVIDE A DEEP, NUANCED, AND COMPREHENSIVE ANALYSIS.
    - For EACH compatibility area (Emotional, Communication, Values, Synergy), provide a substantial analysis (at least 4-5 detailed sentences).
    - INTEGRATE the provided Life Context (Relationship Status, Employment Status, Life Focus) and any Specific Goal/Question into every part of the analysis.
    - If a "Specific Goal/Question" is provided, tailoring the analysis to answer that question is your HIGHEST PRIORITY.
    - Avoid generic "one-size-fits-all" astrological statements. Explain WHY specific planetary alignments matter for their CURRENT life stage and goals.
    - Apply the principle of 'Desh-Kaal-Patra' (Context-Time-Person) to ensure the reading is practical and grounded.

    STRICT GRAMMAR & CONTEXT RULES:
    1. NEVER use the word "Wifes" or "Husbands" (unless they truly are two Husbands/Wives). Use correct English plurals.
    2. If they are ${role1} and ${role2}, refer to the bond correctly (e.g., "shared bond as ${role1} and ${role2}").
    3. DO NOT use words like "romantic", "sexual", "attraction", or "dating" for familial (${role1}/${role2}) pairs.
    4. Avoid phrases like "fulfilling partnership" if they imply romance for family members.
    5. The final verdict MUST be grammatically perfect and contextually appropriate for a ${role1}-${role2} dynamic.

    Provide:
    1. Overall Compatibility Score (0-100) that reflects their synergy in light of their stated life focus and goals.
    2. Detailed analysis of:
       - Emotional Compatibility: How their emotional temperaments (Moon/Nakshatras) interact, specifically regarding their current life stressors or support needs.
       - Communication: Analysis of Mercury and mental rapport, focusing on how they can better collaborate on their 'Primary Life Focus'.
       - Values & Goals: How their Venus/Jupiter/Sun alignment supports their shared or individual goals (e.g., if one is 'Retired' and another 'Employed', how do their values on time and money mesh?).
       - Dynamic Synergy: Their capacity for joint action and motivation. (STRICTLY interpret as Energy/Drive for non-romantic).
    3. Key Strengths and Challenges: Provide 3-4 high-impact points for each, directly related to their life context.
    4. A final Verdict: A powerful, multi-paragraph summary (5-8 sentences) that integrates the whole reading and provides clear, actionable guidance regarding their 'Specific Goal/Question' if provided.
       - CRITICAL: The verdict MUST NOT mention romance, romantic potential, or marital suitability for family members.
       - Ensure perfect English grammar and a professional, yet deeply insightful tone.

    IMPORTANT:
    - If system is Vedic, you MUST populate "vedicSpecifics" and leave "westernSpecifics" empty or null.
    - If system is Western, you MUST populate "westernSpecifics" and leave "vedicSpecifics" empty or null.

    Return ONLY a single valid JSON object (no markdown, no code fences) with EXACTLY this structure:
    {
      "person1": { "name": string, "sunSign": string, "moonSign": string },
      "person2": { "name": string, "sunSign": string, "moonSign": string },
      "overallScore": number (0-100),
      "compatibilityAreas": {
        "emotional": { "score": number, "analysis": string },
        "communication": { "score": number, "analysis": string },
        "valuesAndGoals": { "score": number, "analysis": string },
        "dynamicSynergy": { "score": number, "analysis": string }
      },
      "strengths": [ string ],
      "challenges": [ string ],
      "verdict": string,
      "vedicSpecifics": { "gunMilanScore": string, "keyDoshas": [ string ] } | null,
      "westernSpecifics": { "keyAspects": [ string ] } | null,
      "disclaimer": string
    }`;

    const getDetails = (p: typeof p1, h?: HoroscopeData, lc?: LifeContext, interview?: InterviewAnswer[], epoch?: BirthEphemeris) => {
        const loc = p.location.type === 'name' ? p.location.value : `${p.location.lat}, ${p.location.lon}`;
        let details = `${p.name} (Born: ${p.date} at ${p.time} in ${loc})`;

        if (epoch) {
            details += `\nEXACT ${system.toUpperCase()} EPHEMERIS (DETERMINISTIC - DO NOT RE-CALCULATE):`;
            details += `\n${ephemerisPrompt(epoch, system)}`;
        }

        if (lc) {
            details += `\nCURRENT LIFE CONTEXT FOR ${p.name.toUpperCase()}:`;
            details += `\n- Relationship Status: ${lc.relationshipStatus}`;
            details += `\n- Employment Status: ${lc.employmentStatus}`;
            details += `\n- Primary Life Focus: ${formatLifeFocus(lc.lifeFocus)}`;
            if (lc.customGoal) details += `\n- Specific Goal/Question: ${lc.customGoal}`;
        }

        if (interview && interview.length > 0) {
            details += `\nCONFIRMED LIFE EVENTS FOR ${p.name.toUpperCase()} (from interview):`;
            for (const a of interview) {
                details += `\n- Q: ${a.question} | A: ${a.answer}`;
            }
            details += `\nUse these confirmed events to ground the compatibility analysis. If an answer aligns with the chart, mention it. If it contradicts, adapt so it aligns with confirmed life events.`;
        }

        if (h) {
            details += `\nPRE-CALCULATED ASTROLOGICAL FACTS FOR ${p.name.toUpperCase()}:`;
            details += `\n- Sun Sign: ${h.sunSign}`;
            details += `\n- Moon Sign: ${h.moonSign}`;
            details += `\n- Ascendant: ${h.ascendantSign}`;
            if (h.moonNakshatra) details += `\n- Nakshatra: ${h.moonNakshatra.name} (Pada ${h.moonNakshatra.pada})`;
            details += `\n- Positions: ${h.planetaryPositions.map(pos => `${pos.planet} in ${pos.sign} (${pos.degrees})`).join(', ')}`;
            details += `\nCRITICAL: These positions are absolute. Do not re-calculate or change them.`;
        }
        return details;
    };

    // --- Deterministic ephemeris for both people ---
    const resolveEpoch = async (p: typeof p1): Promise<BirthEphemeris> => {
        const { lat, lon } = await resolveCoordinates(p.location);
        const birthUtc = computeBirthUtc(p.date, p.time, p.timezone);
        return fetchBirthEphemeris(birthUtc, lat, lon);
    };
    const [epoch1, epoch2] = await Promise.all([resolveEpoch(p1), resolveEpoch(p2)]);

    const userPrompt = `TASK: Provide a comprehensive compatibility analysis for a ${combinedRelationship} relationship.

    Person 1 Details:
    ${getDetails(p1, h1, lc1, interview1, epoch1)}

    Person 2 Details:
    ${getDetails(p2, h2, lc2, interview2, epoch2)}

    Astrology System: ${system}

    REQUIREMENT: The users have provided their current life context and specific goals. You MUST weave these details throughout your analysis to provide a bespoke, deeply personal reading that goes far beyond generic compatibility. If a 'Specific Goal/Question' is present, it must be the focal point of your verdict.`;

    const condensedSystem = `You are a relationship astrologer. Use only these EXACT computed positions (do not recalculate):
PERSON A (${p1.name}):
${ephemerisPrompt(epoch1, system)}

PERSON B (${p2.name}):
${ephemerisPrompt(epoch2, system)}

Return ONLY a valid JSON object (no markdown, no code fences) with EXACTLY:
{
  "person1": { "name": string, "sunSign": string, "moonSign": string },
  "person2": { "name": string, "sunSign": string, "moonSign": string },
  "overallScore": number (0-100),
  "compatibilityAreas": {
    "emotional": { "score": number, "analysis": string },
    "communication": { "score": number, "analysis": string },
    "valuesAndGoals": { "score": number, "analysis": string },
    "dynamicSynergy": { "score": number, "analysis": string }
  },
  "strengths": [ string ],
  "challenges": [ string ],
  "verdict": string,
  "vedicSpecifics": { "gunMilanScore": string, "keyDoshas": [ string ] } | null,
  "westernSpecifics": { "keyAspects": [ string ] } | null,
  "disclaimer": string
}`;

    const attemptGenerate = async (systemInstr: string): Promise<CompatibilityData> => {
        let lastErr: unknown;
        for (let i = 0; i < 2; i++) {
            try {
                const content = await callOllamaWithRetry(
                    [
                        { role: 'system', content: systemInstr },
                        { role: 'user', content: userPrompt },
                    ],
                    { temperature: 0.3, json: true },
                    5
                );
                return JSON.parse(cleanJsonText(content)) as CompatibilityData;
            } catch (err) {
                lastErr = err;
                console.warn('Compatibility generation attempt failed (' + (i + 1) + '):', (err as Error)?.message || err);
            }
        }
        throw lastErr instanceof Error ? lastErr : new Error('Failed to generate compatibility');
    };

    try {
        try {
            return await attemptGenerate(systemInstruction);
        } catch (fullError) {
            console.warn('Full compatibility prompt failed; retrying with condensed prompt:', (fullError as Error)?.message || fullError);
            return await attemptGenerate(condensedSystem);
        }
    } catch (error) {
        console.error("Compatibility API Error:", error);
        throw new Error("Failed to generate compatibility report.");
    }
};

// ---------------------------------------------------------------------------
// Western vs Vedic comparison
// ---------------------------------------------------------------------------
export const generateSystemComparison = async (
    western: HoroscopeData,
    vedic: HoroscopeData
): Promise<SystemComparison> => {
    const { systemInstruction, userPrompt } = buildComparisonPrompt(western, vedic);
    let lastErr: unknown;

    for (let i = 0; i < 2; i++) {
        try {
            const content = await callOllamaWithRetry(
                [
                    { role: 'system', content: systemInstruction },
                    { role: 'user', content: userPrompt },
                ],
                { temperature: 0.2, json: true },
                5
            );
            return normalizeSystemComparison(JSON.parse(cleanJsonText(content)));
        } catch (err) {
            lastErr = err;
            console.warn('System comparison attempt failed (' + (i + 1) + '):', (err as Error)?.message || err);
        }
    }

    console.error('System comparison failed:', lastErr);
    throw new Error('Failed to compare the Western and Vedic readings. Please try again.');
};

// ---------------------------------------------------------------------------
// Chat
// ---------------------------------------------------------------------------
export class OllamaChat {
    private messages: OllamaMessage[];
    private temperature: number;

    constructor(systemInstruction: string, history: OllamaMessage[] = []) {
        this.messages = [{ role: 'system', content: systemInstruction }, ...history];
        this.temperature = 0.7;
    }

    async sendMessage({ message }: { message: string }): Promise<OllamaChatResponse> {
        this.messages.push({ role: 'user', content: message });
        const content = await callOllamaWithRetry(this.messages, { temperature: this.temperature });
        this.messages.push({ role: 'assistant', content });
        return { text: content };
    }
}

export const createAstrologyChat = (context: HoroscopeData | CompatibilityData): OllamaChat => {
    const isCompatibility = 'overallScore' in context;
    const now = new Date();
    const dateString = now.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    const timeString = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

    const systemInstruction = isCompatibility
        ? `You are a wise relationship astrologer. The user has provided an astrological compatibility report between two people.
           TODAY'S DATE: ${dateString}, ${timeString}.
           When discussing time or future events, always use today's date as the reference point.
           Answer based on the report data content.`
        : `You are a wise and compassionate astrologer. The user has provided their natal chart.
           TODAY'S DATE: ${dateString}, ${timeString}.
           When the user asks about "future," "next year," or "current" situations, always reference today's date (${dateString}).
           Interpret the chart dynamics relative to the present moment.`;

    const contextSummary = isCompatibility
        ? `This is a compatibility match report: ${JSON.stringify(context)}`
        : `This is the astrological chart: ${JSON.stringify(context)}`;

    return new OllamaChat(systemInstruction, [
        { role: 'user', content: contextSummary },
        { role: 'assistant', content: isCompatibility ? 'I have analyzed the compatibility match.' : 'I have studied the chart.' },
    ]);
};

/**
 * Chat for combined mode: the astrologer can see both readings and the
 * comparison, so it can answer from one combined picture.
 */
export const createCombinedAstrologyChat = (reading: CombinedReading): OllamaChat => {
    const { systemInstruction, contextSummary } = buildCombinedChatContext(
        reading.western,
        reading.vedic,
        reading.comparison
    );

    return new OllamaChat(systemInstruction, [
        { role: 'user', content: contextSummary },
        { role: 'assistant', content: 'I have studied both readings and their comparison.' },
    ]);
};
