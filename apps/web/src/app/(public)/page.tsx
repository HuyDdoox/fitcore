'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ArrowRight, BadgeCheck, Dumbbell, Layers, Settings, Star, Users, X } from 'lucide-react';
import type { ApiResponse } from '@gympilot/shared';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { FitTag } from '@/components/ui/FitTag';
import { apiClient } from '@/lib/api';
import { useRealtimeListener } from '@/lib/realtime-sync';

type DataSource = 'BRANCHES' | 'PLANS' | 'TRAINERS' | 'CLASSES';
type SortMode = 'ADMIN_SETUP' | 'TOP_POPULAR';

interface HomeBanner {
  id: string;
  sortOrder: number;
  tabLabel: string;
  iconKey: string;
  badgeText: string;
  studioTag: string;
  headlineWhite: string;
  headlineOrange: string;
  description: string;
  ctaLabel: string;
  ctaHref: string;
  imageUrl: string | null;
  dataSource: DataSource;
  sortMode?: SortMode;
}

interface HomePayload {
  banners: HomeBanner[];
  liveData: {
    branches: Array<{
      id: string;
      code: string;
      name: string;
      address: string | null;
      openTime: string | null;
      closeTime: string | null;
    }>;
    plans: Array<{
      id: string;
      name: string;
      type: string;
      price: number;
      durationDays: number | null;
      totalSessions: number | null;
      subscriberCount?: number;
    }>;
    trainers: Array<{
      id: string;
      name: string;
      avatarUrl?: string | null;
      specialty: string;
      bio?: string;
      tags?: string[];
      classesTaught?: string[];
      branchCode: string;
      branchName?: string;
      workStartHour?: number;
      workEndHour?: number;
      sessionCount?: number;
      rating?: number | null;
      reviewCount?: number;
      latestReview?: {
        memberName: string;
        rating: number;
        title: string;
        content: string;
      } | null;
    }>;
    sessions: Array<{
      id: string;
      name: string;
      room: string;
      trainerName: string;
      startsAt: string;
      bookedCount: number;
      capacity: number;
      fillRatePct?: number;
    }>;
  };
  stats: Array<{ value: string; label: string }>;
  featuredReviews?: Array<{
    id: string;
    memberName: string;
    type: 'SERVICE' | 'TRAINER';
    trainerId?: string | null;
    trainerName: string | null;
    rating: number;
    title: string;
    content: string;
  }>;
}

const FALLBACK_IMAGES: Record<DataSource, string> = {
  BRANCHES: '/images/banners/01-space.jpg',
  PLANS: '/images/banners/02-equipment.jpg',
  TRAINERS: '/images/banners/03-trainer.jpg',
  CLASSES: '/images/banners/04-community.jpg',
};

