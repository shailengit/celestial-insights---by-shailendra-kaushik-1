
import React from 'react';

export interface ChartItem {
    planet: string;
    sign: string;
    degrees?: string;
}

interface NorthIndianChartProps {
    ascendantSign?: string;
    planetaryPositions: ChartItem[];
    title?: string;
    colorTheme?: 'amber' | 'emerald' | 'blue';
}

const ZODIAC_SIGNS = [
    'Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo',
    'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'
];

const PLANET_ABBREVIATIONS: { [key: string]: string } = {
    'Ascendant': 'Asc', 'Sun': 'Su', 'Moon': 'Mo', 'Mars': 'Ma', 'Mercury': 'Me',
    'Jupiter': 'Ju', 'Venus': 'Ve', 'Saturn': 'Sa', 'Rahu': 'Ra', 'Ketu': 'Ke',
    'Uranus': 'Ur', 'Neptune': 'Ne', 'Pluto': 'Pl'
};

// Visual configuration for the 12 fixed houses in North Indian style
// coordinate system is 0-100
const HOUSE_CONFIG: {
    [key: number]: {
        labelX: number;
        labelY: number;
        signNumX: number;
        signNumY: number
    }
} = {
    // INNER HOUSES (Diamonds): Sign numbers clustered near the CENTER cross (50,50)
    1: { labelX: 50, labelY: 25, signNumX: 50, signNumY: 42 },
    4: { labelX: 25, labelY: 50, signNumX: 42, signNumY: 50 },
    7: { labelX: 50, labelY: 75, signNumX: 50, signNumY: 58 },
    10: { labelX: 75, labelY: 50, signNumX: 58, signNumY: 50 },

    // OUTER HOUSES (Triangles)
    2: { labelX: 25, labelY: 15, signNumX: 12, signNumY: 6 },
    3: { labelX: 15, labelY: 25, signNumX: 6, signNumY: 12 },

    12: { labelX: 75, labelY: 15, signNumX: 88, signNumY: 6 },
    11: { labelX: 85, labelY: 25, signNumX: 94, signNumY: 12 },

    5: { labelX: 15, labelY: 75, signNumX: 6, signNumY: 88 },
    6: { labelX: 25, labelY: 85, signNumX: 12, signNumY: 94 },

    8: { labelX: 75, labelY: 85, signNumX: 88, signNumY: 94 },
    9: { labelX: 85, labelY: 75, signNumX: 94, signNumY: 88 },
};

export const NorthIndianChart: React.FC<NorthIndianChartProps> = ({ ascendantSign, planetaryPositions, title, colorTheme = 'amber' }) => {

    // Determine Ascendant Sign
    let finalAscendantSign = ascendantSign;
    if (!finalAscendantSign) {
        const ascItem = planetaryPositions.find(p => p.planet === 'Ascendant' || p.planet === 'Asc');
        finalAscendantSign = ascItem ? ascItem.sign : 'Aries';
    }

    const ascendantIndex = ZODIAC_SIGNS.indexOf(finalAscendantSign);

    // House to Sign mapping (North Indian: Houses are fixed, Signs rotate)
    // House 1 is always top center.
    const houseToSignIndex: { [key: number]: number } = {};
    for (let i = 1; i <= 12; i++) {
        // If Asc is Aries (0), House 1 is 0. House 2 is 1.
        houseToSignIndex[i] = (ascendantIndex + i - 1) % 12;
    }

    // Group planets by House
    const housePlanets: { [key: number]: { name: string, deg: string }[] } = {};
    for (let i = 1; i <= 12; i++) housePlanets[i] = [];

    planetaryPositions.forEach(p => {
        // Find which sign this planet is in
        const signIdx = ZODIAC_SIGNS.indexOf(p.sign);
        if (signIdx !== -1) {
            // Find which house has this sign
            const houseNum = Object.keys(houseToSignIndex).find(h => houseToSignIndex[parseInt(h)] === signIdx);
            if (houseNum) {
                const abbr = PLANET_ABBREVIATIONS[p.planet] || p.planet.substring(0, 2);
                const degrees = p.degrees ? p.degrees.split(':')[0] + '°' : '';
                housePlanets[parseInt(houseNum)].push({ name: abbr, deg: degrees });
            }
        }
    });

    const colors = {
        amber: { bg: '#FFF9E8', border: '#F4A261', stroke: '#E76F51', num: '#d97706', text: '#991b1b', deg: '#4b5563' },
        emerald: { bg: '#ecfdf5', border: '#34d399', stroke: '#059669', num: '#047857', text: '#064e3b', deg: '#065f46' },
        blue: { bg: '#eff6ff', border: '#60a5fa', stroke: '#2563eb', num: '#1d4ed8', text: '#1e3a8a', deg: '#1e40af' },
    }[colorTheme];

    return (
        <div className="w-full">
            {title && <h4 className="text-center text-sm font-semibold mb-2 text-slate-600">{title}</h4>}
            <div className="aspect-square w-full relative border-2 select-none" style={{ backgroundColor: colors.bg, borderColor: colors.border }}>
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" className="w-full h-full">
                    {/* Background */}
                    <rect x="0" y="0" width="100" height="100" fill={colors.bg} />

                    {/* Chart Lines */}
                    <rect x="0" y="0" width="100" height="100" fill="none" stroke={colors.stroke} strokeWidth="1.5" />

                    {/* Main Diagonals (Cross) */}
                    <line x1="0" y1="0" x2="100" y2="100" stroke={colors.stroke} strokeWidth="1" />
                    <line x1="0" y1="100" x2="100" y2="0" stroke={colors.stroke} strokeWidth="1" />

                    {/* Inner Diamond (Connecting Midpoints) */}
                    <path d="M50,0 L100,50 L50,100 L0,50 Z" fill="none" stroke={colors.stroke} strokeWidth="1.5" />

                    {/* Content */}
                    {Object.entries(HOUSE_CONFIG).map(([houseStr, config]) => {
                        const houseNum = parseInt(houseStr);
                        const signIndex = houseToSignIndex[houseNum];
                        const signNumber = signIndex + 1;
                        const planets = housePlanets[houseNum];

                        return (
                            <g key={houseNum}>
                                {/* Sign Number */}
                                <text
                                    x={config.signNumX}
                                    y={config.signNumY}
                                    textAnchor="middle"
                                    dominantBaseline="middle"
                                    fontSize="4.5"
                                    fill={colors.num}
                                    opacity="0.8"
                                    fontWeight="bold"
                                >
                                    {signNumber}
                                </text>

                                {/* Planets */}
                                <text
                                    x={config.labelX}
                                    y={config.labelY}
                                    textAnchor="middle"
                                    dominantBaseline="middle"
                                    fontSize="5.5"
                                    className="font-serif"
                                >
                                    {planets.map((p, i) => {
                                        return (
                                            <tspan key={i} x={config.labelX} dy={i === 0 ? -(planets.length - 1) * 3 : 6}>
                                                <tspan fill={colors.text} fontWeight="bold">{p.name}</tspan>
                                                {p.deg && <tspan fill={colors.deg} fontSize="4.5" dx="0.5"> {p.deg}</tspan>}
                                            </tspan>
                                        );
                                    })}
                                </text>
                            </g>
                        );
                    })}
                </svg>
            </div>
        </div>
    );
};
