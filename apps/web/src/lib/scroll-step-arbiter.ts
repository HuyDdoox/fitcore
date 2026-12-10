'use client';

export interface ScrollStepGateEntry {
  getElement: () => HTMLElement | null;
  isIntersecting: () => boolean;
  onUnlock: () => void;
}

export interface ScrollStepGateHandle {
  notifyIntersection: () => void;
  unregister: () => void;
}

interface InternalGate extends ScrollStepGateEntry {
  id: number;
}

export interface ScrollStepArbiterOptions {
  idleQuietMs?: number;
  minStepGapMs?: number;
  pendingIntentTtlMs?: number;
  alignHoldMs?: number;
  now?: () => number;
  getScrollY?: () => number;
  getPathname?: () => string;
}

const DEFAULT_IDLE_QUIET_MS = 450;
const DEFAULT_MIN_STEP_GAP_MS = 850;
const DEFAULT_PENDING_INTENT_TTL_MS = 260;
const DEFAULT_ALIGN_HOLD_MS = 520;

/**
 * Returns the live pixel height of the pinned top sticky header (65px for guests,
 * ~105px when logged in with the Portal shortcut sub-bar, or 0px if no sticky header).
 */
export function getStickyHeaderOffsetPx(): number {
  if (typeof window === 'undefined' || typeof document === 'undefined') return 65;
  const stickyHeader = document.querySelector('header.sticky') as HTMLElement | null;
  if (stickyHeader) {
    const rect = stickyHeader.getBoundingClientRect();
    if (rect.top <= 4 && rect.height > 0 && rect.height < 220) {
      return Math.round(rect.height);
    }
    return 0;
  }
  const raw = window
    .getComputedStyle(document.documentElement)
    .getPropertyValue('--fc-header-offset')
    .trim();
  const parsed = parseFloat(raw);
  return Number.isFinite(parsed) && parsed > 0 && parsed < 220 ? Math.round(parsed) : 0;
}

/**
 * ScrollStepArbiter — Global Single-Step Scroll Gesture Controller.
 *
 * Guarantees that 1 discrete downward user scroll action (including physical
 * mouse-wheel multi-notch rolls spaced 200-350ms apart or trackpad inertia)
 * unlocks AT MOST 1 section (always the topmost unrevealed gate in DOM order).
 *
 * When a section unlocks and glides into viewport alignment (`alignHoldUntil`),
 * residual downward wheel notches during that 520ms entrance settle window are
 * cleanly absorbed so they cannot cancel the glide or shove the newly loaded
 * section halfway off-screen.
 */
export class ScrollStepArbiter {
  private readonly idleQuietMs: number;
  private readonly minStepGapMs: number;
  private readonly pendingIntentTtlMs: number;
  private readonly alignHoldMs: number;
  private readonly nowFn: () => number;
  private readonly getScrollYFn: () => number;
  private readonly getPathnameFn: () => string;

  private nextGateId = 1;
  private gates = new Map<number, InternalGate>();
  private lastPathname = '';

  private lockedUntilIdle = false;
  private lastUnlockAt = 0;
  private lastActivityAt = 0;
  private pendingIntentAt = 0;
  private alignHoldUntil = 0;
  private overshootGuardActive = false;
  private restingScrollY = 0;
  private touchStartY: number | null = null;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private listenersAttached = false;

  constructor(options: ScrollStepArbiterOptions = {}) {
    this.idleQuietMs = options.idleQuietMs ?? DEFAULT_IDLE_QUIET_MS;
    this.minStepGapMs = options.minStepGapMs ?? DEFAULT_MIN_STEP_GAP_MS;
    this.pendingIntentTtlMs = options.pendingIntentTtlMs ?? DEFAULT_PENDING_INTENT_TTL_MS;
    this.alignHoldMs = options.alignHoldMs ?? DEFAULT_ALIGN_HOLD_MS;
    this.nowFn = options.now ?? (() => Date.now());
    this.getScrollYFn =
      options.getScrollY ?? (() => (typeof window !== 'undefined' ? window.scrollY : 0));
    this.getPathnameFn =
      options.getPathname ??
      (() => (typeof window !== 'undefined' ? window.location.pathname : ''));
  }

  public isLocked(): boolean {
    return this.lockedUntilIdle;
  }

  public isAlignHolding(): boolean {
    return this.nowFn() < this.alignHoldUntil;
  }

  public isOvershootGuarding(): boolean {
    return this.overshootGuardActive && this.lockedUntilIdle;
  }

  public reset(): void {
    if (this.idleTimer !== null) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    this.lockedUntilIdle = false;
    this.lastUnlockAt = 0;
    this.lastActivityAt = 0;
    this.pendingIntentAt = 0;
    this.alignHoldUntil = 0;
    this.overshootGuardActive = false;
    this.touchStartY = null;
    this.restingScrollY = this.getScrollYFn();
    this.lastPathname = this.getPathnameFn();
  }

