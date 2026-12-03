'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, MapPin } from 'lucide-react';
import { BlurText } from '@/components/ui/BlurText';

export interface StorySection {
  num: string;
  tag: string;
  titleWhite: string;
  titleOrange: string;
  description: string;
  highlights: string[];
  imageUrl: string;
  imagePosition: 'left' | 'right';
  ctaLabel?: string;
  ctaHref?: string;
}

export interface BranchHighlight {
  id: string;
  code: string;
  name: string;
  address: string | null;
  openTime: string | null;
  closeTime: string | null;
}

interface FullPageStoryShowcaseProps {
  headerLabel: string;
  footerBrand: string;
  sections: StorySection[];
  firstSectionBranch?: BranchHighlight | null;
}

const TRANSITION_LOCK_MS = 720;

export function FullPageStoryShowcase({
  headerLabel,
  footerBrand,
  sections,
  firstSectionBranch,
}: FullPageStoryShowcaseProps) {
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const lockRef = useRef(false);
  const touchStartYRef = useRef<number | null>(null);

  const goTo = useCallback(
    (next: number) => {
      if (lockRef.current) return;
      if (next < 0 || next >= sections.length || next === index) return;
      lockRef.current = true;
      setDirection(next > index ? 1 : -1);
      setIndex(next);
      window.setTimeout(() => {
        lockRef.current = false;
      }, TRANSITION_LOCK_MS);
    },
    [index, sections.length]
  );

  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (Math.abs(e.deltaY) < 18) return;
      if (e.deltaY > 0) goTo(index + 1);
      else goTo(index - 1);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown' || e.key === 'PageDown') {
        e.preventDefault();
        goTo(index + 1);
      } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
        e.preventDefault();
        goTo(index - 1);
      }
    };

    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [index, goTo]);

  const current = sections[index];
  const isImageLeft = current.imagePosition === 'left';

  return (
    <div
      className="relative flex h-[calc(100vh-65px)] w-full flex-col overflow-hidden bg-[#0A0A0A] text-white select-none"
      onTouchStart={(e) => {
        touchStartYRef.current = e.touches[0]?.clientY ?? null;
      }}
      onTouchEnd={(e) => {
        if (touchStartYRef.current === null) return;
        const delta = touchStartYRef.current - (e.changedTouches[0]?.clientY ?? touchStartYRef.current);
        if (delta > 40) goTo(index + 1);
        else if (delta < -40) goTo(index - 1);
        touchStartYRef.current = null;
      }}
    >
      {/* Main 1-Sight 1-Page Animated Scene */}
      <main className="relative flex-1 overflow-hidden sm:pl-16">
        <AnimatePresence mode="wait" custom={direction}>
          <motion.section
            key={current.num}
            custom={direction}
            initial={{ opacity: 0, y: direction > 0 ? 70 : -70 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: direction > 0 ? -70 : 70 }}
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
            className="mx-auto grid h-full max-w-7xl lg:grid-cols-12"
          >
            {/* Image Column — Zig-Zag Left / Right */}
            <div
              className={`relative h-[42vh] overflow-hidden border-[#262626] bg-[#161616] lg:col-span-6 lg:h-full ${
                isImageLeft
                  ? 'border-b lg:order-1 lg:border-b-0 lg:border-r'
                  : 'border-b lg:order-2 lg:border-b-0 lg:border-l'
              }`}
            >
              <motion.img
                src={current.imageUrl}
                alt={current.titleWhite}
                initial={{ scale: 1.14, opacity: 0.4 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ duration: 0.85, ease: [0.22, 1, 0.36, 1] }}
                className="h-full w-full object-cover"
              />
              <motion.div
                initial={{ scaleY: 1 }}
                animate={{ scaleY: 0 }}
                transition={{ duration: 0.65, ease: [0.77, 0, 0.175, 1] }}
                style={{ transformOrigin: direction > 0 ? 'top' : 'bottom' }}
                className="pointer-events-none absolute inset-0 bg-[#0A0A0A]"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0A0A0A]/80 via-transparent to-[#0A0A0A]/30" />

              <div className="absolute bottom-6 left-6 flex items-end gap-3">
                <span className="font-mono text-6xl font-extrabold leading-none text-white/90 sm:text-7xl">
                  {current.num}
                </span>
                <span className="mb-1.5 bg-[#FF5500] px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-widest text-white">
                  {current.tag}
                </span>
              </div>
            </div>

            {/* Description Column — Zig-Zag Right / Left */}
            <div
              className={`flex flex-col justify-center px-6 py-8 lg:col-span-6 lg:px-10 lg:py-12 ${
                isImageLeft ? 'lg:order-2' : 'lg:order-1'
              }`}
            >
              <motion.p
                initial={{ opacity: 0, x: -16 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.4 }}
                className="font-mono text-xs font-bold uppercase tracking-widest text-[#FF5500]"
              >
                SECTION {current.num} — {current.tag}
              </motion.p>

              <h1 className="mt-4 text-[clamp(1.55rem,2.2vw,2.25rem)] font-extrabold uppercase leading-[1.34] tracking-tight text-balance">
                <BlurText
                  text={current.titleWhite}
                  className={`block text-white ${current.titleWhite.length <= 20 ? 'sm:whitespace-nowrap' : ''}`}
                  delay={0.05}
                />
                <BlurText
                  text={current.titleOrange}
                  className={`mt-2.5 block text-[#FF5500] ${current.titleOrange.length <= 20 ? 'sm:whitespace-nowrap' : ''}`}
                  delay={0.18}
                />
              </h1>

              <motion.p
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, delay: 0.25 }}
                className="mt-5 max-w-lg text-sm leading-relaxed text-zinc-400"
              >
                {current.description}
              </motion.p>

              <motion.ul
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, delay: 0.34 }}
                className="mt-6 space-y-2.5 border-l-[3px] border-[#FF5500] pl-4 text-xs text-zinc-200 sm:text-sm"
              >
                {current.highlights.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </motion.ul>

              {current.num === '01' && firstSectionBranch && (
                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.45, delay: 0.42 }}
                  className="mt-6 flex items-start gap-3 border border-[#262626] bg-[#161616] p-4 text-xs"
                >
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#FF5500]" />
                  <div>
                    <p className="font-extrabold uppercase text-white">
                      {firstSectionBranch.name}{' '}
                      <span className="font-mono text-[#FF5500]">({firstSectionBranch.code})</span>
                    </p>
                    <p className="mt-0.5 text-zinc-400">
                      {firstSectionBranch.address} • Mở cửa {firstSectionBranch.openTime ?? '05:30'} –{' '}
                      {firstSectionBranch.closeTime ?? '22:30'}
                    </p>
                  </div>
                </motion.div>
              )}

              {current.ctaHref && current.ctaLabel && (
                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.45, delay: 0.45 }}
                  className="mt-8 flex flex-wrap items-center gap-3 text-xs font-extrabold uppercase tracking-wider"
                >
                  <Link
                    href={current.ctaHref}
                    className="inline-flex items-center gap-2 bg-[#FF5500] px-6 py-3.5 text-white transition hover:bg-[#E04B00]"
                  >
                    {current.ctaLabel} <ArrowRight className="h-4 w-4" />
                  </Link>
                </motion.div>
              )}
            </div>
          </motion.section>
        </AnimatePresence>

        {/* Left Floating Swiss Index Rail (01 -> 04) */}
        <aside className="fixed left-4 top-1/2 z-30 hidden -translate-y-1/2 flex-col gap-2 sm:flex">
          {sections.map((s, idx) => {
            const active = idx === index;
            return (
              <button
                key={s.num}
                type="button"
                aria-label={`Chuyển đến Section ${s.num}`}
                onClick={() => goTo(idx)}
                className={`flex h-10 w-10 items-center justify-center border font-mono text-xs font-extrabold transition ${
                  active
                    ? 'border-[#FF5500] bg-[#FF5500] text-white'
                    : 'border-[#262626] bg-[#0A0A0A]/80 text-zinc-400 hover:border-white hover:text-white'
                }`}
              >
                {s.num}
              </button>
            );
          })}
        </aside>
      </main>

      {/* Bottom Progress, Back-to-Home & Scroll Cue Bar */}
      <footer className="z-20 flex h-14 shrink-0 items-center justify-between gap-4 border-t border-[#262626] bg-[#0A0A0A] px-6 text-[11px] font-bold uppercase tracking-widest text-zinc-400">
        <div className="flex items-center gap-4">
          <Link
            href="/"
            data-testid="bottom-back-home"
            className="inline-flex items-center gap-1.5 border border-[#262626] bg-[#161616] px-3.5 py-2 text-[11px] font-bold uppercase tracking-wider text-zinc-200 transition hover:border-[#FF5500] hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-[#FF5500]" /> TRANG CHỦ
          </Link>
          <span className="hidden font-mono font-bold tracking-widest text-zinc-400 md:inline">
            {headerLabel} •{' '}
            <span className="text-[#FF5500]">
              {current.num} / 0{sections.length}
            </span>
          </span>
          <span className="hidden font-mono text-zinc-600 xl:inline">• {footerBrand}</span>
        </div>

        <div className="flex items-center gap-3">
          <div className="inline-flex border border-[#262626] bg-[#161616]">
            <button
              type="button"
              disabled={index <= 0}
              onClick={() => goTo(index - 1)}
              className="inline-flex items-center gap-1.5 border-r border-[#262626] px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-zinc-200 transition hover:text-[#FF5500] disabled:opacity-35"
            >
              <ArrowUp className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">TRƯỚC</span>
            </button>
            <button
              type="button"
              disabled={index >= sections.length - 1}
              onClick={() => goTo(index + 1)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-[#FF5500] transition hover:bg-[#FF5500] hover:text-white disabled:opacity-35"
            >
              <span className="hidden sm:inline">TIẾP THEO</span>
              <ArrowDown className="h-3.5 w-3.5" />
            </button>
          </div>
          <Link
            href="/memberships"
            className="hidden bg-[#FF5500] px-4 py-2 text-[11px] font-extrabold uppercase tracking-wider text-white transition hover:bg-[#E04B00] lg:inline-flex"
          >
            ĐĂNG KÝ NGAY
          </Link>
        </div>
      </footer>
    </div>
  );
}
