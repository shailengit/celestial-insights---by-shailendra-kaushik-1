import React from 'react';
import type { PlanetaryPosition } from '../types';

interface PlanetaryTableProps {
    planetaryPositions: PlanetaryPosition[];
}

export const PlanetaryTable: React.FC<PlanetaryTableProps> = ({ planetaryPositions }) => {
    
    // Ensure Ascendant is first if present
    const sortedPositions = [...planetaryPositions].sort((a, b) => {
        if (a.planet === 'Ascendant') return -1;
        if (b.planet === 'Ascendant') return 1;
        return 0;
    });

    const isVedic = sortedPositions[0]?.nakshatra !== undefined;

    const theme = {
        bg: 'bg-white/[0.03]',
        border: isVedic ? 'border-amber-500/20' : 'border-indigo-500/20',
        headerBg: isVedic ? 'bg-amber-500/10' : 'bg-indigo-500/10',
        headerText: isVedic ? 'text-amber-300' : 'text-teal-300',
        rowHover: isVedic ? 'hover:bg-amber-500/5' : 'hover:bg-white/[0.03]',
        text: 'text-slate-300',
        strongText: 'text-white',
    };

    return (
        <div className={`${theme.bg} rounded-lg border ${theme.border}`}>
            <table className={`w-full text-sm text-left ${theme.text}`}>
                <thead className={`text-xs ${theme.headerText} uppercase ${theme.headerBg}`}>
                    <tr>
                        <th scope="col" className="px-2 sm:px-4 py-3">Planet</th>
                        <th scope="col" className="px-2 sm:px-4 py-3 text-right">Deg</th>
                        <th scope="col" className="px-2 sm:px-4 py-3">Sign</th>
                        <th scope="col" className="px-2 sm:px-4 py-3">Nakshatra</th>
                        <th scope="col" className="px-2 sm:px-4 py-3 text-center">Pada</th>
                        <th scope="col" className="px-2 sm:px-4 py-3">Ld/SL</th>
                    </tr>
                </thead>
                <tbody>
                    {sortedPositions.map((p) => (
                        <tr key={p.planet} className={`border-b ${theme.border} ${theme.rowHover}`}>
                            <th scope="row" className={`px-2 sm:px-4 py-3 font-medium ${theme.strongText} whitespace-nowrap`}>
                                {p.planet}
                            </th>
                            <td className="px-2 sm:px-4 py-3 text-right font-mono">{p.degrees}</td>
                            <td className="px-2 sm:px-4 py-3">{p.sign}</td>
                            <td className="px-2 sm:px-4 py-3">{p.nakshatra}</td>
                            <td className="px-2 sm:px-4 py-3 text-center font-mono">{p.pada}</td>
                            <td className="px-2 sm:px-4 py-3 font-mono">{p.lordSubLord ? p.lordSubLord.replace(/\s*\/\s*/, '/') : '—'}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
};