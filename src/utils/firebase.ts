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
  getDocs,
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
import {
  AccentColor,
  MediaRequest,
  RequestAction,
  RequestMediaType,
  RequestPriority,
  RequestStatus,
  ScratchpadItem,
  StreamingPlatform,
  ThemeMode,
  TvQualityMode,
} from '../types';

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
  itemType: 'movie' | 'show' | 'request';
  itemId: number;
  requestId?: string;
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
        const rawType = data.itemType;
        const itemType: 'movie' | 'show' | 'request' =
          rawType === 'show' ? 'show' : rawType === 'request' ? 'request' : 'movie';
        return {
          id: d.id,
          itemType,
          itemId: Number(data.itemId) || 0,
          requestId: typeof data.requestId === 'string' && data.requestId ? data.requestId : undefined,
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
  itemType: 'movie' | 'show' | 'request',
  itemId: number,
  text: string,
  user: User,
  requestId?: string
): Promise<void> {
  const clean = text.trim();
  if (!clean) return;
  const email = (user.email || '').toLowerCase();
  const displayName = (user.displayName || email.split('@')[0] || 'User').slice(0, 100);
  const photo = (user.photoURL || '').slice(0, 500);

  const payload: Record<string, unknown> = {
    itemType,
    itemId: itemType === 'request' ? 0 : itemId,
    text: clean.slice(0, 1000),
    authorUid: user.uid,
    authorName: displayName,
    authorEmail: email,
    authorPhoto: photo,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (itemType === 'request' && requestId) {
    payload.requestId = requestId.slice(0, 128);
  }
  await addDoc(collection(db, 'notes'), payload);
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
  animationsEnabled: boolean;
  hideEpisodeNames: boolean;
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
    if (typeof d.animationsEnabled === 'boolean') {
      out.animationsEnabled = d.animationsEnabled;
    }
    if (typeof d.hideEpisodeNames === 'boolean') {
      out.hideEpisodeNames = d.hideEpisodeNames;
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
      animationsEnabled: settings.animationsEnabled,
      hideEpisodeNames: settings.hideEpisodeNames,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Ignore sync errors gracefully
  }
}

export type PresenceActivityType = '' | 'movie' | 'show' | 'request';

export interface PresenceActivity {
  type: PresenceActivityType;
  id: string;
  title: string;
}

export interface UserProfile {
  email: string;
  username: string;
  displayName: string;
  photoURL: string;
  lastSeen?: Date | null;
  activityType?: PresenceActivityType;
  activityId?: string;
  activityTitle?: string;
}

export interface AppNotification {
  id: string;
  recipientEmail: string;
  senderUid: string;
  senderEmail: string;
  senderName: string;
  senderPhoto: string;
  type: 'reply' | 'mention' | 'status' | 'reminder';
  itemType: 'movie' | 'show' | 'request';
  itemId: number;
  requestId?: string;
  itemTitle: string;
  notePreview: string;
  remindAt?: string;
  read: boolean;
  createdAt: Date | null;
}

export function getLocalIsoDate(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function isValidIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function extractReminderDates(text: string): string[] {
  const dates = new Set<string>();
  const re = /(?:^|\s)@(\d{4}-\d{2}-\d{2})(?=$|\s|[.,!?;:)])/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (isValidIsoDate(m[1])) {
      dates.add(m[1]);
    }
  }
  return Array.from(dates);
}

export function getProfileHandle(profile: UserProfile): string {
  return profile.username || profile.email;
}

