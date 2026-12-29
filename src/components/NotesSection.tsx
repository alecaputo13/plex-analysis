import React, { useMemo, useRef, useState } from 'react';
import { CalendarClock, Check, MessageSquare, Pencil, Send, Trash2, X } from 'lucide-react';
import {
  addMediaNote,
  AuthUser,
  deleteMediaNote,
  dispatchNoteNotifications,
  getProfileHandle,
  isValidIsoDate,
  MediaNote,
  resolveUserDisplayName,
  updateMediaNote,
  UserProfile,
} from '../utils/firebase';

interface NotesSectionProps {
  itemType: 'movie' | 'show' | 'request';
  itemId: number;
  requestId?: string;
  ownerEmail?: string;
  itemTitle: string;
  notes: MediaNote[];
  user: AuthUser | null;
  canWrite: boolean;
  allProfiles: UserProfile[];
}

function formatNoteDate(d: Date | null): string {
  if (!d) return 'Just now';
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatGroupedNoteTime(d: Date | null, firstDate: Date | null): string {
  if (!d) return 'Just now';
  const sameDay =
    firstDate !== null &&
    d.getFullYear() === firstDate.getFullYear() &&
    d.getMonth() === firstDate.getMonth() &&
    d.getDate() === firstDate.getDate();
  if (sameDay) {
    return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  }
  return formatNoteDate(d);
}

function getAuthorKey(n: MediaNote): string {
  if (n.authorUid) return `uid:${n.authorUid}`;
  if (n.authorEmail) return `email:${n.authorEmail.toLowerCase()}`;
  return `name:${n.authorName.toLowerCase()}`;
}

interface NoteGroup {
  key: string;
  authorName: string;
  authorPhoto: string;
  firstDate: Date | null;
  items: MediaNote[];
}

function formatReminderDisplayDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function renderMentionsInSegment(segment: string, keyPrefix: string): React.ReactNode[] {
  const mentionRegex = /(^|\s)(@[A-Za-z0-9._%+-]+(?:@[A-Za-z0-9.-]+\.[A-Za-z]{2,})?)/g;
  const out: React.ReactNode[] = [];
  let lastIndex = 0;
  let m: RegExpExecArray | null;
  let partIdx = 0;
  while ((m = mentionRegex.exec(segment)) !== null) {
    const fullStart = m.index;
    const prefixSpace = m[1];
    const rawMention = m[2];
    const trimmedMention = rawMention.replace(/[.,!?;:)]+$/, '');
    const trailing = rawMention.slice(trimmedMention.length);

    if (fullStart > lastIndex) {
      out.push(<React.Fragment key={`${keyPrefix}-t-${partIdx++}`}>{segment.slice(lastIndex, fullStart)}</React.Fragment>);
    }
    if (prefixSpace) {
      out.push(<React.Fragment key={`${keyPrefix}-s-${partIdx++}`}>{prefixSpace}</React.Fragment>);
    }
    const maybeDate = trimmedMention.slice(1);
    if (isValidIsoDate(maybeDate)) {
      out.push(
        <span
          key={`${keyPrefix}-r-${partIdx++}`}
          className="note-reminder-tag"
          title={`Reminder scheduled for ${maybeDate}`}
        >
          <CalendarClock size={11} />
          {formatReminderDisplayDate(maybeDate)}
        </span>
      );
    } else {
      out.push(
        <span key={`${keyPrefix}-m-${partIdx++}`} className="note-mention">
          {trimmedMention}
        </span>
      );
    }
    if (trailing) {
      out.push(<React.Fragment key={`${keyPrefix}-tr-${partIdx++}`}>{trailing}</React.Fragment>);
    }
    lastIndex = fullStart + m[0].length;
  }
  if (lastIndex < segment.length) {
    out.push(<React.Fragment key={`${keyPrefix}-end`}>{segment.slice(lastIndex)}</React.Fragment>);
  }
  return out;
}

function formatDisplayUrl(url: string, maxLen = 48): string {
  if (url.length <= maxLen) return url;
  const headLen = Math.ceil((maxLen - 1) * 0.62);
  const tailLen = maxLen - 1 - headLen;
  return `${url.slice(0, headLen)}…${url.slice(-tailLen)}`;
}