  private syncPathnameIfChanged(): void {
    const currentPath = this.getPathnameFn();
    if (this.lastPathname !== currentPath) {
      this.reset();
    }
  }

  public registerGate(entry: ScrollStepGateEntry): ScrollStepGateHandle {
    this.syncPathnameIfChanged();
    const id = this.nextGateId++;
    this.gates.set(id, { ...entry, id });
    this.attachWindowListeners();

    return {
      notifyIntersection: () => {
        this.tryConsumeStep();
      },
      unregister: () => {
        this.gates.delete(id);
        if (this.gates.size === 0) {
          this.detachWindowListeners();
        }
      },
    };
  }

  public notifyManualUnlock(): void {
    this.syncPathnameIfChanged();
    const now = this.nowFn();
    this.pendingIntentAt = 0;
    this.lockedUntilIdle = true;
    this.lastUnlockAt = now;
    this.lastActivityAt = now;
    this.scheduleIdleRelease();
  }

  public notifyProgrammaticAlign(durationMs = this.alignHoldMs): void {
    this.syncPathnameIfChanged();
    const now = this.nowFn();
    this.alignHoldUntil = Math.max(this.alignHoldUntil, now + durationMs);
    this.overshootGuardActive = true;
  }

  public handleWheelInput(deltaY: number): void {
    this.syncPathnameIfChanged();
    if (this.lockedUntilIdle) {
      if (Math.abs(deltaY) > 1) {
        this.bumpActivity();
      }
      return;
    }
    if (deltaY <= 6) return;
    this.pendingIntentAt = this.nowFn();
    this.tryConsumeStep();
  }

  public handleScrollInput(currentScrollY = this.getScrollYFn()): void {
    this.syncPathnameIfChanged();
    // Ignore browser smooth-scroll frames emitted while auto-aligning a newly revealed section
    if (this.nowFn() < this.alignHoldUntil) {
      return;
    }
    if (this.lockedUntilIdle) {
      this.bumpActivity();
      return;
    }
    if (currentScrollY < this.restingScrollY) {
      this.restingScrollY = currentScrollY;
      return;
    }
    if (currentScrollY > Math.max(12, this.restingScrollY + 16)) {
      this.pendingIntentAt = this.nowFn();
      this.tryConsumeStep();
    }
  }

  public handleTouchStartInput(clientY: number): void {
    this.touchStartY = clientY;
  }

  public handleTouchMoveInput(clientY: number): void {
    this.syncPathnameIfChanged();
    if (this.lockedUntilIdle) {
      this.bumpActivity();
      return;
    }
    if (this.touchStartY !== null && this.touchStartY - clientY > 10) {
      this.pendingIntentAt = this.nowFn();
      this.tryConsumeStep();
    }
  }

  public handleTouchEndInput(): void {
    this.touchStartY = null;
  }

  public handleKeyDownInput(key: string): void {
    this.syncPathnameIfChanged();
    if (!['ArrowDown', 'PageDown', ' ', 'End'].includes(key)) return;
    if (this.lockedUntilIdle) {
      this.bumpActivity();
      return;
    }
    this.pendingIntentAt = this.nowFn();
    this.tryConsumeStep();
  }

  private bumpActivity(): void {
    this.lastActivityAt = this.nowFn();
    this.scheduleIdleRelease();
  }

  private scheduleIdleRelease(): void {
    if (this.idleTimer !== null) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    const now = this.nowFn();
    const waitQuiet = this.idleQuietMs;
    const waitMinGap = Math.max(0, this.minStepGapMs - (now - this.lastUnlockAt));
    const waitAlign = Math.max(0, this.alignHoldUntil - now);
    const delay = Math.max(waitQuiet, waitMinGap, waitAlign);

    this.idleTimer = setTimeout(() => {
      const current = this.nowFn();
      const quietElapsed = current - this.lastActivityAt;
      const unlockElapsed = current - this.lastUnlockAt;
      if (
        quietElapsed < this.idleQuietMs - 5 ||
        unlockElapsed < this.minStepGapMs - 5 ||
        current < this.alignHoldUntil
      ) {
        this.scheduleIdleRelease();
        return;
      }
      this.idleTimer = null;
      this.lockedUntilIdle = false;
      this.overshootGuardActive = false;
      this.pendingIntentAt = 0;
      this.restingScrollY = this.getScrollYFn();
    }, delay);
  }

  private getOrderedGates(): InternalGate[] {
    return Array.from(this.gates.values()).sort((a, b) => {
      const elA = a.getElement();
      const elB = b.getElement();
      if (elA && elB && elA !== elB && typeof elA.compareDocumentPosition === 'function') {
        const pos = elA.compareDocumentPosition(elB);
        if (pos & 4) return -1; // DOCUMENT_POSITION_FOLLOWING: A precedes B
        if (pos & 2) return 1; // DOCUMENT_POSITION_PRECEDING: B precedes A
      }
      return a.id - b.id;
    });
  }

