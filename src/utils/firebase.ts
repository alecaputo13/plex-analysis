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
  where,
  writeBatch,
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

export interface UserProfile {
  email: string;
  username: string;
  displayName: string;
  photoURL: string;
}

export interface AppNotification {
  id: string;
  recipientEmail: string;
  senderUid: string;
  senderEmail: string;
  senderName: string;
  senderPhoto: string;
  type: 'reply' | 'mention';
  itemType: 'movie' | 'show';
  itemId: number;
  itemTitle: string;
  notePreview: string;
  read: boolean;
  createdAt: Date | null;
}

export function getProfileHandle(profile: UserProfile): string {
  return profile.username || profile.email;
}

export function subscribeToUserProfiles(
  onData: (profiles: UserProfile[]) => void
): () => void {
  const buildMerged = (fromDb: Map<string, UserProfile>): UserProfile[] => {
    const merged = new Map<string, UserProfile>();
    for (const email of BUILTIN_ALLOWED_EMAILS) {
      merged.set(email, {
        email,
        username: '',
        displayName: email.split('@')[0],
        photoURL: '',
      });
    }
    for (const [email, prof] of fromDb.entries()) {
      merged.set(email, prof);
    }
    return Array.from(merged.values());
  };

  return onSnapshot(
    collection(db, 'user_profiles'),
    (snap) => {
      const fromDb = new Map<string, UserProfile>();
      for (const d of snap.docs) {
        const data = d.data();
        const email = String(data.email || d.id).toLowerCase();
        fromDb.set(email, {
          email,
          username: String(data.username || ''),
          displayName: String(data.displayName || email.split('@')[0]),
          photoURL: String(data.photoURL || ''),
        });
      }
      onData(buildMerged(fromDb));
    },
    () => {
      onData(buildMerged(new Map()));
    }
  );
}

export async function saveUserProfile(user: User, username: string): Promise<void> {
  if (!user.email) return;
  const email = user.email.toLowerCase();
  const cleanUsername = username.trim().replace(/^@+/, '');
  await setDoc(doc(db, 'user_profiles', email), {
    email,
    username: cleanUsername,
    displayName: (user.displayName || email.split('@')[0] || 'User').slice(0, 100),
    photoURL: (user.photoURL || '').slice(0, 500),
    updatedAt: serverTimestamp(),
  });
}

export function subscribeToNotifications(
  userEmail: string,
  onData: (notifications: AppNotification[]) => void
): () => void {
  const email = userEmail.toLowerCase();
  const q = query(
    collection(db, 'notifications'),
    where('recipientEmail', '==', email)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: AppNotification[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            recipientEmail: String(data.recipientEmail || ''),
            senderUid: String(data.senderUid || ''),
            senderEmail: String(data.senderEmail || ''),
            senderName: String(data.senderName || 'Someone'),
            senderPhoto: String(data.senderPhoto || ''),
            type: (data.type === 'mention' ? 'mention' : 'reply') as 'reply' | 'mention',
            itemType: (data.itemType === 'show' ? 'show' : 'movie') as 'movie' | 'show',
            itemId: Number(data.itemId) || 0,
            itemTitle: String(data.itemTitle || ''),
            notePreview: String(data.notePreview || ''),
            read: Boolean(data.read),
            createdAt: data.createdAt instanceof Timestamp ? data.createdAt.toDate() : null,
          };
        })
        .toSorted((a, b) => (b.createdAt?.getTime() ?? Date.now()) - (a.createdAt?.getTime() ?? Date.now()));
      onData(list);
    },
    (err) => {
      console.error('Notifications listener error:', err);
    }
  );
}

export async function markNotificationRead(notifId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notifId), { read: true });
  } catch {
    // Ignore errors gracefully
  }
}

export async function markAllNotificationsRead(notifs: AppNotification[]): Promise<void> {
  const unread = notifs.filter((n) => !n.read);
  if (unread.length === 0) return;
  try {
    const batch = writeBatch(db);
    for (const n of unread) {
      batch.update(doc(db, 'notifications', n.id), { read: true });
    }
    await batch.commit();
  } catch {
    // Ignore errors gracefully
  }
}

export async function deleteNotification(notifId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'notifications', notifId));
  } catch {
    // Ignore errors gracefully
  }
}

export async function dispatchNoteNotifications(params: {
  itemType: 'movie' | 'show';
  itemId: number;
  itemTitle: string;
  noteText: string;
  existingNotes: MediaNote[];
  allProfiles: UserProfile[];
  user: User;
}): Promise<void> {
  const { itemType, itemId, itemTitle, noteText, existingNotes, allProfiles, user } = params;
  if (!user.email) return;
  const senderEmail = user.email.toLowerCase();

  // Determine sender display name (prefer their configured username if set, else displayName)
  const myProfile = allProfiles.find((p) => p.email === senderEmail);
  const senderName = (
    myProfile?.username ||
    user.displayName ||
    senderEmail.split('@')[0] ||
    'User'
  ).slice(0, 100);
  const senderPhoto = (user.photoURL || '').slice(0, 500);
  const preview = noteText.trim().slice(0, 200);
  const safeTitle = (itemTitle || (itemType === 'movie' ? 'Movie' : 'TV Show')).slice(0, 200);

  // 1. Thread participants (anyone who already left a note on this item, except sender)
  const recipients = new Map<string, 'reply' | 'mention'>();
  for (const n of existingNotes) {
    const email = (n.authorEmail || '').toLowerCase();
    if (email && email !== senderEmail) {
      recipients.set(email, 'reply');
    }
  }

  // 2. Explicit @mentions (matches @username or @email, case-insensitive)
  const mentionTokens = new Set<string>();
  const mentionRegex = /(?:^|\s)@([A-Za-z0-9._%+-]+(?:@[A-Za-z0-9.-]+\.[A-Za-z]{2,})?)/g;
  let match: RegExpExecArray | null;
  while ((match = mentionRegex.exec(noteText)) !== null) {
    mentionTokens.add(match[1].toLowerCase().replace(/[.,!?;:)]+$/, ''));
  }

  if (mentionTokens.size > 0) {
    for (const p of allProfiles) {
      if (p.email === senderEmail) continue;
      const uname = p.username.toLowerCase();
      if (mentionTokens.has(p.email) || (uname && mentionTokens.has(uname))) {
        recipients.set(p.email, 'mention');
      }
    }
  }

  if (recipients.size === 0) return;

  await Promise.all(
    Array.from(recipients.entries()).map(([recipientEmail, type]) =>
      addDoc(collection(db, 'notifications'), {
        recipientEmail,
        senderUid: user.uid,
        senderEmail,
        senderName,
        senderPhoto,
        type,
        itemType,
        itemId,
        itemTitle: safeTitle,
        notePreview: preview,
        read: false,
        createdAt: serverTimestamp(),
      }).catch(() => {})
    )
  );
}
