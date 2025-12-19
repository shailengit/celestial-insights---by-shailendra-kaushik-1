import React from 'react';
import type { HoroscopeData } from '../services/geminiService';
import { SunIcon } from './icons/SunIcon';
import { MoonIcon } from './icons/MoonIcon';
import { AstrologyIcon } from './icons/AstrologyIcon';
import { NakshatraIcon } from './icons/NakshatraIcon';
import { PlanetaryTable } from './PlanetaryTable';
import { NorthIndianChart } from './NorthIndianChart';
import { WesternChart } from './WesternChart';

interface HoroscopeDisplayProps {
  horoscopeData: HoroscopeData;
}

const InfoCard: React.FC<{
  icon: React.ReactNode;
  title: string;
  value: string;
  color: string;
  isVedic: boolean;
}> = ({ icon, title, value, color, isVedic }) => (
  <div className={`flex flex-col items-center justify-center text-center ${isVedic ? 'bg-amber-100' : 'bg-slate-800'} p-4 rounded-lg border ${isVedic ? 'border-amber-200' : 'border-slate-700'} h-full`}>
    <div className={`mb-2 ${color}`}>{icon}</div>
    <p className={`text-sm ${isVedic ? 'text-slate-600' : 'text-slate-400'} font-medium`}>{title}</p>
    <p className={`text-lg font-semibold ${isVedic ? 'text-slate-900' : 'text-white'}`}>{value}</p>
  </div>
);

const AnalysisSection: React.FC<{ title: string; content: string; isVedic: boolean; }> = ({ title, content, isVedic }) => (
  <div>
    <h4 className={`text-lg font-semibold ${isVedic ? 'text-red-800' : 'text-indigo-300'} mb-2`}>{title}</h4>
    <p className={`${isVedic ? 'text-slate-700' : 'text-slate-300'} leading-relaxed report-text-fix`}>{content}</p>
  </div>
);

const ForecastItem: React.FC<{ title: string; content: string; isVedic: boolean; }> = ({ title, content, isVedic }) => (
  <div>
    <h5 className={`font-semibold ${isVedic ? 'text-amber-800' : 'text-indigo-400'} mb-1`}>{title}</h5>
    <p className={`${isVedic ? 'text-slate-700' : 'text-slate-300'} text-sm leading-relaxed report-text-fix`}>{content}</p>
  </div>
);


