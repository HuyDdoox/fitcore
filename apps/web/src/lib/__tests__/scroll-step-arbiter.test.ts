import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ScrollStepArbiter } from '../scroll-step-arbiter';

describe('ScrollStepArbiter (1-scroll-gesture = strictly 1 section)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-10T09:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('unlocks ONLY 1 section during a continuous 600ms mouse-wheel momentum burst, even when 3 gates intersect', () => {
    let scrollY = 0;
    const arbiter = new ScrollStepArbiter({
      idleQuietMs: 160,
      minStepGapMs: 340,
      pendingIntentTtlMs: 260,
      now: () => Date.now(),
      getScrollY: () => scrollY,
      getPathname: () => '/spaces',
    });

    const unlocked: string[] = [];
    const g1 = arbiter.registerGate({
      getElement: () => null,
      isIntersecting: () => true,
      onUnlock: () => {
        unlocked.push('section-02');
        g1.unregister();
      },
    });
    const g2 = arbiter.registerGate({
      getElement: () => null,
      isIntersecting: () => true,
      onUnlock: () => {
        unlocked.push('section-03');
        g2.unregister();
      },
    });
    const g3 = arbiter.registerGate({
      getElement: () => null,
      isIntersecting: () => true,
      onUnlock: () => {
        unlocked.push('section-04');
        g3.unregister();
      },
    });

    // At scrollY=0 without any gesture, nothing unlocks
    g1.notifyIntersection();
    g2.notifyIntersection();
    expect(unlocked).toEqual([]);

    // Simulate 15 rapid mouse-wheel / smooth-scroll frames every 40ms (600ms total burst)
    for (let i = 0; i < 15; i += 1) {
      scrollY += 110;
      arbiter.handleWheelInput(110);
      arbiter.handleScrollInput(scrollY);
      g2.notifyIntersection();
      g3.notifyIntersection();
      vi.advanceTimersByTime(40);
    }

    // MUST have unlocked STRICTLY 1 section across the entire 600ms burst!
    expect(unlocked).toEqual(['section-02']);
    expect(arbiter.isLocked()).toBe(true);

    // Wait until scrolling stops completely (> 160ms quiet + > 340ms since unlock)
    vi.advanceTimersByTime(220);
    expect(arbiter.isLocked()).toBe(false);

    // Still zero auto-cascade while idle!
    g2.notifyIntersection();
    expect(unlocked).toEqual(['section-02']);

    // Now user performs a SECOND discrete downward wheel gesture -> unlocks ONLY section-03
    arbiter.handleWheelInput(120);
    expect(unlocked).toEqual(['section-02', 'section-03']);
    expect(arbiter.isLocked()).toBe(true);

    // Immediate continuation of wheel burst #2 does NOT open section-04
    for (let i = 0; i < 6; i += 1) {
      vi.advanceTimersByTime(50);
      arbiter.handleWheelInput(120);
      g3.notifyIntersection();
    }
    expect(unlocked).toEqual(['section-02', 'section-03']);

    // Pause until idle, then 3rd gesture unlocks section-04
    vi.advanceTimersByTime(220);
    expect(arbiter.isLocked()).toBe(false);
    arbiter.handleWheelInput(120);
    expect(unlocked).toEqual(['section-02', 'section-03', 'section-04']);
  });

  it('tracks restingScrollY when scrolling upward and supports Playwright window.scrollTo + 420ms pause cadence', () => {
    let scrollY = 0;
    const arbiter = new ScrollStepArbiter({
      idleQuietMs: 160,
      minStepGapMs: 340,
      now: () => Date.now(),
      getScrollY: () => scrollY,
      getPathname: () => '/memberships',
    });

    const unlocked: string[] = [];
    let stage2Intersecting = false;
    let stage3Intersecting = false;

    const g2 = arbiter.registerGate({
      getElement: () => null,
      isIntersecting: () => stage2Intersecting,
      onUnlock: () => {
        unlocked.push('stage-2');
        g2.unregister();
      },
    });
    const g3 = arbiter.registerGate({
      getElement: () => null,
      isIntersecting: () => stage3Intersecting,
      onUnlock: () => {
        unlocked.push('stage-3');
        g3.unregister();
      },
    });

    // Step 1: window.scrollTo fires scroll event, IntersectionObserver delivers 16ms later
    scrollY = 300;
    arbiter.handleScrollInput(scrollY);
    vi.advanceTimersByTime(16);
    stage2Intersecting = true;
    g2.notifyIntersection();
    expect(unlocked).toEqual(['stage-2']);

    // Even if stage-3 immediately intersects 16ms later, it stays locked
    vi.advanceTimersByTime(16);
    stage3Intersecting = true;
    g3.notifyIntersection();
    expect(unlocked).toEqual(['stage-2']);

    // Wait 420ms (same as Playwright E2E waitForTimeout(420)) -> arbiter unlocks for next step
    vi.advanceTimersByTime(420);
    expect(arbiter.isLocked()).toBe(false);

    // Step 2: window.scrollTo scrolls down to new bottom -> unlocks stage-3 cleanly
    scrollY = 640;
    arbiter.handleScrollInput(scrollY);
    expect(unlocked).toEqual(['stage-2', 'stage-3']);
  });

  it('unlocks final section on downward wheel even when scrollY is already pinned at page bottom', () => {
    const scrollY = 1800; // Already at maxScrollY
    const arbiter = new ScrollStepArbiter({
      idleQuietMs: 160,
      minStepGapMs: 340,
      now: () => Date.now(),
      getScrollY: () => scrollY,
      getPathname: () => '/spaces',
    });

    const unlocked: string[] = [];
    const g4 = arbiter.registerGate({
      getElement: () => null,
      isIntersecting: () => true,
      onUnlock: () => {
        unlocked.push('section-04');
        g4.unregister();
      },
    });

    // Zero scrollY delta does not fire, but downward mouse wheel at bottom unlocks cleanly
    arbiter.handleScrollInput(scrollY);
    expect(unlocked).toEqual([]);

    arbiter.handleWheelInput(320);
    expect(unlocked).toEqual(['section-04']);
  });
});
