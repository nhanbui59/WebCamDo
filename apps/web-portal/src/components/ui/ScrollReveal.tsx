'use client';

import { useEffect, useRef, type RefObject } from 'react';

export function useScrollReveal<T extends HTMLElement = HTMLDivElement>(
  options?: IntersectionObserverInit,
): RefObject<T | null> {
  const ref = useRef<T>(null);

  useEffect(() => {
    document.documentElement.classList.add('js-ready');
    const el = ref.current;
    if (!el) return;

    const prefersReduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || typeof IntersectionObserver === 'undefined') {
      el.classList.add('is-visible');
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        }
      },
      {
        threshold: 0.02,
        rootMargin: '0px 0px -20px 0px',
        ...options,
      },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [options]);

  return ref;
}

export function ScrollReveal({
  children,
  className = '',
  stagger = false,
  delay,
}: {
  children: React.ReactNode;
  className?: string;
  stagger?: boolean;
  delay?: 1 | 2 | 3 | 4;
}) {
  const ref = useScrollReveal<HTMLDivElement>();
  const revealClass = stagger ? 'scroll-reveal-stagger' : 'scroll-reveal';
  const delayClass = delay ? `scroll-reveal-delay-${delay}` : '';

  return (
    <div ref={ref} className={`${revealClass} ${delayClass} ${className}`.trim()}>
      {children}
    </div>
  );
}