function renderNoteText(text: string): React.ReactNode[] {
  const urlRegex = /(https?:\/\/[^\s<>"{}|\\^`[\]]+)/gi;
  const parts = text.split(urlRegex);
  return parts.map((part, idx) => {
    if (idx % 2 === 1) {
      const trimmed = part.replace(/[.,!?;:)]+$/, '');
      const trailing = part.slice(trimmed.length);
      return (
        <React.Fragment key={`u-${idx}`}>
          <a
            href={trimmed}
            title={trimmed}
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: 'var(--md-sys-color-primary)', textDecoration: 'underline', wordBreak: 'break-all' }}
            onClick={(e) => e.stopPropagation()}
          >
            {formatDisplayUrl(trimmed)}
          </a>
          {trailing}
        </React.Fragment>
      );
    }
    return <React.Fragment key={`s-${idx}`}>{renderMentionsInSegment(part, `p${idx}`)}</React.Fragment>;
  });
}

export const NotesSection: React.FC<NotesSectionProps> = ({
  itemType,
  itemId,
  requestId,
  ownerEmail,
  itemTitle,
  notes,
  user,
  canWrite,
  allProfiles,
}) => {
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionStartIdx, setMentionStartIdx] = useState<number>(-1);
  const [mentionActiveIdx, setMentionActiveIdx] = useState<number>(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const groupedNotes = useMemo<NoteGroup[]>(() => {
    const sorted = notes.toSorted((a, b) => {
      const ta = a.createdAt ? a.createdAt.getTime() : Number.MAX_SAFE_INTEGER;
      const tb = b.createdAt ? b.createdAt.getTime() : Number.MAX_SAFE_INTEGER;
      if (ta !== tb) return ta - tb;
      return a.id.localeCompare(b.id);
    });
    const SIX_HOURS_MS = 6 * 60 * 60 * 1000;
    const groups: NoteGroup[] = [];
    for (const n of sorted) {
      const authorKey = getAuthorKey(n);
      const last = groups[groups.length - 1];
      const prevNote = last ? last.items[last.items.length - 1] : null;
      const prevTs = prevNote?.createdAt ? prevNote.createdAt.getTime() : null;
      const curTs = n.createdAt ? n.createdAt.getTime() : null;
      const withinSixHours =
        prevTs !== null && curTs !== null
          ? Math.abs(curTs - prevTs) <= SIX_HOURS_MS
          : prevTs === null && curTs === null;
      if (last && last.key === authorKey && withinSixHours) {
        last.items.push(n);
      } else {
        groups.push({
          key: authorKey,
          authorName: resolveUserDisplayName(n.authorEmail, n.authorName, allProfiles),
          authorPhoto: n.authorPhoto,
          firstDate: n.createdAt,
          items: [n],
        });
      }
    }
    return groups;
  }, [notes, allProfiles]);

  const otherProfiles = useMemo(() => {
    const myEmail = (user?.email || '').toLowerCase();
    return allProfiles.filter((p) => p.email !== myEmail);
  }, [allProfiles, user]);

  const filteredMentions = useMemo(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.toLowerCase();
    return otherProfiles.filter((p) => {
      if (!q) return true;
      return (
        p.username.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        p.displayName.toLowerCase().includes(q)
      );
    });
  }, [otherProfiles, mentionQuery]);

  function updateMentionState(val: string, cursorPos: number) {
    const beforeCursor = val.slice(0, cursorPos);
    const match = beforeCursor.match(/(^|\s)@([^\s]*)$/);
    if (match) {
      const atPos = beforeCursor.length - match[2].length - 1;
      setMentionQuery(match[2]);
      setMentionStartIdx(atPos);
      setMentionActiveIdx(0);
    } else {
      setMentionQuery(null);
      setMentionStartIdx(-1);
    }
  }

  function insertMention(profile: UserProfile) {
    const handle = getProfileHandle(profile);
    const input = inputRef.current;
    const cursorPos = input?.selectionStart ?? draft.length;
    if (mentionStartIdx < 0) return;
    const before = draft.slice(0, mentionStartIdx);
    const after = draft.slice(cursorPos);
    const next = `${before}@${handle} ${after.replace(/^\s+/, '')}`;
    setDraft(next);
    setMentionQuery(null);
    setMentionStartIdx(-1);
    requestAnimationFrame(() => {
      if (input) {
        const nextPos = before.length + handle.length + 2;
        input.focus();
        input.setSelectionRange(nextPos, nextPos);
      }
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !canWrite || !draft.trim() || saving) return;
    const textToPost = draft.trim();
    setSaving(true);
    setError(null);
    setMentionQuery(null);
    try {
      await addMediaNote(itemType, itemId, textToPost, user, requestId);
      await dispatchNoteNotifications({
        itemType,
        itemId,
        requestId,
        ownerEmail,
        itemTitle,
        noteText: textToPost,
        existingNotes: notes,
        allProfiles,
        user,
      });
      setDraft('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save note');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveEdit(noteId: string) {
    if (!user || !canWrite || !editDraft.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      await updateMediaNote(noteId, editDraft, user);
      setEditingId(null);
      setEditDraft('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update note');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(noteId: string) {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await deleteMediaNote(noteId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete note');
    } finally {
      setSaving(false);
    }
  }

  if (notes.length === 0 && (!user || !canWrite)) {
    return null;
  }

  return (
    <div className="notes-section" onClick={(e) => e.stopPropagation()}>
      <div className="notes-header">
        <span className="notes-title">
          <MessageSquare size={14} style={{ color: 'var(--md-sys-color-primary)' }} />
          <span>Notes{notes.length > 0 ? ` (${notes.length})` : ''}</span>
        </span>
      </div>

      {groupedNotes.length > 0 && (
        <div className="notes-list">
          {groupedNotes.map((group) => {
            const isSingle = group.items.length === 1;
            const singleNote = isSingle ? group.items[0] : null;
            const singleIsAuthor = Boolean(singleNote && user && canWrite && singleNote.authorUid === user.uid);
            const singleCanDelete = singleIsAuthor;
            const singleIsEditing = Boolean(singleNote && editingId === singleNote.id);

            return (
              <div key={group.items[0].id} className="note-item">
                <div className="note-meta">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                    {group.authorPhoto ? (
                      <img
                        src={group.authorPhoto}
                        alt=""
                        width={18}
                        height={18}
                        referrerPolicy="no-referrer"
                        style={{ borderRadius: '50%', flexShrink: 0 }}
                      />
                    ) : (
                      <span className="note-avatar-fallback">
                        {(group.authorName[0] || 'U').toUpperCase()}
                      </span>
                    )}
                    <strong style={{ fontSize: 12, color: 'var(--md-sys-color-on-surface)' }}>
                      {group.authorName}
                    </strong>
                    <span style={{ fontSize: 11, color: 'var(--md-sys-color-on-surface-variant)' }}>
                      {formatNoteDate(group.firstDate)}
                    </span>
                  </div>

                  {isSingle && singleNote && (singleIsAuthor || singleCanDelete) && !singleIsEditing && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      {singleIsAuthor && (
                        <button
                          type="button"
                          className="note-icon-btn"
                          title="Edit note"
                          onClick={() => {
                            setEditingId(singleNote.id);
                            setEditDraft(singleNote.text);
                          }}
                        >
                          <Pencil size={12} />
                        </button>
                      )}
                      {singleCanDelete && (
                        <button
                          type="button"
                          className="note-icon-btn danger"
                          title="Delete note"
                          onClick={() => handleDelete(singleNote.id)}
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {isSingle && singleNote ? (
                  singleIsEditing ? (
                    <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                      <input
                        type="text"
                        className="m3-text-field"
                        style={{ height: 32, fontSize: 12.5, padding: '0 10px' }}
                        value={editDraft}
                        maxLength={1000}
                        onChange={(e) => setEditDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                            handleSaveEdit(singleNote.id);
                          }
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                      />
                      <button
                        type="button"
                        className="m3-tonal-btn"
                        style={{ height: 32, padding: '0 10px' }}
                        disabled={saving || !editDraft.trim()}
                        onClick={() => handleSaveEdit(singleNote.id)}
                      >
                        <Check size={13} />
                      </button>
                      <button
                        type="button"
                        className="m3-text-btn"
                        style={{ height: 32, padding: '0 8px' }}
                        onClick={() => setEditingId(null)}
                      >
                        <X size={13} />
                      </button>
                    </div>
                  ) : (
                    <div className="note-text">{renderNoteText(singleNote.text)}</div>
                  )
                ) : (
                  <div className="note-group-entries">
                    {group.items.map((n, idx) => {
                      const isAuthor = Boolean(user && canWrite && n.authorUid === user.uid);
                      const canDelete = isAuthor;
                      const isEditing = editingId === n.id;

                      return (
                        <div key={n.id} className="note-entry">
                          {isEditing ? (
                            <div style={{ display: 'flex', gap: 6, flex: 1 }}>
                              <input
                                type="text"
                                className="m3-text-field"
                                style={{ height: 30, fontSize: 12.5, padding: '0 10px' }}
                                value={editDraft}
                                maxLength={1000}
                                onChange={(e) => setEditDraft(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                                    handleSaveEdit(n.id);
                                  }
                                  if (e.key === 'Escape') setEditingId(null);
                                }}
                              />
                              <button
                                type="button"
                                className="m3-tonal-btn"
                                style={{ height: 30, padding: '0 10px' }}
                                disabled={saving || !editDraft.trim()}
                                onClick={() => handleSaveEdit(n.id)}
                              >
                                <Check size={13} />
                              </button>
                              <button
                                type="button"
                                className="m3-text-btn"
                                style={{ height: 30, padding: '0 8px' }}
                                onClick={() => setEditingId(null)}
                              >
                                <X size={13} />
                              </button>
                            </div>
                          ) : (
                            <>
                              <div className="note-text">{renderNoteText(n.text)}</div>
                              <div className="note-entry-aside">
                                {idx > 0 && (
                                  <span className="note-entry-time" title={formatNoteDate(n.createdAt)}>
                                    {formatGroupedNoteTime(n.createdAt, group.firstDate)}
                                  </span>
                                )}
                                {(isAuthor || canDelete) && (
                                  <div className="note-entry-actions">
                                    {isAuthor && (
                                      <button
                                        type="button"
                                        className="note-icon-btn"
                                        title="Edit note"
                                        onClick={() => {
                                          setEditingId(n.id);
                                          setEditDraft(n.text);
                                        }}
                                      >
                                        <Pencil size={12} />
                                      </button>
                                    )}
                                    {canDelete && (
                                      <button
                                        type="button"
                                        className="note-icon-btn danger"
                                        title="Delete note"
                                        onClick={() => handleDelete(n.id)}
                                      >
                                        <Trash2 size={12} />
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {user && canWrite && (
        <form className="note-form" onSubmit={handleSubmit}>
          <div className="note-input-wrap">
            {mentionQuery !== null && filteredMentions.length > 0 && (
              <div className="mention-dropdown" role="listbox" aria-label="Mention user">
                {filteredMentions.map((prof, idx) => {
                  const handle = getProfileHandle(prof);
                  return (
                    <button
                      key={prof.email}
                      type="button"
                      role="option"
                      aria-selected={idx === mentionActiveIdx}
                      className={`mention-option ${idx === mentionActiveIdx ? 'active' : ''}`}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        insertMention(prof);
                      }}
                    >
                      {prof.photoURL ? (
                        <img
                          src={prof.photoURL}
                          alt=""
                          width={20}
                          height={20}
                          referrerPolicy="no-referrer"
                          style={{ borderRadius: '50%', flexShrink: 0 }}
                        />
                      ) : (
                        <span className="note-avatar-fallback" style={{ width: 20, height: 20, fontSize: 10 }}>
                          {(handle[0] || 'U').toUpperCase()}
                        </span>
                      )}
                      <div style={{ minWidth: 0, overflow: 'hidden' }}>
                        <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          @{handle}
                        </div>
                        {prof.username && (
                          <div style={{ fontSize: 11, opacity: 0.78, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {prof.email}
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            <input
              ref={inputRef}
              type="text"
              className="m3-text-field"
              style={{ height: 34, fontSize: 12.5, padding: '0 12px', flex: 1 }}
              placeholder="Add a note (@user to tag, @YYYY-MM-DD for reminder)..."
              maxLength={1000}
              value={draft}
              disabled={saving}
              onChange={(e) => {
                setDraft(e.target.value);
                updateMentionState(e.target.value, e.target.selectionStart ?? e.target.value.length);
              }}
              onClick={(e) => {
                const el = e.currentTarget;
                updateMentionState(el.value, el.selectionStart ?? el.value.length);
              }}
              onKeyDown={(e) => {
                if (mentionQuery !== null && filteredMentions.length > 0) {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setMentionActiveIdx((i) => (i + 1) % filteredMentions.length);
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setMentionActiveIdx((i) => (i - 1 + filteredMentions.length) % filteredMentions.length);
                  } else if (e.key === 'Enter' || e.key === 'Tab') {
                    e.preventDefault();
                    insertMention(filteredMentions[mentionActiveIdx] || filteredMentions[0]);
                  } else if (e.key === 'Escape') {
                    setMentionQuery(null);
                  }
                }
              }}
            />
          </div>
          <button
            type="submit"
            className="m3-tonal-btn"
            style={{ height: 34, padding: '0 14px', flexShrink: 0 }}
            disabled={saving || !draft.trim()}
          >
            <Send size={13} />
            <span>Add</span>
          </button>
        </form>
      )}

      {error && (
        <div style={{ fontSize: 11.5, color: 'var(--md-sys-color-error)', marginTop: 6 }}>
          {error}
        </div>
      )}
    </div>
  );
};