  public tryConsumeStep(): boolean {
    if (this.lockedUntilIdle) return false;
    const now = this.nowFn();
    if (this.pendingIntentAt === 0 || now - this.pendingIntentAt > this.pendingIntentTtlMs) {
      return false;
    }

    const ordered = this.getOrderedGates();
    const first = ordered[0];
    if (!first || !first.isIntersecting()) {
      return false;
    }

    // Consume single gesture token synchronously BEFORE invoking onUnlock so no sibling can cascade
    this.pendingIntentAt = 0;
    this.lockedUntilIdle = true;
    this.lastUnlockAt = now;
    this.lastActivityAt = now;
    this.scheduleIdleRelease();
    first.onUnlock();
    return true;
  }

  private shouldIgnoreTarget(target: EventTarget | null): boolean {
    if (typeof Element === 'undefined' || !(target instanceof Element)) return false;
    if (target.closest('[role="dialog"]')) return true;
    const innerScroll = target.closest('.fitcore-scroll') as HTMLElement | null;
    if (innerScroll && innerScroll.scrollHeight > innerScroll.clientHeight + 2) {
      const canScrollDownMore =
        innerScroll.scrollTop + innerScroll.clientHeight < innerScroll.scrollHeight - 2;
      if (canScrollDownMore) return true;
    }
    return false;
  }

  private readonly onWindowScroll = () => {
    if (typeof document !== 'undefined' && document.body.style.overflow === 'hidden') return;
    this.handleScrollInput(this.getScrollYFn());
  };

  private readonly onWindowWheel = (e: WheelEvent) => {
    if (this.shouldIgnoreTarget(e.target)) return;
    // While an auto-aligned section is settling and the user is still continuing the same
    // multi-notch wheel roll, prevent downward overshoot until the hand pauses to idle.
    if (e.deltaY > 0 && this.overshootGuardActive && this.lockedUntilIdle && e.cancelable) {
      e.preventDefault();
      this.bumpActivity();
      return;
    }
    this.handleWheelInput(e.deltaY);
  };

  private readonly onWindowTouchStart = (e: TouchEvent) => {
    if (this.shouldIgnoreTarget(e.target)) return;
    const touch = e.touches[0];
    if (touch) this.handleTouchStartInput(touch.clientY);
  };

  private readonly onWindowTouchMove = (e: TouchEvent) => {
    if (this.shouldIgnoreTarget(e.target)) return;
    const touch = e.touches[0];
    if (touch) this.handleTouchMoveInput(touch.clientY);
  };

  private readonly onWindowTouchEnd = () => {
    this.handleTouchEndInput();
  };

  private readonly onWindowKeyDown = (e: KeyboardEvent) => {
    if (this.shouldIgnoreTarget(e.target)) return;
    if (typeof document !== 'undefined') {
      const active = document.activeElement as HTMLElement | null;
      if (
        active &&
        (['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName) || active.isContentEditable)
      ) {
        return;
      }
    }
    this.handleKeyDownInput(e.key);
  };

  private attachWindowListeners(): void {
    if (this.listenersAttached || typeof window === 'undefined') return;
    this.listenersAttached = true;
    window.addEventListener('scroll', this.onWindowScroll, { passive: true });
    window.addEventListener('wheel', this.onWindowWheel, { passive: false });
    window.addEventListener('touchstart', this.onWindowTouchStart, { passive: true });
    window.addEventListener('touchmove', this.onWindowTouchMove, { passive: true });
    window.addEventListener('touchend', this.onWindowTouchEnd, { passive: true });
    window.addEventListener('keydown', this.onWindowKeyDown, { passive: true });
  }

  private detachWindowListeners(): void {
    if (!this.listenersAttached || typeof window === 'undefined') return;
    this.listenersAttached = false;
    window.removeEventListener('scroll', this.onWindowScroll);
    window.removeEventListener('wheel', this.onWindowWheel);
    window.removeEventListener('touchstart', this.onWindowTouchStart);
    window.removeEventListener('touchmove', this.onWindowTouchMove);
    window.removeEventListener('touchend', this.onWindowTouchEnd);
    window.removeEventListener('keydown', this.onWindowKeyDown);
  }
}

const globalScrollStepArbiter = new ScrollStepArbiter();

export function registerScrollStepGate(entry: ScrollStepGateEntry): ScrollStepGateHandle {
  return globalScrollStepArbiter.registerGate(entry);
}

export function notifyManualGateUnlock(): void {
  globalScrollStepArbiter.notifyManualUnlock();
}

export function notifyProgrammaticAlign(durationMs?: number): void {
  globalScrollStepArbiter.notifyProgrammaticAlign(durationMs);
}

export function resetScrollStepArbiter(): void {
  globalScrollStepArbiter.reset();
}
