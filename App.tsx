import React, { useState, useEffect, useRef } from 'react';
import { generateHoroscope, HoroscopeData, LocationInput, generateCompatibility, CompatibilityData } from '@/services/geminiService';
import { HoroscopeDisplay } from '@/components/HoroscopeDisplay';
import { CompatibilityDisplay } from '@/components/CompatibilityDisplay';
import { Chatbot } from '@/components/Chatbot';
import { AdminDashboard } from '@/components/AdminDashboard';
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';

// Import Icons
import { AstrologyIcon } from '@/components/icons/AstrologyIcon';
import { SparklesIcon } from '@/components/icons/SparklesIcon';
import { Moon, Sun, Info, Download as DownloadIcon, Upload as UploadIcon, Trash2, Settings, X, RefreshCcw } from 'lucide-react';
import { LoadingSpinner } from '@/components/LoadingSpinner';

// Import Types
import { SavedProfile, AstrologySystem } from '@/types';

// Import Firebase Services
import { ensureUser, getUserProfiles, saveUserProfile, clearUserProfiles } from '@/services/firebaseService';

const App: React.FC = () => {
  const [name, setName] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [location, setLocation] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [inputType, setInputType] = useState<'location' | 'latlon'>('location');
  const [astrologySystem, setAstrologySystem] = useState<AstrologySystem>('Western');
  const [horoscope, setHoroscope] = useState<HoroscopeData | null>(null);
  const [compatibilityResult, setCompatibilityResult] = useState<CompatibilityData | null>(null);
  const [mode, setMode] = useState<'single' | 'compatibility'>('single');
  const [relationshipType, setRelationshipType] = useState<string>('Romantic');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const reportRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Person 2 State (for compatibility)
  const [name2, setName2] = useState('');
  const [date2, setDate2] = useState('');
  const [time2, setTime2] = useState('');
  const [location2, setLocation2] = useState('');
  const [latitude2, setLatitude2] = useState('');
  const [longitude2, setLongitude2] = useState('');
  const [inputType2, setInputType2] = useState<'location' | 'latlon'>('location');
  const [matchedProfile2, setMatchedProfile2] = useState<SavedProfile | null>(null);

  // Persistence State
  const [savedProfiles, setSavedProfiles] = useState<SavedProfile[]>([]);
  const [currentUser, setCurrentUser] = useState<any>(null); // Firebase User
  const [profileLoading, setProfileLoading] = useState(true);
  const [isAuthLoading, setIsAuthLoading] = useState(true);

  // UI State for Matched Profile
  const [matchedProfile, setMatchedProfile] = useState<SavedProfile | null>(null);

  // Admin State
  const [showAdmin, setShowAdmin] = useState(false);

  // Initialize Firebase Auth on Mount
  useEffect(() => {
    const initAuth = async () => {
      try {
        setIsAuthLoading(true);
        const user = await ensureUser();
        setCurrentUser(user);
        console.log("Authenticated as:", user.uid);
        // Load profiles once authenticated
        await loadProfiles(user.uid);
      } catch (err: any) {
        console.error("Auth Error:", err);
        // Fallback to local storage or show error?
        // For now, show error if it's a critical config issue
        if (err.message && err.message.includes("api-key")) {
          setError("Firebase Configuration Missing: " + err.message);
        } else if (err.code === 'auth/configuration-not-found') {
          setError("Firebase Authentication not enabled in console.");
        }
      } finally {
        setIsAuthLoading(false);
      }
    };
    initAuth();
  }, []);

  const loadProfiles = async (uid: string) => {
    try {
      setProfileLoading(true);
      console.log("Fetching profiles from Firebase for UID:", uid);

      const profiles = await getUserProfiles(uid);
      console.log(`Firebase returned ${profiles.length} profiles:`, profiles);

      setSavedProfiles(profiles);

    } catch (err: any) {
      console.error("Firebase Load Error:", err);
      if (err.code === 'permission-denied') {
        setError("Database permission denied. Creating your own database might fix this.");
      }
    } finally {
      setProfileLoading(false);
    }
  };

  // Re-evaluate matchedProfile when system, name, or saved profiles change
  useEffect(() => {
    if (!name) {
      setMatchedProfile(null);
      return;
    }

    // Find profile matching name + currently selected system
    const systemMatch = savedProfiles.find(p =>
      p.name.toLowerCase() === name.toLowerCase() &&
      p.data?.astrologySystem === astrologySystem
    );

    console.log("useEffect: Re-evaluating match for", name, astrologySystem, "found:", systemMatch?.name, systemMatch?.data?.astrologySystem);
    setMatchedProfile(systemMatch || null);
  }, [astrologySystem, name, savedProfiles]);

  const loadProfileInputs = (profile: SavedProfile, target: 'p1' | 'p2') => {
    console.log(`Auto-filling ${target} from profile:`, profile);

    // Target state setters
    const setD = target === 'p1' ? setDate : setDate2;
    const setT = target === 'p1' ? setTime : setTime2;
    const setL = target === 'p1' ? setLocation : setLocation2;
    const setLat = target === 'p1' ? setLatitude : setLatitude2;
    const setLon = target === 'p1' ? setLongitude : setLongitude2;
    const setIT = target === 'p1' ? setInputType : setInputType2;

    // Robust Date Parsing
    let rawDate = profile.dob || (profile as any).date || '';
    let cleanDate = rawDate;
    if (cleanDate && cleanDate.includes('T')) {
      cleanDate = cleanDate.split('T')[0];
    }
    if (cleanDate && cleanDate.match(/^\d{4}-\d{2}-\d{2}$/)) {
      setD(cleanDate);
    } else {
      setD('');
    }

    setT(profile.time || '');

    // Always prefer Lat/Lon when loading profiles
    const matchedAny = profile as any;
    const lat = profile.lat?.toString() || matchedAny.latitude?.toString() || profile.data?.latitude?.toString() || '';
    const lon = profile.lon?.toString() || matchedAny.longitude?.toString() || profile.data?.longitude?.toString() || '';

    if (lat && lon) {
      setIT('latlon');
      setLat(lat);
      setLon(lon);
    } else {
      setIT('location');
      setL(profile.location || profile.data?.location || '');
    }
  };

  const handleNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newName = e.target.value;
    setName(newName);

    // 1. Exact Match (Highest Priority)
    const exactMatch = savedProfiles.find(
      (p) => p.name.trim().toLowerCase() === newName.trim().toLowerCase()
    );

    if (exactMatch) {
      loadProfileInputs(exactMatch, 'p1');
      return; // Exact match found, stop here.
    }

    // 2. Aggressive Partial Match
    // If user types 3+ chars, load the FIRST profile that starts with this input.
    // This allows "John" to load "John Doe's" details instantly while typing.
    if (newName.trim().length >= 3) {
      const bestMatch = savedProfiles.find(p =>
        p.name.toLowerCase().startsWith(newName.toLowerCase().trim())
      );

      if (bestMatch) {
        loadProfileInputs(bestMatch, 'p1');
      }
    }
  };

  const handleNameChange2 = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newName = e.target.value;
    setName2(newName);

    // 1. Exact Match
    const exactMatch = savedProfiles.find(
      (p) => p.name.trim().toLowerCase() === newName.trim().toLowerCase()
    );

    if (exactMatch) {
      loadProfileInputs(exactMatch, 'p2');
      return;
    }

    // 2. Aggressive Partial Match
    if (newName.trim().length >= 3) {
      const bestMatch = savedProfiles.find(p =>
        p.name.toLowerCase().startsWith(newName.toLowerCase().trim())
      );

      if (bestMatch) {
        loadProfileInputs(bestMatch, 'p2');
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);
    setHoroscope(null);
    setCompatibilityResult(null);

    try {
      const getLocInput = (type: 'location' | 'latlon', loc: string, lat: string, lon: string): LocationInput => {
        if (type === 'location') {
          if (!loc) throw new Error("Please enter a location.");
          return { type: 'name', value: loc };
        } else {
          if (!lat || !lon) throw new Error("Please enter coordinates.");
          return { type: 'coords', lat: parseFloat(lat), lon: parseFloat(lon) };
        }
      };

      const loc1 = getLocInput(inputType, location, latitude, longitude);

      if (mode === 'single') {
        const data = await generateHoroscope(name, date, time, loc1, astrologySystem);
        setHoroscope(data);
        if (currentUser) await saveProfile(data);
      } else {
        const loc2 = getLocInput(inputType2, location2, latitude2, longitude2);
        const data = await generateCompatibility(
          { name, date, time, location: loc1 },
          { name: name2, date: date2, time: time2, location: loc2 },
          astrologySystem,
          relationshipType
        );
        setCompatibilityResult(data);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
    } finally {
      setIsLoading(false);
    }
  };

  const saveProfile = async (data: HoroscopeData) => {
    if (!currentUser) return;
    try {
      const profile: SavedProfile = {
        name: data.name,
        date: new Date().toISOString(), // creation date
        data: data,
        // Save Inputs
        dob: date, // Using state variable 'date' which holds DOB
        time: time,
        location: inputType === 'location' ? location : `${latitude}, ${longitude}`,
        // Fix: Use geocoded coords from response if we used name input
        lat: inputType === 'latlon' ? parseFloat(latitude) : data.latitude,
        lon: inputType === 'latlon' ? parseFloat(longitude) : data.longitude,
        locationType: inputType
      };

      await saveUserProfile(currentUser.uid, profile);

      // Refresh list
      await loadProfiles(currentUser.uid);

    } catch (err: any) {
      console.error("Save Error:", err);
      if (err.message && err.message.includes("timed out")) {
        alert("Save warning: Firestore write timed out. Check if your database exists in Firebase Console.");
      } else if (err.code === 'permission-denied') {
        alert("Error: Database permission denied. Check Firestore Rules.");
      }
    }
  };

  const handleLoadInputs = (profile: SavedProfile) => {
    if (!profile) return; // Basic safety

    // Safety check for data structure
    const safeData = profile.data || {} as HoroscopeData;

    console.log("Loading Inputs for:", profile.name, profile);

    setName(profile.name || safeData.name || '');

    // Robust Date Parsing: Ensure YYYY-MM-DD format
    let cleanDate = profile.dob || '';
    if (cleanDate && cleanDate.includes('T')) {
      cleanDate = cleanDate.split('T')[0];
    }
    console.log("Setting DOB to:", cleanDate);
    setDate(cleanDate);

    setTime(profile.time || '');
    setInputType(profile.locationType || 'location');

    if (profile.locationType === 'latlon') {
      setLatitude(profile.lat?.toString() || '');
      setLongitude(profile.lon?.toString() || '');
    } else {
      setLocation(profile.location || '');
    }

    // DO NOT change astrologySystem - user should stay on their selected system
    setShowAdmin(false);
    // DO NOT set horoscope data, just fill form
  };

  const applyProfile = (profile: SavedProfile) => {
    setHoroscope(profile.data);
    // Also fill form using handleLoadInputs logic so user sees what generated this
    handleLoadInputs(profile);
    setShowAdmin(false);
  };

  const clearHistory = async () => {
    if (!currentUser) return;
    if (confirm("Are you sure you want to delete all saved charts?")) {
      try {
        await clearUserProfiles(currentUser.uid);
        await loadProfiles(currentUser.uid);
        setHoroscope(null);
        setMatchedProfile(null);
        setName('');
      } catch (err) {
        console.error("Clear Error:", err);
      }
    }
  };

  const handleDownloadPdf = async () => {
    if (!reportRef.current || (!horoscope && !compatibilityResult)) return;
    setIsDownloading(true);

    try {
      const element = reportRef.current;
      const isVedicCurrent = astrologySystem === 'Vedic';

      // Temporarily modify styles for PDF generation
      element.classList.add('pdf-export-mode');
      if (isVedicCurrent) {
        element.classList.add('theme-vedic');
      } else {
        element.classList.add('theme-western');
      }

      const canvas = await html2canvas(element, {
        scale: 1.5,
        useCORS: true,
        backgroundColor: isVedicCurrent ? '#ffffff' : '#0f172a',
        logging: false,
      });

      // Cleanup styles
      element.classList.remove('pdf-export-mode', 'theme-vedic', 'theme-western');

      const imgData = canvas.toDataURL('image/jpeg', 0.8);
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = pdf.internal.pageSize.getHeight();

      const imgWidth = canvas.width;
      const imgHeight = canvas.height;
      const ratio = pdfWidth / imgWidth;
      const imgHeightScaled = imgHeight * ratio;

      let heightLeft = imgHeightScaled;
      let position = 0;
      let pageHeight = pdfHeight;

      pdf.addImage(imgData, 'JPEG', 0, position, pdfWidth, imgHeightScaled);
      heightLeft -= pageHeight;

      while (heightLeft >= 0) {
        position = heightLeft - imgHeightScaled;
        pdf.addPage();
        pdf.addImage(imgData, 'JPEG', 0, position, pdfWidth, imgHeightScaled);
        heightLeft -= pageHeight;
      }

      const fileName = mode === 'single' && horoscope
        ? `${horoscope.name}_chart.pdf`
        : `compatibility_${name}_${name2}_match.pdf`;

      pdf.save(fileName);

    } catch (error) {
      console.error('PDF Generation Error:', error);
      alert('Failed to generate PDF. Please try again.');
    } finally {
      setIsDownloading(false);
    }
  };

  // Handlers for Import/Export (JSON) - Keeping previous functionality
  const handleExportProfiles = () => {
    const dataStr = JSON.stringify(savedProfiles, null, 2);
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `celestial_insights_backup_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleRecoverData = async () => {
    if (!currentUser) return;
    const oldUid = 'j9zLLhrFSJdRRGvmCT66jfhAwxM2'; // User's previous ID
    if (confirm(`Attempt to recover data from previous session (${oldUid})?`)) {
      try {
        setIsLoading(true);
        const oldProfiles = await getUserProfiles(oldUid);
        console.log(`Found ${oldProfiles.length} profiles from old session.`);

        if (oldProfiles.length === 0) {
          alert("No data found in the previous session.");
          return;
        }

        let count = 0;
        const recoveredNames: string[] = [];
        for (const p of oldProfiles) {
          // Check if we already have this profile to avoid duplicates
          const exists = savedProfiles.find(existing => existing.name === p.name && existing.data?.astrologySystem === p.data?.astrologySystem);
          if (!exists) {
            await saveUserProfile(currentUser.uid, p);
            recoveredNames.push(p.name);
            count++;
          }
        }

        await loadProfiles(currentUser.uid);
        if (count > 0) {
          alert(`Successfully recovered ${count} profiles from your previous session!\n\nRecovered:\n- ${recoveredNames.join('\n- ')}`);
        } else {
          alert("No new profiles to recover. All profiles from the old session already exist in your current list.");
        }
      } catch (e: any) {
        console.error("Recovery failed:", e);
        alert("Recovery failed: " + e.message);
      } finally {
        setIsLoading(false);
      }
    }
  };

  const handleImportClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileImport = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const text = e.target?.result as string;
        const importedProfiles: SavedProfile[] = JSON.parse(text);
        if (Array.isArray(importedProfiles) && currentUser) {
          // Merge import? Or overwrite? Let's just add them.
          for (const p of importedProfiles) {
            await saveUserProfile(currentUser.uid, p);
          }
          await loadProfiles(currentUser.uid);
          alert(`Imported ${importedProfiles.length} profiles successfully!`);
        } else {
          alert("Invalid backup file format.");
        }
      } catch (err) {
        console.error("Import Error:", err);
        alert("Failed to parse backup file.");
      }
    };
    reader.readAsText(file);
    event.target.value = ''; // Reset
  };


  const isVedic = astrologySystem === 'Vedic';

  // Theme Config
  const theme = {
    bg: isVedic ? 'bg-[#fffbeb]' : 'bg-slate-900', // amber-50ish vs slate-900
    text: isVedic ? 'text-slate-900' : 'text-slate-100',
    textMuted: isVedic ? 'text-slate-600' : 'text-slate-400',
    panelBg: isVedic ? 'bg-white/80 backdrop-blur-md' : 'bg-slate-800/50 backdrop-blur-md',
    panelBorder: isVedic ? 'border-amber-200' : 'border-slate-700',
    inputBg: isVedic ? 'bg-white' : 'bg-slate-700/50',
    inputBorder: isVedic ? 'border-amber-300' : 'border-slate-600',
    focusRing: isVedic ? 'focus:ring-amber-500' : 'focus:ring-indigo-500',
    headerGradient: isVedic ? 'from-amber-700 via-orange-600 to-red-800' : 'from-indigo-300 via-purple-300 to-pink-300',
    iconColor: isVedic ? 'text-amber-700' : 'text-indigo-400',
  };

  // Starry Background Component (Internal)
  const StarryBackground = () => (
    <div className="fixed inset-0 z-[-1] overflow-hidden pointer-events-none">
      {/* Simple CSS stars or similar */}
      <div className="absolute w-1 h-1 bg-white rounded-full top-10 left-10 animate-pulse"></div>
      <div className="absolute w-1 h-1 bg-white rounded-full top-1/4 left-1/3 animate-pulse delay-75"></div>
      <div className="absolute w-1.5 h-1.5 bg-blue-200 rounded-full top-1/2 left-2/3 animate-pulse delay-150"></div>
      <div className="absolute w-1 h-1 bg-white rounded-full top-3/4 left-1/4 animate-pulse delay-300"></div>
      <div className="absolute w-1 h-1 bg-purple-200 rounded-full top-1/3 right-10 animate-pulse delay-100"></div>
      {/* More star elements could be added here or via CSS pattern */}
      <div style={{ background: 'radial-gradient(circle at center, transparent 0%, #020617 100%)' }} className="absolute inset-0"></div>
    </div>
  );

  return (
    <>
      {!isVedic && <StarryBackground />}
      <div className={`min-h-screen ${theme.text} font-sans flex flex-col items-center justify-center p-4 transition-colors duration-500 ${theme.bg}`}>
        <main className="w-full max-w-4xl mx-auto flex flex-col items-center">
          <header className="text-center mb-8 relative w-full">
            <div className="flex justify-center items-center gap-4 mb-2">
              <AstrologyIcon className={`w-12 h-12 ${theme.iconColor}`} />
              <h1 className={`text-4xl md:text-5xl font-bold text-transparent bg-clip-text bg-gradient-to-r ${theme.headerGradient}`}>
                Celestial Insights
              </h1>
            </div>
            <p className={`${theme.textMuted} text-lg`}>
              Uncover your cosmic blueprint. Choose your system and enter your birth details.
            </p>

            {/* Mode Switcher */}
            <div className="flex justify-center mt-6">
              <div className={`flex p-1 rounded-xl ${isVedic ? 'bg-amber-100/50' : 'bg-slate-800/50'} border ${theme.panelBorder}`}>
                <button
                  onClick={() => { setMode('single'); setCompatibilityResult(null); setHoroscope(null); }}
                  className={`px-6 py-2 rounded-lg text-sm font-bold transition-all ${mode === 'single'
                    ? (isVedic ? 'bg-amber-700 text-white shadow-lg' : 'bg-indigo-600 text-white shadow-lg')
                    : `${theme.textMuted} hover:opacity-80`
                    }`}
                >
                  Single Analysis
                </button>
                <button
                  onClick={() => { setMode('compatibility'); setCompatibilityResult(null); setHoroscope(null); }}
                  className={`px-6 py-2 rounded-lg text-sm font-bold transition-all ${mode === 'compatibility'
                    ? (isVedic ? 'bg-red-700 text-white shadow-lg' : 'bg-pink-600 text-white shadow-lg')
                    : `${theme.textMuted} hover:opacity-80`
                    }`}
                >
                  Compatibility Match
                </button>
              </div>
            </div>
            {/* Header Actions: Admin, Import, Export */}
            <div className="absolute top-0 right-0 flex gap-2">
              <button
                onClick={handleImportClick}
                title="Import Backup"
                className={`p-1 rounded-md transition-colors shadow-sm ${isVedic
                  ? 'text-amber-900 bg-amber-200/50 hover:bg-amber-200 border border-amber-300'
                  : 'text-slate-300 bg-slate-800 hover:bg-slate-700 border border-slate-600'
                  }`}
              >
                <UploadIcon className="w-4 h-4" />
              </button>
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileImport}
                accept=".json"
                className="hidden"
              />
              <button
                onClick={handleRecoverData}
                title="Recover Lost Session"
                className={`p-1 rounded-md transition-colors shadow-sm ${isVedic
                  ? 'text-amber-900 bg-amber-200/50 hover:bg-amber-200 border border-amber-300'
                  : 'text-slate-300 bg-slate-800 hover:bg-slate-700 border border-slate-600'
                  }`}
              >
                <RefreshCcw className="w-4 h-4" />
              </button>
              <button
                onClick={handleExportProfiles}
                title="Export Backup"
                disabled={savedProfiles.length === 0}
                className={`p-1 rounded-md transition-colors shadow-sm disabled:opacity-50 ${isVedic
                  ? 'text-amber-900 bg-amber-200/50 hover:bg-amber-200 border border-amber-300'
                  : 'text-slate-300 bg-slate-800 hover:bg-slate-700 border border-slate-600'
                  }`}
              >
                <DownloadIcon className="w-4 h-4" />
              </button>
              {savedProfiles.length > 0 && (
                <button
                  onClick={clearHistory}
                  title="Clear All History"
                  className={`p-1 rounded-md transition-colors shadow-sm ${isVedic
                    ? 'text-red-900 bg-red-200/50 hover:bg-red-200 border border-red-300'
                    : 'text-red-400 bg-slate-800 hover:bg-slate-700 border border-slate-600'
                    }`}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-4 h-4">
                    <path strokeLinecap="round" strokeLinejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
                  </svg>
                </button>
              )}
              <button
                onClick={() => setShowAdmin(!showAdmin)}
                className={`text-xs px-3 py-1 rounded-md transition-colors shadow-sm ${isVedic
                  ? 'text-amber-900 bg-amber-200/50 hover:bg-amber-200 border border-amber-300'
                  : 'text-slate-300 bg-slate-800 hover:bg-slate-700 border border-slate-600'
                  } uppercase tracking-widest font-bold ml-2`}
              >
                {showAdmin ? 'Close Admin' : 'Admin'}
              </button>
            </div>
          </header>

          {/* Conditional Rendering for AdminDashboard */}
          {showAdmin ? (
            <AdminDashboard />
          ) : (
            <>
              <div className={`w-full md:max-w-3xl ${theme.panelBg} ${theme.panelBorder} border rounded-lg shadow-2xl p-6 md:p-8 mb-8 backdrop-blur-xl`}>
                <div className="flex justify-center mb-6">
                  <div className={`p-1 rounded-lg flex space-x-1 ${isVedic ? 'bg-amber-100 border border-amber-200' : 'bg-slate-800 border border-slate-700'}`}>
                    <button
                      onClick={() => setAstrologySystem('Western')}
                      className={`px-4 py-2 text-sm font-semibold rounded-md transition-all duration-300 ${astrologySystem === 'Western'
                        ? 'bg-indigo-600 text-white shadow-md'
                        : `${theme.textMuted} hover:bg-black/5`
                        }`}
                    >
                      Western
                    </button>
                    <button
                      onClick={() => setAstrologySystem('Vedic')}
                      className={`px-4 py-2 text-sm font-semibold rounded-md transition-all duration-300 ${astrologySystem === 'Vedic'
                        ? 'bg-red-700 text-white shadow-md'
                        : `${theme.textMuted} hover:bg-black/5`
                        }`}
                    >
                      Vedic
                    </button>
                  </div>
                </div>

                <form onSubmit={handleSubmit} className="space-y-6 mb-6">
                  {/* Name Input with Smart Logic */}
                  <div>
                    <div className="flex justify-between items-end mb-2">
                      <label htmlFor="name" className={`block text-sm font-medium ${theme.textMuted}`}>Name</label>
                      {/* Optional Load Analysis Button */}
                      {matchedProfile && (
                        <button
                          type="button"
                          onClick={() => applyProfile(matchedProfile)}
                          className={`text-xs px-3 py-0.5 rounded-full border transition-colors flex items-center gap-1 ${isVedic
                            ? 'bg-amber-200 text-amber-900 border-amber-300 hover:bg-amber-300'
                            : 'bg-indigo-900 text-indigo-300 border-indigo-700 hover:bg-indigo-800'
                            }`}
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-3 h-3">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178Z" />
                            <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                          </svg>
                          Load Analysis
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        id="name"
                        type="text"
                        value={name}
                        onChange={handleNameChange}
                        list="saved-names"
                        placeholder="Type name to auto-load saved details..."
                        autoComplete="off"
                        className={`w-full ${theme.inputBg} ${theme.inputBorder} border rounded-md px-3 py-2 ${theme.text} ${theme.focusRing} transition`}
                        required
                      />
                      {matchedProfile && (
                        <div className="absolute right-2 top-2.5">
                          <span className="flex h-3 w-3">
                            <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${isVedic ? 'bg-amber-500' : 'bg-green-400'}`}></span>
                            <span className={`relative inline-flex rounded-full h-3 w-3 ${isVedic ? 'bg-amber-600' : 'bg-green-500'}`}></span>
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Datalist for autocomplete - deduplicated names */}
                    <datalist id="saved-names">
                      {[...new Set(savedProfiles.map(p => p.name))].map((uniqueName, index) => (
                        <option key={index} value={uniqueName} />
                      ))}
                    </datalist>
                    {matchedProfile && (
                      <p className={`text-xs mt-1 italic ${theme.textMuted}`}>
                        Found profile! Details for <strong>{matchedProfile.name}</strong> loaded.
                      </p>
                    )}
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
                            placeholder="Lat"
                            className={`w-full text-sm ${theme.inputBg} ${theme.inputBorder} border rounded-md px-3 py-2 ${theme.text} ${theme.focusRing} transition`}
                            required={inputType === 'latlon'}
                          />
                          <input
                            id="longitude"
                            type="text"
                            value={longitude}
                            onChange={(e) => setLongitude(e.target.value)}
                            placeholder="Lon"
                            className={`w-full text-sm ${theme.inputBg} ${theme.inputBorder} border rounded-md px-3 py-2 ${theme.text} ${theme.focusRing} transition`}
                            required={inputType === 'latlon'}
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Person 2 Fields for Compatibility Mode */}
                  {mode === 'compatibility' && (
                    <div className={`mt-10 pt-10 border-t ${theme.panelBorder} space-y-6 animate-fade-in`}>
                      <div className="flex items-center gap-3 mb-4">
                        <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold ${isVedic ? 'bg-red-100 text-red-800' : 'bg-pink-100 text-pink-800'}`}>2</div>
                        <h3 className="text-xl font-bold">Partner Details</h3>
                      </div>

                      <div>
                        <label htmlFor="name2" className={`block text-sm font-medium ${theme.textMuted} mb-2`}>Partner Name</label>
                        <input
                          id="name2"
                          type="text"
                          value={name2}
                          onChange={handleNameChange2}
                          list="saved-names"
                          placeholder="Partner's name..."
                          autoComplete="off"
                          className={`w-full ${theme.inputBg} ${theme.inputBorder} border rounded-md px-3 py-2 ${theme.text} ${theme.focusRing} transition`}
                          required={mode === 'compatibility'}
                        />
                      </div>

                      <div>
                        <label htmlFor="relationshipType" className={`block text-sm font-medium ${theme.textMuted} mb-2`}>Relationship Type</label>
                        <select
                          id="relationshipType"
                          value={relationshipType}
                          onChange={(e) => setRelationshipType(e.target.value)}
                          className={`w-full ${theme.inputBg} ${theme.inputBorder} border rounded-md px-3 py-2 ${theme.text} ${theme.focusRing} transition`}
                        >
                          <option value="Romantic">Romantic Partner</option>
                          <option value="Business">Business Partner</option>
                          <option value="Friend">Friendship</option>
                          <option value="Family">Family Member</option>
                          <option value="Parent/Child">Parent/Child</option>
                          <option value="Mentor/Student">Mentor/Student</option>
                        </select>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                        <div>
                          <label htmlFor="date2" className={`block text-sm font-medium ${theme.textMuted} mb-2`}>Date of Birth</label>
                          <input
                            id="date2"
                            type="date"
                            value={date2}
                            onChange={(e) => setDate2(e.target.value)}
                            className={`w-full ${theme.inputBg} ${theme.inputBorder} border rounded-md px-3 py-2 ${theme.text} ${theme.focusRing} transition`}
                            required={mode === 'compatibility'}
                          />
                        </div>
                        <div>
                          <label htmlFor="time2" className={`block text-sm font-medium ${theme.textMuted} mb-2`}>Time of Birth</label>
                          <input
                            id="time2"
                            type="time"
                            value={time2}
                            onChange={(e) => setTime2(e.target.value)}
                            className={`w-full ${theme.inputBg} ${theme.inputBorder} border rounded-md px-3 py-2 ${theme.text} ${theme.focusRing} transition`}
                            required={mode === 'compatibility'}
                          />
                        </div>
                        <div>
                          <div className="flex justify-between items-center mb-2">
                            <label className={`block text-sm font-medium ${theme.textMuted}`}>Birth Place</label>
                            <div className={`flex items-center text-xs rounded-md border ${theme.inputBorder} overflow-hidden`}>
                              <button type="button" onClick={() => setInputType2('location')} className={`px-2 py-0.5 transition-colors ${inputType2 === 'location' ? (isVedic ? 'bg-amber-200 text-amber-900' : 'bg-slate-600 text-white') : (isVedic ? 'bg-amber-100 hover:bg-amber-200/50' : 'bg-slate-700/50 hover:bg-slate-600/50')}`}>Name</button>
                              <button type="button" onClick={() => setInputType2('latlon')} className={`px-2 py-0.5 transition-colors ${inputType2 === 'latlon' ? (isVedic ? 'bg-amber-200 text-amber-900' : 'bg-slate-600 text-white') : (isVedic ? 'bg-amber-100 hover:bg-amber-200/50' : 'bg-slate-700/50 hover:bg-slate-600/50')}`}>Lat/Lon</button>
                            </div>
                          </div>
                          {inputType2 === 'location' ? (
                            <input
                              type="text"
                              value={location2}
                              onChange={(e) => setLocation2(e.target.value)}
                              placeholder="e.g., London, UK"
                              className={`w-full ${theme.inputBg} ${theme.inputBorder} border rounded-md px-3 py-2 ${theme.text} ${theme.focusRing} transition`}
                              required={mode === 'compatibility' && inputType2 === 'location'}
                            />
                          ) : (
                            <div className="grid grid-cols-2 gap-2">
                              <input type="text" value={latitude2} onChange={(e) => setLatitude2(e.target.value)} placeholder="Lat" className={`w-full text-sm ${theme.inputBg} ${theme.inputBorder} border rounded-md px-3 py-2 ${theme.text} ${theme.focusRing} transition`} required={mode === 'compatibility' && inputType2 === 'latlon'} />
                              <input type="text" value={longitude2} onChange={(e) => setLongitude2(e.target.value)} placeholder="Lon" className={`w-full text-sm ${theme.inputBg} ${theme.inputBorder} border rounded-md px-3 py-2 ${theme.text} ${theme.focusRing} transition`} required={mode === 'compatibility' && inputType2 === 'latlon'} />
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </form>
                <button
                  type="submit"
                  onClick={handleSubmit}
                  disabled={isLoading}
                  className={`w-full flex items-center justify-center gap-2 font-semibold py-3 px-6 rounded-md transition-transform transform active:scale-95 shadow-lg disabled:cursor-not-allowed ${mode === 'compatibility'
                    ? (isVedic ? 'bg-red-800 hover:bg-red-700' : 'bg-pink-600 hover:bg-pink-500')
                    : (astrologySystem === 'Western' ? 'bg-indigo-600 hover:bg-indigo-500' : 'bg-red-800 hover:bg-red-700')
                    }`}
                >
                  {isLoading ? 'Consulting the Stars...' : (mode === 'single' ? 'Generate Chart' : 'Check Compatibility')}
                  {!isLoading && <SparklesIcon className="w-5 h-5" />}
                </button>
              </div>

              <div className="w-full md:max-w-3xl">
                {isLoading && <LoadingSpinner />}
                {error && <div className="text-center text-red-400 bg-red-900/50 border border-red-700 p-4 rounded-lg">{error}</div>}

                <div ref={reportRef}>
                  {horoscope && <HoroscopeDisplay horoscopeData={horoscope} />}
                  {compatibilityResult && <CompatibilityDisplay data={compatibilityResult} isVedic={isVedic} />}
                </div>

                {horoscope && !isLoading && (
                  <div className="mt-8 text-center">
                    <button
                      onClick={handleDownloadPdf}
                      disabled={isDownloading}
                      className={`inline-flex items-center justify-center gap-2 font-semibold py-2 px-5 rounded-md transition-transform transform active:scale-95 shadow-lg disabled:cursor-not-allowed ${isVedic
                        ? 'bg-amber-600 hover:bg-amber-500 disabled:bg-amber-800 text-white'
                        : 'bg-slate-600 hover:bg-slate-500 disabled:bg-slate-700 text-white'
                        }`}
                    >
                      <DownloadIcon className="w-5 h-5" />
                      {isDownloading ? 'Generating PDF...' : 'Download as PDF'}
                    </button>
                  </div>
                )}

                {(horoscope || compatibilityResult) && !isLoading && (
                  <div className="mt-8 w-full">
                    <Chatbot context={horoscope || compatibilityResult!} isVedic={isVedic} />
                  </div>
                )}
              </div>
            </>
          )}
        </main>
      </div>
    </>
  );
};

export default App;
