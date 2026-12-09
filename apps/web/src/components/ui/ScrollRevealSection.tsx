'use client';

import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';

interface ScrollRevealSectionProps {
  id?: string;
  children: React.ReactNode;
  className?: string;
  placeholderHeightClass?: string;
  forceReveal?: boolean;
  onReveal?: () => void;
}

export function ScrollRevealSection({
  id,
  children,
  className = '',
  placeholderHeightClass = 'min-h-[160px]',
  forceReveal = false,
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
        rootMargin: '80px 0px',
        threshold: 0.05,
      }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [revealed]);

  if (!revealed) {
    return (
      <div
        id={id}
        ref={sentinelRef}
        className={`${placeholderHeightClass} ${className}`}
        aria-hidden="true"
      />
    );
  }

  return (
    <motion.div
      id={id}
      initial={{ opacity: 0, y: 28 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
