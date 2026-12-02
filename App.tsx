import React, { useState, useEffect, useRef, useMemo } from 'react';
import { generateHoroscope, generateCompatibility, generateSystemComparison } from '@/services/ollamaService';
import { generateCombinedReading, CombinedStage } from '@/services/combinedReading';
import { HoroscopeData, CompatibilityData, LocationInput } from '@/types';
import { HoroscopeDisplay } from '@/components/HoroscopeDisplay';
import { CompatibilityDisplay } from '@/components/CompatibilityDisplay';
import { SystemComparisonDisplay } from '@/components/SystemComparisonDisplay';
import { Chatbot } from '@/components/Chatbot';
import { ReportExport } from '@/services/ReportExport';
import { AdminDashboard } from '@/components/AdminDashboard';
import { lazy, Suspense } from 'react';
import type { ObservatoryHandle } from '@/visualization/western/WesternObservatory';
const WesternObservatory = lazy(() => import('@/visualization/western/WesternObservatory').then(m => ({ default: m.WesternObservatory })));
const LandingPage = lazy(() => import('@/components/LandingPage').then(m => ({ default: m.LandingPage })));
import { UpgradeModal } from '@/components/UpgradeModal';
import { InterviewStep } from '@/components/InterviewStep';
import { TIMEZONES } from '@/components/timezones';
import { getSubscriptionStatus, startCheckout, verifyAdminPasscode, SubscriptionStatus } from '@/services/subscriptionService';

// Import Icons
import { AstrologyIcon } from '@/components/icons/AstrologyIcon';
import { SparklesIcon } from '@/components/icons/SparklesIcon';
import { Info, Download as DownloadIcon } from 'lucide-react';
import { LoadingSpinner } from '@/components/LoadingSpinner';

// Import Types
import { SavedProfile, AstrologySystem, InterviewAnswer, ChatMessage, CombinedReading } from '@/types';

import { storageService } from '@/services/storageService';
import { migrateIndexedDBProfiles } from '@/services/migrationService';

// --- Western Observatory adapter -------------------------------------------
// Maps astrology planetary positions into ecliptic longitudes (0-360) for
// the visualization. The visual engine stays decoupled: it only receives
// numbers, never computes astrology itself.
const ZODIAC_SIGN_INDEX: Record<string, number> = {
  'Aries':0,'Taurus':1,'Gemini':2,'Cancer':3,'Leo':4,'Virgo':5,
  'Libra':6,'Scorpio':7,'Sagittarius':8,'Capricorn':9,'Aquarius':10,'Pisces':11,
};
function planetLongitudes(positions: { planet: string; sign: string; degrees: string }[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of positions) {
    const signIdx = ZODIAC_SIGN_INDEX[p.sign];
    if (signIdx === undefined) continue;
    const degPart = p.degrees ? parseFloat(p.degrees.split(/[:°]/)[0]) || 0 : 0;
    out[p.planet] = (signIdx * 30 + degPart + 360) % 360;
  }
  return out;
}

// Constants for options
const relationshipOptions = [
  'Partner', 'Husband', 'Wife', 'Father', 'Mother',
  'Brother', 'Sister', 'Son', 'Daughter', 'Friend', 'Business Partner'
];

const relStatusOptions = ['Single', 'Married', 'Committed', 'Separated', 'Divorced', 'Widowed'];
const empStatusOptions = ['Student', 'Employed', 'Business/Self-Employed', 'Freelancer', 'Unemployed', 'Retired'];
const lifeFocusOptions = ['ALL', 'Career & Success', 'Health & Wellness', 'Relationships', 'Finances', 'Spiritual Growth', 'Travel/Relocation'];

