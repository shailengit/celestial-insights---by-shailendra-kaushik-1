import React from 'react';
import { NorthIndianChart } from './NorthIndianChart';

interface VargaChartsProps {
    vargas: Record<string, { planet: string; sign: string }[]>;
}

const VARGA_LABELS: Record<string, string> = {
    'D-1': 'Rashi (Natal)',
    'D-2': 'Hora — Wealth & Family',
    'D-3': 'Drekkana — Siblings & Courage',
    'D-4': 'Chaturthamsha — Property & Home',
    'D-7': 'Saptamamsa — Children',
    'D-9': 'Navamsha — Marriage & Inner Self',
    'D-10': 'Dashamsha — Career & Karma',
    'D-12': 'Dwadashamsha — Parents & Losses',
    'D-16': 'Shodashamsha — Comforts & Vehicles',
    'D-20': 'Vimshamsha — Spirituality',
    'D-24': 'Chaturvimshamsha — Education',
    'D-27': 'Saptavimshamsha — Nature & Strength',
    'D-30': 'Trimshamsha — Misfortunes',
    'D-40': 'Khavedamsha — Maternal Side',
    'D-45': 'Akshavedamsha — Paternal Side',
    'D-60': 'Shashtyamsha — Past-life Karma',
};

export const VargaCharts: React.FC<VargaChartsProps> = ({ vargas }) => {
    const entries = Object.entries(vargas || {});
    if (entries.length === 0) return null;

    return (
        <div className="pdf-section">
            <h3 className="text-xl font-semibold text-amber-300 mb-1">Divisional Charts (Vargas)</h3>
            <p className="text-sm text-slate-400 mb-5">
                Each varga divides the zodiac into finer slices to reveal a specific area of life. A planet strong in a varga is powerful in that domain.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {entries.map(([name, positions]) => (
                    <div key={name} className="bg-white/[0.03] border border-amber-500/20 rounded-xl p-3">
                        <h4 className="text-center text-sm font-semibold text-amber-200 mb-2">
                            {VARGA_LABELS[name] || name}
                        </h4>
                        <NorthIndianChart title={name} planetaryPositions={positions} colorTheme="amber" />
                    </div>
                ))}
            </div>
        </div>
    );
};
