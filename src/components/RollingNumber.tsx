import React from 'react';

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

interface RollingNumberProps {
  value: string;
  className?: string;
}

/**
 * Slot-machine / rolling odometer display for formatted KPI strings
 * (e.g. "12,509", "41,238 GB", "98.4%", "1y 24d 12h").
 * Digits are keyed from right-to-left so place values smoothly roll
 * when numbers grow or shrink. Automatically snaps without animation
 * when `[data-animations='off']` or `prefers-reduced-motion: reduce`.
 */
export const RollingNumber: React.FC<RollingNumberProps> = ({ value, className }) => {
  // Assign stable right-to-left keys per character category (digit vs non-digit)
  let digitIdx = 0;
  let otherIdx = 0;
  const chars = Array.from(value);
  const tokens: { ch: string; isDigit: boolean; key: string }[] = new Array(chars.length);

  for (let i = chars.length - 1; i >= 0; i--) {
    const ch = chars[i];
    const isDigit = ch >= '0' && ch <= '9';
    if (isDigit) {
      tokens[i] = { ch, isDigit: true, key: `d-${digitIdx++}` };
    } else {
      tokens[i] = { ch, isDigit: false, key: `s-${otherIdx++}-${ch}` };
    }
  }

  return (
    <span className={className ? `odometer ${className}` : 'odometer'} aria-label={value}>
      <span aria-hidden="true" className="odometer-inner">
        {tokens.map((t) =>
          t.isDigit ? (
            <span key={t.key} className="odometer-slot">
              <span
                className="odometer-strip"
                style={{ transform: `translateY(${-Number(t.ch) * 10}%)` }}
              >
                {DIGITS.map((d) => (
                  <span key={d} className="odometer-digit">
                    {d}
                  </span>
                ))}
              </span>
            </span>
          ) : (
            <span key={t.key} className="odometer-static">
              {t.ch === ' ' ? '\u00A0' : t.ch}
            </span>
          )
        )}
      </span>
    </span>
  );
};
