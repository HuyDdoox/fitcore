'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Award,
  Clock,
  Dumbbell,
  MapPin,
  Search,
  Star,
} from 'lucide-react';
import type { ApiResponse, BranchDto } from '@gympilot/shared';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { FitTag } from '@/components/ui/FitTag';
import { FitCoreSectionDeck, type FitCoreDeckSection } from '@/components/ui/FitCoreSectionDeck';
import { apiClient } from '@/lib/api';
import { formatVnd } from '@/lib/utils';

interface PublicTrainerItem {
  id: string;
  name: string;
  avatarUrl?: string | null;
  branchId: string;
  branchCode?: string;
  branchName: string;
  spec: string;
  bio: string;
  tags: string[];
  classesTaught?: string[];
  price: number;
  rating: number | null;
  reviewCount: number;
  latestReview?: {
    memberName: string;
    rating: number;
    title: string;
    content: string;
  } | null;
  workStartHour?: number;
  workEndHour?: number;
  nextSlot: string;
}

const SPECIALTY_TABS = ['TẤT CẢ', 'TĂNG CƠ', 'GIẢM MỠ', 'YOGA', 'BOXING', 'PHỤC HỒI'];

export default function PublicTrainersDirectoryPage() {
  const [selectedTag, setSelectedTag] = useState('TẤT CẢ');
  const [selectedBranch, setSelectedBranch] = useState('ALL');
  const [search, setSearch] = useState('');

  const { data: trainers = [], isLoading: loading } = useQuery({
    queryKey: ['public-trainers'],
    queryFn: async () => {
      const res = await apiClient.get<ApiResponse<PublicTrainerItem[]>>('/trainers');
      return res.data.success ? res.data.data : [];
    },
  });

  const { data: branches = [] } = useQuery({
    queryKey: ['public-branches'],
    queryFn: async () => {
      const res = await apiClient.get<ApiResponse<BranchDto[]>>('/branches');
      return res.data.success ? res.data.data : [];
    },
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return trainers.filter((t) => {
      if (selectedBranch !== 'ALL' && t.branchId !== selectedBranch) return false;
      if (selectedTag !== 'TẤT CẢ' && !t.tags.includes(selectedTag)) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.spec.toLowerCase().includes(q) ||
        t.bio.toLowerCase().includes(q) ||
        t.tags.some((tg) => tg.toLowerCase().includes(q)) ||
        (t.classesTaught ?? []).some((cls) => cls.toLowerCase().includes(q))
      );
    });
  }, [trainers, selectedBranch, selectedTag, search]);

  const [deckIndex, setDeckIndex] = useState(0);
  const [expandedCardId, setExpandedCardId] = useState<string | null>(null);

  useEffect(() => {
    setDeckIndex(0);
    setExpandedCardId(null);
  }, [selectedBranch, selectedTag, search]);

  useEffect(() => {
    setExpandedCardId(null);
  }, [deckIndex]);

  const trainerRows = useMemo(() => {
    const rows: PublicTrainerItem[][] = [];
    for (let i = 0; i < filtered.length; i += 3) {
      rows.push(filtered.slice(i, i + 3));
    }
    return rows;
  }, [filtered]);

  const renderTrainerCard = (t: PublicTrainerItem) => {
    const isExpanded = expandedCardId === t.id;
    return (
      <article
        key={t.id}
        data-testid="trainer-portrait-card"
        onClick={() => setExpandedCardId((prev) => (prev === t.id ? null : t.id))}
        className="cv-auto group relative h-[364px] overflow-hidden border border-[#262626] bg-[#161616] transition duration-150 hover:-translate-x-[1px] hover:-translate-y-[1px] hover:border-[#FF5500] hover:shadow-[0_0_0_1.5px_#FF5500,4px_4px_0px_#FF5500] [@media(min-height:760px)]:h-[448px]"
      >
        {/* Full-Card Studio Portrait Link (100% uncropped PT face & upper body by default) */}
        <Link
          href={`/trainers/${t.id}`}
          aria-label={`Xem hồ sơ ${t.name}`}
          onClick={(e) => e.stopPropagation()}
          className="fc-no-brutal absolute inset-0 block overflow-hidden bg-[#0A0A0A]"
        >
          {t.avatarUrl ? (
            <img
              src={t.avatarUrl}
              alt={t.name}
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover object-top transition duration-500 ease-out group-hover:scale-105 group-focus-within:scale-105"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-[#111111] text-6xl font-black tracking-tighter text-zinc-800">
              {t.name.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0A0A0A] via-[#0A0A0A]/20 to-transparent" />
        </Link>

        {/* Top Floating Badges — Branch & Star Rating */}
        <div className="pointer-events-none absolute inset-x-3.5 top-3.5 z-10 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 border-l-[3px] border-[#FF5500] bg-[#0A0A0A]/85 px-2.5 py-1 text-[11px] font-bold uppercase text-zinc-200 backdrop-blur-sm">
            <MapPin className="h-3 w-3 text-[#FF5500]" />
            {t.branchCode ?? t.branchName}
          </span>

          <span className="inline-flex items-center gap-1 bg-[#0A0A0A]/90 px-2.5 py-1 text-xs font-extrabold tabular-nums text-white backdrop-blur-sm">
            <Star className="h-3.5 w-3.5 fill-[#FF5500] text-[#FF5500]" />
            {t.rating !== null ? `${t.rating.toFixed(1)} (${t.reviewCount})` : 'Mới'}
          </span>
        </div>

        {/* Default Resting Bottom Identity Strip — fades smoothly as hover drawer glides up */}
        <div
          data-testid="trainer-resting-summary"
          className={`pointer-events-none absolute inset-x-0 bottom-0 z-10 p-4 transition duration-200 ${
            isExpanded
              ? 'translate-y-2 opacity-0'
              : 'group-hover:translate-y-2 group-hover:opacity-0 group-focus-within:translate-y-2 group-focus-within:opacity-0'
          }`}
        >
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0">
              <h2 className="truncate text-lg font-extrabold uppercase tracking-tight text-white">
                {t.name}
              </h2>
              <p className="mt-0.5 flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                <Award className="h-3.5 w-3.5 shrink-0 text-[#FF5500]" />
                <span className="truncate">{t.spec}</span>
              </p>
            </div>
            <div className="shrink-0 border border-[#262626] bg-[#0A0A0A]/90 px-2.5 py-1 text-right backdrop-blur-sm">
              <p className="text-xs font-extrabold tabular-nums text-[#FF5500]">
                {formatVnd(t.price)}
              </p>
              <p className="font-mono text-[11px] text-zinc-400">/ buổi</p>
            </div>
          </div>
        </div>

        {/* Hover-Reveal Architectural Slide-Up Details Drawer (0px card-height shift) */}
        <div
          data-testid="trainer-hover-drawer"
          onClick={(e) => e.stopPropagation()}
          className={`absolute inset-x-0 bottom-0 z-20 border-t-2 border-[#FF5500] bg-[#0A0A0A]/95 p-3.5 backdrop-blur-md transition-all duration-200 ease-out ${
            isExpanded
              ? 'pointer-events-auto translate-y-0 opacity-100'
              : 'pointer-events-none translate-y-full opacity-0 group-hover:pointer-events-auto group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:translate-y-0 group-focus-within:opacity-100'
          }`}
        >
          <div className="flex items-baseline justify-between gap-2">
            <span className="truncate text-sm font-extrabold uppercase tracking-tight text-white">
              {t.name}
            </span>
            <span className="shrink-0 text-xs font-extrabold tabular-nums text-[#FF5500]">
              {formatVnd(t.price)}
              <span className="font-normal text-zinc-400"> / buổi</span>
            </span>
          </div>

          <p className="mt-0.5 flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
            <Award className="h-3 w-3 shrink-0 text-[#FF5500]" />
            <span className="truncate">{t.spec}</span>
          </p>

          <p className="mt-1.5 line-clamp-2 text-xs leading-4 text-zinc-400">
            {t.bio || 'Huấn luyện viên cá nhân FitCore đạt chứng chỉ quốc tế.'}
          </p>

          <div className="mt-2 flex items-center justify-between gap-2 overflow-hidden">
            <div className="flex shrink-0 items-center gap-1.5">
              {t.tags.slice(0, 2).map((tag) => (
                <FitTag key={tag} label={tag} surface="dark" />
              ))}
            </div>
            <div className="flex min-w-0 items-center gap-1 text-xs text-zinc-400">
              <Dumbbell className="h-3 w-3 shrink-0 text-zinc-500" />
              <span className="truncate">
                {(t.classesTaught ?? []).length > 0 ? t.classesTaught!.join(', ') : 'PT 1:1'}
              </span>
            </div>
          </div>

          <div className="mt-2 border-l-2 border-[#FF5500] bg-[#141414] px-2.5 py-1.5 text-xs">
            {t.latestReview ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-bold text-white">
                    &ldquo;{t.latestReview.title}&rdquo;
                  </span>
                  <span className="shrink-0 font-mono font-bold text-[#FF5500]">
                    ★ {t.latestReview.rating}/5
                  </span>
                </div>
                <p className="truncate text-zinc-400">— {t.latestReview.memberName}</p>
              </>
            ) : (
              <p className="truncate text-zinc-400">
                Chưa có đánh giá công khai — trải nghiệm cùng {t.name}.
              </p>
            )}
          </div>

          <div className="mt-2.5 space-y-2 border-t border-[#262626] pt-2">
            <span className="inline-flex items-center gap-1 truncate font-mono text-xs text-zinc-400">
              <Clock className="h-3 w-3 shrink-0 text-[#FF5500]" />
              <span className="truncate">{t.nextSlot}</span>
            </span>
            <Link
              href={`/trainers/${t.id}`}
              className="flex w-full items-center justify-center gap-2 bg-[#FF5500] py-2 text-xs font-extrabold uppercase tracking-wider text-[#0A0A0A] transition hover:bg-[#E04B00]"
            >
              <span>XEM ĐÁNH GIÁ &amp; BOOK PT</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </article>
    );
  };

  const isOnFooterSection = !loading && trainerRows.length > 0 && deckIndex >= trainerRows.length;
  const activeRowLabel =
    !loading && trainerRows.length > 0
      ? isOnFooterSection
        ? 'CHI NHÁNH & LIÊN HỆ'
        : `HÀNG ${String(Math.min(deckIndex + 1, trainerRows.length)).padStart(2, '0')} / ${String(trainerRows.length).padStart(2, '0')}`
      : 'FITCORE COACHING';

  const pinnedTopBar = (
    <section
      data-testid="trainers-pinned-filter-bar"
      className="border-b border-[#262626] bg-[#0A0A0A] px-6 py-2.5 sm:pl-14 xl:px-6"
    >
      <div className="mx-auto max-w-7xl">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-base font-extrabold uppercase tracking-tight sm:text-xl">
              ĐỘI NGŨ HUẤN LUYỆN VIÊN{' '}
              <span className="text-[#FF5500]">({filtered.length} PT)</span>
            </h1>
            <span className="border border-[#FF5500]/50 bg-[#161616] px-2 py-0.5 font-mono text-xs font-extrabold uppercase tracking-widest text-[#FF5500]">
              {activeRowLabel}
            </span>
          </div>

          <Link
            href="/memberships?section=plans&tab=pt"
            data-testid="trainers-view-pt-plans"
            className="inline-flex items-center gap-1.5 bg-[#FF5500] px-3.5 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#0A0A0A] transition hover:bg-[#E04B00]"
          >
            XEM GÓI PT 1:1 <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {/* Fixed Specialty Tabs, Branch Selector & Search Input */}
        <div className="mt-2 flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-2">
            {SPECIALTY_TABS.map((tab) => (
              <button
                key={tab}
                type="button"
                data-active={selectedTag === tab ? 'true' : undefined}
                aria-pressed={selectedTag === tab}
                onClick={() => setSelectedTag(tab)}
                className={`border px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-wider transition ${
                  selectedTag === tab
                    ? 'border-[#FF5500] bg-[#FF5500] text-[#0A0A0A]'
                    : 'border-[#262626] bg-[#161616] text-zinc-300 hover:border-white hover:text-white'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <select
              aria-label="Lọc theo chi nhánh"
              value={selectedBranch}
              onChange={(e) => setSelectedBranch(e.target.value)}
              className="border border-[#262626] bg-[#161616] px-2.5 py-1.5 text-[11px] font-bold uppercase text-white outline-none focus:border-[#FF5500]"
            >
              <option value="ALL">TẤT CẢ CHI NHÁNH</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>

            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm tên HLV, bộ môn..."
                className="w-52 border border-[#262626] bg-[#161616] py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-zinc-400 outline-none focus:border-[#FF5500]"
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );

  const deckSections: FitCoreDeckSection[] =
    loading || filtered.length === 0
      ? [
          {
            id: 'trainers-initial',
            label: 'ĐỘI NGŨ HUẤN LUYỆN VIÊN',
            content: (
              <section className="mx-auto flex w-full max-w-7xl flex-1 items-center px-6 py-4 sm:pl-14 xl:px-6">
                {loading ? (
                  <div className="grid w-full gap-5 md:grid-cols-2 lg:grid-cols-3">
                    {[1, 2, 3].map((k) => (
                      <div
                        key={k}
                        className="h-[364px] animate-pulse border border-[#262626] bg-[#161616] [@media(min-height:760px)]:h-[448px]"
                      />
                    ))}
                  </div>
                ) : (
                  <div className="w-full border border-[#262626] bg-[#161616] p-10 text-center">
                    <p className="text-sm font-bold uppercase text-zinc-300">
                      Không tìm thấy Huấn luyện viên nào khớp bộ lọc.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedTag('TẤT CẢ');
                        setSelectedBranch('ALL');
                        setSearch('');
                      }}
                      className="mt-4 border border-[#FF5500] px-4 py-2 text-xs font-extrabold uppercase text-[#FF5500] hover:bg-[#FF5500] hover:text-[#0A0A0A]"
                    >
                      ĐẶT LẠI BỘ LỌC
                    </button>
                  </div>
                )}
              </section>
            ),
          },
        ]
      : [
          ...trainerRows.map((row, rowIdx) => {
            const startNum = rowIdx * 3 + 1;
            const endNum = rowIdx * 3 + row.length;
            return {
              id: `trainer-row-${rowIdx}-${selectedBranch}-${selectedTag}-${search}`,
              label: `NHÓM HLV ${String(startNum).padStart(2, '0')}–${String(endNum).padStart(2, '0')} / ${filtered.length} PT`,
              content: (
                <section className="mx-auto flex w-full max-w-7xl flex-1 items-center px-6 py-2 sm:pl-14 xl:px-6 [@media(min-height:760px)]:py-6">
                  <div
                    data-testid={`trainer-row-${rowIdx}`}
                    data-fc-stagger="1"
                    className="grid w-full gap-5 md:grid-cols-2 lg:grid-cols-3"
                  >
                    {row.map((t) => renderTrainerCard(t))}
                  </div>
                </section>
              ),
            };
          }),
          {
            id: 'trainers-footer',
            label: 'HỆ THỐNG CHI NHÁNH & LIÊN HỆ',
            hasEmbeddedFooter: true,
            content: (
              <div className="flex flex-1 flex-col justify-center bg-[#0A0A0A]">
                <PublicFooter compact onScrollTop={() => setDeckIndex(0)} />
              </div>
            ),
          },
        ];

  return (
    <div className="bg-[#0A0A0A] text-white">
      <FitCoreSectionDeck
        surface="dark"
        pinnedTopBar={pinnedTopBar}
        activeIndex={deckIndex}
        onActiveIndexChange={setDeckIndex}
        sections={deckSections}
      />
    </div>
  );
}
