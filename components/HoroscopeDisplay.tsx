import React from 'react';
import type { HoroscopeData } from '../types';
import { SunIcon } from './icons/SunIcon';
import { MoonIcon } from './icons/MoonIcon';
import { AstrologyIcon } from './icons/AstrologyIcon';
import { NakshatraIcon } from './icons/NakshatraIcon';
import { PlanetaryTable } from './PlanetaryTable';
import { NorthIndianChart } from './NorthIndianChart';
import { VargaCharts } from './VargaCharts';
import { WesternChart } from './WesternChart';

interface HoroscopeDisplayProps {
    horoscopeData: HoroscopeData;
    /**
     * Prefix for the chart element ids. Combined mode renders two readings at
     * once, so each instance needs its own ids for report capture.
     */
    chartIdPrefix?: string;
}

const InfoCard: React.FC<{
    icon: React.ReactNode;
    title: string;
    value: string;
    color: string;
    isVedic: boolean;
}> = ({ icon, title, value, color, isVedic }) => (
    <div className={`flex flex-col items-center justify-center text-center ${isVedic ? 'bg-white/[0.04] border-amber-500/20' : 'bg-slate-800 border-slate-700'} p-4 rounded-lg border h-full`}>
        <div className={`mb-2 ${color}`}>{icon}</div>
        <p className={`text-sm ${isVedic ? 'text-slate-400' : 'text-slate-400'} font-medium`}>{title}</p>
        <p className={`text-lg font-semibold ${isVedic ? 'text-amber-50' : 'text-white'}`}>{value}</p>
    </div>
);

const AnalysisSection: React.FC<{ title: string; content: string; isVedic: boolean; }> = ({ title, content, isVedic }) => (
    <div>
        <h4 className={`text-lg font-semibold ${isVedic ? 'text-amber-300' : 'text-indigo-300'} mb-2`}>{title}</h4>
        <p className={`${isVedic ? 'text-slate-300' : 'text-slate-300'} leading-relaxed report-text-fix`}>{content}</p>
    </div>
);

const ForecastItem: React.FC<{ title: string; content: string; isVedic: boolean; }> = ({ title, content, isVedic }) => (
    <div>
        <h5 className={`font-semibold ${isVedic ? 'text-amber-300' : 'text-indigo-400'} mb-1`}>{title}</h5>
        <p className={`${isVedic ? 'text-slate-300' : 'text-slate-300'} text-sm leading-relaxed report-text-fix`}>{content}</p>
    </div>
);


