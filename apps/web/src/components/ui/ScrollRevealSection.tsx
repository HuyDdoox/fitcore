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

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setRevealed(true);
          observer.disconnect();
        }
      },
      {
        rootMargin: '0px 0px -24px 0px',
        threshold: 0.05,
      }
    );

    observer.observe(node);
    return () => observer.disconnect();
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
        className={`flex min-h-[76px] items-center justify-center px-4 py-4 sm:px-6 ${placeholderHeightClass} ${className}`}
      >
        <div
          className={`mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-4 border border-t-2 border-t-[#FF5500] px-5 py-4 ${
            isLight
              ? 'border-[#CBD5E1] bg-white text-[#0A0A0A]'
              : 'border-[#262626] bg-[#111111] text-white'
          }`}
        >
          <div className="flex items-center gap-3">
            <span className="h-2.5 w-2.5 shrink-0 animate-pulse bg-[#FF5500]" />
            <div className="space-y-1.5">
              <div
                className={`h-2.5 w-28 animate-pulse ${isLight ? 'bg-zinc-300' : 'bg-[#262626]'}`}
              />
              <div
                className={`h-2 w-44 animate-pulse ${isLight ? 'bg-zinc-200' : 'bg-[#1C1C1C]'}`}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => setRevealed(true)}
            className={`inline-flex items-center gap-2 border px-4 py-2 font-mono text-[11px] font-extrabold uppercase tracking-widest transition ${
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
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