const DEFAULT_BANNERS: HomeBanner[] = [
  {
    id: 'default-1',
    sortOrder: 1,
    tabLabel: 'KHÔNG GIAN HIỆN ĐẠI',
    iconKey: 'layers',
    badgeText: 'SIGNATURE',
    studioTag: 'FITCORE STUDIO',
    headlineWhite: 'NÂNG TẦM SỨC KHỎE',
    headlineOrange: 'KIẾN TẠO VÓC DÁNG',
    description:
      'Không gian tập luyện chuẩn quốc tế tại các vị trí trung tâm. Vận hành đa chi nhánh, check-in QR siêu tốc và trải nghiệm tối giản đẳng cấp.',
    ctaLabel: 'KHÁM PHÁ KHÔNG GIAN',
    ctaHref: '/spaces',
    imageUrl: FALLBACK_IMAGES.BRANCHES,
    dataSource: 'BRANCHES',
  },
  {
    id: 'default-2',
    sortOrder: 2,
    tabLabel: 'THIẾT BỊ CAO CẤP',
    iconKey: 'dumbbell',
    badgeText: 'PRO GEAR',
    studioTag: 'FITCORE EQUIPMENT',
    headlineWhite: 'TRANG THIẾT BỊ',
    headlineOrange: 'CHUẨN THI ĐẤU IPF',
    description:
      'Hệ thống máy tập nhập khẩu đồng bộ cùng các gói hội viên linh hoạt theo tháng, quý hoặc theo buổi. Áp dụng trực tiếp ưu đãi từ Ví Voucher.',
    ctaLabel: 'KHÁM PHÁ THIẾT BỊ',
    ctaHref: '/equipment',
    imageUrl: FALLBACK_IMAGES.PLANS,
    dataSource: 'PLANS',
  },
  {
    id: 'default-3',
    sortOrder: 3,
    tabLabel: 'HLV CHUYÊN NGHIỆP',
    iconKey: 'settings',
    badgeText: 'COACHING 1:1',
    studioTag: 'ĐỘI NGŨ HLV',
    headlineWhite: 'HUẤN LUYỆN VIÊN',
    headlineOrange: 'KÈM CẶP CHUYÊN SÂU',
    description:
      'Đội ngũ HLV đạt chứng chỉ quốc tế xây dựng lộ trình cá nhân hóa, đo InBody định kỳ và theo dõi tiến độ từng tuần trên Member Portal.',
    ctaLabel: 'XEM ĐỘI NGŨ HLV',
    ctaHref: '/trainers',
    imageUrl: FALLBACK_IMAGES.TRAINERS,
    dataSource: 'TRAINERS',
  },
  {
    id: 'default-4',
    sortOrder: 4,
    tabLabel: 'CỘNG ĐỒNG NĂNG ĐỘNG',
    iconKey: 'users',
    badgeText: 'GROUP CLASS',
    studioTag: 'LỊCH LỚP NHÓM',
    headlineWhite: 'LỚP NHÓM SÔI ĐỘNG',
    headlineOrange: 'BỨT PHÁ MỖI NGÀY',
    description:
      'Tham gia hàng chục lớp Yoga Flow, HIIT Blast và Boxing Core mỗi tuần. Đặt chỗ trực tuyến 1 chạm, tự động ưu tiên danh sách chờ minh bạch.',
    ctaLabel: 'KHÁM PHÁ CỘNG ĐỒNG',
    ctaHref: '/community',
    imageUrl: FALLBACK_IMAGES.CLASSES,
    dataSource: 'CLASSES',
  },
];

function resolveLandingHref(item: HomeBanner): string {
  if (item.ctaHref && !item.ctaHref.startsWith('/member')) {
    return item.ctaHref;
  }
  switch (item.dataSource) {
    case 'BRANCHES':
      return '/spaces';
    case 'PLANS':
      return '/equipment';
    case 'TRAINERS':
      return '/trainers';
    case 'CLASSES':
      return '/community';
    default:
      return '/memberships';
  }
}

const DEFAULT_STATS = [
  { value: '—', label: 'CHI NHÁNH ĐANG HOẠT ĐỘNG' },
  { value: '—', label: 'GÓI HỘI VIÊN LINH HOẠT' },
  { value: '—', label: 'HLV CHUYÊN NGHIỆP' },
  { value: '—', label: 'HỘI VIÊN HỆ THỐNG' },
];

const AUTO_SLIDE_MS = 4000;

function renderIcon(iconKey: string, active: boolean) {
  const cls = `h-5 w-5 shrink-0 transition ${active ? 'text-[#FF5500]' : 'text-zinc-400'}`;
  switch (iconKey) {
    case 'dumbbell':
      return <Dumbbell className={cls} />;
    case 'settings':
      return <Settings className={cls} />;
    case 'users':
      return <Users className={cls} />;
    default:
      return <Layers className={cls} />;
  }
}

