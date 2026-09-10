import React, { useEffect, useState } from 'react';
import { storageService } from '../services/storageService';
import { migrateIndexedDBProfiles } from '../services/migrationService';
import { SavedProfile } from '../types';

export const AdminDashboard: React.FC = () => {
    const [profiles, setProfiles] = useState<SavedProfile[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [migrating, setMigrating] = useState(false);
    const [migrateMsg, setMigrateMsg] = useState<string | null>(null);

    const fetchStats = async () => {
        try {
            const data = await storageService.getUserProfiles();
            setProfiles(data);
        } catch (err) {
            console.error("Failed to fetch profiles for admin:", err);
            setError("Failed to load dashboard data. Ensure you have proper permissions.");
        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => {
        fetchStats();
    }, []);

    const handleMigrate = async () => {
        setMigrating(true);
        setMigrateMsg(null);
        try {
            const count = await migrateIndexedDBProfiles();
            setMigrateMsg(count > 0
                ? `Imported ${count} profile(s) from browser storage.`
                : 'No browser-stored profiles found to import.');
            await fetchStats();
        } catch (err) {
            setMigrateMsg('Migration failed. Is the backend server running?');
        } finally {
            setMigrating(false);
        }
    };

    if (isLoading) return <div className="text-center p-8 text-slate-400">Loading Dashboard...</div>;
    if (error) return <div className="text-center p-8 text-red-500">{error}</div>;

    // Safe Filter for valid profiles (must have data property or be migrated)
    const validProfiles = profiles.filter(p => p && p.data);

    // Calculate Stats
    const totalUsers = validProfiles.length;
    const vedicCount = validProfiles.filter(p => p.data.astrologySystem === 'Vedic').length;
    const westernCount = validProfiles.filter(p => p.data.astrologySystem === 'Western').length;
    const vedicPercentage = totalUsers ? Math.round((vedicCount / totalUsers) * 100) : 0;

    // Sort by recent? Firestore doesn't inherently give timestamp in simple object unless we added it.
    // Assuming we can just list them. We didn't explicitly save a timestamp field in the previous refactor
    // (except maybe implicitly in firestore metadata, but we're just reading .data()).
    // We'll just list the last 5 fetched.

    return (
        <div className="glass-strong border border-indigo-500/20 rounded-2xl p-6 shadow-2xl space-y-8 animate-fade-in text-slate-200">
            <h2 className="font-display text-3xl font-semibold text-transparent bg-clip-text bg-gradient-to-r from-amber-200 via-yellow-200 to-orange-200">
                Admin Dashboard
            </h2>

            <div className="flex flex-wrap items-center gap-3">
                <button
                    onClick={handleMigrate}
                    disabled={migrating}
                    className="text-xs px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-semibold disabled:opacity-50"
                >
                    {migrating ? 'Importing...' : 'Import browser profiles'}
                </button>
                {migrateMsg && <span className="text-xs text-slate-400">{migrateMsg}</span>}
            </div>

            {/* Key Metrics Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="bg-slate-800 p-6 rounded-lg border border-slate-700 text-center">
                    <p className="text-slate-400 text-sm uppercase tracking-wider mb-2">Total Profiles</p>
                    <p className="text-4xl font-bold text-white">{totalUsers}</p>
                    {profiles.length > totalUsers && (
                        <p className="text-xs text-red-400 mt-2">({profiles.length - totalUsers} legacy profiles excluded)</p>
                    )}
                </div>
                <div className="bg-slate-800 p-6 rounded-lg border border-slate-700 text-center">
                    <p className="text-slate-400 text-sm uppercase tracking-wider mb-2">Vedic Usage</p>
                    <p className="text-4xl font-bold text-amber-500">{vedicCount}</p>
                    <p className="text-xs text-slate-500 mt-1">{vedicPercentage}% of total</p>
                </div>
                <div className="bg-slate-800 p-6 rounded-lg border border-slate-700 text-center">
                    <p className="text-slate-400 text-sm uppercase tracking-wider mb-2">Western Usage</p>
                    <p className="text-4xl font-bold text-indigo-400">{westernCount}</p>
                    <p className="text-xs text-slate-500 mt-1">{100 - vedicPercentage}% of total</p>
                </div>
            </div>

            {/* Visual Bar */}
            <div className="space-y-2">
                <div className="flex justify-between text-xs text-slate-400">
                    <span>Vedic ({vedicPercentage}%)</span>
                    <span>Western ({100 - vedicPercentage}%)</span>
                </div>
                <div className="h-4 w-full bg-slate-800 rounded-full overflow-hidden flex">
                    <div style={{ width: `${vedicPercentage}%` }} className="bg-amber-500 h-full transition-all duration-1000"></div>
                    <div style={{ width: `${100 - vedicPercentage}%` }} className="bg-indigo-500 h-full transition-all duration-1000"></div>
                </div>
            </div>

            {/* Recent Profiles List */}
            <div className="bg-slate-800/50 rounded-lg border border-slate-700 p-4">
                <h3 className="text-lg font-semibold text-slate-300 mb-4">Recent Profiles</h3>
                <div className="space-y-3 max-h-64 overflow-y-auto pr-2 custom-scrollbar">
                    {validProfiles.slice(0, 10).map((p, i) => (
                        <div key={i} className="flex justify-between items-center bg-slate-800 p-3 rounded border border-slate-700">
                            <div>
                                <p className="font-medium text-slate-200">{p.name}</p>
                                <p className="text-xs text-slate-500">{p.data.location}</p>
                            </div>
                            <span className={`text-xs px-2 py-1 rounded-full border ${p.data.astrologySystem === 'Vedic' ? 'bg-amber-900/30 border-amber-800 text-amber-500' : 'bg-indigo-900/30 border-indigo-800 text-indigo-400'}`}>
                                {p.data.astrologySystem}
                            </span>
                        </div>
                    ))}
                    {validProfiles.length === 0 && <p className="text-center text-slate-500 italic">No profiles found.</p>}
                </div>
            </div>

            <style>
                {`
        @keyframes fade-in {
          from { opacity: 0; transform: translateY(10px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .animate-fade-in {
          animation: fade-in 0.5s ease-out forwards;
        }
        /* Custom scrollbar for dark theme */
        .custom-scrollbar::-webkit-scrollbar {
          width: 8px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: #1e293b; 
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: #475569; 
          border-radius: 4px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background: #64748b; 
        }
      `}
            </style>
        </div>
    );
};