export function resolveUserDisplayName(
  email: string | null | undefined,
  fallbackName: string,
  allProfiles: UserProfile[]
): string {
  const cleanEmail = (email || '').trim().toLowerCase();
  if (cleanEmail) {
    const prof = allProfiles.find((p) => p.email === cleanEmail);
    if (prof?.username && prof.username.trim()) {
      return prof.username.trim();
    }
  }
  return fallbackName;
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
        lastSeen: null,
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
        const rawActType = String(data.activityType || '');
        const activityType: PresenceActivityType =
          rawActType === 'movie' || rawActType === 'show' || rawActType === 'request'
            ? rawActType
            : '';
        fromDb.set(email, {
          email,
          username: String(data.username || ''),
          displayName: String(data.displayName || email.split('@')[0]),
          photoURL: String(data.photoURL || ''),
          lastSeen: data.lastSeen instanceof Timestamp ? data.lastSeen.toDate() : null,
          activityType,
          activityId: String(data.activityId || ''),
          activityTitle: String(data.activityTitle || ''),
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
  if (cleanUsername) {
    const snap = await getDocs(collection(db, 'user_profiles'));
    const lowerTarget = cleanUsername.toLowerCase();
    for (const d of snap.docs) {
      if (d.id.toLowerCase() === email) continue;
      const existing = String(d.data().username || '').trim().toLowerCase();
      if (existing && existing === lowerTarget) {
        throw new Error(`Username "@${cleanUsername}" is already taken.`);
      }
    }
  }
  await setDoc(doc(db, 'user_profiles', email), {
    email,
    username: cleanUsername,
    displayName: (user.displayName || email.split('@')[0] || 'User').slice(0, 100),
    photoURL: (user.photoURL || '').slice(0, 500),
    lastSeen: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export async function touchUserPresence(
  user: User,
  activity?: PresenceActivity | null
): Promise<void> {
  if (!user.email) return;
  const email = user.email.toLowerCase();
  const ref = doc(db, 'user_profiles', email);
  const displayName = (user.displayName || email.split('@')[0] || 'User').slice(0, 100);
  const photoURL = (user.photoURL || '').slice(0, 500);
  const activityType: PresenceActivityType =
    activity && (activity.type === 'movie' || activity.type === 'show' || activity.type === 'request')
      ? activity.type
      : '';
  const activityId = activityType ? String(activity?.id || '').slice(0, 128) : '';
  const activityTitle = activityType ? String(activity?.title || '').slice(0, 200) : '';
  try {
    await updateDoc(ref, {
      displayName,
      photoURL,
      lastSeen: serverTimestamp(),
      activityType,
      activityId,
      activityTitle,
      updatedAt: serverTimestamp(),
    });
  } catch {
    await setDoc(
      ref,
      {
        email,
        username: '',
        displayName,
        photoURL,
        lastSeen: serverTimestamp(),
        activityType,
        activityId,
        activityTitle,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    ).catch(() => {});
  }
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
          const rawNotifType = data.type;
          const notifType: 'reply' | 'mention' | 'status' | 'reminder' =
            rawNotifType === 'mention'
              ? 'mention'
              : rawNotifType === 'status'
                ? 'status'
                : rawNotifType === 'reminder'
                  ? 'reminder'
                  : 'reply';
          const rawItemType = data.itemType;
          const itemType: 'movie' | 'show' | 'request' =
            rawItemType === 'show' ? 'show' : rawItemType === 'request' ? 'request' : 'movie';
          const rawRemindAt = typeof data.remindAt === 'string' && isValidIsoDate(data.remindAt) ? data.remindAt : undefined;
          return {
            id: d.id,
            recipientEmail: String(data.recipientEmail || ''),
            senderUid: String(data.senderUid || ''),
            senderEmail: String(data.senderEmail || ''),
            senderName: String(data.senderName || 'Someone'),
            senderPhoto: String(data.senderPhoto || ''),
            type: notifType,
            itemType,
            itemId: Number(data.itemId) || 0,
            requestId: typeof data.requestId === 'string' && data.requestId ? data.requestId : undefined,
            itemTitle: String(data.itemTitle || ''),
            notePreview: String(data.notePreview || ''),
            remindAt: rawRemindAt,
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

export async function deleteAllNotifications(notifs: AppNotification[]): Promise<void> {
  if (notifs.length === 0) return;
  try {
    for (let i = 0; i < notifs.length; i += 450) {
      const batch = writeBatch(db);
      for (const n of notifs.slice(i, i + 450)) {
        batch.delete(doc(db, 'notifications', n.id));
      }
      await batch.commit();
    }
  } catch {
    // Ignore errors gracefully
  }
}

export async function dispatchNoteNotifications(params: {
  itemType: 'movie' | 'show' | 'request';
  itemId: number;
  requestId?: string;
  ownerEmail?: string;
  itemTitle: string;
  noteText: string;
  existingNotes: MediaNote[];
  allProfiles: UserProfile[];
  user: User;
}): Promise<void> {
  const { itemType, itemId, requestId, ownerEmail, itemTitle, noteText, existingNotes, allProfiles, user } = params;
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
  const safeTitle = (
    itemTitle || (itemType === 'movie' ? 'Movie' : itemType === 'show' ? 'TV Show' : 'Request')
  ).slice(0, 200);

  // 1. Thread participants (anyone who already left a note on this item + request owner, except sender)
  const recipients = new Map<string, 'reply' | 'mention'>();
  if (ownerEmail) {
    const cleanOwner = ownerEmail.toLowerCase();
    if (cleanOwner && cleanOwner !== senderEmail) {
      recipients.set(cleanOwner, 'reply');
    }
  }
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

  const mentionedEmails = new Set<string>();
  if (mentionTokens.size > 0) {
    for (const p of allProfiles) {
      if (p.email === senderEmail) continue;
      const uname = p.username.toLowerCase();
      if (mentionTokens.has(p.email) || (uname && mentionTokens.has(uname))) {
        recipients.set(p.email, 'mention');
        mentionedEmails.add(p.email);
      }
    }
  }

  // 3. Scheduled date reminders (@YYYY-MM-DD): notify author + anyone explicitly @tagged in the same note
  const reminderDates = extractReminderDates(noteText);
  const writes: Promise<unknown>[] = [];

  for (const [recipientEmail, type] of recipients.entries()) {
    const payload: Record<string, unknown> = {
      recipientEmail,
      senderUid: user.uid,
      senderEmail,
      senderName,
      senderPhoto,
      type,
      itemType,
      itemId: itemType === 'request' ? 0 : itemId,
      itemTitle: safeTitle,
      notePreview: preview,
      read: false,
      createdAt: serverTimestamp(),
    };
    if (itemType === 'request' && requestId) {
      payload.requestId = requestId.slice(0, 128);
    }
    writes.push(addDoc(collection(db, 'notifications'), payload).catch(() => {}));
  }

  if (reminderDates.length > 0) {
    const reminderRecipients = new Set<string>([senderEmail, ...mentionedEmails]);
    for (const remindAt of reminderDates) {
      for (const recipientEmail of reminderRecipients) {
        const payload: Record<string, unknown> = {
          recipientEmail,
          senderUid: user.uid,
          senderEmail,
          senderName,
          senderPhoto,
          type: 'reminder',
          itemType,
          itemId: itemType === 'request' ? 0 : itemId,
          itemTitle: safeTitle,
          notePreview: preview,
          remindAt,
          read: false,
          createdAt: serverTimestamp(),
        };
        if (itemType === 'request' && requestId) {
          payload.requestId = requestId.slice(0, 128);
        }
        writes.push(addDoc(collection(db, 'notifications'), payload).catch(() => {}));
      }
    }
  }

  if (writes.length === 0) return;
  await Promise.all(writes);
}

export interface MediaRequestInput {
  mediaType: RequestMediaType;
  title: string;
  platform: StreamingPlatform;
  platformUrl: string;
  tmdbUrl: string;
  tmdbId: string;
  priority: RequestPriority;
  languages: string[];
  action: RequestAction;
  seasons: number[];
}

export function subscribeToAllRequests(
  onData: (requests: MediaRequest[]) => void
): () => void {
  return onSnapshot(
    collection(db, 'requests'),
    (snap) => {
      const list: MediaRequest[] = snap.docs
        .map((d) => {
          const data = d.data();
          const mediaType: RequestMediaType = data.mediaType === 'show' ? 'show' : 'movie';
          const validPlatforms: StreamingPlatform[] = [
            'netflix',
            'prime',
            'apple',
            'disney',
            'nowtv',
            'raiplay',
            'none',
          ];
          const platform: StreamingPlatform = validPlatforms.includes(data.platform) ? data.platform : 'none';
          const validPriorities: RequestPriority[] = ['low', 'medium', 'high'];
          const priority: RequestPriority = validPriorities.includes(data.priority) ? data.priority : 'medium';
          const action: RequestAction = data.action === 'replace' ? 'replace' : 'new';
          const validStatuses: RequestStatus[] = ['OPEN', 'IN_PROGRESS', 'DONE', 'ARCHIVED'];
          const status: RequestStatus = validStatuses.includes(data.status) ? data.status : 'OPEN';
          return {
            id: d.id,
            mediaType,
            title: String(data.title || ''),
            platform,
            platformUrl: String(data.platformUrl || ''),
            tmdbUrl: String(data.tmdbUrl || ''),
            tmdbId: String(data.tmdbId || ''),
            priority,
            languages: Array.isArray(data.languages) ? data.languages.map((l: unknown) => String(l)) : [],
            action,
            seasons: Array.isArray(data.seasons)
              ? data.seasons.map((s: unknown) => Number(s)).filter((n: number) => Number.isInteger(n) && n >= 0 && n <= 30)
              : [],
            status,
            authorUid: String(data.authorUid || ''),
            authorEmail: String(data.authorEmail || ''),
            authorName: String(data.authorName || 'User'),
            authorPhoto: String(data.authorPhoto || ''),
            assigneeEmail: String(data.assigneeEmail || '').toLowerCase(),
            assigneeName: String(data.assigneeName || ''),
            assigneePhoto: String(data.assigneePhoto || ''),
            createdAt: data.createdAt instanceof Timestamp ? data.createdAt.toDate() : null,
            updatedAt: data.updatedAt instanceof Timestamp ? data.updatedAt.toDate() : null,
            completedAt: data.completedAt instanceof Timestamp ? data.completedAt.toDate() : null,
          };
        })
        .toSorted((a, b) => (b.createdAt?.getTime() ?? Date.now()) - (a.createdAt?.getTime() ?? Date.now()));
      onData(list);
    },
    (err) => {
      console.error('Requests listener error:', err);
    }
  );
}

export async function createMediaRequest(
  input: MediaRequestInput,
  allProfiles: UserProfile[],
  user: User
): Promise<string> {
  const email = (user.email || '').toLowerCase();
  const myProfile = allProfiles.find((p) => p.email === email);
  const authorName = (myProfile?.username || user.displayName || email.split('@')[0] || 'User').slice(0, 100);
  const authorPhoto = (user.photoURL || '').slice(0, 500);

  const ref = await addDoc(collection(db, 'requests'), {
    mediaType: input.mediaType,
    title: input.title.trim().slice(0, 200),
    platform: input.platform,
    platformUrl: input.platformUrl.trim().slice(0, 1000),
    tmdbUrl: input.tmdbUrl.trim().slice(0, 500),
    tmdbId: input.tmdbId.trim().slice(0, 32),
    priority: input.priority,
    languages: input.languages.slice(0, 2),
    action: input.action,
    seasons: input.mediaType === 'show' ? input.seasons.slice().sort((a, b) => a - b) : [],
    status: 'OPEN',
    authorUid: user.uid,
    authorEmail: email,
    authorName,
    authorPhoto,
    assigneeEmail: '',
    assigneeName: '',
    assigneePhoto: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export async function updateMediaRequest(
  existing: MediaRequest,
  input: MediaRequestInput,
  allProfiles: UserProfile[],
  user: User
): Promise<void> {
  const email = (user.email || '').toLowerCase();
  const isOwner = existing.authorUid === user.uid;
  const myProfile = allProfiles.find((p) => p.email === email);
  const authorName = isOwner
    ? (myProfile?.username || user.displayName || email.split('@')[0] || 'User').slice(0, 100)
    : existing.authorName;
  const authorPhoto = isOwner ? (user.photoURL || '').slice(0, 500) : existing.authorPhoto;

  await updateDoc(doc(db, 'requests', existing.id), {
    title: input.title.trim().slice(0, 200),
    platform: input.platform,
    platformUrl: input.platformUrl.trim().slice(0, 1000),
    tmdbUrl: input.tmdbUrl.trim().slice(0, 500),
    tmdbId: input.tmdbId.trim().slice(0, 32),
    priority: input.priority,
    languages: input.languages.slice(0, 2),
    action: input.action,
    seasons: existing.mediaType === 'show' ? input.seasons.slice().sort((a, b) => a - b) : [],
    authorName,
    authorPhoto,
    updatedAt: serverTimestamp(),
  });
}

function formatStatusLabel(st: RequestStatus): string {
  if (st === 'OPEN') return 'Open';
  if (st === 'IN_PROGRESS') return 'In Progress';
  if (st === 'DONE') return 'Done';
  return 'Archived';
}

export async function updateMediaRequestStatus(params: {
  request: MediaRequest;
  nextStatus: RequestStatus;
  allProfiles: UserProfile[];
  user: User;
}): Promise<void> {
  const { request, nextStatus, allProfiles, user } = params;
  if (request.status === nextStatus) return;

  const senderEmail = (user.email || '').toLowerCase();
  const myProfile = allProfiles.find((p) => p.email === senderEmail);
  const senderName = (
    myProfile?.username ||
    user.displayName ||
    senderEmail.split('@')[0] ||
    'User'
  ).slice(0, 100);
  const senderPhoto = (user.photoURL || '').slice(0, 500);

  const updatePayload: Record<string, unknown> = {
    status: nextStatus,
    updatedAt: serverTimestamp(),
  };

  if (nextStatus === 'DONE') {
    updatePayload.completedAt = serverTimestamp();
  } else if (request.status === 'DONE') {
    updatePayload.completedAt = null;
  }

  // Moving to IN_PROGRESS or DONE automatically assigns the request to the acting user;
  // moving back to OPEN or ARCHIVED preserves whatever assignee is already set.
  if (nextStatus === 'IN_PROGRESS' || nextStatus === 'DONE') {
    updatePayload.assigneeEmail = senderEmail;
    updatePayload.assigneeName = senderName;
    updatePayload.assigneePhoto = senderPhoto;
  }

  await updateDoc(doc(db, 'requests', request.id), updatePayload);

  // Only notify the requester when a request is completed (DONE) or ARCHIVED
  if (nextStatus !== 'DONE' && nextStatus !== 'ARCHIVED') return;

  const ownerEmail = (request.authorEmail || '').toLowerCase();
  if (!senderEmail || !ownerEmail || senderEmail === ownerEmail) return;

  await addDoc(collection(db, 'notifications'), {
    recipientEmail: ownerEmail,
    senderUid: user.uid,
    senderEmail,
    senderName,
    senderPhoto,
    type: 'status',
    itemType: 'request',
    itemId: 0,
    requestId: request.id.slice(0, 128),
    itemTitle: request.title.slice(0, 200),
    notePreview: formatStatusLabel(nextStatus),
    read: false,
    createdAt: serverTimestamp(),
  }).catch(() => {});
}

export async function updateMediaRequestAssignee(
  requestId: string,
  profile: UserProfile | null
): Promise<void> {
  if (!profile) {
    await updateDoc(doc(db, 'requests', requestId), {
      assigneeEmail: '',
      assigneeName: '',
      assigneePhoto: '',
      updatedAt: serverTimestamp(),
    });
    return;
  }
  const email = profile.email.toLowerCase();
  const name = (profile.username || profile.displayName || email.split('@')[0] || 'User').slice(0, 100);
  const photo = (profile.photoURL || '').slice(0, 500);
  await updateDoc(doc(db, 'requests', requestId), {
    assigneeEmail: email,
    assigneeName: name,
    assigneePhoto: photo,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteMediaRequest(requestId: string): Promise<void> {
  await deleteDoc(doc(db, 'requests', requestId));
}

export interface ScratchpadImageRecord {
  dataUrl: string;
  width: number;
  height: number;
}

export async function loadUserScratchpad(uid: string): Promise<ScratchpadItem[]> {
  const snap = await getDoc(doc(db, 'user_scratchpads', uid));
  if (!snap.exists()) return [];
  const data = snap.data();
  return Array.isArray(data.items) ? (data.items as ScratchpadItem[]) : [];
}

export async function saveUserScratchpad(uid: string, items: ScratchpadItem[]): Promise<void> {
  const clean = items.slice(0, 500).map((it) => {
    const out: Record<string, unknown> = {
      id: it.id,
      type: it.type,
      x: Math.round(it.x),
      y: Math.round(it.y),
      width: Math.round(it.width),
      zIndex: it.zIndex,
    };
    if (it.height !== undefined) out.height = Math.round(it.height);
    if (it.text !== undefined) out.text = it.text;
    if (it.color !== undefined) out.color = it.color;
    if (it.fontSize !== undefined) out.fontSize = it.fontSize;
    if (it.imageId !== undefined) out.imageId = it.imageId;
    if (it.naturalWidth !== undefined) out.naturalWidth = it.naturalWidth;
    if (it.naturalHeight !== undefined) out.naturalHeight = it.naturalHeight;
    return out;
  });
  await setDoc(doc(db, 'user_scratchpads', uid), {
    items: clean,
    updatedAt: serverTimestamp(),
  });
}

export async function loadScratchpadImages(uid: string): Promise<Record<string, ScratchpadImageRecord>> {
  const snap = await getDocs(collection(db, 'user_scratchpads', uid, 'images'));
  const out: Record<string, ScratchpadImageRecord> = {};
  snap.forEach((d) => {
    const data = d.data();
    if (typeof data.dataUrl === 'string') {
      out[d.id] = {
        dataUrl: data.dataUrl,
        width: typeof data.width === 'number' ? data.width : 400,
        height: typeof data.height === 'number' ? data.height : 300,
      };
    }
  });
  return out;
}

export async function saveScratchpadImage(
  uid: string,
  imageId: string,
  dataUrl: string,
  width: number,
  height: number
): Promise<void> {
  await setDoc(doc(db, 'user_scratchpads', uid, 'images', imageId), {
    dataUrl,
    width: Math.max(1, Math.min(4096, Math.round(width))),
    height: Math.max(1, Math.min(4096, Math.round(height))),
    createdAt: serverTimestamp(),
  });
}

export async function deleteScratchpadImage(uid: string, imageId: string): Promise<void> {
  await deleteDoc(doc(db, 'user_scratchpads', uid, 'images', imageId)).catch(() => {});
}
