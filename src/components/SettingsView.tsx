import React, { useEffect, useState } from 'react';
import { AtSign, Check, Droplet, EyeOff, Link2, LogIn, LogOut, Monitor, Moon, Palette, Sparkles, Sun, SunMoon, Unlink, UserCheck } from 'lucide-react';
import { AccentColor, ThemeMode, TvQualityMode } from '../types';
import { AuthUser, UserProfile } from '../utils/firebase';
import { extractServerId } from '../utils/plex';

const ACCENT_PRESETS: { id: AccentColor; label: string; darkSwatch: string; lightSwatch: string }[] = [
  { id: 'amber', label: 'Plex Amber', darkSwatch: '#f6bd41', lightSwatch: '#c48a00' },
  { id: 'blue', label: 'Ocean', darkSwatch: '#82cfff', lightSwatch: '#006399' },
  { id: 'emerald', label: 'Emerald', darkSwatch: '#6ee7b7', lightSwatch: '#046c4e' },
  { id: 'violet', label: 'Lavender', darkSwatch: '#d0bcff', lightSwatch: '#6750a4' },
  { id: 'rose', label: 'Rose', darkSwatch: '#fda4af', lightSwatch: '#b52148' },
  { id: 'coral', label: 'Coral', darkSwatch: '#ffb596', lightSwatch: '#a93700' },
  { id: 'teal', label: 'Teal', darkSwatch: '#5eead4', lightSwatch: '#006a60' },
  { id: 'indigo', label: 'Indigo', darkSwatch: '#b8c4ff', lightSwatch: '#4556a3' },
  { id: 'fuchsia', label: 'Fuchsia', darkSwatch: '#f0abfc', lightSwatch: '#a21caf' },
  { id: 'mono', label: 'Monochrome', darkSwatch: '#f2f2f2', lightSwatch: '#1a1a1a' },
];

