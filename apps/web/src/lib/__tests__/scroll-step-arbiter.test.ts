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

  it('unlocks ONLY 1 section during 5 physical mouse-wheel notches spaced 240ms apart (1.2s roll)', () => {
    let scrollY = 0;
    const arbiter = new ScrollStepArbiter({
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
        arbiter.notifyProgrammaticAlign(520);
        g1.unregister();
      },
    });
    const g2 = arbiter.registerGate({
      getElement: () => null,
      isIntersecting: () => true,
      onUnlock: () => {
        unlocked.push('section-03');
        arbiter.notifyProgrammaticAlign(520);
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

    // Simulate 5 human physical mouse-wheel notches spaced 240ms apart (1.2s total roll)
    for (let i = 0; i < 5; i += 1) {
      scrollY += 160;
      arbiter.handleWheelInput(160);
      arbiter.handleScrollInput(scrollY);
      g2.notifyIntersection();
      g3.notifyIntersection();
      vi.advanceTimersByTime(240);
    }

    // MUST have unlocked STRICTLY 1 section across the entire 5-notch human roll!
    expect(unlocked).toEqual(['section-02']);
    expect(arbiter.isLocked()).toBe(true);
    // Overshoot guard MUST still be active even after notch #4 (660ms) and notch #5 (880ms)
    expect(arbiter.isOvershootGuarding()).toBe(true);

    // Wait until hand stops completely (>= 450ms quiet after last notch)
    vi.advanceTimersByTime(300);
    expect(arbiter.isLocked()).toBe(false);
    expect(arbiter.isOvershootGuarding()).toBe(false);

    // Still zero auto-cascade while idle!
    g2.notifyIntersection();
    expect(unlocked).toEqual(['section-02']);

    // Now user performs a SECOND discrete downward wheel gesture -> unlocks ONLY section-03
    arbiter.handleWheelInput(160);
    expect(unlocked).toEqual(['section-02', 'section-03']);
    expect(arbiter.isLocked()).toBe(true);
    expect(arbiter.isAlignHolding()).toBe(true);

    // Continuation notches during roll #2 do NOT open section-04
    for (let i = 0; i < 4; i += 1) {
      vi.advanceTimersByTime(220);
      arbiter.handleWheelInput(160);
      g3.notifyIntersection();
    }
    expect(unlocked).toEqual(['section-02', 'section-03']);

    // Stop rolling (>= 450ms quiet), then 3rd gesture unlocks section-04
    vi.advanceTimersByTime(500);
    expect(arbiter.isLocked()).toBe(false);
    arbiter.handleWheelInput(160);
    expect(unlocked).toEqual(['section-02', 'section-03', 'section-04']);
  });

  it('ignores programmatic smooth-scroll frames during alignHold and unlocks after 850ms quiet gap', () => {
    let scrollY = 0;
    const arbiter = new ScrollStepArbiter({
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
        arbiter.notifyProgrammaticAlign(520);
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

    // Programmatic smooth-scroll frames during the next 400ms do NOT artificially extend lock past 850ms
    for (let f = 0; f < 10; f += 1) {
      vi.advanceTimersByTime(40);
      scrollY += 25;
      arbiter.handleScrollInput(scrollY);
    }
    stage3Intersecting = true;
    g3.notifyIntersection();
    expect(unlocked).toEqual(['stage-2']);

    // Advance remaining time up to 900ms after unlock -> arbiter releases cleanly
    vi.advanceTimersByTime(500);
    expect(arbiter.isLocked()).toBe(false);

    // Step 2: fresh downward scroll unlocks stage-3 cleanly
    scrollY += 200;
    arbiter.handleScrollInput(scrollY);
    expect(unlocked).toEqual(['stage-2', 'stage-3']);
  });

  it('unlocks final section on downward wheel even when scrollY is already pinned at page bottom', () => {
    const scrollY = 1800; // Already at maxScrollY
    const arbiter = new ScrollStepArbiter({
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