export const HoroscopeDisplay: React.FC<HoroscopeDisplayProps> = ({ horoscopeData }) => {
  const { 
    name,
    location,
    latitude,
    longitude,
    astrologySystem,
    sunSign, 
    ascendantSign, 
    moonSign,
    moonNakshatra,
    planetaryPositions, 
    characterAnalysis, 
    generalOutlook,
    yearlyForecasts,
    tenYearOutlook,
    disclaimer 
  } = horoscopeData;

  const isVedic = astrologySystem === 'Vedic';
  const theme = {
    panelBg: isVedic ? 'bg-amber-50' : 'bg-slate-800/50 backdrop-blur-sm',
    panelBorder: isVedic ? 'border-amber-200' : 'border-slate-700',
    headingColor: isVedic ? 'from-amber-700 to-red-800' : 'from-indigo-300 to-purple-300',
    subHeading: isVedic ? 'text-red-800' : 'text-indigo-300',
    subHeadingVedic: isVedic ? 'text-red-800' : 'text-teal-300',
    categoryTitle: isVedic ? 'text-amber-800 uppercase tracking-wider' : 'text-indigo-400 uppercase tracking-wider',
    disclaimerText: isVedic ? 'text-slate-500' : 'text-slate-500',
    analysisBg: isVedic ? 'bg-amber-100' : 'bg-slate-900/50',
    westernPlanetBg: 'bg-slate-900/50',
    westernPlanetText: isVedic ? 'text-red-800' : 'text-indigo-400',
  };

  return (
    <div className={`${theme.panelBg} ${theme.panelBorder} border rounded-lg shadow-2xl p-6 md:p-8 animate-fade-in space-y-8`}>
      
      <div className="text-center">
        <h2 className={`text-3xl font-bold text-transparent bg-clip-text bg-gradient-to-r ${theme.headingColor} mb-1`}>
          Natal Chart for {name}
        </h2>
        <p className={`text-sm ${isVedic ? 'text-slate-600' : 'text-slate-400'}`}>
          {location} ({latitude.toFixed(4)}°, {longitude.toFixed(4)}°)
        </p>
        <p className={`text-sm font-semibold ${theme.categoryTitle} mt-2`}>
          ({astrologySystem} System)
        </p>
      </div>

      {/* Cosmic Identity Section */}
      <div>
        <h3 className={`text-2xl font-bold text-center text-transparent bg-clip-text bg-gradient-to-r ${theme.headingColor} mb-6`}>
          Your Cosmic Identity
        </h3>
        <div className={`grid grid-cols-1 gap-4 ${isVedic ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3'}`}>
          <InfoCard icon={<SunIcon className="w-8 h-8"/>} title="Sun Sign" value={sunSign} color="text-yellow-500" isVedic={isVedic} />
          <InfoCard icon={<AstrologyIcon className="w-8 h-8"/>} title="Rising Sign" value={ascendantSign} color={isVedic ? "text-red-700" : "text-purple-400"} isVedic={isVedic} />
          <InfoCard icon={<MoonIcon className="w-8 h-8"/>} title="Moon Sign" value={moonSign} color="text-slate-500" isVedic={isVedic} />
          {isVedic && moonNakshatra && (
             <InfoCard icon={<NakshatraIcon className="w-8 h-8"/>} title="Moon Nakshatra" value={`${moonNakshatra.name} (P${moonNakshatra.pada})`} color="text-orange-600" isVedic={isVedic} />
          )}
        </div>
      </div>
      
      {/* Planetary Details & Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
        {/* Left Column: Planetary Data */}
        <div className="order-2 lg:order-1">
            <h3 className={`text-xl font-semibold ${isVedic ? theme.subHeadingVedic : theme.subHeading} mb-4`}>
                {isVedic ? 'Planetary Details' : 'Planetary Positions'}
            </h3>
            {isVedic ? (
                <PlanetaryTable planetaryPositions={planetaryPositions} />
            ) : (
                <div className="grid grid-cols-2 gap-3 text-center">
                    {planetaryPositions.map(({ planet, sign, degrees }) => (
                      <div key={planet} className={`${theme.westernPlanetBg} p-3 rounded-lg border ${theme.panelBorder}`}>
                        <p className="font-semibold text-slate-300">{planet}</p>
                        <p className={`text-sm ${theme.westernPlanetText}`}>{sign}</p>
                        {degrees && <p className="text-xs text-slate-400">{degrees}</p>}
                      </div>
                    ))}
                </div>
            )}
        </div>

        {/* Right Column: Chart Visualization */}
        <div className="order-1 lg:order-2">
            <h3 className={`text-xl font-semibold ${isVedic ? theme.subHeadingVedic : theme.subHeading} mb-4`}>
                {isVedic ? 'Birth Chart (North Indian)' : 'Birth Chart (Western Wheel)'}
            </h3>
            <div className={`rounded-lg overflow-hidden shadow-sm flex justify-center ${isVedic ? 'border border-amber-200' : ''}`}>
                {isVedic ? (
                    <NorthIndianChart ascendantSign={ascendantSign} planetaryPositions={planetaryPositions} />
                ) : (
                    <WesternChart planetaryPositions={planetaryPositions} />
                )}
            </div>
        </div>
      </div>

      {/* Character Analysis Section */}
      <div>
        <h3 className={`text-xl font-semibold ${theme.subHeading} mb-4`}>Character Analysis</h3>
        <div className={`space-y-4 ${theme.analysisBg} p-4 rounded-lg border ${theme.panelBorder}`}>
          <AnalysisSection title="Core Traits" content={characterAnalysis.coreTraits} isVedic={isVedic} />
          <AnalysisSection title="Strengths" content={characterAnalysis.strengths} isVedic={isVedic} />
          <AnalysisSection title="Challenges" content={characterAnalysis.challenges} isVedic={isVedic} />
        </div>
      </div>
      
      {/* General Outlook Section */}
       <div>
        <h3 className={`text-xl font-semibold ${theme.subHeading} mb-4`}>General Outlook</h3>
        <p className={`${isVedic ? 'text-slate-700' : 'text-slate-300'} leading-relaxed ${theme.analysisBg} p-4 rounded-lg border ${theme.panelBorder} report-text-fix`}>{generalOutlook}</p>
      </div>
      
      {/* Yearly Forecast Section */}
       <div>
        <h3 className={`text-xl font-semibold ${theme.subHeading} mb-4`}>Yearly Forecast</h3>
        <div className="space-y-6">
          {yearlyForecasts.map((forecast) => (
            <div key={forecast.year} className={`${theme.analysisBg} p-4 rounded-lg border ${theme.panelBorder}`}>
              <h4 className={`text-lg font-bold ${isVedic ? 'text-red-900' : 'text-indigo-200'} mb-3`}>
                Outlook for {forecast.year}
              </h4>
              <div className="space-y-3">
                <ForecastItem title="Health" content={forecast.health} isVedic={isVedic} />
                <ForecastItem title="Finance" content={forecast.finance} isVedic={isVedic} />
                <ForecastItem title="Family Life" content={forecast.familyLife} isVedic={isVedic} />
                <ForecastItem title="Career & Relationships" content={forecast.careerAndRelationships} isVedic={isVedic} />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Ten Year Outlook Section */}
      <div>
        <h3 className={`text-xl font-semibold ${theme.subHeading} mb-4`}>Decade at a Glance: 2025-2035</h3>
        <p className={`${isVedic ? 'text-slate-700' : 'text-slate-300'} leading-relaxed ${theme.analysisBg} p-4 rounded-lg border ${theme.panelBorder} report-text-fix`}>{tenYearOutlook}</p>
      </div>

      {/* Disclaimer */}
      <p className={`text-xs text-center ${theme.disclaimerText} pt-4 border-t ${theme.panelBorder}`}>{disclaimer}</p>
      
      <style>
      {`
        @keyframes fade-in {
          from { opacity: 0; transform: translateY(10px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .animate-fade-in {
          animation: fade-in 0.5s ease-out forwards;
        }
        .report-text-fix {
            letter-spacing: 0.2px;
        }

        /* STYLES FOR PDF EXPORT: Applied temporarily to ensure high contrast and solid backgrounds */
        .pdf-export-mode.theme-western {
            background-color: #020617 !important; /* solid slate-950 */
        }
        .pdf-export-mode.theme-western,
        .pdf-export-mode.theme-western * {
            color: #cbd5e1 !important; /* slate-300 */
            border-color: #334155 !important;
        }
        .pdf-export-mode .backdrop-blur-sm {
            backdrop-filter: none !important;
        }
        .pdf-export-mode.theme-western [class*="bg-slate-800/"],
        .pdf-export-mode.theme-western [class*="bg-slate-900/"] {
            background-color: #1e293b !important; /* solid slate-800 */
        }
        .pdf-export-mode.theme-western .text-transparent {
            color: #a5b4fc !important; /* indigo-300 */
            background-image: none !important;
        }
        
        .pdf-export-mode.theme-vedic {
            background-color: #ffffff !important;
        }
        .pdf-export-mode.theme-vedic,
        .pdf-export-mode.theme-vedic * {
            color: #1e293b !important; /* slate-800 */
            border-color: #fcd34d !important; /* amber-300 */
        }
        .pdf-export-mode.theme-vedic [class*="bg-amber-"] {
            background-color: #fef3c7 !important; /* amber-100 */
        }
        .pdf-export-mode.theme-vedic .text-transparent {
            color: #9a3412 !important; /* orange-800 */
            background-image: none !important;
        }
      `}
      </style>
    </div>
  );
};