export default function PublicHomePage() {
  const router = useRouter();
  const [payload, setPayload] = useState<HomePayload | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [modalOpen, setModalOpen] = useState(false);

  useEffect(() => {
    void apiClient
      .get<ApiResponse<HomePayload>>('/home')
      .then((res) => {
        if (res.data.success) setPayload(res.data.data);
      })
      .catch(() => {});
  }, []);

  useRealtimeListener(['home', 'banners', 'plans', 'reviews', 'classes', 'trainers'], () => {
    void apiClient
      .get<ApiResponse<HomePayload>>('/home', { headers: { 'x-bypass-cache': '1' } })
      .then((res) => {
        if (res.data.success) setPayload(res.data.data);
      })
      .catch(() => {});
  });

  const banners = payload?.banners && payload.banners.length > 0 ? payload.banners : DEFAULT_BANNERS;
  const stats = payload?.stats && payload.stats.length > 0 ? payload.stats : DEFAULT_STATS;
  const safeIndex = activeIndex % banners.length;
  const activeBanner = banners[safeIndex];

  useEffect(() => {
    if (modalOpen || banners.length <= 1) return;
    const timer = window.setTimeout(() => {
      setActiveIndex((prev) => (prev + 1) % banners.length);
    }, AUTO_SLIDE_MS);
    return () => window.clearTimeout(timer);
  }, [safeIndex, modalOpen, banners.length]);

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen]);

  const live = payload?.liveData;
  const sortMode: SortMode = activeBanner.sortMode ?? 'ADMIN_SETUP';

  const sortedTrainers = [...(live?.trainers ?? [])].sort((a, b) =>
    sortMode === 'TOP_POPULAR' ? (b.sessionCount ?? 0) - (a.sessionCount ?? 0) : 0
  );
  const sortedSessions = [...(live?.sessions ?? [])].sort((a, b) =>
    sortMode === 'TOP_POPULAR' ? (b.fillRatePct ?? 0) - (a.fillRatePct ?? 0) : 0
  );

  const resolvedCtaHref = resolveLandingHref(activeBanner);
  const featuredReviews = payload?.featuredReviews ?? [];
  const marqueeReviews =
    featuredReviews.length > 0 && featuredReviews.length < 4
      ? [...featuredReviews, ...featuredReviews]
      : featuredReviews;

  const handleImageAction = () => {
    if (activeBanner.dataSource === 'BRANCHES' || activeBanner.dataSource === 'PLANS') {
      router.push(resolvedCtaHref);
      return;
    }
    setModalOpen(true);
  };

  return (
    <div className="min-h-[calc(100vh-var(--fc-header-offset,65px))] bg-[#0A0A0A] text-white">
      {/* Section 1: 3-Column Architectural Hero Showcase */}
      <section data-impeccable-ignore="cramped-padding" className="border-b border-[#262626] bg-[#0A0A0A]">
        <div className="mx-auto grid w-full max-w-7xl border-x border-[#262626] lg:min-h-[500px] lg:grid-cols-12">
          {/* Left Hero Copy — fixed vertical rhythm so height never jumps */}
          <div className="flex min-h-[320px] flex-col justify-between border-b border-[#262626] px-6 py-8 lg:col-span-5 lg:border-b-0 lg:border-r lg:px-10 lg:py-10">
            <div key={`copy-${activeBanner.id}-${safeIndex}`} className="fc-hero-copy-enter">
              <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-zinc-400">
                <span className="font-mono text-[#FF5500]">
                  {String(activeBanner.sortOrder).padStart(2, '0')} / {String(banners.length).padStart(2, '0')}
                </span>
                <span>•</span>
                <span className="truncate">{activeBanner.tabLabel}</span>
              </div>

              <h1 className="line-clamp-4 min-h-[76px] text-[clamp(1.45rem,2.1vw,2rem)] font-extrabold uppercase leading-[1.28] tracking-tight text-balance">
                <span className={`block text-white ${activeBanner.headlineWhite.length <= 20 ? 'sm:whitespace-nowrap' : ''}`}>
                  {activeBanner.headlineWhite}
                </span>
                <span className={`mt-2 block text-[#FF5500] ${activeBanner.headlineOrange.length <= 20 ? 'sm:whitespace-nowrap' : ''}`}>
                  {activeBanner.headlineOrange}
                </span>
              </h1>

              <p className="mt-4 line-clamp-3 min-h-[60px] max-w-md text-xs leading-relaxed text-zinc-400 sm:text-sm">
                {activeBanner.description}
              </p>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-3 text-xs font-bold uppercase tracking-wider sm:flex-nowrap">
              <Link
                href={resolvedCtaHref}
                className="inline-flex items-center gap-2 whitespace-nowrap bg-[#FF5500] px-5 py-3 text-[#0A0A0A] transition hover:bg-[#E04B00]"
              >
                {activeBanner.ctaLabel} <ArrowRight className="h-4 w-4 shrink-0" />
              </Link>
              <Link
                href="/memberships?section=trial"
                data-testid="home-trial-cta"
                className="inline-flex items-center gap-2 whitespace-nowrap border border-[#262626] bg-transparent px-5 py-3 text-white transition hover:border-[#FF5500] hover:text-[#FF5500]"
              >
                TẬP THỬ 0₫
              </Link>
            </div>
          </div>

          {/* Center Full-Bleed Architectural Photo */}
          <div
            data-impeccable-ignore="cramped-padding, buried-raster"
            role="button"
            tabIndex={0}
            aria-label={`Khám phá ${activeBanner.tabLabel}`}
            onClick={handleImageAction}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleImageAction();
              }
            }}
            className="group relative h-[340px] cursor-pointer overflow-hidden border-b border-[#262626] bg-[#161616] lg:col-span-4 lg:h-auto lg:border-b-0 lg:border-r"
          >
            {banners.slice(0, 4).map((b, idx) => {
              const imgSrc = b.imageUrl || FALLBACK_IMAGES[b.dataSource];
              const isCurrent = idx === safeIndex;
              return (
                <img
                  key={b.id}
                  src={imgSrc}
                  alt={b.tabLabel}
                  decoding="async"
                  fetchPriority={idx === 0 ? 'high' : 'auto'}
                  className={`absolute inset-0 h-full w-full object-cover transition-all duration-500 ease-out group-hover:scale-105 ${
                    isCurrent
                      ? 'z-[1] scale-100 opacity-100'
                      : 'pointer-events-none z-0 scale-[1.03] opacity-0'
                  }`}
                />
              );
            })}

            {/* Subtle top/bottom gradient so badges stay legible */}
            <div className="pointer-events-none absolute inset-0 z-10 bg-gradient-to-t from-[#0A0A0A]/75 via-transparent to-[#0A0A0A]/50" />

            {/* Top Studio & Status Badges */}
            <div className="absolute left-5 right-5 top-5 z-10 flex items-center justify-between text-[11px] font-bold uppercase tracking-widest">
              <span className="bg-[#0A0A0A]/80 px-2.5 py-1 text-zinc-200 backdrop-blur-sm">
                {activeBanner.studioTag}
              </span>
              <span className="bg-[#FF5500] px-2.5 py-1 text-[#0A0A0A]">
                {activeBanner.badgeText}
              </span>
            </div>

            {/* Clean Minimal Footer Indicator */}
            <div className="pointer-events-none absolute inset-x-5 bottom-5 z-10 flex items-center justify-between text-[11px] text-zinc-300">
              <span className="font-bold uppercase tracking-wider">{activeBanner.tabLabel}</span>
            </div>
          </div>

          {/* Right 01–04 Fixed-Height Interactive Tab Stack */}
          <div className="grid grid-rows-4 divide-y divide-[#262626] lg:col-span-3">
            {banners.slice(0, 4).map((item, idx) => {
              const isActive = idx === safeIndex;
              const targetHref = resolveLandingHref(item);
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`hero-tab-${idx + 1}`}
                  data-slide-active={isActive ? 'true' : 'false'}
                  onClick={() => {
                    if (isActive) {
                      router.push(targetHref);
                      return;
                    }
                    setActiveIndex(idx);
                  }}
                  onDoubleClick={() => router.push(targetHref)}
                  className={`group relative flex items-center justify-between border-l-[3px] px-5 py-4 text-left transition ${
                    isActive
                      ? 'border-l-[#FF5500] bg-[#161616]'
                      : 'border-l-transparent bg-[#0A0A0A] hover:bg-[#161616]/60'
                  }`}
                >
                  <div className="min-w-0 pr-3">
                    <p className="font-mono text-xs font-bold text-[#FF5500]">
                      {String(item.sortOrder).padStart(2, '0')}
                    </p>
                    <p
                      className={`mt-1 truncate text-sm font-extrabold uppercase tracking-tight ${
                        isActive ? 'text-white' : 'text-zinc-300'
                      }`}
                    >
                      {item.tabLabel}
                    </p>
                  </div>
                  {renderIcon(item.iconKey, isActive)}

                  {isActive && (
                    <span className="pointer-events-none absolute bottom-0 left-0 h-[3px] w-full bg-[#262626]">
                      <span
                        key={`progress-${activeBanner.id}-${safeIndex}`}
                        data-testid="hero-active-progress"
                        className="fc-hero-progress-bar block h-full w-full bg-[#FF5500]"
                      />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Section 2: 4-Column Architectural Real-Time Metrics */}
      <section
        data-testid="home-metrics-section"
        className="border-b border-[#262626] bg-[#0A0A0A] px-6 py-10"
      >
        <div className="mx-auto mb-4 flex w-full max-w-7xl flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 bg-[#FF5500]" />
            <h2 className="text-xs font-extrabold uppercase tracking-widest text-white sm:text-sm">
              CHỈ SỐ QUY MÔ &amp; HỘI VIÊN TOÀN HỆ THỐNG
            </h2>
          </div>
          <span className="font-mono text-xs font-bold uppercase tracking-widest text-[#FF5500]">
            HỆ THỐNG FITCORE STUDIO • THỜI GIAN THỰC
          </span>
        </div>
        <div className="mx-auto grid w-full max-w-7xl grid-cols-2 divide-x divide-y divide-[#262626] border border-[#262626] bg-[#161616] md:grid-cols-4 md:divide-y-0">
          {stats.map((stat) => (
            <div key={stat.label} className="px-5 py-6 text-center">
              <p className="text-3xl font-extrabold tabular-nums text-[#FF5500] sm:text-4xl">
                {stat.value}
              </p>
              <p className="mt-1.5 text-xs font-bold uppercase tracking-wider text-zinc-300">
                {stat.label}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Section 3: Verified Member Reviews — Seamless GPU Infinite Horizontal Marquee */}
      <section
        data-testid="home-reviews-section"
        data-impeccable-ignore="marquee"
        className="overflow-hidden border-b border-[#262626] bg-[#0A0A0A] py-10"
      >
        <div className="mx-auto mb-4 flex w-full max-w-7xl flex-wrap items-center justify-between gap-3 px-6 text-xs font-bold uppercase tracking-widest">
          <span className="inline-flex items-center gap-2 text-zinc-300">
            <span className="h-2 w-2 bg-[#FF5500]" />
            ĐÁNH GIÁ TỐT TỪ HỘI VIÊN ĐÃ MUA GÓI
          </span>
          <Link
            href="/community?action=write-review"
            data-testid="home-write-review-cta"
            className="inline-flex items-center gap-1 text-[#FF5500] hover:underline"
          >
            XEM TẤT CẢ &amp; VIẾT ĐÁNH GIÁ <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        {marqueeReviews.length > 0 ? (
          <div className="relative mx-auto w-full max-w-7xl overflow-hidden">
            <style>{`
              @keyframes fcReviewsMarquee {
                0% { transform: translate3d(0, 0, 0); }
                100% { transform: translate3d(-50%, 0, 0); }
              }
              .fc-reviews-marquee-belt {
                display: flex;
                width: max-content;
                will-change: transform;
                animation: fcReviewsMarquee 34s linear infinite;
              }
              .fc-reviews-marquee-belt:hover,
              .fc-reviews-marquee-belt:focus-within {
                animation-play-state: paused;
              }
              @media (prefers-reduced-motion: reduce) {
                .fc-reviews-marquee-belt { animation-duration: 80s; }
              }
            `}</style>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 z-10 w-10 bg-gradient-to-r from-[#0A0A0A] to-transparent sm:w-20"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-0 z-10 w-10 bg-gradient-to-l from-[#0A0A0A] to-transparent sm:w-20"
            />
            <div
              data-testid="home-reviews-marquee"
              data-impeccable-ignore="marquee"
              className="fc-reviews-marquee-belt py-1"
            >
              {[0, 1].map((trackIdx) => (
                <div
                  key={trackIdx}
                  aria-hidden={trackIdx === 1 ? 'true' : undefined}
                  className="flex shrink-0 items-stretch gap-4 pr-4"
                >
                  {marqueeReviews.map((rev, cardIdx) => (
                    <Link
                      key={`${trackIdx}-${rev.id}-${cardIdx}`}
                      tabIndex={trackIdx === 1 ? -1 : undefined}
                      href={
                        rev.type === 'TRAINER' && rev.trainerId
                          ? `/trainers/${rev.trainerId}`
                          : '/community'
                      }
                      className="fc-no-brutal flex w-[340px] shrink-0 flex-col justify-between border border-[#262626] bg-[#161616] p-5 transition hover:border-[#FF5500]"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-0.5">
                            {Array.from({ length: 5 }).map((_, i) => (
                              <Star
                                key={i}
                                className={`h-3.5 w-3.5 ${
                                  i < rev.rating ? 'fill-[#FF5500] text-[#FF5500]' : 'text-zinc-700'
                                }`}
                              />
                            ))}
                          </div>
                          <FitTag
                            label={
                              rev.type === 'TRAINER' ? `PT: ${rev.trainerName ?? 'HLV'}` : 'DỊCH VỤ'
                            }
                            surface="dark"
                          />
                        </div>
                        <p className="mt-3 line-clamp-1 text-xs font-extrabold uppercase text-white">
                          {rev.title}
                        </p>
                        <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-zinc-400">
                          {rev.content}
                        </p>
                      </div>
                      <div className="mt-4 flex items-center gap-1.5 border-t border-[#262626] pt-3 text-xs font-bold text-zinc-300">
                        <BadgeCheck className="h-3.5 w-3.5 text-emerald-400" />
                        <span>{rev.memberName}</span>
                      </div>
                    </Link>
                  ))}
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="mx-auto w-full max-w-7xl px-6">
            <div className="border border-[#262626] bg-[#161616] p-6 text-center text-xs text-zinc-400">
              Hội viên xác thực đánh giá trực tiếp dịch vụ phòng tập và từng Huấn luyện viên 1:1 tại mục Cộng đồng.
            </div>
          </div>
        )}
      </section>

      <PublicFooter />

      {/* Detail Popup Modal (0px Swiss) — Live Supabase Data */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-3xl border border-[#262626] bg-[#0A0A0A] text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#262626] bg-[#161616] px-6 py-4">
              <div>
                <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#FF5500]">
                  {String(activeBanner.sortOrder).padStart(2, '0')} • {activeBanner.studioTag}
                </p>
                <h2 className="mt-0.5 text-lg font-extrabold uppercase tracking-tight">
                  {activeBanner.tabLabel}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Đóng chi tiết"
                onClick={() => setModalOpen(false)}
                className="flex h-9 w-9 items-center justify-center border border-[#262626] text-zinc-300 hover:border-[#FF5500] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-[68vh] space-y-4 overflow-y-auto p-6">
              <p className="text-sm leading-relaxed text-zinc-300">{activeBanner.description}</p>

              {activeBanner.dataSource === 'TRAINERS' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    <span>DANH SÁCH HUẤN LUYỆN VIÊN ({sortedTrainers.length})</span>
                  </div>
                  {sortedTrainers.length === 0 ? (
                    <p className="border border-[#262626] bg-[#161616] p-4 text-xs text-zinc-400">
                      Đang cập nhật danh sách huấn luyện viên...
                    </p>
                  ) : (
                    sortedTrainers.map((t) => (
                      <Link
                        key={t.id}
                        href={`/trainers/${t.id}`}
                        onClick={() => setModalOpen(false)}
                        className="group block border border-[#262626] bg-[#161616] p-4 transition hover:border-[#FF5500]"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="flex items-start gap-3.5">
                            {t.avatarUrl ? (
                              <img
                                src={t.avatarUrl}
                                alt={t.name}
                                className="h-14 w-14 shrink-0 border border-[#262626] object-cover"
                              />
                            ) : (
                              <div className="flex h-14 w-14 shrink-0 items-center justify-center border border-[#262626] bg-[#0A0A0A] text-sm font-extrabold text-[#FF5500]">
                                {t.name.slice(0, 2).toUpperCase()}
                              </div>
                            )}
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-extrabold uppercase text-white group-hover:text-[#FF5500]">
                                  {t.name}
                                </span>
                                <span className="border border-[#262626] bg-[#0A0A0A] px-2 py-0.5 font-mono text-[11px] font-bold text-zinc-300">
                                  {t.branchCode}
                                </span>
                              </div>
                              <p className="mt-0.5 text-xs font-semibold text-zinc-300">
                                {t.specialty}
                              </p>
                              <div className="mt-2 flex flex-wrap gap-1.5">
                                {(t.tags ?? []).map((tag) => (
                                  <FitTag key={tag} label={tag} surface="dark" />
                                ))}
                                {(t.classesTaught ?? []).slice(0, 3).map((cls) => (
                                  <span
                                    key={cls}
                                    className="border border-[#262626] px-2 py-0.5 text-[11px] font-semibold text-zinc-300"
                                  >
                                    Môn: {cls}
                                  </span>
                                ))}
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-col items-end gap-1.5 text-right">
                            <span className="inline-flex items-center gap-1 bg-[#0A0A0A] px-2.5 py-1 text-xs font-bold text-white">
                              <Star className="h-3.5 w-3.5 fill-[#FF5500] text-[#FF5500]" />
                              {t.rating !== null && t.rating !== undefined
                                ? `${t.rating} (${t.reviewCount ?? 0} đánh giá)`
                                : 'HLV mới'}
                            </span>
                            <span className="font-mono text-[11px] text-zinc-400">
                              Nhận lịch {String(t.workStartHour ?? 5).padStart(2, '0')}:00–
                              {String(t.workEndHour ?? 22).padStart(2, '0')}:00
                            </span>
                            <span className="inline-flex items-center gap-1 text-[11px] font-extrabold uppercase text-[#FF5500]">
                              XEM HỒ SƠ &amp; BOOK PT <ArrowRight className="h-3.5 w-3.5" />
                            </span>
                          </div>
                        </div>

                        {t.latestReview && (
                          <div className="mt-3 border-l-2 border-[#FF5500] bg-[#0A0A0A] px-3 py-2 text-[11px] text-zinc-300">
                            <span className="font-bold text-white">
                              ★ {t.latestReview.rating}/5 — &ldquo;{t.latestReview.title}&rdquo;
                            </span>{' '}
                            <span className="text-zinc-400">
                              ({t.latestReview.memberName})
                            </span>
                          </div>
                        )}
                      </Link>
                    ))
                  )}
                </div>
              )}

              {activeBanner.dataSource === 'CLASSES' && (
                <div className="space-y-2.5">
                  {sortedSessions.slice(0, 3).map((s) => (
                    <div key={s.id} className="border border-[#262626] bg-[#161616] p-4">
                      <div className="flex items-center justify-between text-sm font-extrabold uppercase">
                        <span>{s.name}</span>
                        <div className="flex items-center gap-2 font-mono text-xs">
                          <span className="bg-[#FF5500] px-2 py-0.5 text-[11px] font-extrabold text-[#0A0A0A]">
                            {s.fillRatePct ?? 0}% ĐÃ ĐẶT
                          </span>
                          <span className="text-zinc-300">
                            {s.bookedCount}/{s.capacity} chỗ
                          </span>
                        </div>
                      </div>
                      <p className="mt-1 text-xs text-zinc-400">
                        {s.room} • {s.trainerName}
                      </p>
                    </div>
                  ))}
                  {sortedSessions.length > 3 && (
                    <p className="text-right text-[11px] text-zinc-400">
                      Hiển thị 3/{sortedSessions.length} lớp tiêu biểu — ấn XEM THÊM để xem đầy đủ
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-[#262626] bg-[#161616] px-6 py-4">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="border border-[#262626] px-4 py-2.5 text-xs font-bold uppercase text-zinc-300 hover:border-white hover:text-white"
              >
                ĐÓNG
              </button>
              <Link
                href={
                  activeBanner.dataSource === 'CLASSES'
                    ? '/memberships?section=trial'
                    : resolvedCtaHref
                }
                className="inline-flex items-center gap-2 bg-[#FF5500] px-5 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#0A0A0A] hover:bg-[#E04B00]"
              >
                {activeBanner.dataSource === 'TRAINERS'
                  ? 'XEM TẤT CẢ HLV'
                  : activeBanner.dataSource === 'CLASSES'
                    ? 'XEM LỊCH LỚP HỌC THỬ'
                    : 'XEM THÊM'}{' '}
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
