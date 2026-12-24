import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, CalendarClock, CheckCheck, Film, Inbox, Trash2, Tv } from 'lucide-react';
import {
  AppNotification,
  deleteAllNotifications,
  deleteNotification,
  getLocalIsoDate,
  markAllNotificationsRead,
  markNotificationRead,
  resolveUserDisplayName,
  UserProfile,
} from '../utils/firebase';

interface NotificationBellProps {
  notifications: AppNotification[];
  allProfiles?: UserProfile[];
  onSelectNotification: (notif: AppNotification) => void;
}

function formatNotifTime(d: Date | null): string {
  if (!d) return 'Just now';
  const diffMs = Date.now() - d.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit' });
}

function formatReminderDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y}`;
}

function formatStatusTarget(preview: string): string {
  const arrowMatch = preview.match(/→\s*(.+)$/);
  const raw = (arrowMatch ? arrowMatch[1] : preview).trim().toLowerCase();
  if (raw === 'open') return 'Open';
  if (raw === 'in progress' || raw === 'in_progress') return 'In Progress';
  if (raw === 'done') return 'Done';
  if (raw === 'archived') return 'Archived';
  return (arrowMatch ? arrowMatch[1] : preview).trim() || 'Done';
}

function getEffectiveNotifTs(n: AppNotification): number {
  if (n.type === 'reminder' && n.remindAt) {
    const [y, m, d] = n.remindAt.split('-').map(Number);
    const remindTs = new Date(y, m - 1, d).getTime();
    const createdTs = n.createdAt?.getTime() ?? 0;
    return Math.max(remindTs, createdTs);
  }
  return n.createdAt?.getTime() ?? Date.now();
}

export const NotificationBell: React.FC<NotificationBellProps> = ({
  notifications,
  allProfiles = [],
  onSelectNotification,
}) => {
  const [open, setOpen] = useState(false);
  const [todayIso, setTodayIso] = useState(() => getLocalIsoDate());
  const wrapRef = useRef<HTMLDivElement>(null);

  // Refresh local date every minute so due reminders appear automatically past midnight
  useEffect(() => {
    const id = window.setInterval(() => {
      const next = getLocalIsoDate();
      setTodayIso((prev) => (prev === next ? prev : next));
    }, 60000);
    return () => window.clearInterval(id);
  }, []);

  // Only show notifications that are immediate OR reminders whose date has arrived (remindAt <= today)
  const visibleNotifications = useMemo(
    () =>
      notifications
        .filter((n) => !n.remindAt || n.remindAt <= todayIso)
        .toSorted((a, b) => getEffectiveNotifTs(b) - getEffectiveNotifTs(a)),
    [notifications, todayIso]
  );

  const unreadCount = visibleNotifications.filter((n) => !n.read).length;

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  function handleOpenNotification(n: AppNotification) {
    if (!n.read) {
      markNotificationRead(n.id);
    }
    setOpen(false);
    onSelectNotification(n);
  }

  return (
    <div className="notif-wrap" ref={wrapRef}>
      <button
        type="button"
        className={`notif-bell-btn ${open ? 'open' : ''}`}
        onClick={() => setOpen((v) => !v)}
        aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
        title="Notifications"
      >
        <Bell size={17} />
        {unreadCount > 0 && (
          <span className="notif-count-badge">{unreadCount > 99 ? '99+' : unreadCount}</span>
        )}
      </button>

      <div className="notif-popover" role="dialog" aria-label="Notifications" hidden={!open}>
          <div className="notif-popover-header">
            <span>Notifications{unreadCount > 0 ? ` (${unreadCount})` : ''}</span>
            {visibleNotifications.length > 0 && (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    className="m3-text-btn"
                    style={{ height: 24, fontSize: 11.5, padding: '0 8px' }}
                    onClick={() => markAllNotificationsRead(visibleNotifications)}
                  >
                    <CheckCheck size={13} />
                    Mark all read
                  </button>
                )}
                <button
                  type="button"
                  className="m3-text-btn"
                  style={{ height: 24, fontSize: 11.5, padding: '0 8px', color: 'var(--md-sys-color-error)' }}
                  onClick={() => deleteAllNotifications(visibleNotifications)}
                >
                  <Trash2 size={12.5} />
                  Delete all
                </button>
              </div>
            )}
          </div>

          {visibleNotifications.length === 0 ? (
            <div
              style={{
                padding: '28px 16px',
                textAlign: 'center',
                fontSize: 12.5,
                lineHeight: 1.45,
                color: 'var(--md-sys-color-on-surface-variant)',
              }}
            >
              No notifications yet. You&apos;ll be notified when someone mentions you with @, replies to a note thread, updates one of your requests, or when a @YYYY-MM-DD reminder is due.
            </div>
          ) : (
            <div className="notif-list">
              {visibleNotifications.map((n) => {
                const displaySender = resolveUserDisplayName(n.senderEmail, n.senderName, allProfiles);
                const isSelfReminder =
                  n.type === 'reminder' &&
                  n.senderEmail.toLowerCase() === n.recipientEmail.toLowerCase();
                return (
                <div
                  key={n.id}
                  className={`notif-item ${!n.read ? 'unread' : ''}`}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleOpenNotification(n)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleOpenNotification(n);
                    }
                  }}
                >
                  {n.type === 'reminder' ? (
                    <span
                      className="note-avatar-fallback"
                      style={{
                        width: 26,
                        height: 26,
                        background: 'var(--md-sys-color-tertiary-container)',
                        color: 'var(--md-sys-color-on-tertiary-container)',
                      }}
                    >
                      <CalendarClock size={14} />
                    </span>
                  ) : n.senderPhoto ? (
                    <img
                      src={n.senderPhoto}
                      alt=""
                      width={26}
                      height={26}
                      referrerPolicy="no-referrer"
                      style={{ borderRadius: '50%', flexShrink: 0, marginTop: 1 }}
                    />
                  ) : (
                    <span className="note-avatar-fallback" style={{ width: 26, height: 26, fontSize: 11 }}>
                      {(displaySender[0] || 'U').toUpperCase()}
                    </span>
                  )}

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 12.5, lineHeight: 1.35 }}>
                      {n.type === 'status' ? (
                        <>
                          <strong>{displaySender}</strong>{' '}
                          <span style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                            moved the request for
                          </span>{' '}
                          <strong style={{ color: 'var(--md-sys-color-primary)' }}>{n.itemTitle}</strong>{' '}
                          <span style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>to</span>{' '}
                          <strong>{formatStatusTarget(n.notePreview)}</strong>
                        </>
                      ) : isSelfReminder ? (
                        <>
                          <strong>Reminder</strong>{' '}
                          <span style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>on</span>{' '}
                          <strong style={{ color: 'var(--md-sys-color-primary)' }}>{n.itemTitle}</strong>
                        </>
                      ) : (
                        <>
                          <strong>{displaySender}</strong>{' '}
                          <span style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                            {n.type === 'mention'
                              ? 'mentioned you on'
                              : n.type === 'reminder'
                                ? 'set a reminder on'
                                : 'replied to'}
                          </span>{' '}
                          <strong style={{ color: 'var(--md-sys-color-primary)' }}>{n.itemTitle}</strong>
                        </>
                      )}
                    </div>
                    {n.type !== 'status' && (
                      <div
                        style={{
                          fontSize: 12,
                          color: 'var(--md-sys-color-on-surface-variant)',
                          marginTop: 3,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        &ldquo;{n.notePreview}&rdquo;
                      </div>
                    )}
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        marginTop: 4,
                        fontSize: 11,
                        color: 'var(--md-sys-color-on-surface-variant)',
                      }}
                    >
                      {n.itemType === 'movie' ? (
                        <Film size={11} />
                      ) : n.itemType === 'show' ? (
                        <Tv size={11} />
                      ) : (
                        <Inbox size={11} />
                      )}
                      <span>
                        {n.itemType === 'movie' ? 'Movie' : n.itemType === 'show' ? 'TV Show' : 'Request'}
                      </span>
                      <span>·</span>
                      <span>
                        {n.type === 'reminder' && n.remindAt
                          ? `Reminder ${formatReminderDate(n.remindAt)}`
                          : formatNotifTime(n.createdAt)}
                      </span>
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                    {!n.read && <span className="notif-unread-dot" title="Unread" />}
                    <button
                      type="button"
                      className="note-icon-btn danger"
                      title="Dismiss notification"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteNotification(n.id);
                      }}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
                );
              })}
            </div>
          )}
      </div>
    </div>
  );
};
