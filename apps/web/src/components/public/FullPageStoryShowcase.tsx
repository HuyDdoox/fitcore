'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, MapPin } from 'lucide-react';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { BlurText } from '@/components/ui/BlurText';
import { ScrollRevealSection } from '@/components/ui/ScrollRevealSection';
import {
  getStickyHeaderOffsetPx,
  notifyManualGateUnlock,
  notifyProgrammaticAlign,
} from '@/lib/scroll-step-arbiter';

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

export function FullPageStoryShowcase({
  headerLabel,
  footerBrand,
  sections,
  firstSectionBranch,
}: FullPageStoryShowcaseProps) {
  const [unlockedCount, setUnlockedCount] = useState(1);
  const [activeIdx, setActiveIdx] = useState(0);

  // Track which unlocked section currently dominates the viewport so the left index rail stays accurate
  useEffect(() => {
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') return;
    const ratios = new Map<number, number>();
    const elements: Array<{ idx: number; el: HTMLElement }> = [];
    for (let i = 0; i < Math.min(unlockedCount, sections.length); i += 1) {
      const sec = sections[i];
      if (!sec) continue;
      const el = document.getElementById(`story-section-${sec.num}`);
      if (el) elements.push({ idx: i, el });
    }
    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const matched = elements.find((item) => item.el === entry.target);
          if (matched) {
            ratios.set(matched.idx, entry.isIntersecting ? entry.intersectionRatio : 0);
          }
        }
        let bestIdx = -1;
        let bestRatio = 0;
        ratios.forEach((ratio, idx) => {
          if (ratio > bestRatio) {
            bestRatio = ratio;
            bestIdx = idx;
          }
        });
        if (bestIdx >= 0 && bestRatio >= 0.3) {
          setActiveIdx(bestIdx);
        }
      },
      { threshold: [0.3, 0.5, 0.7] }
    );

    elements.forEach(({ el }) => observer.observe(el));
    return () => observer.disconnect();
  }, [unlockedCount, sections]);

  const jumpToSection = (idx: number) => {
    const targetSection = sections[idx];
    if (!targetSection) return;
    notifyManualGateUnlock();
    notifyProgrammaticAlign(560);
    setUnlockedCount((prev) => Math.max(prev, idx + 1));
    setActiveIdx(idx);
    window.setTimeout(() => {
      const targetEl = document.getElementById(`story-section-${targetSection.num}`);
      if (!targetEl) return;
      const headerOffset = getStickyHeaderOffsetPx();
      const top = Math.max(0, Math.round(targetEl.getBoundingClientRect().top + window.scrollY - headerOffset));
      window.scrollTo({ top, behavior: 'smooth' });
    }, 60);
  };

  const renderStoryBlock = (section: StorySection, idx: number) => {
    const isFirst = idx === 0;
    const isImageLeft = section.imagePosition === 'left';

    return (
      <section
        id={`story-section-${section.num}`}
        data-testid={`story-section-${section.num}`}
        onMouseEnter={() => setActiveIdx(idx)}
        className="flex min-h-[calc(100vh-var(--fc-header-offset,65px))] scroll-mt-[var(--fc-header-offset,65px)] items-stretch border-b border-[#262626] bg-[#0A0A0A] sm:pl-16"
      >
        <div className="mx-auto grid w-full max-w-7xl lg:grid-cols-12">
          {/* Image Column — Zig-Zag Left / Right (stretches full stage height, zero black void) */}
          <div
            className={`relative min-h-[320px] overflow-hidden border-[#262626] bg-[#161616] lg:col-span-6 lg:h-full ${
              isImageLeft
                ? 'border-b lg:order-1 lg:border-b-0 lg:border-r'
                : 'border-b lg:order-2 lg:border-b-0 lg:border-l'
            }`}
          >
            <motion.img
              src={section.imageUrl}
              alt={section.titleWhite}
              loading={isFirst ? 'eager' : 'lazy'}
              decoding="async"
              initial={{ scale: 1.08, opacity: 0.55 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
              className="h-full w-full object-cover"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0A0A0A]/80 via-transparent to-[#0A0A0A]/30" />

            <div className="absolute bottom-6 left-6 flex items-end gap-3">
              <span className="font-mono text-6xl font-extrabold leading-none text-white/90 sm:text-7xl">
                {section.num}
              </span>
              <span className="mb-1.5 bg-[#FF5500] px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-widest text-[#0A0A0A]">
                {section.tag}
              </span>
            </div>
          </div>

          {/* Description Column — Zig-Zag Right / Left */}
          <div
            className={`flex flex-col justify-center px-6 py-10 lg:col-span-6 lg:px-10 lg:py-14 ${
              isImageLeft ? 'lg:order-2' : 'lg:order-1'
            }`}
          >
            <p className="font-mono text-xs font-bold uppercase tracking-widest text-[#FF5500]">
              SECTION {section.num} — {section.tag}
            </p>

            {isFirst ? (
              <h1 className="mt-4 text-[clamp(1.55rem,2.2vw,2.25rem)] font-extrabold uppercase leading-[1.34] tracking-tight text-balance">
                <BlurText
                  text={section.titleWhite}
                  className={`block text-white ${section.titleWhite.length <= 20 ? 'sm:whitespace-nowrap' : ''}`}
                  delay={0.05}
                />
                <BlurText
                  text={section.titleOrange}
                  className={`mt-2.5 block text-[#FF5500] ${section.titleOrange.length <= 20 ? 'sm:whitespace-nowrap' : ''}`}
                  delay={0.18}
                />
              </h1>
            ) : (
              <h2 className="mt-4 text-[clamp(1.55rem,2.2vw,2.25rem)] font-extrabold uppercase leading-[1.34] tracking-tight text-balance">
                <span
                  className={`block text-white ${section.titleWhite.length <= 20 ? 'sm:whitespace-nowrap' : ''}`}
                >
                  {section.titleWhite}
                </span>
                <span
                  className={`mt-2.5 block text-[#FF5500] ${section.titleOrange.length <= 20 ? 'sm:whitespace-nowrap' : ''}`}
                >
                  {section.titleOrange}
                </span>
              </h2>
            )}

            <p className="mt-5 max-w-lg text-sm leading-relaxed text-zinc-400">
              {section.description}
            </p>

            <ul className="mt-6 space-y-2.5 border-l-[3px] border-[#FF5500] pl-4 text-xs text-zinc-200 sm:text-sm">
              {section.highlights.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>

            {isFirst && firstSectionBranch && (
              <div className="mt-6 flex items-start gap-3 border border-[#262626] bg-[#161616] p-4 text-xs">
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
              </div>
            )}

            {section.ctaHref && section.ctaLabel && (
              <div className="mt-8 flex flex-wrap items-center gap-3 text-xs font-extrabold uppercase tracking-wider">
                <Link
                  href={section.ctaHref}
                  className="inline-flex items-center gap-2 bg-[#FF5500] px-6 py-3.5 text-[#0A0A0A] transition hover:bg-[#E04B00]"
                >
                  {section.ctaLabel} <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            )}
          </div>
        </div>
      </section>
    );
  };

  const firstSection = sections[0];
  const restSections = sections.slice(1);

  return (
    <div className="relative min-h-[calc(100vh-var(--fc-header-offset,65px))] w-full bg-[#0A0A0A] text-white">
      {/* Left Floating Swiss Index Rail (01 -> 04) — Click unlocks & smooth scrolls */}
      <aside
        aria-label="Mục lục section"
        className="fixed left-4 top-1/2 z-30 hidden -translate-y-1/2 flex-col gap-2 sm:flex"
      >
        {sections.map((s, idx) => {
          const active = idx === activeIdx;
          const locked = idx >= unlockedCount;
          return (
            <button
              key={s.num}
              type="button"
              data-active={active ? 'true' : undefined}
              aria-label={`Chuyển đến Section ${s.num}`}
              onClick={() => jumpToSection(idx)}
              className={`flex h-10 w-10 items-center justify-center border font-mono text-xs font-extrabold transition ${
                active
                  ? 'border-[#FF5500] bg-[#FF5500] text-[#0A0A0A]'
                  : locked
                    ? 'border-[#262626] bg-[#0A0A0A]/80 text-zinc-400 hover:border-white hover:text-white'
                    : 'border-[#262626] bg-[#161616] text-zinc-200 hover:border-white hover:text-white'
              }`}
            >
              {s.num}
            </button>
          );
        })}
      </aside>

      {/* Section 01 mounted immediately above the fold */}
      {firstSection && renderStoryBlock(firstSection, 0)}

      {/* Sections 02..04 chained sequentially — mount ONLY when scrolled into view */}
      {restSections.map((section, idx) => {
        const realIdx = idx + 1;
        return (
          <ScrollRevealSection
            key={section.num}
            enabled={unlockedCount >= realIdx}
            forceReveal={unlockedCount > realIdx}
            autoAlignOnReveal={true}
            gateLabel={`CUỘN XUỐNG ĐỂ TẢI SECTION ${section.num} — ${section.tag}`}
            onReveal={() => {
              setUnlockedCount((prev) => Math.max(prev, realIdx + 1));
              setActiveIdx(realIdx);
            }}
            className="bg-[#0A0A0A] text-zinc-300"
          >
            {renderStoryBlock(section, realIdx)}
          </ScrollRevealSection>
        );
      })}

      {/* Bottom Showcase Strip (keeps bottom-back-home & progress visible) */}
      <div className="border-t border-[#262626] bg-[#0A0A0A] px-6 py-4 text-[11px] font-bold uppercase tracking-widest text-zinc-400 sm:pl-20">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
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
                0{unlockedCount} / 0{sections.length} SECTION ĐÃ TẢI
              </span>
            </span>
            <span className="hidden font-mono text-zinc-400 xl:inline">• {footerBrand}</span>
          </div>

          <Link
            href="/memberships"
            className="inline-flex items-center gap-2 bg-[#FF5500] px-4 py-2 text-[11px] font-extrabold uppercase tracking-wider text-[#0A0A0A] transition hover:bg-[#E04B00]"
          >
            ĐĂNG KÝ NGAY <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      <PublicFooter />
    </div>
  );
}
