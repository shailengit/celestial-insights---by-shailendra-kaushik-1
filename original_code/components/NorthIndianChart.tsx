
import React from 'react';
import type { PlanetaryPosition } from '../services/geminiService';

interface NorthIndianChartProps {
    ascendantSign: string;
    planetaryPositions: PlanetaryPosition[];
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
const HOUSE_CONFIG: { [key: number]: { 
    labelX: number; 
    labelY: number; 
    signNumX: number; 
    signNumY: number 
} } = {
    // INNER HOUSES (Diamonds): Sign numbers clustered near the CENTER cross (50,50)
    // These remain at the "perfect" positions as requested
    1:  { labelX: 50, labelY: 25, signNumX: 50, signNumY: 42 }, // Top Diamond -> Bottom tip
    4:  { labelX: 25, labelY: 50, signNumX: 42, signNumY: 50 }, // Left Diamond -> Right tip
    7:  { labelX: 50, labelY: 75, signNumX: 50, signNumY: 58 }, // Bottom Diamond -> Top tip
    10: { labelX: 75, labelY: 50, signNumX: 58, signNumY: 50 }, // Right Diamond -> Left tip

    // OUTER HOUSES (Triangles): Sign numbers moved deep into the CORNERS
    
    // Top Left Box (Houses 2 & 3) -> Move to Top-Left Corner (0,0)
    2:  { labelX: 25, labelY: 15, signNumX: 12, signNumY: 6  }, // Top Triangle -> Tucked top-left
    3:  { labelX: 15, labelY: 25, signNumX: 6,  signNumY: 12 }, // Left Triangle -> Tucked top-left
    
    // Top Right Box (Houses 11 & 12) -> Move to Top-Right Corner (100,0)
    12: { labelX: 75, labelY: 15, signNumX: 88, signNumY: 6  }, // Top Triangle -> Tucked top-right
    11: { labelX: 85, labelY: 25, signNumX: 94, signNumY: 12 }, // Right Triangle -> Tucked top-right
    
    // Bottom Left Box (Houses 5 & 6) -> Move to Bottom-Left Corner (0,100)
    5:  { labelX: 15, labelY: 75, signNumX: 6,  signNumY: 88 }, // Left Triangle -> Tucked bottom-left
    6:  { labelX: 25, labelY: 85, signNumX: 12, signNumY: 94 }, // Bottom Triangle -> Tucked bottom-left
    
    // Bottom Right Box (Houses 8 & 9) -> Move to Bottom-Right Corner (100,100)
    8:  { labelX: 75, labelY: 85, signNumX: 88, signNumY: 94 }, // Bottom Triangle -> Tucked bottom-right
    9:  { labelX: 85, labelY: 75, signNumX: 94, signNumY: 88 }, // Right Triangle -> Tucked bottom-right
};

export const NorthIndianChart: React.FC<NorthIndianChartProps> = ({ ascendantSign, planetaryPositions }) => {
    
    const ascendantIndex = ZODIAC_SIGNS.indexOf(ascendantSign);
    
    // House to Sign mapping (North Indian: Houses are fixed, Signs rotate)
    // House 1 is always top center.
    const houseToSignIndex: { [key: number]: number } = {};
    for (let i = 1; i <= 12; i++) {
        // If Asc is Aries (0), House 1 is 0. House 2 is 1.
        houseToSignIndex[i] = (ascendantIndex + i - 1) % 12;
    }
    
    // Group planets by House
    const housePlanets: { [key: number]: { name: string, deg: string, isRetro: boolean }[] } = {};
    for (let i=1; i<=12; i++) housePlanets[i] = [];

    planetaryPositions.forEach(p => {
        // Find which sign this planet is in
        const signIdx = ZODIAC_SIGNS.indexOf(p.sign);
        if (signIdx !== -1) {
            // Find which house has this sign
            const houseNum = Object.keys(houseToSignIndex).find(h => houseToSignIndex[parseInt(h)] === signIdx);
            if (houseNum) {
                const abbr = PLANET_ABBREVIATIONS[p.planet] || p.planet.substring(0,2);
                const degrees = p.degrees ? p.degrees.split(':')[0] + '°' : '';
                housePlanets[parseInt(houseNum)].push({ name: abbr, deg: degrees, isRetro: false });
            }
        }
    });

    return (
        <div className="aspect-square w-full bg-[#FFF9E8] relative border-2 border-[#F4A261] select-none">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" className="w-full h-full">
                {/* Background */}
                <rect x="0" y="0" width="100" height="100" fill="#FFF9E8" />

                {/* Chart Lines - The classic "Diamond" chart structure */}
                {/* Outer Box is already the border of the div, but we can draw it too */}
                <rect x="0" y="0" width="100" height="100" fill="none" stroke="#E76F51" strokeWidth="1.5" />
                
                {/* Main Diagonals (Cross) */}
                <line x1="0" y1="0" x2="100" y2="100" stroke="#E76F51" strokeWidth="1" />
                <line x1="0" y1="100" x2="100" y2="0" stroke="#E76F51" strokeWidth="1" />
                
                {/* Inner Diamond (Connecting Midpoints) */}
                <path d="M50,0 L100,50 L50,100 L0,50 Z" fill="none" stroke="#E76F51" strokeWidth="1.5" />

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
                                fill="#d97706" // Amber-600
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
                                    // Calculate offset for stacking
                                    const offset = (i - (planets.length - 1) / 2) * 6; 
                                    return (
                                        <tspan key={i} x={config.labelX} dy={i === 0 ? -(planets.length -1)*3 : 6}>
                                            <tspan fill="#991b1b" fontWeight="bold">{p.name}</tspan>
                                            <tspan fill="#4b5563" fontSize="4.5" dx="0.5"> {p.deg}</tspan>
                                        </tspan>
                                    );
                                })}
                            </text>
                        </g>
                    );
                })}
            </svg>
        </div>
    );
};
