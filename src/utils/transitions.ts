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

let vtPhase: 'a' | 'b' = 'a';
let activeMainTransition: ViewTransitionLike | null = null;

function flipVtPhase(): void {
  vtPhase = vtPhase === 'a' ? 'b' : 'a';
  document.documentElement.dataset.vtPhase = vtPhase;
}

export function runViewTransition(update: () => void, type: ViewTransitionKind = 'tab'): void {
  const doc = document as DocWithVT;
  if (animationsAllowed() && typeof doc.startViewTransition === 'function') {
    const root = document.documentElement;
    if (!root.dataset.vtPhase) {
      root.dataset.vtPhase = vtPhase;
    }
    root.classList.add('vt-active');
    const doUpdate = () => {
      flipVtPhase();
      flushSync(update);
    };
    let vt: ViewTransitionLike;
    try {
      vt = doc.startViewTransition({
        update: doUpdate,
        types: [type],
      });
    } catch {
      vt = doc.startViewTransition(doUpdate);
    }
    activeMainTransition = vt;
    vt.finished.finally(() => {
      if (activeMainTransition === vt) {
        root.classList.remove('vt-active');
        activeMainTransition = null;
      }
    });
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
 * `prepare` runs synchronously before capturing the old snapshot (e.g. marking the morphing row key);
 * `update` runs inside startViewTransition; `cleanup` runs when the transition finishes.
 */
export function runShowMorphTransition(
  direction: 'expand' | 'collapse',
  prepare: () => void,
  update: () => void,
  cleanup: () => void
): void {
  const doc = document as DocWithVT;
  if (!animationsAllowed() || typeof doc.startViewTransition !== 'function') {
    update();
    return;
  }

  const root = document.documentElement;
  if (!root.dataset.vtPhase) {
    root.dataset.vtPhase = vtPhase;
  }
  root.classList.add('vt-active', 'vt-show-morph');
  flushSync(prepare);

  const vtType: ViewTransitionKind = direction === 'expand' ? 'show-expand' : 'show-collapse';
  const doUpdate = () => {
    flipVtPhase();
    flushSync(update);
  };
  let vt: ViewTransitionLike;
  try {
    vt = doc.startViewTransition({
      update: doUpdate,
      types: [vtType],
    });
  } catch {
    vt = doc.startViewTransition(doUpdate);
  }

  activeShowMorphTransition = vt;
  vt.finished.finally(() => {
    if (activeShowMorphTransition === vt) {
      root.classList.remove('vt-active', 'vt-show-morph');
      activeShowMorphTransition = null;
      cleanup();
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
