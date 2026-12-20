import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getFirestore,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { AccentColor, ThemeMode, TvQualityMode } from '../types';

const firebaseConfig = {
  apiKey: 'AIzaSyArdMzW9Q8ci1vfFR1nfj6k-l1RWQIcP4w',
  authDomain: 'plex-analytics-ale.firebaseapp.com',
  projectId: 'plex-analytics-ale',
  storageBucket: 'plex-analytics-ale.firebasestorage.app',
  messagingSenderId: '936779718420',
  appId: '1:936779718420:web:4b54c8765cbe911180ac01',
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

export const ADMIN_EMAIL = 'alecaputo97@hotmail.it';
const BUILTIN_ALLOWED_EMAILS = new Set([
  'alecaputo97@hotmail.it',
  'lucadebernardi97@gmail.com',
]);

export interface MediaNote {
  id: string;
  itemType: 'movie' | 'show';
  itemId: number;
  text: string;
  authorUid: string;
  authorName: string;
  authorEmail: string;
  authorPhoto: string;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export type AuthUser = User;

export function observeAuth(cb: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, cb);
}

export async function checkUserAllowed(user: User | null): Promise<boolean> {
  if (!user || !user.email || !user.emailVerified) return false;
  const email = user.email.toLowerCase();
  if (BUILTIN_ALLOWED_EMAILS.has(email)) return true;
  try {
    const snap = await getDoc(doc(db, 'allowed_users', email));
    return snap.exists();
  } catch {
    return false;
  }
}

export function isAdminUser(user: User | null): boolean {
  return Boolean(user?.email && user.email.toLowerCase() === ADMIN_EMAIL);
}

export async function signInWithGoogle(): Promise<User> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const result = await signInWithPopup(auth, provider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export function subscribeToAllNotes(
  onData: (notes: MediaNote[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(collection(db, 'notes'), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snapshot) => {
      const notes: MediaNote[] = snapshot.docs.map((d) => {
        const data = d.data();
        const createdTs = data.createdAt instanceof Timestamp ? data.createdAt.toDate() : null;
        const updatedTs = data.updatedAt instanceof Timestamp ? data.updatedAt.toDate() : null;
        return {
          id: d.id,
          itemType: data.itemType === 'show' ? 'show' : 'movie',
          itemId: Number(data.itemId) || 0,
          text: String(data.text || ''),
          authorUid: String(data.authorUid || ''),
          authorName: String(data.authorName || 'User'),
          authorEmail: String(data.authorEmail || ''),
          authorPhoto: String(data.authorPhoto || ''),
          createdAt: createdTs,
          updatedAt: updatedTs,
        };
      });
      onData(notes);
    },
    (err) => {
      onError?.(err);
    }
  );
}

export async function addMediaNote(
  itemType: 'movie' | 'show',
  itemId: number,
  text: string,
  user: User
): Promise<void> {
  const clean = text.trim();
  if (!clean) return;
  const email = (user.email || '').toLowerCase();
  const displayName = (user.displayName || email.split('@')[0] || 'User').slice(0, 100);
  const photo = (user.photoURL || '').slice(0, 500);

  await addDoc(collection(db, 'notes'), {
    itemType,
    itemId,
    text: clean.slice(0, 1000),
    authorUid: user.uid,
    authorName: displayName,
    authorEmail: email,
    authorPhoto: photo,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export async function updateMediaNote(noteId: string, text: string, user: User): Promise<void> {
  const clean = text.trim();
  if (!clean) return;
  const email = (user.email || '').toLowerCase();
  const displayName = (user.displayName || email.split('@')[0] || 'User').slice(0, 100);
  const photo = (user.photoURL || '').slice(0, 500);

  await updateDoc(doc(db, 'notes', noteId), {
    text: clean.slice(0, 1000),
    authorName: displayName,
    authorPhoto: photo,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteMediaNote(noteId: string): Promise<void> {
  await deleteDoc(doc(db, 'notes', noteId));
}

export interface UserProfileSettings {
  themeMode: ThemeMode;
  accent: AccentColor;
  ignoreSpecials: boolean;
  tvQualityMode: TvQualityMode;
  plexServerId: string;
}

export async function loadUserSettings(uid: string): Promise<Partial<UserProfileSettings> | null> {
  try {
    const snap = await getDoc(doc(db, 'user_settings', uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    const out: Partial<UserProfileSettings> = {};
    if (d.themeMode === 'auto' || d.themeMode === 'dark' || d.themeMode === 'light') {
      out.themeMode = d.themeMode;
    }
    const validAccents: AccentColor[] = [
      'amber', 'blue', 'emerald', 'violet', 'rose', 'coral', 'teal', 'indigo', 'fuchsia', 'mono',
    ];
    if (typeof d.accent === 'string' && validAccents.includes(d.accent as AccentColor)) {
      out.accent = d.accent as AccentColor;
    }
    if (typeof d.ignoreSpecials === 'boolean') {
      out.ignoreSpecials = d.ignoreSpecials;
    }
    if (d.tvQualityMode === 'mixed' || d.tvQualityMode === 'min' || d.tvQualityMode === 'max') {
      out.tvQualityMode = d.tvQualityMode;
    }
    if (typeof d.plexServerId === 'string') {
      out.plexServerId = d.plexServerId.slice(0, 128);
    }
    return out;
  } catch {
    return null;
  }
}

export async function saveUserSettings(uid: string, settings: UserProfileSettings): Promise<void> {
  try {
    await setDoc(doc(db, 'user_settings', uid), {
      themeMode: settings.themeMode,
      accent: settings.accent,
      ignoreSpecials: settings.ignoreSpecials,
      tvQualityMode: settings.tvQualityMode,
      plexServerId: (settings.plexServerId || '').slice(0, 128),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Ignore sync errors gracefully
  }
}

export function subscribeToUserNoteReads(
  uid: string,
  onData: (readAt: Record<string, number>) => void
): () => void {
  return onSnapshot(
    doc(db, 'user_note_reads', uid),
    (snap) => {
      if (!snap.exists()) {
        onData({});
        return;
      }
      const raw = snap.data()?.readAt;
      if (raw && typeof raw === 'object') {
        const clean: Record<string, number> = {};
        for (const [k, v] of Object.entries(raw)) {
          if (typeof v === 'number' && Number.isFinite(v)) {
            clean[k] = v;
          }
        }
        onData(clean);
      } else {
        onData({});
      }
    },
    () => {
      onData({});
    }
  );
}

export async function markItemNotesRead(
  uid: string,
  currentReadAt: Record<string, number>,
  itemKey: string,
  timestampMs: number
): Promise<void> {
  try {
    await setDoc(doc(db, 'user_note_reads', uid), {
      readAt: {
        ...currentReadAt,
        [itemKey]: timestampMs,
      },
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Ignore sync errors gracefully
  }
}
