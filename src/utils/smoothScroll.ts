import Lenis from 'lenis';

let lenisInstance: Lenis | null = null;

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Initializes global silky inertial wheel & touch scrolling using Lenis.
 */
export function initSmoothScroll(): Lenis | null {
  if (typeof window === 'undefined' || prefersReducedMotion()) return null;
  if (lenisInstance) return lenisInstance;

  lenisInstance = new Lenis({
    lerp: 0.085,
    smoothWheel: true,
    wheelMultiplier: 0.95,
    touchMultiplier: 1.4,
    autoRaf: true,
    allowNestedScroll: 'smooth',
  });

  return lenisInstance;
}

export function destroySmoothScroll(): void {
  if (lenisInstance) {
    lenisInstance.destroy();
    lenisInstance = null;
  }
}

export function resizeSmoothScroll(): void {
  lenisInstance?.resize();
}

/**
 * Programmatic smooth scroll to top using Lenis when active, with native fallback.
 */
export function scrollToTop(immediate = false): void {
  if (typeof window === 'undefined') return;
  if (lenisInstance) {
    lenisInstance.scrollTo(0, {
      immediate,
      duration: immediate ? 0 : 0.75,
    });
  } else {
    window.scrollTo({ top: 0, left: 0, behavior: immediate ? 'instant' : 'smooth' });
  }
}
