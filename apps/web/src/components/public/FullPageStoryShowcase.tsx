'use client';

import Link from 'next/link';
import { useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, MapPin } from 'lucide-react';
import { BlurText } from '@/components/ui/BlurText';
import { FitCoreSectionDeck, type FitCoreDeckSection } from '@/components/ui/FitCoreSectionDeck';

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
  sections,
  firstSectionBranch,
}: FullPageStoryShowcaseProps) {
  const [activeIdx, setActiveIdx] = useState(0);

  const renderStoryBlock = (section: StorySection, idx: number) => {
    const isFirst = idx === 0;
    const isImageLeft = section.imagePosition === 'left';

    return (
      <section
        id={`story-section-${section.num}`}
        data-testid={`story-section-${section.num}`}
        className="flex flex-1 items-stretch bg-[#0A0A0A] sm:pl-16"
      >
        <div className="mx-auto grid w-full max-w-7xl lg:grid-cols-12">
          {/* Image Column — Absolute-fill on lg+ so intrinsic photo height NEVER inflates or overflows 1366x600 viewport */}
          <div
            className={`relative h-[220px] overflow-hidden border-[#262626] bg-[#161616] lg:col-span-6 lg:h-auto lg:min-h-0 ${
              isImageLeft
                ? 'border-b lg:order-1 lg:border-b-0 lg:border-r'
                : 'border-b lg:order-2 lg:border-b-0 lg:border-l'
            }`}
          >
            <motion.img
              src={section.imageUrl}
              alt={section.titleWhite}
              loading="eager"
              decoding="async"
              initial={{ scale: 1.06, opacity: 0.6 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
              className="h-full w-full object-cover lg:absolute lg:inset-0"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0A0A0A]/80 via-transparent to-[#0A0A0A]/30" />

            <div className="absolute bottom-5 left-5 flex items-end gap-3">
              <span className="font-mono text-5xl font-extrabold leading-none text-white/90 sm:text-6xl">
                {section.num}
              </span>
              <span className="mb-1 bg-[#FF5500] px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-widest text-[#0A0A0A]">
                {section.tag}
              </span>
            </div>
          </div>

          {/* Description Column — Balanced compact rhythm to fit 1 screen cleanly */}
          <div
            className={`flex flex-col justify-center px-6 py-3 lg:col-span-6 lg:px-10 lg:py-4 ${
              isImageLeft ? 'lg:order-2' : 'lg:order-1'
            }`}
          >
            <div data-fc-stagger="1">
              <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#FF5500]">
                {headerLabel} • SECTION {section.num} — {section.tag}
              </p>

              {isFirst ? (
                <h1 className="mt-1.5 text-[clamp(1.35rem,2vw,2rem)] font-extrabold uppercase leading-[1.24] tracking-tight text-balance">
                  <BlurText
                    text={section.titleWhite}
                    className={`block text-white ${section.titleWhite.length <= 20 ? 'sm:whitespace-nowrap' : ''}`}
                    delay={0.04}
                  />
                  <BlurText
                    text={section.titleOrange}
                    className={`mt-2 block text-[#FF5500] ${section.titleOrange.length <= 20 ? 'sm:whitespace-nowrap' : ''}`}
                    delay={0.14}
                  />
                </h1>
              ) : (
                <h2 className="mt-1.5 text-[clamp(1.35rem,2vw,2rem)] font-extrabold uppercase leading-[1.24] tracking-tight text-balance">
                  <span
                    className={`block text-white ${section.titleWhite.length <= 20 ? 'sm:whitespace-nowrap' : ''}`}
                  >
                    {section.titleWhite}
                  </span>
                  <span
                    className={`mt-2 block text-[#FF5500] ${section.titleOrange.length <= 20 ? 'sm:whitespace-nowrap' : ''}`}
                  >
                    {section.titleOrange}
                  </span>
                </h2>
              )}
            </div>

            <div data-fc-stagger="2">
              <p className="mt-2 max-w-lg text-xs leading-relaxed text-zinc-300 sm:text-sm">
                {section.description}
              </p>

              <ul className="mt-2.5 space-y-1 border-l-[3px] border-[#FF5500] pl-4 text-xs text-zinc-200">
                {section.highlights.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>

              {isFirst && firstSectionBranch && (
                <div className="mt-2.5 flex items-start gap-2.5 border border-[#262626] bg-[#161616] p-2.5 text-xs">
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
            </div>

            {section.ctaHref && section.ctaLabel && (
              <div
                data-fc-stagger="3"
                className="mt-3 flex flex-wrap items-center gap-3 text-xs font-extrabold uppercase tracking-wider"
              >
                <Link
                  href={section.ctaHref}
                  className="inline-flex items-center gap-2 bg-[#FF5500] px-5 py-2.5 text-[#0A0A0A] transition hover:bg-[#E04B00]"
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

  const deckSections: FitCoreDeckSection[] = sections.map((section, idx) => ({
    id: `story-${section.num}`,
    label: `${section.tag}`,
    content: renderStoryBlock(section, idx),
  }));

  return (
    <div className="relative w-full bg-[#0A0A0A] text-white">
      {/* Left Floating Swiss Index Rail (01 -> 04) — Exclusive single-section jump */}
      <aside
        aria-label="Mục lục section"
        className="fixed left-4 top-1/2 z-30 hidden -translate-y-1/2 flex-col gap-2.5 sm:flex"
      >
        {sections.map((s, idx) => {
          const active = idx === activeIdx;
          return (
            <button
              key={s.num}
              type="button"
              data-active={active ? 'true' : undefined}
              aria-label={`Chuyển đến Section ${s.num}`}
              onClick={() => setActiveIdx(idx)}
              className={`flex h-10 w-10 items-center justify-center border font-mono text-xs font-extrabold transition ${
                active
                  ? 'border-[#FF5500] bg-[#FF5500] text-[#0A0A0A]'
                  : 'border-[#262626] bg-[#161616] text-zinc-300 hover:border-white hover:text-white'
              }`}
            >
              {s.num}
            </button>
          );
        })}
      </aside>

      <FitCoreSectionDeck
        sections={deckSections}
        activeIndex={activeIdx}
        onActiveIndexChange={setActiveIdx}
        surface="dark"
        extraLeftAction={
          <Link
            href="/"
            data-testid="bottom-back-home"
            className="inline-flex items-center gap-1.5 border border-[#262626] bg-[#161616] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-zinc-200 transition hover:border-[#FF5500] hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-[#FF5500]" /> TRANG CHỦ
          </Link>
        }
        extraRightAction={
          <Link
            href="/memberships"
            className="inline-flex items-center gap-1.5 bg-[#FF5500] px-3.5 py-1 text-[11px] font-extrabold uppercase tracking-wider text-[#0A0A0A] transition hover:bg-[#E04B00]"
          >
            ĐĂNG KÝ NGAY <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        }
      />
    </div>
  );
}
