'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { AnimatePresence, motion, useReducedMotion, type Variants } from 'framer-motion';
import { ArrowUp, ChevronDown, ChevronUp } from 'lucide-react';

export interface FitCoreDeckSection {
  id: string;
  label: string;
  content: ReactNode;
  onEnter?: () => void;
  hasEmbeddedFooter?: boolean;
  surface?: 'dark' | 'light';
  bgClass?: string;
}

export interface FitCoreSectionDeckProps {
  sections: FitCoreDeckSection[];
  initialIndex?: number;
  activeIndex?: number;
  onActiveIndexChange?: (index: number) => void;
  surface?: 'dark' | 'light';
  pinnedTopBar?: ReactNode;
  extraLeftAction?: ReactNode;
  extraRightAction?: ReactNode;
  testId?: string;
}

const DECK_IDLE_MS = 380;
const DECK_MIN_GAP_MS = 760;
const INNER_BOUNDARY_PAUSE_MS = 160;

const stageVariants: Variants = {
  initial: (dir: number) => ({
    opacity: 0,
    y: dir >= 0 ? 56 : -56,
    scale: 0.986,
    filter: 'blur(5px)',
  }),
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    filter: 'blur(0px)',
    transition: { duration: 0.42, ease: [0.22, 1, 0.36, 1] },
    transitionEnd: { filter: 'none', transform: 'none' },
  },
  exit: (dir: number) => ({
    opacity: 0,
    y: dir >= 0 ? -44 : 44,
    scale: 0.988,
    filter: 'blur(3px)',
    transition: { duration: 0.18, ease: [0.4, 0, 1, 1] },
  }),
};

const reducedStageVariants: Variants = {
  initial: { opacity: 0 },
  animate: {
    opacity: 1,
    transition: { duration: 0.15 },
    transitionEnd: { filter: 'none', transform: 'none' },
  },
  exit: { opacity: 0, transition: { duration: 0.12 } },
};

/**
 * FitCoreSectionDeck — Exclusive Single-Section Viewport Stage.
 *
 * Renders ONLY `sections[activeIndex]` inside a locked viewport container
 * (`h-[calc(100vh-var(--fc-header-offset,65px))]`), unmounting all other sections
 * so scrolling never stacks/accumulates multiple sections into a long page.
 *
 * - Downward scroll (wheel / ArrowDown / PageDown / swipe up) at the bottom edge
 *   replaces the current section with ONLY the next section (+1).
 * - Upward scroll (wheel / ArrowUp / PageUp / swipe down) at the top edge
 *   replaces the current section with ONLY the previous section (-1).
 * - Multi-notch wheel rolls and smooth-scroll inertia are absorbed cleanly while
 *   locked (`720ms` min gap + `380ms` quiet idle) so 1 hand motion = strictly 1 section.
 */
