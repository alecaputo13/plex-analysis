import { RefObject, useEffect, useLayoutEffect, useRef } from 'react';

const M3_FAST_SPATIAL_EASING =
  'linear(0, 0.0852, 0.2774, 0.5018, 0.7097, 0.8757, 0.9913, 1.0598, 1.0901, 1.0937, 1.0811, 1.0611, 1.04, 1.0215, 1.0074, 0.9981, 0.993, 0.9911, 0.9914, 0.9929, 0.9949, 0.9969, 1)';
const M3_FALLBACK_EASING = 'cubic-bezier(0.2, 0, 0, 1)';

function getSpatialEasing(): string {
  if (typeof CSS !== 'undefined' && CSS.supports?.('animation-timing-function', 'linear(0, 1)')) {
    return M3_FAST_SPATIAL_EASING;
  }
  return M3_FALLBACK_EASING;
}

function animationsAllowed(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
  if (window.matchMedia?.('(max-width: 640px)').matches) return false;
  if (document.documentElement.getAttribute('data-animations') === 'off') return false;
  return true;
}

const TICK_EXTRA_PX = 20; // .m3-chip-check expands from width:0, margin-right:-6px to width:14px, margin-right:0

/**
 * Prevent a filter chip from jumping onto the next line when clicked:
 * if an unselected expanding chip fits on the current flex row now,
 * but would overflow that row once its checkmark (+20px) appears,
 * pre-wrap it onto the next row already.
 */
function applyPreWrap(container: HTMLElement): void {
  const children = Array.from(container.children) as HTMLElement[];

  // Clear any spacers applied on the previous pass
  for (const el of children) {
    if (el.dataset.wrapSpacer === '1') {
      const orig = el.dataset.origMarginRight ?? '';
      if (orig) el.style.marginRight = orig;
      else el.style.removeProperty('margin-right');
      delete el.dataset.wrapSpacer;
      delete el.dataset.origMarginRight;
    }
  }

  const cs = getComputedStyle(container);
  if (cs.flexWrap === 'nowrap') return;

  const containerWidth = container.clientWidth;
  if (containerWidth <= 0) return;

  const gap = parseFloat(cs.columnGap) || parseFloat(cs.gap) || 8;
  let rowWidth = 0;
  let prevVisible: HTMLElement | null = null;

  for (const el of children) {
    const rawW = el.offsetWidth;
    if (rawW < 1) continue;

    const elStyle = getComputedStyle(el);
    const extraMargin = (parseFloat(elStyle.marginLeft) || 0) + (parseFloat(elStyle.marginRight) || 0);
    const w = rawW + extraMargin;

    const isUnselectedExpandingChip =
      el.classList.contains('m3-chip') &&
      !el.classList.contains('selected') &&
      Boolean(el.querySelector('.m3-chip-check'));
    const extra = isUnselectedExpandingChip ? TICK_EXTRA_PX : 0;

    if (rowWidth === 0) {
      rowWidth = w;
      prevVisible = el;
      continue;
    }

    const naturalNext = rowWidth + gap + w;
    if (naturalNext > containerWidth + 0.5) {
      // Naturally wraps onto a new row
      rowWidth = w;
      prevVisible = el;
    } else if (naturalNext + extra > containerWidth + 0.5 && prevVisible) {
      // Fits now, but selecting it would push it to the next row — pre-wrap ONLY this chip
      // Keep prevVisible strictly within containerWidth (-2px safety) so prevVisible never wraps too
      const spacer = Math.max(0, Math.floor(containerWidth - rowWidth - 2));
      if (spacer > 0) {
        prevVisible.dataset.origMarginRight = prevVisible.style.marginRight || '';
        prevVisible.dataset.wrapSpacer = '1';
        prevVisible.style.marginRight = `${spacer}px`;
      }
      rowWidth = w;
      prevVisible = el;
    } else {
      rowWidth = naturalNext;
      prevVisible = el;
    }
  }
}

/**
 * FLIP layout animation for wrapping filter chip bars:
 * - Pre-wraps any chip whose selected checkmark would otherwise push it to a new row.
 * - Chips staying on the same row glide smoothly horizontally to their new X position.
 * - Chips that wrap onto the next row (or pull back up to the previous row) smoothly
 *   slide and fade into their new line instead of teleporting.
 */
export function useFlipChips(
  containerRef: RefObject<HTMLElement | null>,
  deps: readonly unknown[],
  resetKey?: string
): void {
  const prevRectsRef = useRef<Map<string, DOMRect>>(new Map());
  const lastResetKeyRef = useRef<string | undefined>(resetKey);

  // Re-run pre-wrap and clear cached FLIP rects when container mounts, resizes, or webfonts finish loading
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;
    const onResize = () => {
      if (cancelled) return;
      prevRectsRef.current.clear();
      applyPreWrap(container);
    };
    document.fonts?.ready.then(() => {
      if (!cancelled) applyPreWrap(container);
    });
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(onResize);
      ro.observe(container);
      return () => {
        cancelled = true;
        ro.disconnect();
      };
    }
    window.addEventListener('resize', onResize);
    return () => {
      cancelled = true;
      window.removeEventListener('resize', onResize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [containerRef, resetKey, ...deps]);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    applyPreWrap(container);

    const nodes = Array.from(container.querySelectorAll<HTMLElement>('[data-flip-key]'));
    const nextRects = new Map<string, DOMRect>();
    for (const el of nodes) {
      const k = el.dataset.flipKey;
      if (k) nextRects.set(k, el.getBoundingClientRect());
    }

    const isReset = lastResetKeyRef.current !== resetKey;
    lastResetKeyRef.current = resetKey;

    if (!isReset && animationsAllowed() && prevRectsRef.current.size > 0) {
      const easing = getSpatialEasing();
      for (const el of nodes) {
        const k = el.dataset.flipKey;
        if (!k) continue;
        const prev = prevRectsRef.current.get(k);
        const next = nextRects.get(k);
        if (!prev || !next) continue;

        const dx = prev.left - next.left;
        const dy = prev.top - next.top;
        if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;

        // Cancel any in-flight FLIP animation on this chip before starting the new one
        for (const anim of el.getAnimations()) {
          if (anim.id === 'chip-flip') anim.cancel();
        }

        if (Math.abs(dy) <= 4) {
          // Same row: smooth horizontal FLIP glide
          const anim = el.animate(
            [
              { transform: `translate3d(${dx.toFixed(1)}px, 0, 0)` },
              { transform: 'translate3d(0, 0, 0)' },
            ],
            { duration: 350, easing }
          );
          anim.id = 'chip-flip';
        } else {
          // Wrapped onto a new row: smoothly enter on the new line
          const wrappedDown = dy < 0;
          const anim = el.animate(
            [
              {
                opacity: 0,
                transform: `translate3d(${wrappedDown ? -16 : 16}px, ${wrappedDown ? -6 : 6}px, 0) scale(0.94)`,
              },
              {
                opacity: 1,
                transform: 'translate3d(0, 0, 0) scale(1)',
              },
            ],
            { duration: 300, easing }
          );
          anim.id = 'chip-flip';
        }
      }
    }

    prevRectsRef.current = nextRects;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey, ...deps]);
}
