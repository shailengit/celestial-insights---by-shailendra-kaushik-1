import { SavedProfile } from "../types";

// Reads profiles from the old IndexedDB (browser) storage and imports them
// into the SQLite backend. Clears IndexedDB after a successful migration so
// it does not run again.

const DB_NAME = "CelestialInsightsDB";
const STORE_NAME = "profiles";
const DB_VERSION = 1;

function openIndexedDB(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

async function readIndexedDBProfiles(): Promise<SavedProfile[]> {
    const db = await openIndexedDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.getAll();
        req.onsuccess = () => resolve(req.result as SavedProfile[]);
        req.onerror = () => reject(req.error);
    });
}

async function clearIndexedDB(): Promise<void> {
    const db = await openIndexedDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.clear();
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
    });
}

/**
 * Migrate any profiles still stored in IndexedDB into the SQLite backend.
 * Skips profiles that already exist in the backend (same name + system) so
 * running this repeatedly does not create duplicates.
 * Returns the number of profiles migrated (0 if none or already migrated).
 */
export async function migrateIndexedDBProfiles(): Promise<number> {
    let profiles: SavedProfile[] = [];
    try {
        profiles = await readIndexedDBProfiles();
    } catch (e) {
        console.warn('No IndexedDB profiles to migrate:', e);
        return 0;
    }

    if (profiles.length === 0) return 0;

    // Load existing profiles so we don't insert duplicates.
    let existing: SavedProfile[] = [];
    try {
        const res = await fetch('/api/profiles');
        if (res.ok) existing = await res.json();
    } catch (e) {
        console.warn('Could not load existing profiles for deduplication:', e);
    }

    const alreadyExists = (p: SavedProfile) =>
        existing.some(e =>
            e.name.trim().toLowerCase() === p.name.trim().toLowerCase() &&
            e.data?.astrologySystem === p.data?.astrologySystem
        );

    let migrated = 0;
    for (const p of profiles) {
        if (alreadyExists(p)) {
            console.log('Skipping already-migrated profile:', p.name);
            continue;
        }
        try {
            const res = await fetch('/api/profiles', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(p),
            });
            if (res.ok) migrated++;
            else console.warn('Migration failed for profile', p.name, res.status);
        } catch (e) {
            console.error('Migration error for profile', p.name, e);
        }
    }

    // Safety: we intentionally do NOT clear IndexedDB automatically.
    // IndexedDB is kept as a durable backup so profiles can be re-imported
    // (dedupe skips ones already in the backend). Clearing is only safe once
    // the user confirms the SQLite copy is correct.
    console.log(`Migrated ${migrated} profile(s) from browser storage to SQLite.`);
    return migrated;
}
