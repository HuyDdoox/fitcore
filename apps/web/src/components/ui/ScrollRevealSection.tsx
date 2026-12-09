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

    return (
      <div
        id={id}
        ref={sentinelRef}
        className={`flex min-h-[56px] items-center justify-center px-6 py-3 ${placeholderHeightClass} ${className}`}
      >
        <button
          type="button"
          onClick={() => setRevealed(true)}
          className="inline-flex items-center gap-2 border border-current/25 px-4 py-2 font-mono text-[11px] font-extrabold uppercase tracking-widest opacity-80 transition hover:opacity-100"
        >
          <span>{gateLabel}</span>
          <ChevronDown className="h-3.5 w-3.5 text-[#FF5500]" />
        </button>
      </div>
    );
  }

  return (
    <motion.div
      id={id}
      initial={{ opacity: 0, y: 28 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
