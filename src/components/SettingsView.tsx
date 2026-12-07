import React from 'react';
import { Check, Moon, Sun } from 'lucide-react';
import { TvQualityMode } from '../types';

interface SettingsViewProps {
  theme: 'dark' | 'light';
  onThemeChange: (theme: 'dark' | 'light') => void;
  ignoreSpecials: boolean;
  onIgnoreSpecialsChange: (value: boolean) => void;
  tvQualityMode: TvQualityMode;
  onTvQualityModeChange: (mode: TvQualityMode) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  theme,
  onThemeChange,
  ignoreSpecials,
  onIgnoreSpecialsChange,
  tvQualityMode,
  onTvQualityModeChange,
}) => {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18, maxWidth: 720, width: '100%' }}>
      <header className="m3-top-bar">
        <div>
          <h1 className="m3-page-title">Settings</h1>
          <div style={{ fontSize: 13, color: 'var(--md-sys-color-on-surface-variant)', marginTop: 4 }}>
            Customize your Plex Analytics experience
          </div>
        </div>
      </header>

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
            <div className="m3-card-title" style={{ fontSize: 15 }}>
              Appearance
            </div>
            <div style={{ fontSize: 13, color: 'var(--md-sys-color-on-surface-variant)', marginTop: 3 }}>
              Switch between dark and light Material Design 3 themes
            </div>
          </div>

          <div className="m3-segmented" role="group" aria-label="Theme selection">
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
            <div className="m3-card-title" style={{ fontSize: 15 }}>
              Ignore Specials (Season 0) in TV Show issues
            </div>
            <div style={{ fontSize: 13, color: 'var(--md-sys-color-on-surface-variant)', marginTop: 3, lineHeight: 1.45 }}>
              When enabled, track or subtitle problems in Season 0 won&apos;t flag the TV show in the main list or filters.
              You can still inspect Season 0 issues inside the show&apos;s detailed view.
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={ignoreSpecials}
            aria-label="Ignore Specials (Season 0) in TV Show issues"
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
            <div className="m3-card-title" style={{ fontSize: 15 }}>
              TV Show Quality Display
            </div>
            <div style={{ fontSize: 13, color: 'var(--md-sys-color-on-surface-variant)', marginTop: 3, lineHeight: 1.45 }}>
              Choose how a TV show&apos;s quality is calculated from its episodes (respects the Season 0 setting above).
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
                {tvQualityMode === opt.value && <Check size={14} />}
                <span>{opt.label}</span>
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};