export function FitCoreSectionDeck({
  sections,
  initialIndex = 0,
  activeIndex: controlledIndex,
  onActiveIndexChange,
  surface = 'dark',
  pinnedTopBar,
  extraLeftAction,
  extraRightAction,
  testId = 'fitcore-section-deck',
}: FitCoreSectionDeckProps) {
  const prefersReducedMotion = useReducedMotion();
  const [internalIndex, setInternalIndex] = useState(initialIndex);
  const [direction, setDirection] = useState<1 | -1>(1);

  const isControlled = controlledIndex !== undefined;
  const rawIndex = isControlled ? controlledIndex : internalIndex;
  const safeIndex =
    sections.length === 0 ? 0 : Math.min(Math.max(0, rawIndex), sections.length - 1);

  const deckRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);

  const safeIndexRef = useRef(safeIndex);
  const sectionsRef = useRef(sections);
  const onChangeRef = useRef(onActiveIndexChange);
  safeIndexRef.current = safeIndex;
  sectionsRef.current = sections;
  onChangeRef.current = onActiveIndexChange;

  const lockedRef = useRef(false);
  const lastSwitchAtRef = useRef(0);
  const lastActivityAtRef = useRef(0);
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const prevScrollTopRef = useRef(0);
  const lastInnerScrollAtRef = useRef(0);
  const touchStartYRef = useRef<number | null>(null);

  const scheduleIdleUnlock = useCallback(() => {
    if (idleTimerRef.current !== null) {
      clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
    const now = Date.now();
    const waitQuiet = DECK_IDLE_MS;
    const waitMinGap = Math.max(0, DECK_MIN_GAP_MS - (now - lastSwitchAtRef.current));
    const delay = Math.max(waitQuiet, waitMinGap);

    idleTimerRef.current = setTimeout(() => {
      const cur = Date.now();
      if (
        cur - lastActivityAtRef.current < DECK_IDLE_MS - 5 ||
        cur - lastSwitchAtRef.current < DECK_MIN_GAP_MS - 5
      ) {
        scheduleIdleUnlock();
        return;
      }
      idleTimerRef.current = null;
      lockedRef.current = false;
    }, delay);
  }, []);

  const bumpLockedActivity = useCallback(() => {
    lastActivityAtRef.current = Date.now();
    scheduleIdleUnlock();
  }, [scheduleIdleUnlock]);

  const goToIndex = useCallback(
    (targetIdx: number, explicitDir?: 1 | -1) => {
      const len = sectionsRef.current.length;
      if (len === 0) return;
      const clamped = Math.min(Math.max(0, targetIdx), len - 1);
      const current = safeIndexRef.current;
      if (clamped === current) return;

      const dir: 1 | -1 = explicitDir ?? (clamped > current ? 1 : -1);
      setDirection(dir);

      const now = Date.now();
      lockedRef.current = true;
      lastSwitchAtRef.current = now;
      lastActivityAtRef.current = now;
      scheduleIdleUnlock();

      if (!isControlled) {
        setInternalIndex(clamped);
      }
      onChangeRef.current?.(clamped);
    },
    [isControlled, scheduleIdleUnlock]
  );

  // Reset inner scroll position and invoke lazy onEnter callback whenever active section changes
  useEffect(() => {
    const vp = viewportRef.current;
    if (vp) {
      vp.scrollTop = 0;
    }
    prevScrollTopRef.current = 0;
    lastInnerScrollAtRef.current = 0;
    sectionsRef.current[safeIndex]?.onEnter?.();
  }, [safeIndex]);

  useEffect(() => {
    return () => {
      if (idleTimerRef.current !== null) {
        clearTimeout(idleTimerRef.current);
      }
    };
  }, []);

  // Track inner scroll movement inside the active section (only relevant when a section exceeds viewport)
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const onInnerScroll = () => {
      const cur = vp.scrollTop;
      if (Math.abs(cur - prevScrollTopRef.current) > 2) {
        prevScrollTopRef.current = cur;
        lastInnerScrollAtRef.current = Date.now();
      }
    };
    vp.addEventListener('scroll', onInnerScroll, { passive: true });
    return () => vp.removeEventListener('scroll', onInnerScroll);
  }, []);

  // Attach wheel / touch / keyboard listeners on window for responsive 2-way single-section switching
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const shouldIgnoreForOverlayOrNested = (
      target: EventTarget | null,
      deltaY: number
    ): boolean => {
      if (typeof Element === 'undefined' || !(target instanceof Element)) return false;
      if (target.closest('[role="dialog"]')) return true;
      const vp = viewportRef.current;
      const nestedScroll = target.closest('.fitcore-scroll') as HTMLElement | null;
      if (nestedScroll && nestedScroll !== vp && nestedScroll.scrollHeight > nestedScroll.clientHeight + 2) {
        if (
          deltaY > 0 &&
          nestedScroll.scrollTop + nestedScroll.clientHeight < nestedScroll.scrollHeight - 2
        ) {
          return true;
        }
        if (deltaY < 0 && nestedScroll.scrollTop > 2) {
          return true;
        }
      }
      return false;
    };

    const tryStep = (deltaY: number, cancelEvent?: () => void) => {
      const vp = viewportRef.current;
      const len = sectionsRef.current.length;
      const current = safeIndexRef.current;
      if (len <= 1) return;

      if (lockedRef.current) {
        cancelEvent?.();
        if (Math.abs(deltaY) > 1) bumpLockedActivity();
        return;
      }

      const hasInnerOverflow = Boolean(vp && vp.scrollHeight > vp.clientHeight + 10);
      const atBottom = !vp || vp.scrollTop + vp.clientHeight >= vp.scrollHeight - 8;
      const atTop = !vp || vp.scrollTop <= 8;
      const justScrolledInner =
        hasInnerOverflow && Date.now() - lastInnerScrollAtRef.current < INNER_BOUNDARY_PAUSE_MS;

      if (deltaY > 10 && current < len - 1) {
        if (!atBottom) return; // Let user scroll down inside this tall section first
        if (justScrolledInner) return;
        cancelEvent?.();
        goToIndex(current + 1, 1);
        return;
      }

      if (deltaY < -10 && current > 0) {
        if (!atTop) return; // Let user scroll up inside this tall section first
        if (justScrolledInner) return;
        cancelEvent?.();
        goToIndex(current - 1, -1);
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (shouldIgnoreForOverlayOrNested(e.target, e.deltaY)) return;
      const vp = viewportRef.current;
      const targetInsideVp = Boolean(vp && e.target instanceof Node && vp.contains(e.target));
      tryStep(e.deltaY, () => {
        if (e.cancelable) e.preventDefault();
      });
      // If wheel happened over sticky header/controller bar while active section has inner overflow, forward scroll cleanly
      if (
        !lockedRef.current &&
        vp &&
        !targetInsideVp &&
        vp.scrollHeight > vp.clientHeight + 10
      ) {
        const atBottom = vp.scrollTop + vp.clientHeight >= vp.scrollHeight - 8;
        const atTop = vp.scrollTop <= 8;
        if ((e.deltaY > 0 && !atBottom) || (e.deltaY < 0 && !atTop)) {
          if (e.cancelable) e.preventDefault();
          vp.scrollTop += e.deltaY;
        }
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      if (shouldIgnoreForOverlayOrNested(e.target, 0)) return;
      const t = e.touches[0];
      if (t) touchStartYRef.current = t.clientY;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (touchStartYRef.current === null) return;
      const t = e.touches[0];
      if (!t) return;
      const deltaY = touchStartYRef.current - t.clientY;
      if (Math.abs(deltaY) < 28) return;
      if (shouldIgnoreForOverlayOrNested(e.target, deltaY)) return;
      tryStep(deltaY);
      touchStartYRef.current = t.clientY;
    };

    const onTouchEnd = () => {
      touchStartYRef.current = null;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (typeof document !== 'undefined') {
        const active = document.activeElement as HTMLElement | null;
        if (
          active &&
          (['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName) || active.isContentEditable)
        ) {
          return;
        }
      }
      if (shouldIgnoreForOverlayOrNested(e.target, 0)) return;
      if (e.key === 'ArrowDown' || e.key === 'PageDown') {
        tryStep(100, () => e.preventDefault());
      } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
        tryStep(-100, () => e.preventDefault());
      }
    };

    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [bumpLockedActivity, goToIndex]);

  const activeSection = sections[safeIndex];
  const effectiveSurface = activeSection?.surface ?? surface;
  const isLight = effectiveSurface === 'light';
  const rootBgClass =
    activeSection?.bgClass ??
    (isLight ? 'bg-[#E8ECF2] text-[#0A0A0A]' : 'bg-[#0A0A0A] text-white');
  const total = sections.length;

  const railThemeVars = (
    isLight
      ? {
          '--fc-surface-hover': '#0a0a0a',
          '--fc-surface-active': '#0a0a0a',
          '--fc-ctrl-white-fx': '#0a0a0a',
          '--fc-ctrl-dark-fx': '#ff5500',
          '--fc-ctrl-orange-fx': '#0a0a0a',
        }
      : {
          '--fc-surface-hover': '#ffffff',
          '--fc-surface-active': '#ff5500',
          '--fc-ctrl-white-fx': '#ff5500',
          '--fc-ctrl-dark-fx': '#ffffff',
          '--fc-ctrl-orange-fx': '#ffffff',
        }
  ) as CSSProperties;

  return (
    <div
      ref={deckRef}
      data-testid={testId}
      data-active-section-index={safeIndex}
      data-active-surface={effectiveSurface}
      className={`relative flex h-[calc(100vh-var(--fc-header-offset,65px))] w-full flex-col overflow-hidden ${rootBgClass}`}
    >
      {/* Unified Left Vertical Swiss Index Rail — page numbers live ONLY on the left edge */}
      {total > 1 && (
        <aside
          aria-label="Mục lục section"
          data-testid="deck-side-rail"
          data-rail-surface={effectiveSurface}
          style={railThemeVars}
          className="fixed left-2.5 top-1/2 z-30 hidden -translate-y-1/2 flex-col items-center gap-2 sm:flex"
        >
          <button
            type="button"
            data-testid="deck-prev-btn"
            aria-label="Section trước"
            disabled={safeIndex <= 0}
            onClick={() => goToIndex(safeIndex - 1, -1)}
            className={`flex h-7 w-9 items-center justify-center border transition ${
              isLight
                ? 'border-[#D4D4D8] bg-white text-[#0A0A0A] hover:border-[#0A0A0A] hover:text-[#0A0A0A] disabled:cursor-not-allowed disabled:border-[#E4E4E7] disabled:bg-[#F4F4F5] disabled:text-zinc-400'
                : 'border-[#262626] bg-[#161616] text-zinc-200 hover:border-white hover:text-white disabled:cursor-not-allowed disabled:border-[#1F1F22] disabled:bg-[#111111] disabled:text-zinc-600'
            }`}
          >
            <ChevronUp className="h-3.5 w-3.5" />
          </button>

          {sections.map((sec, idx) => {
            const active = idx === safeIndex;
            const numStr = String(idx + 1).padStart(2, '0');
            return (
              <div key={sec.id} className="group/rail relative">
                <button
                  type="button"
                  data-testid={`deck-step-${idx + 1}`}
                  data-active={active ? 'true' : undefined}
                  aria-label={`Chuyển đến Section ${numStr} — ${sec.label}`}
                  onClick={() => goToIndex(idx)}
                  className={`flex h-9 w-9 items-center justify-center border font-mono text-xs font-extrabold transition ${
                    active
                      ? 'border-[#FF5500] bg-[#FF5500] text-[#0A0A0A]'
                      : isLight
                        ? 'border-[#D4D4D8] bg-white text-[#0A0A0A] hover:border-[#0A0A0A]'
                        : 'border-[#262626] bg-[#161616] text-zinc-200 hover:border-white hover:text-white'
                  }`}
                >
                  {numStr}
                </button>
                <span className="pointer-events-none absolute left-full top-1/2 ml-2.5 hidden -translate-y-1/2 whitespace-nowrap border border-[#FF5500] bg-[#0A0A0A] px-2.5 py-1 font-mono text-xs font-extrabold uppercase tracking-wider text-white shadow-[3px_3px_0px_#FF5500] group-hover/rail:block">
                  {numStr} • {sec.label}
                </span>
              </div>
            );
          })}

          <button
            type="button"
            data-testid="deck-next-btn"
            aria-label="Section tiếp theo"
            disabled={safeIndex >= total - 1}
            onClick={() => goToIndex(safeIndex + 1, 1)}
            className={`flex h-7 w-9 items-center justify-center border transition ${
              isLight
                ? 'border-[#D4D4D8] bg-white text-[#0A0A0A] hover:border-[#0A0A0A] hover:text-[#0A0A0A] disabled:cursor-not-allowed disabled:border-[#E4E4E7] disabled:bg-[#F4F4F5] disabled:text-zinc-400'
                : 'border-[#262626] bg-[#161616] text-zinc-200 hover:border-white hover:text-white disabled:cursor-not-allowed disabled:border-[#1F1F22] disabled:bg-[#111111] disabled:text-zinc-600'
            }`}
          >
            <ChevronDown className="h-3.5 w-3.5" />
          </button>
        </aside>
      )}

      {/* Optional Pinned Top Bar (e.g. Fixed Trainers Filter Header — 0px shift across sections) */}
      {pinnedTopBar && (
        <div data-testid="fitcore-pinned-top-bar" className="z-20 shrink-0">
          {pinnedTopBar}
        </div>
      )}

      {/* Exclusive Single-Section Stage — ONLY activeSection is mounted in the DOM */}
      <div
        ref={viewportRef}
        data-testid="fitcore-deck-viewport"
        className="fitcore-scroll relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden"
      >
        <AnimatePresence mode="wait" initial={false} custom={direction}>
          {activeSection && (
            <motion.div
              key={activeSection.id}
              custom={direction}
              variants={prefersReducedMotion ? reducedStageVariants : stageVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              className="relative flex min-h-full w-full flex-col will-change-transform"
            >
              {!prefersReducedMotion && (
                <>
                  <motion.div
                    aria-hidden="true"
                    initial={{ scaleX: 0, opacity: 1 }}
                    animate={{ scaleX: 1, opacity: 0 }}
                    transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
                    className={`pointer-events-none absolute inset-x-0 z-30 h-[3px] origin-left bg-[#FF5500] ${
                      direction >= 0 ? 'top-0' : 'bottom-0'
                    }`}
                  />
                  <motion.div
                    aria-hidden="true"
                    initial={{ opacity: 0.85 }}
                    animate={{ opacity: 0 }}
                    transition={{ duration: 0.46, ease: 'easeOut' }}
                    className={`pointer-events-none absolute inset-0 z-20 ${
                      direction >= 0
                        ? 'bg-gradient-to-t from-[#FF5500]/10 via-transparent to-transparent'
                        : 'bg-gradient-to-b from-[#FF5500]/10 via-transparent to-transparent'
                    }`}
                  />
                </>
              )}
              {activeSection.content}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Slim Pinned Stage Status Bar — hidden on closing Footer slides so two bottom bars never stack */}
      {!activeSection?.hasEmbeddedFooter && (
        <div
          data-testid="deck-bottom-bar"
          className="shrink-0 border-t border-[#262626] bg-[#0A0A0A] px-4 py-1.5 text-zinc-200 sm:px-6"
        >
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2.5">
            <div className="flex min-w-0 flex-wrap items-center gap-3">
              {extraLeftAction}
              {activeSection && (
                <motion.div
                  key={`${safeIndex}-${activeSection.id}`}
                  initial={prefersReducedMotion ? false : { opacity: 0, y: direction >= 0 ? 7 : -7 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  className="flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider"
                >
                  <span className="h-2 w-2 shrink-0 bg-[#FF5500]" />
                  <span className="truncate text-zinc-200">{activeSection.label}</span>
                </motion.div>
              )}
              <span className="font-mono text-xs text-zinc-400">
                © 2026 FITCORE STUDIO VIETNAM
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {total > 1 && (
                <div className="flex items-center gap-2 sm:hidden">
                  <button
                    type="button"
                    aria-label="Section trước (di động)"
                    disabled={safeIndex <= 0}
                    onClick={() => goToIndex(safeIndex - 1, -1)}
                    className="flex h-7 w-7 items-center justify-center border border-[#262626] bg-[#161616] text-zinc-200 transition hover:border-[#FF5500] hover:text-white disabled:opacity-35"
                  >
                    <ChevronUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Section tiếp theo (di động)"
                    disabled={safeIndex >= total - 1}
                    onClick={() => goToIndex(safeIndex + 1, 1)}
                    className="flex h-7 w-7 items-center justify-center border border-[#262626] bg-[#161616] text-zinc-200 transition hover:border-[#FF5500] hover:text-white disabled:opacity-35"
                  >
                    <ChevronDown className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
              <button
                type="button"
                data-testid="scroll-top-footer"
                onClick={() => {
                  goToIndex(0, -1);
                  viewportRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="inline-flex h-7 items-center gap-1 border border-[#262626] bg-[#161616] px-2.5 text-[11px] font-extrabold uppercase tracking-wider text-zinc-300 transition hover:border-[#FF5500] hover:text-white"
              >
                <ArrowUp className="h-3 w-3 text-[#FF5500]" />
                <span>LÊN ĐẦU</span>
              </button>
              {extraRightAction}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
