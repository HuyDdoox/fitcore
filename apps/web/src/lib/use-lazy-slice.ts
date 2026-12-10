'use client';

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { registerScrollStepGate } from './scroll-step-arbiter';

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
  stepLocked?: boolean;
}) {
  const { onIntersect, enabled, rootRef, rootMargin = '0px 0px -24px 0px', stepLocked = true } =
    options;
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const callbackRef = useRef(onIntersect);
  callbackRef.current = onIntersect;

  useEffect(() => {
    if (!enabled) return;
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') return;
    const node = sentinelRef.current;
    if (!node) return;

    const rootEl = rootRef?.current ?? null;

    // 1. Viewport-level progressive list sentinel: join the global 1-scroll-gesture arbiter
    if (stepLocked && !rootEl) {
      let isIntersecting = false;
      const gateHandle = registerScrollStepGate({
        getElement: () => sentinelRef.current,
        isIntersecting: () => isIntersecting,
        onUnlock: () => callbackRef.current(),
      });

      const observer = new IntersectionObserver(
        (entries) => {
          isIntersecting = entries.some((entry) => entry.isIntersecting);
          if (isIntersecting) {
            gateHandle.notifyIntersection();
          }
        },
        {
          root: null,
          rootMargin,
          threshold: 0.01,
        }
      );

      observer.observe(node);
      return () => {
        observer.disconnect();
        gateHandle.unregister();
      };
    }

    // 2. Inner scroll-container sentinel (e.g. Sticky Reviews box on /community):
    // Apply container-scoped Scroll-Idle lock so 1 scroll gesture loads at most 1 batch.
    if (stepLocked && rootEl) {
      let isIntersecting = false;
      let lockedUntilIdle = false;
      let pendingIntentAt = 0;
      let lastUnlockAt = 0;
      let lastActivityAt = 0;
      let restingScrollTop = rootEl.scrollTop;
      let idleTimer: ReturnType<typeof setTimeout> | null = null;

      const scheduleIdle = () => {
        if (idleTimer !== null) clearTimeout(idleTimer);
        const now = Date.now();
        const delay = Math.max(160, 320 - (now - lastUnlockAt));
        idleTimer = setTimeout(() => {
          const cur = Date.now();
          if (cur - lastActivityAt < 155 || cur - lastUnlockAt < 315) {
            scheduleIdle();
            return;
          }
          idleTimer = null;
          lockedUntilIdle = false;
          pendingIntentAt = 0;
          restingScrollTop = rootEl.scrollTop;
        }, delay);
      };

      const tryConsume = () => {
        if (lockedUntilIdle || !isIntersecting) return;
        const now = Date.now();
        if (pendingIntentAt === 0 || now - pendingIntentAt > 260) return;
        pendingIntentAt = 0;
        lockedUntilIdle = true;
        lastUnlockAt = now;
        lastActivityAt = now;
        scheduleIdle();
        callbackRef.current();
      };

      const onContainerScroll = () => {
        if (lockedUntilIdle) {
          lastActivityAt = Date.now();
          scheduleIdle();
          return;
        }
        const top = rootEl.scrollTop;
        if (top < restingScrollTop) {
          restingScrollTop = top;
          return;
        }
        if (top > Math.max(8, restingScrollTop + 12)) {
          pendingIntentAt = Date.now();
          tryConsume();
        }
      };

      const onContainerWheel = (e: Event) => {
        const we = e as WheelEvent;
        if (lockedUntilIdle) {
          if (Math.abs(we.deltaY) > 1) {
            lastActivityAt = Date.now();
            scheduleIdle();
          }
          return;
        }
        if (we.deltaY > 6) {
          pendingIntentAt = Date.now();
          tryConsume();
        }
      };

      const observer = new IntersectionObserver(
        (entries) => {
          isIntersecting = entries.some((entry) => entry.isIntersecting);
          if (isIntersecting) tryConsume();
        },
        {
          root: rootEl,
          rootMargin,
          threshold: 0.01,
        }
      );

      observer.observe(node);
      rootEl.addEventListener('scroll', onContainerScroll, { passive: true });
      rootEl.addEventListener('wheel', onContainerWheel, { passive: true });

      return () => {
        observer.disconnect();
        rootEl.removeEventListener('scroll', onContainerScroll);
        rootEl.removeEventListener('wheel', onContainerWheel);
        if (idleTimer !== null) clearTimeout(idleTimer);
      };
    }

    // 3. Opt-out raw IntersectionObserver mode
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          callbackRef.current();
        }
      },
      {
        root: rootEl,
        rootMargin,
        threshold: 0.01,
      }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [enabled, rootRef, rootMargin, stepLocked]);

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
    rootMargin: '0px 0px -16px 0px',
    stepLocked: true,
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
