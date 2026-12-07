import React from 'react';
import { Check, Moon, Sun } from 'lucide-react';

interface SettingsViewProps {
  theme: 'dark' | 'light';
  onThemeChange: (theme: 'dark' | 'light') => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({ theme, onThemeChange }) => {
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
    </div>
  );
};
