import React, { useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck, Film, Inbox, Trash2, Tv } from 'lucide-react';
import {
  AppNotification,
  deleteAllNotifications,
  deleteNotification,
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

export const NotificationBell: React.FC<NotificationBellProps> = ({
  notifications,
  allProfiles = [],
  onSelectNotification,
}) => {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  const unreadCount = notifications.filter((n) => !n.read).length;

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
            {notifications.length > 0 && (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    className="m3-text-btn"
                    style={{ height: 24, fontSize: 11.5, padding: '0 8px' }}
                    onClick={() => markAllNotificationsRead(notifications)}
                  >
                    <CheckCheck size={13} />
                    Mark all read
                  </button>
                )}
                <button
                  type="button"
                  className="m3-text-btn"
                  style={{ height: 24, fontSize: 11.5, padding: '0 8px', color: 'var(--md-sys-color-error)' }}
                  onClick={() => deleteAllNotifications(notifications)}
                >
                  <Trash2 size={12.5} />
                  Delete all
                </button>
              </div>
            )}
          </div>

          {notifications.length === 0 ? (
            <div
              style={{
                padding: '28px 16px',
                textAlign: 'center',
                fontSize: 12.5,
                lineHeight: 1.45,
                color: 'var(--md-sys-color-on-surface-variant)',
              }}
            >
              No notifications yet. You&apos;ll be notified when someone mentions you with @, replies to a note thread, or updates one of your requests.
            </div>
          ) : (
            <div className="notif-list">
              {notifications.map((n) => {
                const displaySender = resolveUserDisplayName(n.senderEmail, n.senderName, allProfiles);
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
                  {n.senderPhoto ? (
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
                      <strong>{displaySender}</strong>{' '}
                      <span style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                        {n.type === 'mention'
                          ? 'mentioned you on'
                          : n.type === 'status'
                            ? 'updated request'
                            : 'replied to'}
                      </span>{' '}
                      <strong style={{ color: 'var(--md-sys-color-primary)' }}>{n.itemTitle}</strong>
                    </div>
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
                      <span>{formatNotifTime(n.createdAt)}</span>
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
