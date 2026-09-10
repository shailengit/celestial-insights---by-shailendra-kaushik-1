import React, { useMemo } from 'react';
import type { PlanetaryPosition } from '../types';

interface WesternChartProps {
  planetaryPositions: PlanetaryPosition[];
}

const ZODIAC_SIGNS = [
  'Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo', 
  'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'
];

const ELEMENT_COLORS = [
  '#fca5a5', // Aries (Fire) - Red
  '#86efac', // Taurus (Earth) - Green
  '#fde047', // Gemini (Air) - Yellow
  '#93c5fd', // Cancer (Water) - Blue
  '#fca5a5', // Leo (Fire)
  '#86efac', // Virgo (Earth)
  '#fde047', // Libra (Air)
  '#93c5fd', // Scorpio (Water)
  '#fca5a5', // Sagittarius (Fire)
  '#86efac', // Capricorn (Earth)
  '#fde047', // Aquarius (Air)
  '#93c5fd', // Pisces (Water)
];

const PLANET_SYMBOLS: { [key: string]: string } = {
  'Sun': '☉', 'Moon': '☽', 'Mercury': '☿', 'Venus': '♀', 'Mars': '♂',
  'Jupiter': '♃', 'Saturn': '♄', 'Uranus': '♅', 'Neptune': '♆', 'Pluto': '♇',
  'Ascendant': 'Asc', 'North Node': '☊', 'South Node': '☋', 'Rahu': '☊', 'Ketu': '☋'
};

