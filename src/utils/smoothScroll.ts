export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Native hardware-composited scrolling is active on all wheel & touch input
 * for 1:1 zero-latency response without JavaScript scroll hijacking.
 */
export function initSmoothScroll(): null {
  return null;
}

export function destroySmoothScroll(): void {
  // No-op when using native compositor scrolling
}

export function resizeSmoothScroll(): void {
  // No-op when using native compositor scrolling
}

/**
 * Smooth programmatic scroll to top using native compositor smooth-scrolling.
 */
export function scrollToTop(immediate = false): void {
  if (typeof window === 'undefined') return;
  window.scrollTo({
    top: 0,
    left: 0,
    behavior: immediate || prefersReducedMotion() ? 'instant' : 'smooth',
  });
}
