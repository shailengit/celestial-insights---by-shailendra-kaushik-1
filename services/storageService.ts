import { SavedProfile } from "@/types";

const API_BASE = '/api';

class StorageService {
    async getUserProfiles(): Promise<SavedProfile[]> {
        const res = await fetch(`${API_BASE}/profiles`);
        if (!res.ok) throw new Error('Failed to fetch profiles');
        return res.json();
    }

    async saveUserProfile(profile: SavedProfile): Promise<void> {
        const res = await fetch(`${API_BASE}/profiles`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(profile),
        });
        if (!res.ok) throw new Error('Failed to save profile');
    }

    async deleteUserProfile(name: string, system: string): Promise<void> {
        const profiles = await this.getUserProfiles();
        const match = profiles.find(p => p.name === name && p.data?.astrologySystem === system);
        if (match?.id) {
            await fetch(`${API_BASE}/profiles/${match.id}`, { method: 'DELETE' });
        }
    }

    async clearAllProfiles(): Promise<void> {
        await fetch(`${API_BASE}/profiles`, { method: 'DELETE' });
    }
}

export const storageService = new StorageService();