interface SettingsViewProps {
  theme: ThemeMode;
  resolvedTheme: 'dark' | 'light';
  onThemeChange: (theme: ThemeMode) => void;
  accent: AccentColor;
  onAccentChange: (accent: AccentColor) => void;
  ignoreSpecials: boolean;
  onIgnoreSpecialsChange: (value: boolean) => void;
  hideEpisodeNames: boolean;
  onHideEpisodeNamesChange: (value: boolean) => void;
  animationsEnabled: boolean;
  onAnimationsEnabledChange: (value: boolean) => void;
  tvQualityMode: TvQualityMode;
  onTvQualityModeChange: (mode: TvQualityMode) => void;
  plexServerId: string;
  onSavePlexServer: (serverId: string) => void;
  user: AuthUser | null;
  canWriteNotes: boolean;
  authError: string | null;
  username: string;
  allProfiles: UserProfile[];
  onSaveUsername: (username: string) => Promise<void>;
  onSignIn: () => void;
  onSignOut: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  theme,
  resolvedTheme,
  onThemeChange,
  accent,
  onAccentChange,
  ignoreSpecials,
  onIgnoreSpecialsChange,
  hideEpisodeNames,
  onHideEpisodeNamesChange,
  animationsEnabled,
  onAnimationsEnabledChange,
  tvQualityMode,
  onTvQualityModeChange,
  plexServerId,
  onSavePlexServer,
  user,
  canWriteNotes,
  authError,
  username,
  allProfiles,
  onSaveUsername,
  onSignIn,
  onSignOut,
}) => {
  const [plexInput, setPlexInput] = useState(plexServerId);
  const [savedFeedback, setSavedFeedback] = useState(false);
  const [usernameInput, setUsernameInput] = useState(username);
  const [usernameFeedback, setUsernameFeedback] = useState<string | null>(null);
  const [savingUsername, setSavingUsername] = useState(false);

  useEffect(() => {
    setPlexInput(plexServerId);
  }, [plexServerId]);

  useEffect(() => {
    setUsernameInput(username);
  }, [username]);

  const cleanUsernameInput = usernameInput.trim().replace(/^@+/, '');
  const myEmail = (user?.email || '').toLowerCase();
  const isUsernameTaken =
    cleanUsernameInput.length > 0 &&
    allProfiles.some(
      (p) =>
        p.email.toLowerCase() !== myEmail &&
        p.username.trim().toLowerCase() === cleanUsernameInput.toLowerCase()
    );

  async function handleSaveUsername() {
    const clean = cleanUsernameInput;
    if (clean && !/^[A-Za-z0-9._-]{2,24}$/.test(clean)) {
      setUsernameFeedback('Use 2–24 letters, numbers, dots, underscores, or hyphens.');
      return;
    }
    if (isUsernameTaken) {
      setUsernameFeedback(`Username "@${clean}" is already taken.`);
      return;
    }
    setSavingUsername(true);
    setUsernameFeedback(null);
    try {
      await onSaveUsername(clean);
      setUsernameInput(clean);
      setUsernameFeedback('✓ Saved');
      setTimeout(() => setUsernameFeedback(null), 2000);
    } catch (err) {
      setUsernameFeedback(err instanceof Error ? err.message : 'Failed to save username');
    } finally {
      setSavingUsername(false);
    }
  }

  function handleSave() {
    const id = extractServerId(plexInput);
    onSavePlexServer(id);
    setPlexInput(id);
    setSavedFeedback(true);
    setTimeout(() => setSavedFeedback(false), 2000);
  }

  function handleUnlink() {
    onSavePlexServer('');
    setPlexInput('');
    setSavedFeedback(false);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18, width: '100%' }}>
      <header className="m3-top-bar" style={{ display: 'flex' }}>
        <div>
          <h1 className="m3-page-title">Settings</h1>
          <div style={{ fontSize: 13, color: 'var(--md-sys-color-on-surface-variant)', marginTop: 4 }}>
            Customize your Plex Analytics experience
          </div>
        </div>
      </header>

      <div className="settings-columns">
      <div className="settings-col">
      <section
        className="m3-card"
        style={{
          height: 'auto',
          padding: '20px 22px',
          gap: 14,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div className="m3-card-title" style={{ fontSize: 15, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <UserCheck size={16} style={{ color: 'var(--md-sys-color-primary)' }} />
            <span>Account</span>
          </div>
          {user ? (
            <span className={`check-chip ${canWriteNotes ? 'ok' : 'warn'}`}>
              {canWriteNotes ? 'Allowed' : 'View only'}
            </span>
          ) : (
            <button type="button" className="m3-google-btn" onClick={onSignIn}>
              <LogIn size={15} style={{ color: 'var(--md-sys-color-primary)' }} />
              <span>Sign in with Google</span>
            </button>
          )}
        </div>

        {!user && (
          <div style={{ fontSize: 13, color: 'var(--md-sys-color-on-surface-variant)' }}>
            Sign in with Google to sync your settings and unlock profile features.
          </div>
        )}

        {user && (
          <div className="account-profile-bar">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt=""
                  width={36}
                  height={36}
                  referrerPolicy="no-referrer"
                  style={{ borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }}
                />
              ) : (
                <span className="note-avatar-fallback" style={{ width: 36, height: 36, fontSize: 14, flexShrink: 0 }}>
                  {(user.displayName?.[0] || user.email?.[0] || 'U').toUpperCase()}
                </span>
              )}
              <div style={{ minWidth: 0, lineHeight: 1.3 }}>
                <div
                  style={{
                    fontSize: 13.5,
                    fontWeight: 600,
                    color: 'var(--md-sys-color-on-surface)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {username.trim() || user.displayName || user.email}
                </div>
                <div
                  style={{
                    fontSize: 11.5,
                    color: 'var(--md-sys-color-on-surface-variant)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {user.email}
                </div>
              </div>
            </div>

            <button
              type="button"
              className="m3-text-btn"
              style={{ flexShrink: 0 }}
              onClick={onSignOut}
            >
              <LogOut size={14} />
              <span>Sign out</span>
            </button>
          </div>
        )}

        {authError && (
          <div style={{ fontSize: 12.5, color: 'var(--md-sys-color-error)' }}>
            {authError}
          </div>
        )}

        {user && canWriteNotes && (
          <div className="account-username-row">
            <div style={{ minWidth: 0, flex: '1 1 140px' }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--md-sys-color-on-surface)' }}>
                Username
              </div>
              <div
                style={{
                  fontSize: 11.5,
                  marginTop: 1,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  color: isUsernameTaken
                    ? 'var(--md-sys-color-error)'
                    : usernameFeedback
                      ? usernameFeedback.startsWith('✓')
                        ? 'var(--md-sys-color-tertiary)'
                        : 'var(--md-sys-color-error)'
                      : 'var(--md-sys-color-on-surface-variant)',
                }}
                title={
                  isUsernameTaken
                    ? `Username "@${cleanUsernameInput}" is already taken.`
                    : usernameFeedback || (username ? `Mentioned as @${username}` : 'Used for @mentions')
                }
              >
                {isUsernameTaken
                  ? `@${cleanUsernameInput} is already taken`
                  : usernameFeedback || (username ? `Mentioned as @${username}` : 'Used for @mentions')}
              </div>
            </div>

            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
              <div className="account-username-input-wrap">
                <AtSign size={13} className="account-username-at" aria-hidden="true" />
                <input
                  type="text"
                  className="account-username-input"
                  placeholder="username"
                  maxLength={24}
                  value={usernameInput}
                  onChange={(e) => setUsernameInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (
                      e.key === 'Enter' &&
                      cleanUsernameInput !== username.trim() &&
                      !isUsernameTaken &&
                      !savingUsername
                    ) {
                      handleSaveUsername();
                    }
                  }}
                />
              </div>
              <button
                type="button"
                className="m3-tonal-btn"
                disabled={savingUsername || isUsernameTaken || cleanUsernameInput === username.trim()}
                onClick={handleSaveUsername}
              >
                Save
              </button>
            </div>
          </div>
        )}
      </section>

      <section
        className="m3-card"
        style={{
          height: 'auto',
          padding: '20px 22px',
          gap: 16,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 14,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ flex: '1 1 180px', minWidth: 0 }}>
            <div className="m3-card-title" style={{ fontSize: 15, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <Palette size={16} style={{ color: 'var(--md-sys-color-primary)' }} />
              <span>Appearance</span>
            </div>
            <div style={{ fontSize: 13, color: 'var(--md-sys-color-on-surface-variant)', marginTop: 3 }}>
              {theme === 'auto'
                ? `Following system (${resolvedTheme})`
                : `Using ${theme} theme`}
            </div>
          </div>

          <div className="m3-segmented" style={{ flexShrink: 0 }} role="group" aria-label="Theme selection">
            <button
              type="button"
              className={`m3-seg-btn ${theme === 'auto' ? 'active' : ''}`}
              onClick={() => onThemeChange('auto')}
            >
              {theme === 'auto' ? <Check size={14} /> : <SunMoon size={14} />}
              <span>Auto</span>
            </button>
            <button
              type="button"
              className={`m3-seg-btn ${theme === 'dark' ? 'active' : ''}`}
              onClick={() => onThemeChange('dark')}
            >
              {theme === 'dark' ? <Check size={14} /> : <Moon size={14} />}
              <span>Dark</span>
            </button>
            <button
              type="button"
              className={`m3-seg-btn ${theme === 'light' ? 'active' : ''}`}
              onClick={() => onThemeChange('light')}
            >
              {theme === 'light' ? <Check size={14} /> : <Sun size={14} />}
              <span>Light</span>
            </button>
          </div>
        </div>
      </section>

      <section
        className="m3-card"
        style={{
          height: 'auto',
          padding: '20px 22px',
          gap: 14,
        }}
      >
        <div>
          <div className="m3-card-title" style={{ fontSize: 15, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <Droplet size={16} style={{ color: 'var(--md-sys-color-primary)' }} />
            <span>Accent Color</span>
          </div>
          <div style={{ fontSize: 13, color: 'var(--md-sys-color-on-surface-variant)', marginTop: 3 }}>
            Choose a color palette that automatically adapts to dark and light themes
          </div>
        </div>

        <div className="m3-accent-grid" role="radiogroup" aria-label="Accent color">
          {ACCENT_PRESETS.map((preset) => {
            const isActive = accent === preset.id;
            const swatch = resolvedTheme === 'light' ? preset.lightSwatch : preset.darkSwatch;
            return (
              <button
                key={preset.id}
                type="button"
                role="radio"
                aria-checked={isActive}
                className={`m3-accent-option ${isActive ? 'active' : ''}`}
                onClick={() => onAccentChange(preset.id)}
              >
                <span className="m3-accent-dot" style={{ background: swatch }}>
                  {isActive && (
                    <Check
                      size={12}
                      strokeWidth={3}
                      style={{ color: resolvedTheme === 'light' ? '#ffffff' : '#141310' }}
                    />
                  )}
                </span>
                <span>{preset.label}</span>
              </button>
            );
          })}
        </div>
      </section>
      </div>

      <div className="settings-col">
      <section
        className="m3-card"
        style={{
          height: 'auto',
          padding: '20px 22px',
          gap: 16,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
          }}
        >
          <div>
            <div className="m3-card-title" style={{ fontSize: 15, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <Sparkles size={16} style={{ color: 'var(--md-sys-color-primary)' }} />
              <span>Animations</span>
            </div>
            <div style={{ fontSize: 13, color: 'var(--md-sys-color-on-surface-variant)', marginTop: 3, lineHeight: 1.45 }}>
              Enable smooth page transitions and expand animations across tables, details, and dialogs.
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={animationsEnabled}
            aria-label="Enable animations"
            onClick={() => onAnimationsEnabledChange(!animationsEnabled)}
            style={{
              width: 52,
              height: 32,
              borderRadius: 999,
              border: animationsEnabled ? '2px solid var(--md-sys-color-primary)' : '2px solid var(--md-sys-color-outline)',
              background: animationsEnabled ? 'var(--md-sys-color-primary)' : 'var(--md-sys-color-surface-container-highest)',
              padding: 3,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: animationsEnabled ? 'flex-end' : 'flex-start',
              transition: 'background 0.18s ease, border-color 0.18s ease',
              flexShrink: 0,
            }}
          >
            <span
              style={{
                width: animationsEnabled ? 22 : 16,
                height: animationsEnabled ? 22 : 16,
                borderRadius: '50%',
                background: animationsEnabled ? 'var(--md-sys-color-on-primary)' : 'var(--md-sys-color-outline)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--md-sys-color-primary)',
                transition: 'all 0.18s ease',
              }}
            >
              {animationsEnabled && <Check size={13} strokeWidth={3} />}
            </span>
          </button>
        </div>
      </section>

      <section
        className="m3-card"
        style={{
          height: 'auto',
          padding: '20px 22px',
          gap: 16,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
          }}
        >
          <div>
            <div className="m3-card-title" style={{ fontSize: 15, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <EyeOff size={16} style={{ color: 'var(--md-sys-color-primary)' }} />
              <span>Ignore Specials (Season 0)</span>
            </div>
            <div style={{ fontSize: 13, color: 'var(--md-sys-color-on-surface-variant)', marginTop: 3, lineHeight: 1.45 }}>
              Exclude Season 0 episodes from TV show issues, filters, and quality calculations. Specials remain visible
              when opening a show&apos;s detailed view.
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={ignoreSpecials}
            aria-label="Ignore Specials (Season 0)"
            onClick={() => onIgnoreSpecialsChange(!ignoreSpecials)}
            style={{
              width: 52,
              height: 32,
              borderRadius: 999,
              border: ignoreSpecials ? '2px solid var(--md-sys-color-primary)' : '2px solid var(--md-sys-color-outline)',
              background: ignoreSpecials ? 'var(--md-sys-color-primary)' : 'var(--md-sys-color-surface-container-highest)',
              padding: 3,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: ignoreSpecials ? 'flex-end' : 'flex-start',
              transition: 'background 0.18s ease, border-color 0.18s ease',
              flexShrink: 0,
            }}
          >
            <span
              style={{
                width: ignoreSpecials ? 22 : 16,
                height: ignoreSpecials ? 22 : 16,
                borderRadius: '50%',
                background: ignoreSpecials ? 'var(--md-sys-color-on-primary)' : 'var(--md-sys-color-outline)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--md-sys-color-primary)',
                transition: 'all 0.18s ease',
              }}
            >
              {ignoreSpecials && <Check size={13} strokeWidth={3} />}
            </span>
          </button>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
            paddingTop: 14,
            borderTop: '1px solid var(--md-sys-color-outline-variant)',
          }}
        >
          <div>
            <div className="m3-card-title" style={{ fontSize: 15, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <EyeOff size={16} style={{ color: 'var(--md-sys-color-primary)' }} />
              <span>Hide Episode Names</span>
            </div>
            <div style={{ fontSize: 13, color: 'var(--md-sys-color-on-surface-variant)', marginTop: 3, lineHeight: 1.45 }}>
              Hide episode titles inside TV show detail pages to avoid spoilers. Can also be toggled directly from any
              show&apos;s detail view.
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={hideEpisodeNames}
            aria-label="Hide Episode Names"
            onClick={() => onHideEpisodeNamesChange(!hideEpisodeNames)}
            style={{
              width: 52,
              height: 32,
              borderRadius: 999,
              border: hideEpisodeNames ? '2px solid var(--md-sys-color-primary)' : '2px solid var(--md-sys-color-outline)',
              background: hideEpisodeNames ? 'var(--md-sys-color-primary)' : 'var(--md-sys-color-surface-container-highest)',
              padding: 3,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: hideEpisodeNames ? 'flex-end' : 'flex-start',
              transition: 'background 0.18s ease, border-color 0.18s ease',
              flexShrink: 0,
            }}
          >
            <span
              style={{
                width: hideEpisodeNames ? 22 : 16,
                height: hideEpisodeNames ? 22 : 16,
                borderRadius: '50%',
                background: hideEpisodeNames ? 'var(--md-sys-color-on-primary)' : 'var(--md-sys-color-outline)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--md-sys-color-primary)',
                transition: 'all 0.18s ease',
              }}
            >
              {hideEpisodeNames && <Check size={13} strokeWidth={3} />}
            </span>
          </button>
        </div>
      </section>

      <section
        className="m3-card"
        style={{
          height: 'auto',
          padding: '20px 22px',
          gap: 16,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
            flexWrap: 'wrap',
          }}
        >
          <div>
            <div className="m3-card-title" style={{ fontSize: 15, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <Monitor size={16} style={{ color: 'var(--md-sys-color-primary)' }} />
              <span>TV Show Quality Display</span>
            </div>
            <div style={{ fontSize: 13, color: 'var(--md-sys-color-on-surface-variant)', marginTop: 3, lineHeight: 1.45 }}>
              Choose how a TV show&apos;s quality is derived from its episodes.
            </div>
          </div>

          <div className="m3-segmented" role="group" aria-label="TV Show quality mode">
            {(
              [
                { value: 'mixed', label: 'Mixed' },
                { value: 'min', label: 'Min' },
                { value: 'max', label: 'Max' },
              ] as { value: TvQualityMode; label: string }[]
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={`m3-seg-btn ${tvQualityMode === opt.value ? 'active' : ''}`}
                onClick={() => onTvQualityModeChange(opt.value)}
              >
                <span className="m3-seg-check" aria-hidden="true">
                  <Check size={14} />
                </span>
                <span>{opt.label}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      <section
        className="m3-card"
        style={{
          height: 'auto',
          padding: '20px 22px',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
          <div className="m3-card-title" style={{ fontSize: 15, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <Link2 size={16} style={{ color: 'var(--md-sys-color-primary)' }} />
            <span>Plex Server Link (app.plex.tv)</span>
          </div>
          {plexServerId && <span className="check-chip ok">Linked</span>}
        </div>

        <div style={{ fontSize: 13, color: 'var(--md-sys-color-on-surface-variant)', lineHeight: 1.5, overflowWrap: 'anywhere' }}>
          Paste any URL from your Plex Web library (e.g.{' '}
          <code style={{ color: 'var(--md-sys-color-primary)', wordBreak: 'break-all' }}>
            app.plex.tv/desktop/#!/server/abc123.../details?...
          </code>
          ) or your Server Machine Identifier. Once linked, &ldquo;Open in Plex&rdquo; buttons appear on movies, shows,
          and episodes.
        </div>

        <input
          type="text"
          className="m3-text-field"
          placeholder="Paste app.plex.tv URL or Server ID"
          value={plexInput}
          onChange={(e) => setPlexInput(e.target.value)}
        />

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
            {plexServerId && (
              <button type="button" className="m3-text-btn" onClick={handleUnlink}>
                <Unlink size={14} />
                Unlink
              </button>
            )}
            {savedFeedback && (
              <span style={{ fontSize: 12.5, color: 'var(--md-sys-color-tertiary)' }}>
                ✓ Saved
              </span>
            )}
          </div>
          <button
            type="button"
            className="m3-tonal-btn"
            disabled={plexInput.trim() === plexServerId.trim()}
            onClick={handleSave}
          >
            Save Server Link
          </button>
        </div>
      </section>
      </div>
      </div>
    </div>
  );
};
