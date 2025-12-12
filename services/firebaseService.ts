import { initializeApp } from "firebase/app";
import { SavedProfile } from "@/types";
import { getAuth, signInAnonymously, onAuthStateChanged, User } from "firebase/auth";
import { getFirestore, collection, doc, setDoc, getDocs, query, where, deleteDoc } from "firebase/firestore";

// Firebase config will be injected from environment variables (Vite prefixes)
const firebaseConfig = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

// Lazy init variables
let app: any;
let auth: any;
let db: any;

const getServices = () => {
    if (auth && db) return { auth, db };

    if (!firebaseConfig.apiKey) {
        throw new Error("Missing Firebase configuration. Please check your .env.local file.");
    }

    app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    db = getFirestore(app);
    return { auth, db };
};

export const ensureUser = async (): Promise<User> => {
    const { auth } = getServices();
    return new Promise((resolve, reject) => {
        onAuthStateChanged(auth, async (user) => {
            if (user) {
                resolve(user);
            } else {
                try {
                    const cred = await signInAnonymously(auth);
                    resolve(cred.user);
                } catch (e) {
                    reject(e);
                }
            }
        });
    });
};

export const getUserProfiles = async (uid: string): Promise<SavedProfile[]> => {
    const { db } = getServices();
    const q = query(collection(db, "profiles"), where("uid", "==", uid));
    const snapshot = await getDocs(q);
    const profiles: SavedProfile[] = [];
    snapshot.forEach((docSnap) => {
        profiles.push(docSnap.data() as SavedProfile);
    });
    return profiles;
};

export const saveUserProfile = async (uid: string, profile: SavedProfile) => {
    const { db } = getServices();
    const profilesRef = collection(db, "profiles");
    // Use composite id: uid + name + system to store Western/Vedic separately
    const system = profile.data?.astrologySystem || 'Unknown';
    const docId = `${uid}_${profile.name}_${system}`;
    console.log("Saving profile with docId:", docId, "System:", system);
    const docRef = doc(profilesRef, docId);

    // Add timeout to detect hanging writes like network blocks
    const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error("Firestore write timed out - Check your network connection")), 5000)
    );

    await Promise.race([
        setDoc(docRef, { ...profile, uid }),
        timeoutPromise
    ]);
};

export const clearUserProfiles = async (uid: string) => {
    const { db } = getServices();
    const q = query(collection(db, "profiles"), where("uid", "==", uid));
    const snapshot = await getDocs(q);
    for (const d of snapshot.docs) {
        await deleteDoc(d.ref);
    }
};

export const getAllProfiles = async (): Promise<SavedProfile[]> => {
    const { db } = getServices();
    const profilesRef = collection(db, "profiles");
    const snapshot = await getDocs(profilesRef);
    const profiles: SavedProfile[] = [];
    snapshot.forEach((docSnap) => {
        profiles.push(docSnap.data() as SavedProfile);
    });
    return profiles;
};
