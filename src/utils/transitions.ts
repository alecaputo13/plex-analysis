import { flushSync } from 'react-dom';

export type ViewTransitionKind = 'tab' | 'forward' | 'backward' | 'filter' | 'show-expand' | 'show-collapse';

interface ViewTransitionLike {
  finished: Promise<void>;
}

type DocWithVT = Document & {
  startViewTransition?: (
    arg: (() => void) | { update: () => void; types?: string[] }
  ) => ViewTransitionLike;
};

function animationsAllowed(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
  if (window.matchMedia?.('(max-width: 640px)').matches) return false;
  if (document.documentElement.getAttribute('data-animations') === 'off') return false;
  return true;
}

export function runViewTransition(update: () => void, type: ViewTransitionKind = 'tab'): void {
  const doc = document as DocWithVT;
  if (animationsAllowed() && typeof doc.startViewTransition === 'function') {
    try {
      doc.startViewTransition({
        update: () => {
          flushSync(update);
        },
        types: [type],
      });
    } catch {
      doc.startViewTransition(() => {
        flushSync(update);
      });
    }
  } else {
    update();
  }
}

let activeFilterTransition: ViewTransitionLike | null = null;

/**
 * Animates list/table rows smoothly when search or filter results change.
 * Enables per-row `view-transition-name` only for the duration of the filter
 * transition so scrolling and page switches incur zero per-row snapshot cost.
 */
export function runFilterTransition(update: () => void): void {
  const doc = document as DocWithVT;
  if (!animationsAllowed() || typeof doc.startViewTransition !== 'function') {
    update();
    return;
  }

  const root = document.documentElement;
  root.classList.add('vt-filtering');
  let vt: ViewTransitionLike;
  try {
    vt = doc.startViewTransition({
      update: () => {
        flushSync(update);
      },
      types: ['filter'],
    });
  } catch {
    vt = doc.startViewTransition(() => {
      flushSync(update);
    });
  }
  activeFilterTransition = vt;
  vt.finished.finally(() => {
    if (activeFilterTransition === vt) {
      root.classList.remove('vt-filtering');
      activeFilterTransition = null;
    }
  });
}

let activeShowMorphTransition: ViewTransitionLike | null = null;

/**
 * M3 Container Transform between a TV show table row and the full-screen ShowAnalyticsView.
 */
export function runShowMorphTransition(
  direction: 'expand' | 'collapse',
  showId: string | number,
  update: () => void
): void {
  const doc = document as DocWithVT;
  if (!animationsAllowed() || typeof doc.startViewTransition !== 'function') {
    update();
    return;
  }

  const root = document.documentElement;
  const selector = `tr[data-row-key="${CSS.escape(String(showId))}"]`;
  let morphedRowEl: HTMLElement | null = null;

  root.classList.add('vt-show-morph');
  if (direction === 'expand') {
    morphedRowEl = document.querySelector<HTMLElement>(selector);
    if (morphedRowEl) {
      morphedRowEl.style.viewTransitionName = 'show-card';
    }
  }

  const runUpdate = () => {
    flushSync(update);
    if (direction === 'collapse') {
      morphedRowEl = document.querySelector<HTMLElement>(selector);
      if (morphedRowEl) {
        morphedRowEl.style.viewTransitionName = 'show-card';
      }
    }
  };

  const vtType: ViewTransitionKind = direction === 'expand' ? 'show-expand' : 'show-collapse';
  let vt: ViewTransitionLike;
  try {
    vt = doc.startViewTransition({
      update: runUpdate,
      types: [vtType],
    });
  } catch {
    vt = doc.startViewTransition(runUpdate);
  }

  activeShowMorphTransition = vt;
  vt.finished.finally(() => {
    if (morphedRowEl) {
      morphedRowEl.style.viewTransitionName = '';
    }
    if (activeShowMorphTransition === vt) {
      root.classList.remove('vt-show-morph');
      activeShowMorphTransition = null;
    }
  });
}

/** Deterministic, valid CSS custom-ident for a row key (no collisions across visible rows). */
export function toVtRowName(prefix: string, key: string | number): string {
  const raw = String(key);
  let h = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${prefix}-${(h >>> 0).toString(36)}`;
}