const App: React.FC = () => {
  const [name, setName] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [location, setLocation] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [inputType, setInputType] = useState<'location' | 'latlon'>('location');
  const [timezone, setTimezone] = useState<string>(() => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
  const [astrologySystem, setAstrologySystem] = useState<AstrologySystem>('Western');
  const [horoscope, setHoroscope] = useState<HoroscopeData | null>(null);
  const [compatibilityResult, setCompatibilityResult] = useState<CompatibilityData | null>(null);
  const [mode, setMode] = useState<'single' | 'compatibility' | 'compare'>('single');

  // Combined Western + Vedic mode
  const [combined, setCombined] = useState<CombinedReading | null>(null);
  const [compareStage, setCompareStage] = useState<CombinedStage | null>(null);

  // Consultation transcript for the current reading, mirrored up from Chatbot
  // so the Save button can write it to the report and text files.
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);

  // Life Context State (Person 1)
  const [relStatus, setRelStatus] = useState(relStatusOptions[0]);
  const [empStatus, setEmpStatus] = useState(empStatusOptions[0]);
  const [lifeFocus, setLifeFocus] = useState<string[]>([lifeFocusOptions[0]]);
  const [customGoal, setCustomGoal] = useState('');

  // Life Context State (Person 2)
  const [relStatus2, setRelStatus2] = useState(relStatusOptions[0]);
  const [empStatus2, setEmpStatus2] = useState(empStatusOptions[0]);
  const [lifeFocus2, setLifeFocus2] = useState<string[]>([lifeFocusOptions[0]]);
  const [customGoal2, setCustomGoal2] = useState('');

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reportRef = useRef<HTMLDivElement>(null);
  const observatoryRef = useRef<ObservatoryHandle>(null);

  // Relationship Context State
  const [relationshipA, setRelationshipA] = useState('Partner');
  const [relationshipB, setRelationshipB] = useState('Partner');

  // Person 2 State (for compatibility)
  const [name2, setName2] = useState('');
  const [date2, setDate2] = useState('');
  const [time2, setTime2] = useState('');
  const [location2, setLocation2] = useState('');
  const [latitude2, setLatitude2] = useState('');
  const [longitude2, setLongitude2] = useState('');
  const [inputType2, setInputType2] = useState<'location' | 'latlon'>('location');
  const [timezone2, setTimezone2] = useState<string>(() => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
  const [matchedProfile2, setMatchedProfile2] = useState<SavedProfile | null>(null);

  // Persistence State
  const [savedProfiles, setSavedProfiles] = useState<SavedProfile[]>([]);

  // UI State for Matched Profile
  const [matchedProfile, setMatchedProfile] = useState<SavedProfile | null>(null);

  // Admin State
  const [showAdmin, setShowAdmin] = useState(false);
  const [showLanding, setShowLanding] = useState(true);
  const [sub, setSub] = useState<SubscriptionStatus>({ plan: 'free', status: 'inactive' });
  const [upgradeFeature, setUpgradeFeature] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState<boolean>(() => localStorage.getItem('celestial_admin') === 'true');
  const [adminError, setAdminError] = useState<string | null>(null);

  // Grounded-reading interview state
  const [interview1, setInterview1] = useState<InterviewAnswer[] | null>(null);
  const [interview2, setInterview2] = useState<InterviewAnswer[] | null>(null);
  const [interviewStep, setInterviewStep] = useState<'none' | 'p1' | 'p2'>('none');
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [showNameSuggestions, setShowNameSuggestions] = useState(false);

  const setAdminMode = (val: boolean) => {
    setIsAdmin(val);
    if (val) localStorage.setItem('celestial_admin', 'true');
    else localStorage.removeItem('celestial_admin');
  };

  const handleAdminVerify = async (passcode: string) => {
    try {
      await verifyAdminPasscode(passcode);
      setAdminMode(true);
      setAdminError(null);
      return true;
    } catch (e) {
      setAdminError(e instanceof Error ? e.message : 'Verification failed');
      return false;
    }
  };


  // Initialize storage on mount: migrate any legacy IndexedDB profiles into
  // the SQLite backend, then load the profile list.
  useEffect(() => {
    const initStorage = async () => {
      try {
        const migrated = await migrateIndexedDBProfiles();
        if (migrated > 0) {
          console.log(`Migrated ${migrated} profile(s) from browser storage.`);
        }
        await loadProfiles();
      } catch (err: any) {
        console.error("Storage Initialization Error:", err);
        setError("Failed to initialize local database.");
      }
    };
    initStorage();
  }, []);

  const loadProfiles = async () => {
    try {
      console.log("Fetching profiles from local database...");
      const profiles = await storageService.getUserProfiles();
      console.log(`Loaded ${profiles.length} profiles from local storage.`);
      setSavedProfiles(profiles);
    } catch (err: any) {
      console.error("Load Error:", err);
      setError("Failed to load saved profiles.");
    }
  };

  // Fetch subscription status on mount, and refresh after a Stripe redirect.
  useEffect(() => {
    getSubscriptionStatus().then(setSub);
    const params = new URLSearchParams(window.location.search);
    if (params.get('checkout') === 'success') {
      getSubscriptionStatus().then(setSub);
      // Clean the query string
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  const isPro = isAdmin || sub.plan === 'pro' || sub.plan === 'premium';
  const isPremium = isAdmin || sub.plan === 'premium';

  const requirePro = (feature: string): boolean => {
    if (!isPro) {
      setUpgradeFeature(feature);
      return false;
    }
    return true;
  };

  const handleUpgrade = async (plan: 'pro' | 'premium') => {
    try {
      const url = await startCheckout(plan);
      window.location.href = url;
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Checkout failed');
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
      p.name.trim().toLowerCase() === name.trim().toLowerCase() &&
      p.data?.astrologySystem === astrologySystem
    );

    console.log("useEffect: Re-evaluating match for P1:", name, astrologySystem, "found:", systemMatch?.name);
    setMatchedProfile(systemMatch || null);
  }, [astrologySystem, name, savedProfiles]);

  // Re-evaluate matchedProfile2
  useEffect(() => {
    if (!name2) {
      setMatchedProfile2(null);
      return;
    }

    const systemMatch = savedProfiles.find(p =>
      p.name.trim().toLowerCase() === name2.trim().toLowerCase() &&
      p.data?.astrologySystem === astrologySystem
    );

    console.log("useEffect: Re-evaluating match for P2:", name2, astrologySystem, "found:", systemMatch?.name);
    setMatchedProfile2(systemMatch || null);
  }, [astrologySystem, name2, savedProfiles]);

  // Clear or update displayed analysis when astrology system changes
  useEffect(() => {
    // Check if current horoscope matches the selected system
    if (horoscope && horoscope.astrologySystem !== astrologySystem) {
      console.log(`System changed to ${astrologySystem}. Current horoscope is ${horoscope.astrologySystem}. Clearing display.`);

      // Try to find a matching analysis from saved profiles
      if (name && matchedProfile?.data?.astrologySystem === astrologySystem) {
        console.log("Loading matching analysis from saved profile.");
        setHoroscope(matchedProfile.data);
      } else {
        // No matching analysis found, clear the display
        setHoroscope(null);
      }
    }

    // Same for compatibility results
    // CompatibilityData doesn't have astrologySystem, but we can check vedicSpecifics/westernSpecifics
    if (compatibilityResult) {
      const isVedicResult = !!compatibilityResult.vedicSpecifics;
      const isWesternResult = !!compatibilityResult.westernSpecifics;
      const resultSystem = isVedicResult ? 'Vedic' : (isWesternResult ? 'Western' : null);

      if (resultSystem && resultSystem !== astrologySystem) {
        console.log(`System changed to ${astrologySystem}. Compatibility result is ${resultSystem}. Clearing display.`);
        setCompatibilityResult(null);
      }
    }
  }, [astrologySystem]);

  const loadProfileInputs = (profile: SavedProfile, target: 'p1' | 'p2') => {
    console.log(`Auto-filling ${target} from profile:`, profile.name, "System:", profile.data?.astrologySystem);

    // Target state setters
    const setD = target === 'p1' ? setDate : setDate2;
    const setT = target === 'p1' ? setTime : setTime2;
    const setL = target === 'p1' ? setLocation : setLocation2;
    const setLat = target === 'p1' ? setLatitude : setLatitude2;
    const setLon = target === 'p1' ? setLongitude : setLongitude2;
    const setIT = target === 'p1' ? setInputType : setInputType2;

    // Robust Date Parsing
    // CRITICAL: only use 'dob'. Never fallback to 'date' (creation date) for birth details.
    let rawDate = profile.dob || '';
    let cleanDate = rawDate;
    if (cleanDate && cleanDate.includes('T')) {
      cleanDate = cleanDate.split('T')[0];
    }

    // Validate date format YYYY-MM-DD
    if (cleanDate && cleanDate.match(/^\d{4}-\d{2}-\d{2}$/)) {
      setD(cleanDate);
    } else {
      console.warn(`Profile ${profile.name} has invalid dob: ${rawDate}`);
      setD('');
    }

    setT(profile.time || '');

    // Always prefer Lat/Lon when loading profiles
    // We check multiple potential naming schemes for backward compatibility
    const anyProf = profile as any;
    const lat = profile.lat?.toString() || anyProf.latitude?.toString() || profile.data?.latitude?.toString() || '';
    const lon = profile.lon?.toString() || anyProf.longitude?.toString() || profile.data?.longitude?.toString() || '';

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

    // If clearing name, clear match
    if (!newName.trim()) {
      setMatchedProfile(null);
      return;
    }

    // 1. Exact Match (Highest Priority)
    // First try matching with the currently selected astrology system
    let match = savedProfiles.find(
      (p) => p.name.trim().toLowerCase() === newName.trim().toLowerCase() &&
        p.data?.astrologySystem === astrologySystem
    );

    // If no system-specific match, try any match with that name
    if (!match) {
      match = savedProfiles.find(
        (p) => p.name.trim().toLowerCase() === newName.trim().toLowerCase()
      );
    }

    if (match) {
      loadProfileInputs(match, 'p1');
      setMatchedProfile(match); // Manually sync for immediate UI feedback
      return;
    }

    // 2. Aggressive Partial Match
    // If user types 3+ chars, load the FIRST profile that starts with this input.
    // Prioritize the currently selected system, then fall back to any match.
    if (newName.trim().length >= 3) {
      const bestMatch = savedProfiles.find(p =>
        p.name.toLowerCase().startsWith(newName.toLowerCase().trim()) &&
        p.data?.astrologySystem === astrologySystem
      ) || savedProfiles.find(p =>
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

    if (!newName.trim()) {
      setMatchedProfile2(null);
      return;
    }

    // 1. Exact Match
    let match = savedProfiles.find(
      (p) => p.name.trim().toLowerCase() === newName.trim().toLowerCase() &&
        p.data?.astrologySystem === astrologySystem
    );

    if (!match) {
      match = savedProfiles.find(
        (p) => p.name.trim().toLowerCase() === newName.trim().toLowerCase()
      );
    }

    if (match) {
      loadProfileInputs(match, 'p2');
      setMatchedProfile2(match);
      return;
    }

    // 2. Aggressive Partial Match
    if (newName.trim().length >= 3) {
      const bestMatch = savedProfiles.find(p =>
        p.name.toLowerCase().startsWith(newName.toLowerCase().trim()) &&
        p.data?.astrologySystem === astrologySystem
      ) || savedProfiles.find(p =>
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
    setCombined(null);
    setCompareStage(null);
    setChatMessages([]);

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

      const lifeContext1 = {
        relationshipStatus: relStatus,
        employmentStatus: empStatus,
        lifeFocus: lifeFocus,
        customGoal: customGoal.trim() || undefined
      };

      if (mode === 'compare') {
        const reading = await generateCombinedReading(
          {
            generateHoroscope: ({ system, name: pName, date: pDate, time: pTime, location, lifeContext, interview, timezone: tz }) =>
              generateHoroscope(pName, pDate, pTime, location, system, lifeContext, interview, tz),
            compare: generateSystemComparison,
            onStage: setCompareStage,
          },
          {
            name,
            date,
            time,
            location: loc1,
            lifeContext: lifeContext1,
            interview: interview1 || undefined,
            timezone,
          }
        );

        setCombined(reading);
        await saveProfile(reading.western, lifeContext1, interview1 || undefined, timezone);
        await saveProfile(reading.vedic, lifeContext1, interview1 || undefined, timezone);
      } else if (mode === 'single') {
        const data = await generateHoroscope(name, date, time, loc1, astrologySystem, lifeContext1, interview1 || undefined, timezone);
        setHoroscope(data);
        // Reveal the Western Observatory into the calculated planetary positions
        if (astrologySystem === 'Western' && data.planetaryPositions) {
          observatoryRef.current?.setState('generating');
          requestAnimationFrame(() => {
            observatoryRef.current?.updateChart(planetLongitudes(data.planetaryPositions));
          });
        }
        await saveProfile(data, lifeContext1, interview1 || undefined, timezone);
      } else {
        const loc2 = getLocInput(inputType2, location2, latitude2, longitude2);

        const lifeContext2 = {
          relationshipStatus: relStatus2,
          employmentStatus: empStatus2,
          lifeFocus: lifeFocus2,
          customGoal: customGoal2.trim() || undefined
        };

        // Only pass existing data if it matches the currently selected system
        const h1 = (matchedProfile?.data?.astrologySystem === astrologySystem) ? matchedProfile.data : undefined;
        const h2 = (matchedProfile2?.data?.astrologySystem === astrologySystem) ? matchedProfile2.data : undefined;

        const data = await generateCompatibility(
          { name, date, time, location: loc1, timezone },
          { name: name2, date: date2, time: time2, location: loc2, timezone: timezone2 },
          astrologySystem,
          relationshipA,
          relationshipB,
          h1,
          h2,
          lifeContext1,
          lifeContext2,
          interview1 || undefined,
          interview2 || undefined
        );
        setCompatibilityResult(data);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
    } finally {
      setIsLoading(false);
      setCompareStage(null);
    }
  };

  const saveProfile = async (data?: HoroscopeData, lifeContext?: any, interview?: InterviewAnswer[], tz?: string) => {
    try {
      // Allow saving a profile WITHOUT a full reading (data may be minimal).
      const chartData: HoroscopeData = data || ({ name, astrologySystem, location } as HoroscopeData);
      const profile: SavedProfile = {
        name: data?.name || name,
        date: new Date().toISOString(), // creation date
        data: chartData,
        // Save Inputs
        dob: date, // Using state variable 'date' which holds DOB
        time: time,
        location: inputType === 'latlon' ? (chartData.location || `${latitude}, ${longitude}`) : location,
        lat: inputType === 'latlon' ? (parseFloat(latitude) || chartData.latitude) : chartData.latitude,
        lon: inputType === 'latlon' ? (parseFloat(longitude) || chartData.longitude) : chartData.longitude,
        locationType: inputType,
        timezone: tz,
        lifeContext: lifeContext,
        interview: interview
      };

      await storageService.saveUserProfile(profile);

      // Refresh list
      await loadProfiles();

    } catch (err: any) {
      console.error("Save Error:", err);
      throw err;
    }
  };

  // Save the current birth details + life context WITHOUT generating a reading.
  const handleSaveProfile = async () => {
    if (!name.trim() || !date || !time || !location.trim()) {
      setError("Please fill in name, date, time, and location to save a profile.");
      return;
    }
    const lifeContext1 = {
      relationshipStatus: relStatus,
      employmentStatus: empStatus,
      lifeFocus: lifeFocus,
      customGoal: customGoal.trim() || undefined
    };
    setSaveStatus('saving');
    setError(null);
    try {
      await saveProfile(undefined, lifeContext1, interview1 || undefined);
      setSaveStatus('saved');
      setTimeout(() => setSaveStatus('idle'), 2500);
    } catch (err) {
      setSaveStatus('error');
      setError(err instanceof Error ? err.message : 'Failed to save profile');
    }
  };

  const handleLoadInputs = (profile: SavedProfile, target: 'p1' | 'p2' = 'p1') => {
    if (!profile) return;

    // Determine which setters to use based on target
    const isP1 = target === 'p1';
    const setNameFn = isP1 ? setName : setName2;
    const setDateFn = isP1 ? setDate : setDate2;
    const setTimeFn = isP1 ? setTime : setTime2;
    const setLocFn = isP1 ? setLocation : setLocation2;
    const setITFn = isP1 ? setInputType : setInputType2;
    const setLatFn = isP1 ? setLatitude : setLatitude2;
    const setLonFn = isP1 ? setLongitude : setLongitude2;
    const setTzFn = isP1 ? setTimezone : setTimezone2;

    const safeData = profile.data || {} as HoroscopeData;

    setNameFn(profile.name || safeData.name || '');

    let cleanDate = profile.dob || '';
    if (cleanDate && cleanDate.includes('T')) {
      cleanDate = cleanDate.split('T')[0];
    }
    setDateFn(cleanDate);
    setTimeFn(profile.time || '');
    setITFn(profile.locationType || 'location');

    if (profile.locationType === 'latlon') {
      setLatFn(profile.lat?.toString() || '');
      setLonFn(profile.lon?.toString() || '');
    } else {
      setLocFn(profile.location || '');
    }

    if (profile.timezone) setTzFn(profile.timezone);

    if (profile.lifeContext) {
      // lifeFocus may be a string (older profiles) or an array (newer profiles).
      const rawFocus = profile.lifeContext.lifeFocus;
      const focusArr = Array.isArray(rawFocus)
        ? rawFocus
        : (rawFocus ? [rawFocus] : [lifeFocusOptions[0]]);

      if (isP1) {
        setRelStatus(profile.lifeContext.relationshipStatus || relStatusOptions[0]);
        setEmpStatus(profile.lifeContext.employmentStatus || empStatusOptions[0]);
        setLifeFocus(focusArr);
        setCustomGoal(profile.lifeContext.customGoal || '');
      } else {
        setRelStatus2(profile.lifeContext.relationshipStatus || relStatusOptions[0]);
        setEmpStatus2(profile.lifeContext.employmentStatus || empStatusOptions[0]);
        setLifeFocus2(focusArr);
        setCustomGoal2(profile.lifeContext.customGoal || '');
      }
    }

    if (isP1) {
      setMatchedProfile(profile);
    } else {
      setMatchedProfile2(profile);
    }
  };

  // --- PRINT FUNCTIONALITY (Browser Native) ---
  const handlePrint = () => {
    if (!requirePro('PDF Export')) return;
    window.print();
  };

  // --- SAVE REPORT (HTML + Q&A text) ---
  // One click writes both files: a self-contained HTML rendering of the
  // reading (including the consultation) and a plain-text transcript.
  const handleSaveReport = async () => {
    if (!requirePro('Report Export')) return;
    setError(null);
    try {
      if (combined) {
        await ReportExport.combined(combined, chatMessages);
      } else if (horoscope) {
        await ReportExport.horoscope(horoscope, chatMessages);
      } else if (compatibilityResult) {
        await ReportExport.compatibility(compatibilityResult, chatMessages);
      }
    } catch (e) {
      console.error('Report export failed:', e);
      setError(e instanceof Error ? e.message : 'Failed to save the report.');
    }
  };

  const isVedic = astrologySystem === 'Vedic';

  // Theme Config — unified "Cosmic Sanctum" design
  const theme = {
    bg: 'cosmic-bg',
    text: 'text-slate-100',
    textMuted: 'text-slate-400',
    panelBg: 'glass-strong',
    panelBorder: isVedic ? 'border-amber-500/20' : 'border-indigo-500/20',
    inputBg: 'bg-white/[0.05]',
    inputBorder: isVedic ? 'border-amber-500/30' : 'border-indigo-500/30',
    focusRing: isVedic ? 'focus:ring-amber-500' : 'focus:ring-indigo-500',
    headerGradient: isVedic ? 'from-amber-200 via-yellow-200 to-orange-200' : 'from-indigo-200 via-violet-200 to-fuchsia-200',
    iconColor: isVedic ? 'text-amber-400' : 'text-indigo-400',
    cardBg: 'bg-white/[0.03]',
    cardBorder: isVedic ? 'border-amber-500/20' : 'border-indigo-500/20',
    labelColor: 'text-slate-200',
    accent: isVedic ? 'text-amber-400' : 'text-indigo-300',
    glow: isVedic ? 'glow-gold' : 'glow-cosmic',
    btnPrimary: isVedic
      ? 'bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500'
      : 'bg-gradient-to-r from-indigo-600 to-fuchsia-600 hover:from-indigo-500 hover:to-fuchsia-500',
    btnActive: isVedic ? 'bg-amber-500 text-white' : 'bg-indigo-500 text-white',
    btnInactive: isVedic ? 'text-amber-200/70 hover:text-amber-100' : 'text-indigo-200/70 hover:text-indigo-100',
    chipActive: isVedic ? 'bg-amber-500 text-white border-amber-400' : 'bg-indigo-500 text-white border-indigo-400',
    chipInactive: isVedic
      ? 'bg-white/[0.05] text-amber-200/90 border-amber-500/30 hover:bg-white/[0.09]'
      : 'bg-white/[0.05] text-indigo-200/90 border-indigo-500/30 hover:bg-white/[0.09]',
  };

  // Reusable Profile Input Component
  const renderProfileInput = (
    label: string,
    pName: string,
    onNameChange: (e: React.ChangeEvent<HTMLInputElement>) => void,
    pDate: string,
    onDateChange: (val: string) => void,
    pTime: string,
    onTimeChange: (val: string) => void,
    pLoc: string,
    onLocChange: (val: string) => void,
    pLat: string,
    onLatChange: (val: string) => void,
    pLon: string,
    onLonChange: (val: string) => void,
    pInputType: 'location' | 'latlon',
    onInputTypeChange: (val: 'location' | 'latlon') => void,
    pTimezone: string,
    onTimezoneChange: (val: string) => void,
    onLoadProfile: (profile: SavedProfile) => void,
    matched: SavedProfile | null
  ) => {
    const listId = `list-${label.replace(/\s+/g, '')}`;

    return (
      <div className={`p-5 rounded-lg border ${theme.cardBorder} ${theme.cardBg} h-full flex flex-col`}>
        <div className="flex justify-between items-center mb-4 border-b border-inherit pb-2">
          <h3 className={`text-lg font-bold ${theme.labelColor}`}>{label}</h3>
          <div className="relative group">
            <select
              onChange={(e) => {
                const selected = savedProfiles.find(p => p.name === e.target.value);
                if (selected) onLoadProfile(selected);
                e.target.value = "";
              }}
              className={`text-xs px-2 py-1 rounded border ${theme.inputBorder} ${theme.inputBg} ${theme.text} outline-none cursor-pointer appearance-none pr-6`}
            >
              <option value="">Load Profile...</option>
              {[...new Set(savedProfiles.map(p => p.name))].map((uniqueName, index) => (
                <option key={index} value={uniqueName}>{uniqueName}</option>
              ))}
            </select>
            <div className="absolute right-2 top-1.5 pointer-events-none">
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-3 h-3">
                <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
              </svg>
            </div>
          </div>
        </div>

        <div className="space-y-4 flex-grow">
          <div className="relative">
            <label className={`block text-xs font-semibold uppercase tracking-wider mb-1 ${theme.textMuted}`}>Name</label>
            <div className="relative">
              <input
                type="text"
                value={pName}
                onChange={onNameChange}
                list={listId}
                placeholder="Enter Name"
                autoComplete="off"
                className={`w-full ${theme.inputBg} ${theme.inputBorder} border rounded-md px-3 py-2 ${theme.text} ${theme.focusRing} transition shadow-sm`}
                required
              />
              {matched && (
                <div className="absolute right-2 top-2.5">
                  <span className="flex h-3 w-3">
                    <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${isVedic ? 'bg-amber-500' : 'bg-green-400'}`}></span>
                    <span className={`relative inline-flex rounded-full h-3 w-3 ${isVedic ? 'bg-amber-600' : 'bg-green-500'}`}></span>
                  </span>
                </div>
              )}
            </div>

            <datalist id={listId}>
              {[...new Set(savedProfiles.map(p => p.name))].map((uniqueName, index) => (
                <option key={index} value={uniqueName} />
              ))}
            </datalist>

            {matched && (
              <p className={`text-[10px] mt-1 italic ${theme.textMuted} truncate`}>
                Loaded: <strong>{matched.name}</strong>
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={`block text-xs font-semibold uppercase tracking-wider mb-1 ${theme.textMuted}`}>Date</label>
              <input
                type="date"
                value={pDate}
                onChange={(e) => onDateChange(e.target.value)}
                className={`w-full ${theme.inputBg} ${theme.inputBorder} border rounded-md px-2 py-2 ${theme.text} ${theme.focusRing} text-sm`}
                required
              />
            </div>
            <div>
              <label className={`block text-xs font-semibold uppercase tracking-wider mb-1 ${theme.textMuted}`}>Time</label>
              <input
                type="time"
                value={pTime}
                onChange={(e) => onTimeChange(e.target.value)}
                className={`w-full ${theme.inputBg} ${theme.inputBorder} border rounded-md px-2 py-2 ${theme.text} ${theme.focusRing} text-sm`}
                required
              />
            </div>
          </div>

          <div>
            <div className="flex justify-between items-center mb-1">
              <label className={`block text-xs font-semibold uppercase tracking-wider ${theme.textMuted}`}>Location</label>
              <div className="flex gap-1">
                <button type="button" onClick={() => onInputTypeChange('location')} className={`text-[10px] px-2 py-0.5 rounded ${pInputType === 'location' ? 'bg-black/20 font-bold' : 'opacity-50'}`}>Text</button>
                <button type="button" onClick={() => onInputTypeChange('latlon')} className={`text-[10px] px-2 py-0.5 rounded ${pInputType === 'latlon' ? 'bg-black/20 font-bold' : 'opacity-50'}`}>Coords</button>
              </div>
            </div>

            {pInputType === 'location' ? (
              <input
                type="text"
                value={pLoc}
                onChange={(e) => onLocChange(e.target.value)}
                placeholder="City, Country"
                className={`w-full ${theme.inputBg} ${theme.inputBorder} border rounded-md px-3 py-2 ${theme.text} ${theme.focusRing} transition shadow-sm`}
                required={pInputType === 'location'}
              />
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  step="any"
                  value={pLat}
                  onChange={(e) => onLatChange(e.target.value)}
                  placeholder="Lat"
                  className={`w-full ${theme.inputBg} ${theme.inputBorder} border rounded-md px-2 py-2 ${theme.text} text-sm`}
                  required={pInputType === 'latlon'}
                />
                <input
                  type="number"
                  step="any"
                  value={pLon}
                  onChange={(e) => onLonChange(e.target.value)}
                  placeholder="Lon"
                  className={`w-full ${theme.inputBg} ${theme.inputBorder} border rounded-md px-2 py-2 ${theme.text} text-sm`}
                  required={pInputType === 'latlon'}
                />
              </div>
            )}

            {/* Birth Timezone */}
            <div className="mt-3">
              <label className={`block text-xs font-semibold uppercase tracking-wider mb-1 ${theme.textMuted}`}>Birth Timezone</label>
              <select
                value={pTimezone}
                onChange={(e) => onTimezoneChange(e.target.value)}
                className={`w-full ${theme.inputBg} ${theme.inputBorder} border rounded-md px-3 py-2 ${theme.text} text-sm ${theme.focusRing} transition`}
              >
                {TIMEZONES.map(tz => <option key={tz.value} value={tz.value}>{tz.label}</option>)}
              </select>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderLifeContextSection = (
    title: string,
    rStatus: string,
    setRStatus: (v: string) => void,
    eStatus: string,
    setEStatus: (v: string) => void,
    lFocus: string[],
    setLFocus: (v: string[]) => void,
    cGoal: string,
    setCGoal: (v: string) => void
  ) => {
    // Determine if data is "missing" (i.e., still at defaults)
    const isMissing = rStatus === relStatusOptions[0] && eStatus === empStatusOptions[0] && lFocus.length === 1 && lFocus[0] === 'ALL' && !cGoal.trim();

    return (
      <div className={`p-4 rounded-xl border transition-all bg-white/[0.03] ${isVedic ? 'border-amber-500/20' : 'border-indigo-500/20'} ${isMissing ? 'ring-2 ring-amber-500/30' : ''}`}>
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Info className={`w-4 h-4 ${theme.textMuted}`} />
            <h4 className={`text-sm font-semibold uppercase tracking-wider ${theme.text}`}>{title}</h4>
          </div>
          {isMissing && (
            <span className="text-[10px] font-bold text-amber-500 uppercase flex items-center gap-1 animate-pulse">
              <SparklesIcon className="w-3 h-3" /> Please fill to improve match
            </span>
          )}
        </div>

        <div className="space-y-4">
          <div>
            <p className={`text-[10px] font-medium ${theme.textMuted} mb-2 uppercase`}>Relationship Status</p>
            <div className="flex flex-wrap gap-1.5">
              {relStatusOptions.map(opt => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setRStatus(opt)}
                  className={`px-2.5 py-0.5 text-[10px] rounded-full border transition-all ${rStatus === opt ? theme.chipActive : theme.chipInactive}`}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className={`text-[10px] font-medium ${theme.textMuted} mb-2 uppercase`}>Employment Status</p>
            <div className="flex flex-wrap gap-1.5">
              {empStatusOptions.map(opt => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setEStatus(opt)}
                  className={`px-2.5 py-0.5 text-[10px] rounded-full border transition-all ${eStatus === opt ? theme.chipActive : theme.chipInactive}`}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className={`text-[10px] font-medium ${theme.textMuted} mb-2 uppercase`}>Primary Life Focus (select all that apply)</p>
            <div className="flex flex-wrap gap-1.5">
              {lifeFocusOptions.map(opt => {
                const isChecked = lFocus.includes(opt);
                return (
                  <label
                    key={opt}
                    className={`px-2.5 py-0.5 text-[10px] rounded-full border transition-all cursor-pointer select-none flex items-center gap-1.5 ${isChecked ? theme.chipActive : theme.chipInactive}`}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => {
                        if (isChecked) {
                          setLFocus(lFocus.filter(f => f !== opt));
                        } else {
                          setLFocus([...lFocus, opt]);
                        }
                      }}
                      className="accent-current"
                    />
                    {opt}
                  </label>
                );
              })}
            </div>
          </div>

          <div>
            <label className={`block text-[10px] font-medium ${theme.textMuted} mb-1 uppercase`}>Goal/Question (Optional)</label>
            <input
              type="text"
              value={cGoal}
              onChange={(e) => setCGoal(e.target.value)}
              placeholder="..."
              className={`w-full text-xs ${theme.inputBg} ${theme.inputBorder} border rounded-md px-2 py-1.5 ${theme.text} outline-none transition`}
            />
          </div>
        </div>
      </div>
    );
  };

  const StarryBackground = () => {
    const stars = useMemo(() =>
      Array.from({ length: 70 }).map((_, i) => ({
        id: i,
        top: Math.random() * 100,
        left: Math.random() * 100,
        size: Math.random() * 2 + 1,
        delay: Math.random() * 4,
        duration: Math.random() * 3 + 3,
      })), []);
    return (
      <div className="starfield no-print">
        {stars.map(s => (
          <span
            key={s.id}
            className="star"
            style={{
              top: `${s.top}%`,
              left: `${s.left}%`,
              width: `${s.size}px`,
              height: `${s.size}px`,
              animationDelay: `${s.delay}s`,
              animationDuration: `${s.duration}s`,
            }}
          />
        ))}
      </div>
    );
  };

  if (showLanding) {
    return (
      <Suspense fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#070b1f] text-slate-300 font-display tracking-widest text-sm uppercase">
          <span className="animate-pulse">Entering the portal…</span>
        </div>
      }>
        <LandingPage
          onEnter={(system) => {
            if (system) setAstrologySystem(system);
            setShowLanding(false);
          }}
        />
      </Suspense>
    );
  }

  return (
    <>
      <style>{`
        @media print {
          .no-print, header, form, button, .admin-dashboard, .chatbot-container, .loading-spinner, .mode-switcher, .bg-stars {
            display: none !important;
          }
          body, #root, .min-h-screen {
            background: white !important;
            color: black !important;
            width: 100% !important;
            height: auto !important;
            overflow: visible !important;
            display: block !important;
            font-size: 11pt;
          }
          main {
            max-width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
          }
          .border, .shadow-xl, .shadow-2xl, .shadow-lg {
            box-shadow: none !important;
            border: 1px solid #ccc !important;
          }
          h1, h2, h3, h4, p, span, div {
            color: black !important;
            text-shadow: none !important;
          }
          .pdf-section {
            break-inside: avoid;
            page-break-inside: avoid;
            margin-bottom: 20px;
            display: block;
            border: 1px solid #eee;
          }
        }
      `}</style>

      <div className="no-print"><StarryBackground /></div>

      {/* Celestial Observatory — Western Astrology background (3D, Western only) */}
      {!isVedic && (
        <div className="no-print" style={{ position: 'fixed', inset: 0, zIndex: 0, pointerEvents: 'none' }} aria-hidden="true">
          <Suspense fallback={null}>
            <WesternObservatory ref={observatoryRef} />
          </Suspense>
        </div>
      )}

      <div className={`relative z-10 min-h-screen ${theme.text} font-sans flex flex-col items-center justify-center p-4 transition-colors duration-500 ${theme.bg}`}>
        <main className="w-full max-w-4xl mx-auto flex flex-col items-center">
          <header className="text-center mb-10 w-full no-print">
            <div className="flex flex-col items-center gap-3 mb-3">
              <div className={`p-3 rounded-full ${isVedic ? 'bg-amber-500/10 border border-amber-500/30' : 'bg-indigo-500/10 border border-indigo-500/30'} ${theme.glow}`}>
                <AstrologyIcon className={`w-10 h-10 ${theme.iconColor}`} />
              </div>
              <h1 className={`font-display text-4xl md:text-5xl font-semibold tracking-wide text-transparent bg-clip-text bg-gradient-to-r ${theme.headerGradient}`}>
                Celestial Insights
              </h1>
              <div className="flex items-center gap-3 text-amber-400/60">
                <span className="h-px w-16 bg-gradient-to-r from-transparent to-amber-400/50"></span>
                <span className="text-sm">✦</span>
                <span className="h-px w-16 bg-gradient-to-l from-transparent to-amber-400/50"></span>
              </div>
            </div>

            <div className="flex justify-center gap-2 items-center mb-4">
              <button
                onClick={() => setShowAdmin(!showAdmin)}
                className={`text-xs px-3 py-1.5 rounded-full transition-colors border ${isVedic
                  ? 'text-amber-200 bg-amber-500/10 hover:bg-amber-500/20 border-amber-500/30'
                  : 'text-indigo-200 bg-indigo-500/10 hover:bg-indigo-500/20 border-indigo-500/30'
                  } uppercase tracking-widest font-semibold`}
              >
                {showAdmin ? 'Close Admin' : 'Admin'}
              </button>
            </div>

            <p className={`${theme.textMuted} text-lg font-serif italic`}>
              Uncover your cosmic blueprint. Choose your system and enter your birth details.
            </p>

            <div className="flex justify-center mt-6">
              <div className={`flex p-1 rounded-full glass ${theme.panelBorder}`}>
                <button
                  onClick={() => {
                    setMode('single');
                    setCompatibilityResult(null);
                    setHoroscope(null);
                    setCombined(null);
                    setChatMessages([]);
                  }}
                  className={`px-6 py-2 rounded-full text-sm font-semibold transition-all ${mode === 'single'
                    ? `${theme.btnActive} shadow-lg`
                    : `${theme.btnInactive}`
                    }`}
                >
                  Single Analysis
                </button>
                <button
                  onClick={() => {
                    if (!requirePro('Compatibility Match')) return;
                    setMode('compatibility');
                    setCompatibilityResult(null);
                    setHoroscope(null);
                    setCombined(null);
                    setChatMessages([]);
                  }}
                  className={`px-6 py-2 rounded-full text-sm font-semibold transition-all ${mode === 'compatibility'
                    ? `${theme.btnActive} shadow-lg`
                    : `${theme.btnInactive}`
                    }`}
                >
                  Compatibility Match
                </button>
                <button
                  onClick={() => {
                    if (!requirePro('Compare Systems')) return;
                    setMode('compare');
                    setCompatibilityResult(null);
                    setHoroscope(null);
                    setCombined(null);
                    setChatMessages([]);
                  }}
                  className={`px-6 py-2 rounded-full text-sm font-semibold transition-all ${mode === 'compare'
                    ? `${theme.btnActive} shadow-lg`
                    : `${theme.btnInactive}`
                    }`}
                >
                  Compare Systems
                </button>
              </div>
            </div>
          </header>

          {showAdmin ? (
            <div className="admin-dashboard">
              <AdminDashboard />
            </div>
          ) : (
            <>
              <div className={`w-full ${mode === 'compatibility' ? 'max-w-4xl' : 'max-w-3xl'} ${theme.panelBg} ${theme.panelBorder} border rounded-2xl shadow-2xl p-6 md:p-8 mb-8 transition-all duration-500 no-print`}>
                {mode !== 'compare' && (
                  <div className="flex justify-center mb-6">
                    <div className={`p-1 rounded-lg flex space-x-1 glass ${theme.panelBorder}`}>
                      <button
                        onClick={() => setAstrologySystem('Western')}
                        className={`px-4 py-2 text-sm font-semibold rounded-md transition-all duration-300 ${astrologySystem === 'Western'
                          ? 'bg-indigo-500 text-white shadow-md'
                          : `${theme.btnInactive} hover:bg-white/[0.05]`
                          }`}
                      >
                        Western
                      </button>
                      <button
                        onClick={() => setAstrologySystem('Vedic')}
                        className={`px-4 py-2 text-sm font-semibold rounded-md transition-all duration-300 ${astrologySystem === 'Vedic'
                          ? 'bg-amber-500 text-white shadow-md'
                          : `${theme.btnInactive} hover:bg-white/[0.05]`
                          }`}
                      >
                        Vedic
                      </button>
                    </div>
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-6">
                  {mode !== 'compatibility' ? (
                    <>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div className="space-y-4">
                          <div className="relative">
                            <label htmlFor="name" className={`block text-xs font-semibold uppercase tracking-wider mb-1 ${theme.textMuted}`}>Name</label>
                            <input
                              id="name"
                              type="text"
                              value={name}
                              onChange={handleNameChange}
                              onFocus={() => setShowNameSuggestions(true)}
                              onBlur={() => setTimeout(() => setShowNameSuggestions(false), 150)}
                              placeholder="Your Name"
                              autoComplete="off"
                              className={`w-full ${theme.inputBg} ${theme.inputBorder} border rounded-md px-3 py-2 ${theme.text} ${theme.focusRing} transition`}
                              required
                            />
                            <datalist id="name-suggestions">
                              {savedProfiles.map(p => (
                                <option key={p.id || p.name} value={p.name} />
                              ))}
                            </datalist>
                            {showNameSuggestions && name.trim() && (
                              <div className="absolute z-30 w-full mt-1 glass-strong border border-white/10 rounded-lg overflow-hidden shadow-xl">
                                {savedProfiles
                                  .filter(p => p.name.toLowerCase().includes(name.trim().toLowerCase()))
                                  .slice(0, 8)
                                  .map(p => (
                                    <button
                                      key={p.id || p.name}
                                      type="button"
                                      onMouseDown={(e) => {
                                        e.preventDefault();
                                        handleLoadInputs(p, 'p1');
                                        setShowNameSuggestions(false);
                                      }}
                                      className="w-full text-left px-3 py-2 text-sm text-slate-200 hover:bg-amber-500/10 flex justify-between items-center"
                                    >
                                      <span>{p.name}</span>
                                      <span className="text-[10px] text-slate-500">{p.data?.astrologySystem || 'No reading yet'}</span>
                                    </button>
                                  ))}
                                {savedProfiles.filter(p => p.name.toLowerCase().includes(name.trim().toLowerCase())).length === 0 && (
                                  <div className="px-3 py-2 text-sm text-slate-500 italic">No saved profile found</div>
                                )}
                              </div>
                            )}
                          </div>
                          <div>
                            <label htmlFor="timezone" className={`block text-xs font-semibold uppercase tracking-wider mb-1 ${theme.textMuted}`}>Birth Timezone</label>
                            <select
                              id="timezone"
                              value={timezone}
                              onChange={(e) => setTimezone(e.target.value)}
                              className={`w-full ${theme.inputBg} ${theme.inputBorder} border rounded-md px-3 py-2 ${theme.text} ${theme.focusRing} transition text-sm`}
                            >
                              {TIMEZONES.map(tz => <option key={tz.value} value={tz.value}>{tz.label}</option>)}
                            </select>
                          </div>
                          <div className="grid grid-cols-2 gap-4">
                            <div>
                              <label htmlFor="date" className={`block text-xs font-semibold uppercase tracking-wider mb-1 ${theme.textMuted}`}>Birth Date</label>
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
                              <label htmlFor="time" className={`block text-xs font-semibold uppercase tracking-wider mb-1 ${theme.textMuted}`}>Birth Time</label>
                              <input
                                id="time"
                                type="time"
                                value={time}
                                onChange={(e) => setTime(e.target.value)}
                                className={`w-full ${theme.inputBg} ${theme.inputBorder} border rounded-md px-3 py-2 ${theme.text} ${theme.focusRing} transition`}
                                required
                              />
                            </div>
                          </div>
                        </div>

                        <div className="space-y-4">
                          <div className="flex justify-between items-center mb-1">
                            <label className={`block text-xs font-semibold uppercase tracking-wider ${theme.textMuted}`}>
                              Birth Place
                            </label>
                            <div className={`flex items-center text-xs rounded-md border ${theme.inputBorder} overflow-hidden`}>
                              <button type="button" onClick={() => setInputType('location')} className={`px-2 py-0.5 transition-colors ${inputType === 'location' ? theme.chipActive : theme.chipInactive}`}>
                                Name
                              </button>
                              <button type="button" onClick={() => setInputType('latlon')} className={`px-2 py-0.5 transition-colors ${inputType === 'latlon' ? theme.chipActive : theme.chipInactive}`}>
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

                      {renderLifeContextSection("Current Life Context", relStatus, setRelStatus, empStatus, setEmpStatus, lifeFocus, setLifeFocus, customGoal, setCustomGoal)}

                      {/* Grounded-reading interview (optional) */}
                      <div className="space-y-3">
                        {interviewStep === 'p1' ? (
                          <InterviewStep
                            personLabel={name || 'This Person'}
                            name={name}
                            date={date}
                            time={time}
                            locationInput={inputType === 'location'
                              ? { type: 'name', value: location }
                              : { type: 'coords', lat: parseFloat(latitude) || 0, lon: parseFloat(longitude) || 0 }}
                            astrologySystem={astrologySystem}
                            lifeContext={{ relationshipStatus: relStatus, employmentStatus: empStatus, lifeFocus, customGoal: customGoal.trim() || undefined }}
                            onComplete={(answers) => { setInterview1(answers); setInterviewStep('none'); }}
                            onSkip={() => { setInterview1(null); setInterviewStep('none'); }}
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={() => setInterviewStep('p1')}
                            className={`w-full py-2.5 rounded-xl border text-sm font-semibold transition-all ${interview1 ? 'border-amber-400/40 text-amber-300 bg-amber-500/10' : 'border-white/15 text-slate-300 hover:border-amber-400/40'}`}
                          >
                            {interview1 ? '✓ Interview done — redo' : '✦ Enhance accuracy (optional)'}
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <button
                          type="button"
                          onClick={handleSaveProfile}
                          disabled={isLoading || saveStatus === 'saving'}
                          className="sm:col-span-1 py-3.5 px-4 rounded-xl border text-sm font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-60 ${saveStatus === 'saved'
                            ? 'border-green-400/40 text-green-300 bg-green-500/10'
                            : 'border-white/15 text-slate-300 hover:border-amber-400/40'}"
                        >
                          {saveStatus === 'saving' ? 'Saving...' : saveStatus === 'saved' ? '✓ Saved' : '💾 Save Profile'}
                        </button>
                        <button
                          type="submit"
                          disabled={isLoading}
                          className="sm:col-span-2 flex items-center justify-center gap-2 font-semibold py-3.5 px-6 rounded-xl transition-all transform active:scale-95 shadow-lg disabled:cursor-not-allowed ${theme.btnPrimary} ${theme.glow}"
                        >
                          {isLoading
                            ? (mode === 'compare' ? 'Consulting both systems...' : 'Consulting the Stars...')
                            : (mode === 'compare' ? 'Compare Systems' : 'Generate Chart')}
                          {!isLoading && <SparklesIcon className="w-5 h-5" />}
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="space-y-8 animate-fade-in">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 relative">
                        {renderProfileInput(
                          "Person A", name, handleNameChange, date, setDate, time, setTime, location, setLocation, latitude, setLatitude, longitude, setLongitude, inputType, setInputType, timezone, setTimezone, (p) => handleLoadInputs(p, 'p1'), matchedProfile
                        )}

                        <div className={`hidden md:flex absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 px-3 py-2 rounded-full items-center justify-center shadow-md z-10 ${isVedic
                          ? 'glass text-amber-300 border-amber-500/30'
                          : 'bg-white/[0.06] text-slate-300 border-white/10'
                          }`}>
                          <span className="text-lg">⇄</span>
                        </div>

                        {renderProfileInput(
                          "Person B", name2, handleNameChange2, date2, setDate2, time2, setTime2, location2, setLocation2, latitude2, setLatitude2, longitude2, setLongitude2, inputType2, setInputType2, timezone2, setTimezone2, (p) => handleLoadInputs(p, 'p2'), matchedProfile2
                        )}
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {renderLifeContextSection(`Context: ${name || 'Person A'}`, relStatus, setRelStatus, empStatus, setEmpStatus, lifeFocus, setLifeFocus, customGoal, setCustomGoal)}
                        {renderLifeContextSection(`Context: ${name2 || 'Person B'}`, relStatus2, setRelStatus2, empStatus2, setEmpStatus2, lifeFocus2, setLifeFocus2, customGoal2, setCustomGoal2)}
                      </div>

                      {/* Grounded-reading interviews (optional) */}
                      <div className="space-y-3">
                        {interviewStep === 'p1' ? (
                          <InterviewStep
                            personLabel={name || 'Person A'}
                            name={name}
                            date={date}
                            time={time}
                            locationInput={inputType === 'location'
                              ? { type: 'name', value: location }
                              : { type: 'coords', lat: parseFloat(latitude) || 0, lon: parseFloat(longitude) || 0 }}
                            astrologySystem={astrologySystem}
                            lifeContext={{ relationshipStatus: relStatus, employmentStatus: empStatus, lifeFocus, customGoal: customGoal.trim() || undefined }}
                            onComplete={(answers) => { setInterview1(answers); setInterviewStep('p2'); }}
                            onSkip={() => { setInterview1(null); setInterviewStep('p2'); }}
                          />
                        ) : interviewStep === 'p2' ? (
                          <InterviewStep
                            personLabel={name2 || 'Person B'}
                            name={name2}
                            date={date2}
                            time={time2}
                            locationInput={inputType2 === 'location'
                              ? { type: 'name', value: location2 }
                              : { type: 'coords', lat: parseFloat(latitude2) || 0, lon: parseFloat(longitude2) || 0 }}
                            astrologySystem={astrologySystem}
                            lifeContext={{ relationshipStatus: relStatus2, employmentStatus: empStatus2, lifeFocus: lifeFocus2, customGoal: customGoal2.trim() || undefined }}
                            onComplete={(answers) => { setInterview2(answers); setInterviewStep('none'); }}
                            onSkip={() => { setInterview2(null); setInterviewStep('none'); }}
                          />
                        ) : (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <button
                              type="button"
                              onClick={() => setInterviewStep('p1')}
                              className={`py-2.5 rounded-xl border text-sm font-semibold transition-all ${interview1 ? 'border-amber-400/40 text-amber-300 bg-amber-500/10' : 'border-white/15 text-slate-300 hover:border-amber-400/40'}`}
                            >
                              {interview1 ? '✓ Person A interview done' : '✦ Interview Person A (optional)'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setInterviewStep('p2')}
                              className={`py-2.5 rounded-xl border text-sm font-semibold transition-all ${interview2 ? 'border-amber-400/40 text-amber-300 bg-amber-500/10' : 'border-white/15 text-slate-300 hover:border-amber-400/40'}`}
                            >
                              {interview2 ? '✓ Person B interview done' : '✦ Interview Person B (optional)'}
                            </button>
                          </div>
                        )}
                      </div>

                      <div className={`p-6 rounded-lg border ${theme.panelBorder} ${theme.cardBg} text-center`}>
                        <h3 className={`text-lg font-bold mb-4 ${theme.labelColor}`}>Relationship Context</h3>
                        <div className="flex flex-col md:flex-row items-center justify-center gap-3 text-sm">
                          <span className={theme.textMuted}>Person A is the</span>
                          <select
                            id="rel1"
                            value={relationshipA}
                            onChange={(e) => setRelationshipA(e.target.value)}
                            className={`px-3 py-2 rounded-md ${theme.inputBg} ${theme.inputBorder} border ${theme.text} font-medium outline-none focus:ring-2`}
                          >
                            {relationshipOptions.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                          </select>
                          <span className={theme.textMuted}>...and Person B is the</span>
                          <select
                            id="rel2"
                            value={relationshipB}
                            onChange={(e) => setRelationshipB(e.target.value)}
                            className={`px-3 py-2 rounded-md ${theme.inputBg} ${theme.inputBorder} border ${theme.text} font-medium outline-none focus:ring-2`}
                          >
                            {relationshipOptions.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                          </select>
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={isLoading}
                        className={`w-full py-4 rounded-xl font-bold text-lg shadow-lg flex items-center justify-center gap-3 transition-all transform hover:scale-[1.01] active:scale-[0.99] ${theme.btnPrimary} ${theme.glow} disabled:opacity-70 disabled:cursor-not-allowed`}
                      >
                        {isLoading ? (
                          <>
                            <LoadingSpinner /> Analyzing...
                          </>
                        ) : (
                          <>
                            Analyze Compatibility <SparklesIcon className="w-5 h-5" />
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </form>
              </div>

              <div className={`w-full ${mode === 'compare' ? 'md:max-w-5xl' : 'md:max-w-3xl'}`}>
                {isLoading && (
                  <div className="flex flex-col items-center gap-2">
                    <LoadingSpinner />
                    {mode === 'compare' && compareStage && (
                      <p className="text-sm text-violet-200">
                        {compareStage === 'western' && 'Generating Western reading (1 of 3)…'}
                        {compareStage === 'vedic' && 'Generating Vedic reading (2 of 3)…'}
                        {compareStage === 'comparing' && 'Comparing the two readings (3 of 3)…'}
                      </p>
                    )}
                  </div>
                )}
                {error && <div className="text-center text-red-300 bg-red-500/10 border border-red-500/30 p-4 rounded-xl">{error}</div>}

                {combined && !isLoading && (
                  <nav className="sticky top-3 z-20 mb-6 flex justify-center no-print" aria-label="Combined report sections">
                    <div className="glass-strong border border-violet-500/25 rounded-full px-2 py-1 flex gap-1 shadow-lg">
                      <a href="#compare-western" className="px-4 py-1.5 rounded-full text-sm font-semibold text-indigo-200 hover:bg-white/[0.08] transition-colors">Western</a>
                      <a href="#compare-vedic" className="px-4 py-1.5 rounded-full text-sm font-semibold text-amber-200 hover:bg-white/[0.08] transition-colors">Vedic</a>
                      <a href="#compare-comparison" className="px-4 py-1.5 rounded-full text-sm font-semibold text-violet-200 hover:bg-white/[0.08] transition-colors">Comparison</a>
                    </div>
                  </nav>
                )}

                <div ref={reportRef}>
                  {horoscope && <HoroscopeDisplay horoscopeData={horoscope} />}
                  {compatibilityResult && <CompatibilityDisplay data={compatibilityResult} isVedic={isVedic} />}
                  {combined && (
                    <>
                      <div id="compare-western" className="scroll-mt-24">
                        <HoroscopeDisplay horoscopeData={combined.western} chartIdPrefix="western-" />
                      </div>
                      <div id="compare-vedic" className="mt-10 scroll-mt-24">
                        <HoroscopeDisplay horoscopeData={combined.vedic} chartIdPrefix="vedic-" />
                      </div>
                      <div id="compare-comparison" className="mt-10 scroll-mt-24">
                        <SystemComparisonDisplay comparison={combined.comparison} />
                      </div>
                    </>
                  )}
                </div>

                {(horoscope || compatibilityResult || combined) && !isLoading && (
                  <div className="mt-8 flex flex-wrap items-center justify-center gap-3 no-print">
                    {horoscope && (
                      <button
                        onClick={handlePrint}
                        className={`inline-flex items-center justify-center gap-2 font-semibold py-2.5 px-6 rounded-full transition-all transform active:scale-95 shadow-lg ${theme.btnPrimary} ${theme.glow}`}
                      >
                        <DownloadIcon className="w-5 h-5" />
                        Print / Save as PDF
                      </button>
                    )}
                    <button
                      onClick={handleSaveReport}
                      className={`inline-flex items-center justify-center gap-2 font-semibold py-2.5 px-6 rounded-full transition-all transform active:scale-95 shadow-lg ${theme.btnPrimary} ${theme.glow}`}
                      title="Saves the HTML report and the Q&A transcript"
                    >
                      <DownloadIcon className="w-5 h-5" />
                      Save Report (HTML + Q&A)
                    </button>
                  </div>
                )}

                {(horoscope || compatibilityResult || combined) && !isLoading && (
                  <div className="mt-8 w-full chatbot-container no-print">
                    {isPro ? (
                      <Chatbot context={combined || horoscope || compatibilityResult!} isVedic={isVedic} onMessagesChange={setChatMessages} />
                    ) : (
                      <div className="glass-strong rounded-2xl border border-amber-400/20 p-6 text-center">
                        <p className="font-serif text-lg text-white mb-2">Ask the AI Astrologer</p>
                        <p className="text-slate-400 text-sm mb-4">Chat with your chart and get answers to any question.</p>
                        <button
                          onClick={() => setUpgradeFeature('AI Astrologer Chat')}
                          className="px-6 py-2.5 rounded-full bg-gradient-to-r from-amber-500 to-orange-500 text-white font-semibold hover:from-amber-400 hover:to-orange-400 transition-all"
                        >
                          Unlock with Pro
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </main>
      </div>

      {isAdmin && (
        <div className="fixed top-4 right-4 z-40 px-3 py-1.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200 text-xs font-semibold shadow-lg">
          ✦ Developer Mode
        </div>
      )}

      <UpgradeModal
        open={upgradeFeature !== null}
        onClose={() => setUpgradeFeature(null)}
        onUpgrade={handleUpgrade}
        onAdminUnlock={handleAdminVerify}
        feature={upgradeFeature || undefined}
      />
    </>
  );
};

export default App;
