import React, { useState } from 'react';
import { Check, MessageSquare, Pencil, Send, Trash2, X } from 'lucide-react';
import {
  addMediaNote,
  AuthUser,
  deleteMediaNote,
  isAdminUser,
  MediaNote,
  updateMediaNote,
} from '../utils/firebase';

interface NotesSectionProps {
  itemType: 'movie' | 'show';
  itemId: number;
  notes: MediaNote[];
  user: AuthUser | null;
  canWrite: boolean;
  onRequestSignIn: () => void;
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

function renderNoteText(text: string): React.ReactNode[] {
  const urlRegex = /(https?:\/\/[^\s<>"{}|\\^`[\]]+)/gi;
  const parts = text.split(urlRegex);
  return parts.map((part, idx) => {
    if (idx % 2 === 1) {
      const trimmed = part.replace(/[.,!?;:)]+$/, '');
      const trailing = part.slice(trimmed.length);
      return (
        <React.Fragment key={idx}>
          <a
            href={trimmed}
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: 'var(--md-sys-color-primary)', textDecoration: 'underline', wordBreak: 'break-all' }}
            onClick={(e) => e.stopPropagation()}
          >
            {trimmed}
          </a>
          {trailing}
        </React.Fragment>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export const NotesSection: React.FC<NotesSectionProps> = ({
  itemType,
  itemId,
  notes,
  user,
  canWrite,
  onRequestSignIn,
}) => {
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !canWrite || !draft.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      await addMediaNote(itemType, itemId, draft, user);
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

  return (
    <div
      className="notes-section"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="notes-header">
        <span className="notes-title">
          <MessageSquare size={14} style={{ color: 'var(--md-sys-color-primary)' }} />
          <span>Notes{notes.length > 0 ? ` (${notes.length})` : ''}</span>
        </span>
        {!user && (
          <button type="button" className="m3-text-btn" style={{ height: 26, fontSize: 12 }} onClick={onRequestSignIn}>
            Sign in to add a note
          </button>
        )}
        {user && !canWrite && (
          <span style={{ fontSize: 11.5, color: 'var(--md-sys-color-on-surface-variant)' }}>
            View-only account
          </span>
        )}
      </div>

      {notes.length > 0 && (
        <div className="notes-list">
          {notes.map((n) => {
            const isAuthor = Boolean(user && canWrite && n.authorUid === user.uid);
            const canDelete = isAuthor || Boolean(user && canWrite && isAdminUser(user));
            const isEditing = editingId === n.id;

            return (
              <div key={n.id} className="note-item">
                <div className="note-meta">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                    {n.authorPhoto ? (
                      <img
                        src={n.authorPhoto}
                        alt=""
                        width={18}
                        height={18}
                        referrerPolicy="no-referrer"
                        style={{ borderRadius: '50%', flexShrink: 0 }}
                      />
                    ) : (
                      <span className="note-avatar-fallback">
                        {(n.authorName[0] || 'U').toUpperCase()}
                      </span>
                    )}
                    <strong style={{ fontSize: 12, color: 'var(--md-sys-color-on-surface)' }}>
                      {n.authorName}
                    </strong>
                    <span style={{ fontSize: 11, color: 'var(--md-sys-color-on-surface-variant)' }}>
                      {formatNoteDate(n.createdAt)}
                    </span>
                  </div>

                  {(isAuthor || canDelete) && !isEditing && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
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

                {isEditing ? (
                  <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                    <input
                      type="text"
                      className="m3-text-field"
                      style={{ height: 32, fontSize: 12.5, padding: '0 10px' }}
                      value={editDraft}
                      maxLength={1000}
                      onChange={(e) => setEditDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleSaveEdit(n.id);
                        if (e.key === 'Escape') setEditingId(null);
                      }}
                    />
                    <button
                      type="button"
                      className="m3-tonal-btn"
                      style={{ height: 32, padding: '0 10px' }}
                      disabled={saving || !editDraft.trim()}
                      onClick={() => handleSaveEdit(n.id)}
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
                  <div className="note-text">{renderNoteText(n.text)}</div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {user && canWrite && (
        <form className="note-form" onSubmit={handleSubmit}>
          <input
            type="text"
            className="m3-text-field"
            style={{ height: 34, fontSize: 12.5, padding: '0 12px', flex: 1 }}
            placeholder="Add a note (e.g. audio sync, missing sub, quality check...)"
            maxLength={1000}
            value={draft}
            disabled={saving}
            onChange={(e) => setDraft(e.target.value)}
          />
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
