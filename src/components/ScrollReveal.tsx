import React, { useEffect, useRef, useState } from 'react';
import { prefersReducedMotion } from '../utils/smoothScroll';

interface ScrollRevealProps {
  children: React.ReactNode;
  className?: string;
  delayMs?: number;
  direction?: 'up' | 'scale' | 'none';
}

/**
 * Lightweight GPU-composited section reveal using IntersectionObserver.
 * Uses small 12px translate3d & fast 320ms easing so fast scrolling never feels sluggish.
 */
export const ScrollReveal: React.FC<ScrollRevealProps> = ({
  children,
  className = '',
  delayMs = 0,
  direction = 'up',
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const [isVisible, setIsVisible] = useState(
    () => prefersReducedMotion() || typeof IntersectionObserver === 'undefined'
  );

  useEffect(() => {
    if (isVisible) return;
    const el = ref.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setIsVisible(true);
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.01, rootMargin: '0px 0px 100px 0px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [isVisible]);

  const hiddenTransform =
    direction === 'up'
      ? 'translate3d(0, 12px, 0)'
      : direction === 'scale'
      ? 'translate3d(0, 8px, 0) scale(0.985)'
      : 'translate3d(0, 0, 0)';

  return (
    <div
      ref={ref}
      className={className}
      style={{
        opacity: isVisible ? 1 : 0,
        transform: isVisible ? 'translate3d(0, 0, 0) scale(1)' : hiddenTransform,
        transition: `opacity 0.34s cubic-bezier(0.22, 1, 0.36, 1) ${Math.min(delayMs, 60)}ms, transform 0.34s cubic-bezier(0.22, 1, 0.36, 1) ${Math.min(delayMs, 60)}ms`,
        contain: 'layout style',
      }}
    >
      {children}
    </div>
  );
};