export const HoroscopeDisplay: React.FC<HoroscopeDisplayProps> = ({ horoscopeData, chartIdPrefix = '' }) => {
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
        lifeManeuverGuidance,
        d9Chart,
        vargas,
        transits,
        disclaimer
    } = horoscopeData;

    const isVedic = astrologySystem === 'Vedic';
    const theme = {
        panelBg: 'glass-strong',
        panelBorder: isVedic ? 'border-amber-500/20' : 'border-indigo-500/20',
        headingColor: isVedic ? 'from-amber-200 via-yellow-200 to-orange-200' : 'from-indigo-200 via-violet-200 to-fuchsia-200',
        subHeading: isVedic ? 'text-amber-300' : 'text-indigo-300',
        subHeadingVedic: isVedic ? 'text-amber-300' : 'text-teal-300',
        categoryTitle: isVedic ? 'text-amber-400 uppercase tracking-wider' : 'text-indigo-400 uppercase tracking-wider',
        disclaimerText: 'text-slate-500',
        analysisBg: 'bg-white/[0.03]',
        westernPlanetBg: 'bg-white/[0.04]',
        westernPlanetText: isVedic ? 'text-amber-300' : 'text-indigo-300',
        guidanceBg: isVedic ? 'bg-gradient-to-br from-amber-900/30 to-orange-900/20' : 'bg-gradient-to-br from-indigo-900/40 to-slate-900/40',
        guidanceBorder: isVedic ? 'border-amber-500/30' : 'border-indigo-500/30',
    };

    return (
        <div className={`${theme.panelBg} ${theme.panelBorder} border rounded-lg shadow-2xl p-6 md:p-8 animate-fade-in space-y-8`}>

            <div className="text-center pdf-section">
                <h2 className={`text-3xl font-bold text-transparent bg-clip-text bg-gradient-to-r ${theme.headingColor} mb-1`}>
                    Natal Chart for {name}
                </h2>
                <p className={`text-sm ${isVedic ? 'text-slate-400' : 'text-slate-400'}`}>
                    {location} ({latitude.toFixed(4)}°, {longitude.toFixed(4)}°)
                </p>
                <p className={`text-sm font-semibold ${theme.categoryTitle} mt-2`}>
                    ({astrologySystem} System)
                </p>
            </div>

            {/* Cosmic Identity Section */}
            <div className="pdf-section">
                <h3 className={`text-2xl font-bold text-center text-transparent bg-clip-text bg-gradient-to-r ${theme.headingColor} mb-6`}>
                    Your Cosmic Identity
                </h3>
                <div className={`grid grid-cols-1 gap-4 ${isVedic ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3'}`}>
                    <InfoCard icon={<SunIcon className="w-8 h-8" />} title="Sun Sign" value={sunSign} color="text-yellow-500" isVedic={isVedic} />
                    <InfoCard icon={<AstrologyIcon className="w-8 h-8" />} title="Rising Sign" value={ascendantSign} color={isVedic ? "text-red-700" : "text-purple-400"} isVedic={isVedic} />
                    <InfoCard icon={<MoonIcon className="w-8 h-8" />} title="Moon Sign" value={moonSign} color="text-slate-500" isVedic={isVedic} />
                    {isVedic && moonNakshatra && (
                        <InfoCard icon={<NakshatraIcon className="w-8 h-8" />} title="Moon Nakshatra" value={`${moonNakshatra.name} (P${moonNakshatra.pada})`} color="text-orange-600" isVedic={isVedic} />
                    )}
                </div>
            </div>

            {/* Strategic Life Maneuvering - NEW SECTION */}
            {lifeManeuverGuidance && (
                <div className={`${theme.guidanceBg} ${theme.guidanceBorder} border-2 rounded-xl p-6 shadow-lg transform transition-all hover:scale-[1.01] pdf-section`}>
                    <div className="flex items-center gap-3 mb-3">
                        <div className={`p-2 rounded-full ${isVedic ? 'bg-amber-500/20 text-amber-300' : 'bg-indigo-800 text-indigo-300'}`}>
                            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-6 h-6">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M15.59 14.37a6 6 0 0 1-5.58 3.84c-3.37 0-6.1-2.73-6.1-6.1s2.73-6.1 6.1-6.1c1.68 0 3.23.68 4.34 1.78l5.66 5.66m-9.19-2.83 5.66 5.66" />
                            </svg>
                        </div>
                        <h3 className={`text-xl font-bold ${isVedic ? 'text-amber-200' : 'text-white'}`}>Strategic Life Maneuver</h3>
                    </div>
                    <div className="space-y-3">
                        <div>
                            <span className={`text-xs font-bold uppercase tracking-wider ${isVedic ? 'text-amber-400' : 'text-indigo-400'}`}>Critical Focus Area</span>
                            <p className={`text-lg font-semibold ${isVedic ? 'text-amber-50' : 'text-indigo-100'}`}>{lifeManeuverGuidance.focusArea}</p>
                        </div>
                        <div className={`h-px w-full ${isVedic ? 'bg-amber-500/30' : 'bg-indigo-800'}`}></div>
                        <div>
                            <span className={`text-xs font-bold uppercase tracking-wider ${isVedic ? 'text-amber-400' : 'text-indigo-400'}`}>The Strategy</span>
                            <p className={`${isVedic ? 'text-amber-100/90' : 'text-slate-300'} italic leading-relaxed`}>"{lifeManeuverGuidance.actionableAdvice}"</p>
                        </div>
                    </div>
                </div>
            )}

            {/* Planetary Details & Chart */}
            <div className={`grid grid-cols-1 ${isVedic ? '' : 'lg:grid-cols-2'} gap-8 items-start`}>

                {/* Visual Charts Column */}
                <div className={`order-1 ${isVedic ? '' : 'lg:order-2'} space-y-8 pdf-section`}>
                    {/* Primary Birth Chart */}
                    <div>
                        <h3 className={`text-xl font-semibold ${isVedic ? theme.subHeadingVedic : theme.subHeading} mb-4`}>
                            {isVedic ? 'Birth Chart (Rashi D-1)' : 'Birth Chart (Western Wheel)'}
                        </h3>
                        <div id={`${chartIdPrefix}chart-main-visual`} className={`rounded-lg overflow-hidden shadow-sm flex justify-center ${isVedic ? 'border border-amber-200' : ''}`}>
                            {isVedic ? (
                                <NorthIndianChart title="D-1 Rashi Chakra" ascendantSign={ascendantSign} planetaryPositions={planetaryPositions} />
                            ) : (
                                <WesternChart planetaryPositions={planetaryPositions} />
                            )}
                        </div>
                    </div>

                    {/* Secondary Chart (D9 for Vedic) */}
                    {isVedic && d9Chart && (
                        <div className="animate-fade-in" style={{ animationDelay: '0.2s' }}>
                            <h3 className={`text-xl font-semibold ${theme.subHeadingVedic} mb-4`}>
                                Navamsa Chart (D-9)
                            </h3>
                            <div id={`${chartIdPrefix}chart-d9-visual`} className="rounded-lg overflow-hidden shadow-sm flex justify-center border border-amber-200">
                                <NorthIndianChart
                                    title="D-9 Navamsa (Strength & Marriage)"
                                    planetaryPositions={d9Chart}
                                    colorTheme="emerald"
                                />
                            </div>
                            <p className="text-xs text-center text-slate-500 mt-2">The Navamsa reveals planetary strength and inner destiny.</p>
                        </div>
                    )}
                </div>

                {/* Data Column */}
                <div className={`order-2 ${isVedic ? '' : 'lg:order-1'} pdf-section`}>
                    <h3 className={`text-xl font-semibold ${isVedic ? theme.subHeadingVedic : theme.subHeading} mb-4`}>
                        {isVedic ? 'Planetary Details' : 'Planetary Positions'}
                    </h3>

                    {/* Main Planetary Table/Grid */}
                    {isVedic ? (
                        <PlanetaryTable planetaryPositions={planetaryPositions} />
                    ) : (
                        <div className="grid grid-cols-2 gap-3 text-center mb-8">
                            {planetaryPositions.map(({ planet, sign, degrees }) => (
                                <div key={planet} className={`${theme.westernPlanetBg} p-3 rounded-lg border ${theme.panelBorder}`}>
                                    <p className="font-semibold text-slate-300">{planet}</p>
                                    <p className={`text-sm ${theme.westernPlanetText}`}>{sign}</p>
                                    {degrees && <p className="text-xs text-slate-400">{degrees}</p>}
                                </div>
                            ))}
                        </div>
                    )}

                    {/* Current Transits Table (Shared) */}
                    {transits && (
                        <div className="mt-8 animate-fade-in">
                            <h3 className={`text-xl font-semibold ${isVedic ? theme.subHeadingVedic : theme.subHeading} mb-4`}>
                                {isVedic ? 'Current Transits (Gochar)' : 'Current Transits'}
                            </h3>
                            <div className="space-y-3">
                                {transits.map((transit) => (
                                    <div key={transit.planet} className={`${isVedic ? 'bg-white/[0.04] border-amber-500/20' : 'bg-slate-900/40 border-slate-700'} p-3 rounded-lg border`}>
                                        <div className="flex justify-between items-center mb-1">
                                            <span className={`font-bold ${isVedic ? 'text-amber-200' : 'text-indigo-300'}`}>{transit.planet}</span>
                                            <span className={`text-xs px-2 py-0.5 rounded-full ${isVedic ? 'bg-amber-500/20 text-amber-300' : 'bg-indigo-900 text-indigo-200'}`}>in {transit.currentSign}</span>
                                        </div>
                                        <p className={`text-sm italic ${isVedic ? 'text-slate-300' : 'text-slate-400'}`}>{transit.impact}</p>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {/* Divisional Charts (Vargas) — Vedic */}
            {isVedic && vargas && (
                <VargaCharts vargas={vargas} />
            )}

            {/* General Outlook Section */}
            <div className="pdf-section">
                <h3 className={`text-xl font-semibold ${theme.subHeading} mb-4`}>General Outlook</h3>
                <p className={`${isVedic ? 'text-slate-300' : 'text-slate-300'} leading-relaxed ${theme.analysisBg} p-4 rounded-lg border ${theme.panelBorder} report-text-fix`}>{generalOutlook}</p>
            </div>

            {/* Character Analysis Section */}
            <div className="pdf-section">
                <h3 className={`text-xl font-semibold ${theme.subHeading} mb-4`}>Character Analysis</h3>
                <div className={`space-y-4 ${theme.analysisBg} p-4 rounded-lg border ${theme.panelBorder}`}>
                    <AnalysisSection title="Core Traits" content={characterAnalysis.coreTraits} isVedic={isVedic} />
                    <AnalysisSection title="Strengths" content={characterAnalysis.strengths} isVedic={isVedic} />
                    <AnalysisSection title="Challenges" content={characterAnalysis.challenges} isVedic={isVedic} />
                </div>
            </div>

            {/* Yearly Forecast Section */}
            <div>
                <h3 className={`text-xl font-semibold ${theme.subHeading} mb-4`}>Yearly Forecast</h3>
                <div className="space-y-6">
                    {yearlyForecasts.map((forecast) => (
                        <div key={forecast.year} className={`${theme.analysisBg} p-4 rounded-lg border ${theme.panelBorder} pdf-section`}>
                            <h4 className={`text-lg font-bold ${isVedic ? 'text-amber-200' : 'text-indigo-200'} mb-3`}>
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
            <div className="pdf-section">
                <h3 className={`text-xl font-semibold ${theme.subHeading} mb-4`}>Decade at a Glance: 2025-2035</h3>
                <p className={`${isVedic ? 'text-slate-300' : 'text-slate-300'} leading-relaxed ${theme.analysisBg} p-4 rounded-lg border ${theme.panelBorder} report-text-fix`}>{tenYearOutlook}</p>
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
