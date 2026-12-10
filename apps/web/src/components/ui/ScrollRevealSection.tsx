'use client';

import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { ChevronDown } from 'lucide-react';

interface ScrollRevealSectionProps {
  id?: string;
  children: React.ReactNode;
  className?: string;
  placeholderHeightClass?: string;
  enabled?: boolean;
  forceReveal?: boolean;
  surface?: 'dark' | 'light';
  gateLabel?: string;
  onReveal?: () => void;
}

export function LuxuryStageEntrance({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.44, ease: [0.16, 1, 0.3, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function ScrollRevealSection({
  id,
  children,
  className = '',
  placeholderHeightClass = '',
  enabled = true,
  forceReveal = false,
  surface = 'dark',
  gateLabel = 'CUỘN XUỐNG ĐỂ TẢI PHẦN TIẾP THEO',
  onReveal,
}: ScrollRevealSectionProps) {
  const [revealed, setRevealed] = useState(forceReveal);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const onRevealRef = useRef(onReveal);
  const firedRef = useRef(false);
  onRevealRef.current = onReveal;

  useEffect(() => {
    if (forceReveal && !revealed) {
      setRevealed(true);
    }
  }, [forceReveal, revealed]);

  useEffect(() => {
    if (revealed) {
      if (!firedRef.current) {
        firedRef.current = true;
        onRevealRef.current?.();
      }
      return;
    }

    if (!enabled) return;

    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') {
      setRevealed(true);
      return;
    }

    const node = sentinelRef.current;
    if (!node) return;

    // Step-lock anti-cascade state: never auto-open at scrollY=0, and wait for a fresh
    // scroll/wheel/touch/key step after the previous section finishes mounting.
    const armedAtTime = performance.now();
    const armedAtScrollY = window.scrollY;
    const cooldownMs = armedAtScrollY <= 12 ? 50 : 360;

    let isIntersecting = false;
    let hasFreshScrollStep = false;
    let unlocked = false;

    const tryUnlock = () => {
      if (unlocked) return;
      if (isIntersecting && hasFreshScrollStep) {
        unlocked = true;
        setRevealed(true);
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        isIntersecting = entries.some((entry) => entry.isIntersecting);
        tryUnlock();
      },
      {
        rootMargin: '0px 0px -32px 0px',
        threshold: 0.08,
      }
    );
    observer.observe(node);

    const handleScroll = () => {
      const elapsed = performance.now() - armedAtTime;
      if (elapsed < cooldownMs) return;
      const y = window.scrollY;
      const atBottom =
        window.innerHeight + y >= document.documentElement.scrollHeight - 28;
      if (y > 16 && (armedAtScrollY <= 12 || y >= armedAtScrollY + 48 || atBottom)) {
        hasFreshScrollStep = true;
        tryUnlock();
      }
    };

    const handleWheel = (e: WheelEvent) => {
      if (e.deltaY <= 8) return;
      if (performance.now() - armedAtTime < cooldownMs) return;
      hasFreshScrollStep = true;
      tryUnlock();
    };

    const handleTouchMove = () => {
      if (performance.now() - armedAtTime < cooldownMs) return;
      hasFreshScrollStep = true;
      tryUnlock();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (!['ArrowDown', 'PageDown', ' ', 'End'].includes(e.key)) return;
      if (performance.now() - armedAtTime < cooldownMs) return;
      hasFreshScrollStep = true;
      tryUnlock();
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('wheel', handleWheel, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: true });
    window.addEventListener('keydown', handleKeyDown, { passive: true });

    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('wheel', handleWheel);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [revealed, enabled]);

  if (!revealed) {
    if (!enabled) {
      return null;
    }

    const isLight = surface === 'light';

    return (
      <div
        id={id}
        ref={sentinelRef}
        data-scroll-gate="pending"
        className={`flex min-h-[124px] items-center justify-center px-4 py-5 sm:px-6 ${placeholderHeightClass} ${className}`}
      >
        <div
          className={`mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-4 border border-t-2 border-t-[#FF5500] px-5 py-5 ${
            isLight
              ? 'border-[#CBD5E1] bg-white text-[#0A0A0A]'
              : 'border-[#262626] bg-[#111111] text-white'
          }`}
        >
          <div className="flex items-center gap-3.5">
            <span className="h-2.5 w-2.5 shrink-0 animate-pulse bg-[#FF5500]" />
            <div className="space-y-2">
              <div
                className={`h-2.5 w-32 animate-pulse ${isLight ? 'bg-zinc-300' : 'bg-[#262626]'}`}
              />
              <div
                className={`h-2 w-48 animate-pulse ${isLight ? 'bg-zinc-200' : 'bg-[#1C1C1C]'}`}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => setRevealed(true)}
            className={`inline-flex items-center gap-2 border px-4 py-2.5 font-mono text-[11px] font-extrabold uppercase tracking-widest transition ${
              isLight
                ? 'border-[#0A0A0A] bg-[#F5F5F7] text-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-white'
                : 'border-[#262626] bg-[#161616] text-zinc-200 hover:border-[#FF5500] hover:text-white'
            }`}
          >
            <span>{gateLabel}</span>
            <ChevronDown className="h-3.5 w-3.5 text-[#FF5500]" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <motion.div
      id={id}
      initial={{ opacity: 0, y: 44, scale: 0.985, filter: 'blur(3px)' }}
      animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
      transition={{ duration: 0.56, ease: [0.16, 1, 0.3, 1] }}
      className={`relative ${className}`}
    >
      <motion.div
        aria-hidden="true"
        initial={{ scaleX: 0, opacity: 0.95 }}
        animate={{ scaleX: 1, opacity: 0 }}
        transition={{ duration: 0.85, ease: 'easeOut' }}
        className="pointer-events-none absolute inset-x-0 top-0 z-10 h-[2px] origin-left bg-[#FF5500]"
      />
      {children}
    </motion.div>
  );
}