export const WesternChart: React.FC<WesternChartProps> = ({ planetaryPositions }) => {
  
  // 1. Calculate absolute degree (0-360) for a planet
  const getAbsoluteDegree = (sign: string, degreeStr: string): number => {
    const signIndex = ZODIAC_SIGNS.indexOf(sign);
    if (signIndex === -1) return 0;
    
    // Parse "12:36" or "12°"
    const degPart = degreeStr ? parseFloat(degreeStr.split(/[:°]/)[0]) : 0;
    if (isNaN(degPart)) return signIndex * 30;
    return (signIndex * 30) + degPart;
  };

  // 2. Determine Chart Rotation (Ascendant at 9 o'clock / 180 degrees)
  const rotationOffset = useMemo(() => {
    const ascendant = planetaryPositions.find(p => p.planet === 'Ascendant');
    if (!ascendant) return 0;
    const ascDegree = getAbsoluteDegree(ascendant.sign, ascendant.degrees);
    
    // We want Ascendant degree to be at 180 degrees (Left side of SVG unit circle)
    return 180 - ascDegree;
  }, [planetaryPositions]);

  // 3. Group planets to prevent visual overlap (simple stacking)
  const plotData = useMemo(() => {
     return planetaryPositions.map(p => {
        const absDeg = getAbsoluteDegree(p.sign, p.degrees);
        // Apply rotation
        let visualAngle = absDeg + rotationOffset;
        // Normalize to 0-360
        visualAngle = (visualAngle + 360) % 360;
        
        return {
            ...p,
            absDeg,
            visualAngle,
            symbol: PLANET_SYMBOLS[p.planet] || p.planet.substring(0, 2)
        };
     });
  }, [planetaryPositions, rotationOffset]);


  // SVG Config
  const size = 400;
  const center = size / 2;
  const outerRadius = 180;
  const innerRadius = 130;
  const planetRadius = 100;

  // Convert polar to cartesian
  // Note: In SVG, Y increases downwards. Standard math unit circle has Y up.
  // To treat 0 deg as 3 o'clock and move CCW (Standard Math):
  // x = cx + r * cos(a)
  // y = cy - r * sin(a)
  const polarToCartesian = (centerX: number, centerY: number, radius: number, angleInDegrees: number) => {
    const angleInRadians = (angleInDegrees) * Math.PI / 180.0;
    return {
      x: centerX + (radius * Math.cos(angleInRadians)),
      y: centerY - (radius * Math.sin(angleInRadians))
    };
  };

  // Create Zodiac Arcs
  const zodiacArcs = ZODIAC_SIGNS.map((sign, index) => {
    const startAngle = (index * 30) + rotationOffset;
    const endAngle = startAngle + 30;
    
    const start = polarToCartesian(center, center, outerRadius, startAngle);
    const end = polarToCartesian(center, center, outerRadius, endAngle);
    const innerStart = polarToCartesian(center, center, innerRadius, startAngle);
    const innerEnd = polarToCartesian(center, center, innerRadius, endAngle);

    // SVG Path for an annular sector
    const path = [
        `M ${start.x} ${start.y}`,
        `A ${outerRadius} ${outerRadius} 0 0 0 ${end.x} ${end.y}`, // Outer Arc
        `L ${innerEnd.x} ${innerEnd.y}`,
        `A ${innerRadius} ${innerRadius} 0 0 1 ${innerStart.x} ${innerStart.y}`, // Inner Arc
        `Z`
    ].join(" ");
    
    // Label position (middle of sector)
    const midAngle = startAngle + 15;
    const labelPos = polarToCartesian(center, center, (outerRadius + innerRadius) / 2, midAngle);
    
    // Determine text rotation to keep it readable
    // Normalize angle
    let normAngle = (midAngle % 360 + 360) % 360;
    // SVG rotate transform is clockwise.
    // We want the text to be perpendicular to the radius.
    // Basic rotation is -normAngle (to align with radius pointing out).
    // If on left side (90 to 270), flip 180.
    let textRot = -normAngle; 
    if (normAngle > 90 && normAngle < 270) {
        textRot += 180;
    }

    return {
        path,
        color: ELEMENT_COLORS[index],
        sign,
        labelPos,
        textRot
    };
  });
  
  // House Lines (Cusps) - Equal houses relative to Ascendant
  const houseLines = Array.from({ length: 12 }).map((_, i) => {
      const angle = (i * 30) + 180; // House 1 starts at 180 (Ascendant)
      const start = polarToCartesian(center, center, innerRadius, angle);
      const end = polarToCartesian(center, center, 40, angle); // Go closer to center
      
      // House Number Position
      // Position in the middle of the wedge (angle - 15, since we go CW visually if we decrease angle, wait.
      // House 1 is from 180 to 150 (below horizon). House 12 is 180 to 210 (above).
      // Let's stick to the visual standard: House 1 is just below the ascendant line.
      // 180 is Asc cusp.
      // House 1 sector center is approx 165 deg.
      const numAngle = angle - 15; 
      const numPos = polarToCartesian(center, center, 60, numAngle);
      
      return {
          x1: start.x, y1: start.y,
          x2: end.x, y2: end.y,
          houseNum: i + 1,
          numX: numPos.x, numY: numPos.y
      };
  });

  return (
    <div className="aspect-square w-full bg-slate-900 relative rounded-full border-4 border-slate-700 overflow-hidden select-none">
      <svg viewBox={`0 0 ${size} ${size}`} className="w-full h-full">
        {/* Background */}
        <circle cx={center} cy={center} r={center} fill="#0f172a" />

        {/* Zodiac Ring */}
        {zodiacArcs.map((arc, i) => (
            <g key={i}>
                <path d={arc.path} fill={arc.color} stroke="#1e293b" strokeWidth="1" opacity="0.8" />
                <text 
                    x={arc.labelPos.x} 
                    y={arc.labelPos.y} 
                    textAnchor="middle" 
                    dominantBaseline="middle" 
                    fill="#1e293b"
                    fontSize="10"
                    fontWeight="bold"
                    transform={`rotate(${arc.textRot}, ${arc.labelPos.x}, ${arc.labelPos.y})`}
                >
                    {arc.sign.substring(0, 3).toUpperCase()}
                </text>
            </g>
        ))}

        {/* House Lines & Numbers */}
        {houseLines.map((h, i) => (
            <g key={i}>
                <line x1={h.x1} y1={h.y1} x2={h.x2} y2={h.y2} stroke="#334155" strokeWidth="1" strokeDasharray="4" />
                <text x={h.numX} y={h.numY} textAnchor="middle" dominantBaseline="middle" fill="#64748b" fontSize="8">{h.houseNum}</text>
            </g>
        ))}
        
        {/* Center Hub */}
        <circle cx={center} cy={center} r="40" fill="#1e293b" stroke="#334155" />
        <text x={center} y={center} textAnchor="middle" dominantBaseline="middle" fill="#94a3b8" fontSize="8">EARTH</text>

        {/* Planets */}
        {plotData.map((p, i) => {
            const pos = polarToCartesian(center, center, planetRadius, p.visualAngle);
            // Line from center-ish to planet
            const lineStart = polarToCartesian(center, center, innerRadius, p.visualAngle);
            
            return (
                <g key={i}>
                    <line x1={lineStart.x} y1={lineStart.y} x2={pos.x} y2={pos.y} stroke="#94a3b8" strokeWidth="1" opacity="0.3" />
                    <circle cx={pos.x} cy={pos.y} r="9" fill="#1e293b" stroke={p.planet === 'Sun' ? '#fbbf24' : '#cbd5e1'} strokeWidth="2" />
                    <text 
                        x={pos.x} 
                        y={pos.y} 
                        dy="1"
                        textAnchor="middle" 
                        dominantBaseline="middle" 
                        fill={p.planet === 'Sun' ? '#fbbf24' : '#e2e8f0'}
                        fontSize="10"
                        fontWeight="bold"
                    >
                        {p.symbol}
                    </text>
                </g>
            );
        })}
        
        {/* Ascendant Arrow Marker */}
        <path d={`M 10 ${center} L 40 ${center}`} stroke="#ef4444" strokeWidth="2" markerEnd="url(#arrow)" />
        <text x="45" y={center - 5} fill="#ef4444" fontSize="10" fontWeight="bold">Asc</text>

      </svg>
    </div>
  );
};
