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
  Timestamp,
  updateDoc,
} from 'firebase/firestore';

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
