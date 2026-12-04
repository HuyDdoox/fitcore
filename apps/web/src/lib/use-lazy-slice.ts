'use client';

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

export function computeNextSliceCount(currentCount: number, step: number, total: number): number {
  const safeStep = Math.max(1, Math.floor(step));
  const safeTotal = Math.max(0, Math.floor(total));
  const safeCurrent = Math.max(0, Math.floor(currentCount));
  return Math.min(safeTotal, safeCurrent + safeStep);
}

export function useIntersectionSentinel(options: {
  onIntersect: () => void;
  enabled: boolean;
  rootRef?: RefObject<Element | null>;
  rootMargin?: string;
}) {
  const { onIntersect, enabled, rootRef, rootMargin = '220px' } = options;
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const callbackRef = useRef(onIntersect);
  callbackRef.current = onIntersect;

  useEffect(() => {
    if (!enabled) return;
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') return;
    const node = sentinelRef.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          callbackRef.current();
        }
      },
      {
        root: rootRef?.current ?? null,
        rootMargin,
        threshold: 0.01,
      }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [enabled, rootRef, rootMargin]);

  return sentinelRef;
}

export function useLazySlice<T>(
  items: T[],
  initialCount = 6,
  step = 6,
  rootRef?: RefObject<Element | null>
) {
  const [visibleCount, setVisibleCount] = useState(initialCount);

  useEffect(() => {
    setVisibleCount(initialCount);
  }, [items.length, initialCount]);

  const hasMore = visibleCount < items.length;

  const loadMore = useCallback(() => {
    setVisibleCount((prev) => computeNextSliceCount(prev, step, items.length));
  }, [step, items.length]);

  const sentinelRef = useIntersectionSentinel({
    onIntersect: loadMore,
    enabled: hasMore,
    rootRef,
    rootMargin: '240px',
  });

  return {
    visibleItems: items.slice(0, visibleCount),
    visibleCount: Math.min(visibleCount, items.length),
    totalCount: items.length,
    hasMore,
    loadMore,
    sentinelRef,
  };
}
