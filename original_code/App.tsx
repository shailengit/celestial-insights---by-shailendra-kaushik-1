
import React, { useState, useCallback, useEffect, useRef } from 'react';
import { generateHoroscope, HoroscopeData, LocationInput } from './services/geminiService';
import { HoroscopeDisplay } from './components/HoroscopeDisplay';
import { LoadingSpinner } from './components/LoadingSpinner';
import { AstrologyIcon } from './components/icons/AstrologyIcon';
import { SparklesIcon } from './components/icons/SparklesIcon';
import { DownloadIcon } from './components/icons/DownloadIcon';
import { UploadIcon } from './components/icons/UploadIcon';
import { Chatbot } from './components/Chatbot';
import jsPDF from 'jspdf';


type AstrologySystem = 'Western' | 'Vedic';

interface SavedProfile {
  name: string;
  date: string;
  time: string;
  location: string;
  latitude: string;
  longitude: string;
  inputType: 'location' | 'latlon';
  astrologySystem: AstrologySystem;
}

const App: React.FC = () => {
  const [name, setName] = useState<string>('Jane Doe');
  const [date, setDate] = useState<string>('1963-05-28');
  const [time, setTime] = useState<string>('04:56');
  const [location, setLocation] = useState<string>('Delhi, India');
  const [latitude, setLatitude] = useState<string>('');
  const [longitude, setLongitude] = useState<string>('');
  const [inputType, setInputType] = useState<'location' | 'latlon'>('location');
  const [astrologySystem, setAstrologySystem] = useState<AstrologySystem>('Vedic');
  const [horoscope, setHoroscope] = useState<HoroscopeData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isDownloading, setIsDownloading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [savedProfiles, setSavedProfiles] = useState<SavedProfile[]>([]);
  const reportRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Load saved profiles from localStorage on mount
  useEffect(() => {
    const savedData = localStorage.getItem('celestial_profiles');
    if (savedData) {
      try {
        setSavedProfiles(JSON.parse(savedData));
      } catch (e) {
        console.error("Failed to parse saved profiles", e);
      }
    }
  }, []);

  useEffect(() => {
    if (astrologySystem === 'Vedic') {
      document.body.classList.remove('bg-slate-900');
      document.body.classList.add('bg-[#FFF9E8]');
    } else {
      document.body.classList.remove('bg-[#FFF9E8]');
      document.body.classList.add('bg-slate-900');
    }
  }, [astrologySystem]);

  const applyProfile = (profile: SavedProfile) => {
    setName(profile.name);
    setDate(profile.date);
    setTime(profile.time);
    setLocation(profile.location);
    setLatitude(profile.latitude);
    setLongitude(profile.longitude);
    setInputType(profile.inputType);
    setAstrologySystem(profile.astrologySystem);
    setError(null);
  };

  const handleNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newName = e.target.value;
    setName(newName);

    // Auto-fill logic: Find a case-insensitive match
    const matchedProfile = savedProfiles.find(
      (p) => p.name.trim().toLowerCase() === newName.trim().toLowerCase()
    );

    if (matchedProfile) {
      applyProfile(matchedProfile);
    }
  };

  const saveProfile = () => {
    const newProfile: SavedProfile = {
      name: name.trim(),
      date,
      time,
      location,
      latitude,
      longitude,
      inputType,
      astrologySystem
    };

    // Remove existing profile with same name if exists, then add new one to top (most recent)
    const updatedProfiles = [
      newProfile,
      ...savedProfiles.filter(p => p.name.trim().toLowerCase() !== newProfile.name.toLowerCase())
    ];

    setSavedProfiles(updatedProfiles);
    localStorage.setItem('celestial_profiles', JSON.stringify(updatedProfiles));
  };

  const clearHistory = () => {
    if (window.confirm('Are you sure you want to clear your saved profile history?')) {
      setSavedProfiles([]);
      localStorage.removeItem('celestial_profiles');
    }
  };

  const handleExportProfiles = () => {
    if (savedProfiles.length === 0) {
        alert("No profiles to export.");
        return;
    }
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(savedProfiles, null, 2));
    const downloadAnchorNode = document.createElement('a');
    downloadAnchorNode.setAttribute("href", dataStr);
    downloadAnchorNode.setAttribute("download", "celestial_profiles_backup.json");
    document.body.appendChild(downloadAnchorNode);
    downloadAnchorNode.click();
    downloadAnchorNode.remove();
  };

  const handleImportClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileImport = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const result = e.target?.result;
        if (typeof result === 'string') {
            const importedData = JSON.parse(result);
            
            if (Array.isArray(importedData)) {
                // Simple validation: check if items look like profiles
                const validProfiles = importedData.filter(p => p.name && p.date && p.time);
                
                if (validProfiles.length > 0) {
                    // Merge strategy: Add imported profiles that don't already exist (by name)
                    // We prioritize existing profiles to prevent accidental overwrites, 
                    // or we could prioritize imported. Here we'll merge unique names.
                    
                    const existingNames = new Set(savedProfiles.map(p => p.name.toLowerCase()));
                    const newUniqueProfiles = validProfiles.filter(p => !existingNames.has(p.name.toLowerCase()));
                    
                    const mergedProfiles = [...savedProfiles, ...newUniqueProfiles];
                    
                    setSavedProfiles(mergedProfiles);
                    localStorage.setItem('celestial_profiles', JSON.stringify(mergedProfiles));
                    
                    alert(`Successfully imported ${newUniqueProfiles.length} new profile(s). Total: ${mergedProfiles.length}.`);
                } else {
                    alert("No valid profiles found in the file.");
                }
            } else {
                alert("Invalid file format. Expected a JSON list of profiles.");
            }
        }
      } catch (err) {
        console.error("Import error", err);
        alert("Failed to read the file. Please ensure it is a valid JSON backup.");
      }
      // Reset input so same file can be selected again if needed
      if (fileInputRef.current) fileInputRef.current.value = '';
    };
    reader.readAsText(file);
  };

  const handleSubmit = useCallback(async (event: React.FormEvent) => {
    event.preventDefault();
    
    let locationInputPayload: LocationInput;

    if (inputType === 'location') {
        if (!location.trim()) {
            setError('Please provide a location name.');
            return;
        }
        locationInputPayload = { type: 'name', value: location };
    } else {
        const lat = parseFloat(latitude);
        const lon = parseFloat(longitude);
        if (isNaN(lat) || lat < -90 || lat > 90 || isNaN(lon) || lon < -180 || lon > 180) {
            setError('Please provide valid latitude (-90 to 90) and longitude (-180 to 180).');
            return;
        }
        locationInputPayload = { type: 'coords', lat, lon };
    }

    if (!name.trim() || !date || !time) {
        setError('Please fill in all the fields.');
        return;
    }
    
    // Save profile to local storage upon successful validation
    saveProfile();

    setIsLoading(true);
    setError(null);
    setHoroscope(null);

    try {
      const result = await generateHoroscope(name, date, time, locationInputPayload, astrologySystem);
      setHoroscope(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An unknown error occurred.');
    } finally {
      setIsLoading(false);
    }
  }, [name, date, time, location, latitude, longitude, inputType, astrologySystem, savedProfiles]);

  const handleDownloadPdf = useCallback(async () => {
    if (!reportRef.current || !horoscope) {
      console.error("Cannot download PDF. Report element not found or horoscope data is missing.");
      return;
    }
    
    setIsDownloading(true);
    const reportElement = reportRef.current.firstElementChild as HTMLElement;

    if (!reportElement) {
        console.error("Download failed: No report content found.");
        setIsDownloading(false);
        return;
    }

    // Add special classes for PDF rendering to ensure high contrast
    const themeClass = astrologySystem === 'Vedic' ? 'theme-vedic' : 'theme-western';
    reportElement.classList.add('pdf-export-mode', themeClass);

    try {
        const pdf = new jsPDF({
            orientation: 'p',
            unit: 'pt',
            format: 'a4',
            putOnlyUsedFonts: true,
            floatPrecision: 16
        });
        
        await pdf.html(reportElement, {
            autoPaging: 'text',
            margin: [40, 0, 40, 0],
            width: 595, // A4 width in points
            windowWidth: 1000, // A wider virtual window to help with layout
            html2canvas: {
                useCORS: true,
                scale: 2
            }
        });

        pdf.save(`${horoscope.name.replace(/\s+/g, '_')}-Celestial-Insights.pdf`);

    } catch (err) {
        console.error("Error generating PDF:", err);
        setError("Sorry, there was an issue creating the PDF for download.");
    } finally {
        // IMPORTANT: Clean up the classes to restore original styling
        reportElement.classList.remove('pdf-export-mode', themeClass);
        setIsDownloading(false);
    }
  }, [horoscope, astrologySystem]);
  
  const StarryBackground = () => (
    <div className="absolute top-0 left-0 w-full h-full bg-slate-900 -z-10">
      <div className="absolute top-0 left-0 w-full h-full bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(120,119,198,0.3),rgba(255,255,255,0))]"></div>
    </div>
  );

  const isVedic = astrologySystem === 'Vedic';
  const theme = {
    text: isVedic ? 'text-slate-800' : 'text-slate-200',
    textMuted: isVedic ? 'text-slate-600' : 'text-slate-400',
    headerGradient: isVedic ? 'from-amber-700 to-red-800' : 'from-indigo-400 to-purple-400',
    iconColor: isVedic ? 'text-amber-700' : 'text-indigo-400',
    panelBg: isVedic ? 'bg-amber-50' : 'bg-slate-800/50 backdrop-blur-sm',
    panelBorder: isVedic ? 'border-amber-200' : 'border-slate-700',
    inputBg: isVedic ? 'bg-amber-100' : 'bg-slate-700/50',
    inputBorder: isVedic ? 'border-amber-300' : 'border-slate-600',
    focusRing: isVedic ? 'focus:ring-amber-600 focus:border-amber-600' : 'focus:ring-indigo-500 focus:border-indigo-500',
  };

  return (
    <>
      {!isVedic && <StarryBackground />}
      <div className={`min-h-screen ${theme.text} font-sans flex flex-col items-center justify-center p-4 transition-colors duration-500`}>
        <main className="w-full max-w-4xl mx-auto flex flex-col items-center">
          <header className="text-center mb-8">
            <div className="flex justify-center items-center gap-4 mb-2">
              <AstrologyIcon className={`w-12 h-12 ${theme.iconColor}`} />
              <h1 className={`text-4xl md:text-5xl font-bold text-transparent bg-clip-text bg-gradient-to-r ${theme.headerGradient}`}>
                Celestial Insights
              </h1>
            </div>
            <p className={`${theme.textMuted} text-lg`}>
              Uncover your cosmic blueprint. Choose your system and enter your birth details.
            </p>
          </header>

          <div className={`w-full md:max-w-3xl ${theme.panelBg} ${theme.panelBorder} border rounded-lg shadow-2xl p-6 md:p-8 mb-8`}>
            <div className="flex justify-center mb-6">
              <div className="bg-slate-700/50 border border-slate-600 rounded-lg p-1 flex space-x-1">
                <button
                  onClick={() => setAstrologySystem('Western')}
                  className={`px-4 py-2 text-sm font-semibold rounded-md transition-colors ${
                    astrologySystem === 'Western'
                      ? 'bg-indigo-600 text-white shadow-md'
                      : 'text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  Western
                </button>
                <button
                  onClick={() => setAstrologySystem('Vedic')}
                  className={`px-4 py-2 text-sm font-semibold rounded-md transition-colors ${
                    astrologySystem === 'Vedic'
                      ? 'bg-red-800 text-white shadow-md'
                      : 'text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  Vedic
                </button>
              </div>
            </div>
            
            <form onSubmit={handleSubmit} className="space-y-6 mb-6">
              {/* Saved Profiles Toolbar - Always Visible */}
              <div className={`p-3 rounded-md border flex flex-col sm:flex-row justify-between items-center gap-3 ${
                  isVedic ? 'bg-amber-100/50 border-amber-200' : 'bg-slate-900/40 border-slate-600'
              }`}>
                  <div className="flex items-center gap-3 w-full sm:w-auto">
                    <span className={`text-sm font-medium whitespace-nowrap ${theme.textMuted}`}>
                      📂 History:
                    </span>
                    <select
                      onChange={(e) => {
                          const p = savedProfiles.find(sp => sp.name === e.target.value);
                          if (p) applyProfile(p);
                      }}
                      className={`text-sm rounded-md px-3 py-1.5 border outline-none flex-grow sm:w-48 cursor-pointer ${
                        isVedic 
                          ? 'bg-white border-amber-300 text-slate-800 focus:ring-amber-500' 
                          : 'bg-slate-800 border-slate-500 text-slate-200 focus:ring-indigo-500'
                      }`}
                      defaultValue=""
                    >
                      <option value="" disabled>
                          {savedProfiles.length === 0 ? "No saved profiles yet..." : "Select a profile..."}
                      </option>
                      {savedProfiles.map((p, i) => (
                        <option key={i} value={p.name}>{p.name}</option>
                      ))}
                    </select>
                  </div>
                  
                  <div className="flex items-center gap-2">
                      {/* Hidden Import Input */}
                      <input 
                          type="file" 
                          ref={fileInputRef} 
                          onChange={handleFileImport} 
                          accept=".json" 
                          className="hidden" 
                      />

                      {/* Action Buttons */}
                      <button
                          type="button"
                          onClick={handleImportClick}
                          title="Import Backup"
                          className={`p-1.5 rounded border transition-colors ${
                              isVedic 
                              ? 'border-amber-300 text-amber-800 hover:bg-amber-200' 
                              : 'border-slate-600 text-slate-400 hover:bg-slate-700'
                          }`}
                      >
                          <UploadIcon className="w-4 h-4" />
                      </button>

                      <button
                          type="button"
                          onClick={handleExportProfiles}
                          title="Export Backup"
                          disabled={savedProfiles.length === 0}
                          className={`p-1.5 rounded border transition-colors disabled:opacity-50 ${
                              isVedic 
                              ? 'border-amber-300 text-amber-800 hover:bg-amber-200' 
                              : 'border-slate-600 text-slate-400 hover:bg-slate-700'
                          }`}
                      >
                          <DownloadIcon className="w-4 h-4" />
                      </button>

                      {savedProfiles.length > 0 && (
                        <button
                          type="button"
                          onClick={clearHistory}
                          title="Clear History"
                          className={`text-xs px-3 py-1.5 rounded border transition-colors whitespace-nowrap ${
                            isVedic 
                              ? 'border-amber-300 text-amber-800 hover:bg-amber-200' 
                              : 'border-slate-600 text-slate-400 hover:bg-slate-700'
                          }`}
                        >
                          Clear
                        </button>
                      )}
                  </div>
              </div>

              <div>
                 <div className="flex justify-between items-end mb-2">
                    <label htmlFor="name" className={`block text-sm font-medium ${theme.textMuted}`}>Name</label>
                 </div>
                 <input
                  id="name"
                  type="text"
                  value={name}
                  onChange={handleNameChange}
                  list="saved-names"
                  placeholder="e.g., Jane Doe"
                  autoComplete="off"
                  className={`w-full ${theme.inputBg} ${theme.inputBorder} border rounded-md px-3 py-2 ${theme.text} ${theme.focusRing} transition`}
                  required
                />
                <datalist id="saved-names">
                  {savedProfiles.map((profile, index) => (
                    <option key={index} value={profile.name} />
                  ))}
                </datalist>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div>
                  <label htmlFor="date" className={`block text-sm font-medium ${theme.textMuted} mb-2`}>Date of Birth</label>
                  <input
                    id="date"
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className={`w-full ${theme.inputBg} ${theme.inputBorder} border rounded-md px-3 py-2 ${theme.text} ${theme.focusRing} transition`}
                    required
                  />
                </div>
                <div>
                  <label htmlFor="time" className={`block text-sm font-medium ${theme.textMuted} mb-2`}>Time of Birth</label>
                  <input
                    id="time"
                    type="time"
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                    className={`w-full ${theme.inputBg} ${theme.inputBorder} border rounded-md px-3 py-2 ${theme.text} ${theme.focusRing} transition`}
                    required
                  />
                </div>
                <div className="md:col-span-1">
                    <div className="flex justify-between items-center mb-2">
                        <label htmlFor={inputType === 'location' ? 'location' : 'latitude'} className={`block text-sm font-medium ${theme.textMuted}`}>
                            Birth Place
                        </label>
                        <div className={`flex items-center text-xs rounded-md border ${theme.inputBorder} overflow-hidden`}>
                            <button type="button" onClick={() => setInputType('location')} className={`px-2 py-0.5 transition-colors ${inputType === 'location' ? (isVedic ? 'bg-amber-200 text-amber-900' : 'bg-slate-600 text-white') : (isVedic ? 'bg-amber-100 hover:bg-amber-200/50' : 'bg-slate-700/50 hover:bg-slate-600/50')}`}>
                                Name
                            </button>
                            <button type="button" onClick={() => setInputType('latlon')} className={`px-2 py-0.5 transition-colors ${inputType === 'latlon' ? (isVedic ? 'bg-amber-200 text-amber-900' : 'bg-slate-600 text-white') : (isVedic ? 'bg-amber-100 hover:bg-amber-200/50' : 'bg-slate-700/50 hover:bg-slate-600/50')}`}>
                                Lat/Lon
                            </button>
                        </div>
                    </div>
                    
                    {inputType === 'location' ? (
                        <input
                            id="location"
                            type="text"
                            value={location}
                            onChange={(e) => setLocation(e.target.value)}
                            placeholder="e.g., Delhi, India"
                            className={`w-full ${theme.inputBg} ${theme.inputBorder} border rounded-md px-3 py-2 ${theme.text} ${theme.focusRing} transition`}
                            required={inputType === 'location'}
                        />
                    ) : (
                        <div className="grid grid-cols-2 gap-2">
                            <input
                                id="latitude"
                                type="text"
                                value={latitude}
                                onChange={(e) => setLatitude(e.target.value)}
                                placeholder="Lat (e.g., 28.61)"
                                className={`w-full text-sm ${theme.inputBg} ${theme.inputBorder} border rounded-md px-3 py-2 ${theme.text} ${theme.focusRing} transition`}
                                required={inputType === 'latlon'}
                            />
                            <input
                                id="longitude"
                                type="text"
                                value={longitude}
                                onChange={(e) => setLongitude(e.target.value)}
                                placeholder="Lon (e.g., 77.20)"
                                className={`w-full text-sm ${theme.inputBg} ${theme.inputBorder} border rounded-md px-3 py-2 ${theme.text} ${theme.focusRing} transition`}
                                required={inputType === 'latlon'}
                            />
                        </div>
                    )}
                </div>
              </div>
            </form>
            <button
              type="submit"
              onClick={handleSubmit}
              disabled={isLoading}
              className={`w-full flex items-center justify-center gap-2 font-semibold py-3 px-6 rounded-md transition-transform transform active:scale-95 shadow-lg disabled:cursor-not-allowed ${
                astrologySystem === 'Western' 
                ? 'bg-indigo-600 hover:bg-indigo-500 disabled:bg-indigo-800 text-white'
                : 'bg-red-800 hover:bg-red-700 disabled:bg-red-900 text-white'
              }`}
            >
              {isLoading ? 'Calculating the Cosmos...' : 'Generate Chart'}
              {!isLoading && <SparklesIcon className="w-5 h-5" />}
            </button>
          </div>

          <div className="w-full md:max-w-3xl">
            {isLoading && <LoadingSpinner />}
            {error && <div className="text-center text-red-400 bg-red-900/50 border border-red-700 p-4 rounded-lg">{error}</div>}
            
            <div ref={reportRef}>
              {horoscope && <HoroscopeDisplay horoscopeData={horoscope} />}
            </div>

            {horoscope && !isLoading && (
              <div className="mt-8 text-center">
                 <button
                  onClick={handleDownloadPdf}
                  disabled={isDownloading}
                  className={`inline-flex items-center justify-center gap-2 font-semibold py-2 px-5 rounded-md transition-transform transform active:scale-95 shadow-lg disabled:cursor-not-allowed ${
                    isVedic
                    ? 'bg-amber-600 hover:bg-amber-500 disabled:bg-amber-800 text-white'
                    : 'bg-slate-600 hover:bg-slate-500 disabled:bg-slate-700 text-white'
                  }`}
                >
                  <DownloadIcon className="w-5 h-5" />
                  {isDownloading ? 'Generating PDF...' : 'Download as PDF'}
                </button>
              </div>
            )}

            {horoscope && !isLoading && (
              <div className="mt-8 w-full">
                <Chatbot horoscopeData={horoscope} isVedic={isVedic} />
              </div>
            )}
          </div>
        </main>
      </div>
    </>
  );
};

export default App;
