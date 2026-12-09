'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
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
import { apiClient } from '@/lib/api';
import { useLazySlice } from '@/lib/use-lazy-slice';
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

  const {
    visibleItems: visibleTrainers,
    hasMore: hasMoreTrainers,
    sentinelRef: trainerSentinelRef,
    loadMore: loadMoreTrainers,
  } = useLazySlice(filtered, 6, 6);

  return (
    <div className="min-h-[calc(100vh-65px)] bg-[#0A0A0A] text-white">
      {/* Editorial Hero Header */}
      <section className="border-b border-[#262626] bg-[#0A0A0A]">
        <div className="mx-auto max-w-7xl px-6 py-12">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div>
              <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#FF5500]">
                FITCORE COACHING DIRECTORY • PT 1:1 CHỨNG CHỈ QUỐC TẾ
              </p>
              <h1 className="mt-2 text-3xl font-extrabold uppercase tracking-tight sm:text-4xl">
                ĐỘI NGŨ HUẤN LUYỆN VIÊN{' '}
                <span className="text-[#FF5500]">({filtered.length} PT)</span>
              </h1>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-zinc-400">
                Khám phá hồ sơ chuyên môn, các bộ môn giảng dạy và đánh giá thực tế từ học viên của
                từng Huấn luyện viên. Ấn trực tiếp vào PT để xem chi tiết nhận xét và đặt lịch tập
                1:1.
              </p>
            </div>
            <Link
              href="/memberships"
              className="inline-flex items-center gap-2 bg-[#FF5500] px-5 py-3 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-[#E04B00]"
            >
              XEM GÓI PT 1:1 <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          {/* Search, Branch Filter & Specialty Tabs */}
          <div className="mt-8 flex flex-col gap-4 border-t border-[#262626] pt-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap gap-2">
              {SPECIALTY_TABS.map((tab) => (
                <button
                  key={tab}
                  type="button"
                  data-active={selectedTag === tab ? 'true' : undefined}
                  aria-pressed={selectedTag === tab}
                  onClick={() => setSelectedTag(tab)}
                  className={`border px-4 py-2 text-xs font-extrabold uppercase tracking-wider transition ${
                    selectedTag === tab
                      ? 'border-[#FF5500] bg-[#FF5500] text-white'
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
                className="border border-[#262626] bg-[#161616] px-3 py-2.5 font-bold uppercase text-white outline-none focus:border-[#FF5500]"
              >
                <option value="ALL">TẤT CẢ CHI NHÁNH</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>

              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm tên HLV, bộ môn..."
                  className="w-56 border border-[#262626] bg-[#161616] py-2.5 pl-9 pr-3 text-white placeholder:text-zinc-500 outline-none focus:border-[#FF5500]"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Live Trainers Grid */}
      <section className="mx-auto max-w-7xl px-6 py-10">
        {loading ? (
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((k) => (
              <div
                key={k}
                className="h-[460px] animate-pulse border border-[#262626] bg-[#161616]"
              />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="border border-[#262626] bg-[#161616] p-12 text-center">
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
              className="mt-4 border border-[#FF5500] px-4 py-2 text-xs font-extrabold uppercase text-[#FF5500] hover:bg-[#FF5500] hover:text-white"
            >
              ĐẶT LẠI BỘ LỌC
            </button>
          </div>
        ) : (
          <>
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {visibleTrainers.map((t) => (
                <article
                  key={t.id}
                  className="cv-auto group flex flex-col justify-between border border-[#262626] bg-[#161616] transition duration-150 hover:-translate-x-[1px] hover:-translate-y-[1px] hover:border-[#FF5500] hover:shadow-[0_0_0_1.5px_#FF5500,4px_4px_0px_#FF5500]"
                >
                  <div>
                    {/* Portrait Header — Fixed Height + object-top for clean Vietnamese PT framing */}
                    <Link
                      href={`/trainers/${t.id}`}
                      className="fc-no-brutal relative flex h-64 items-end justify-between overflow-hidden bg-[#0A0A0A] p-4"
                    >
                      {t.avatarUrl ? (
                        <img
                          src={t.avatarUrl}
                          alt={t.name}
                          loading="lazy"
                          decoding="async"
                          className="absolute inset-0 h-full w-full object-cover object-top opacity-90 transition duration-500 group-hover:scale-105"
                        />
                      ) : (
                      <div className="absolute inset-0 flex items-center justify-center bg-[#111111] text-5xl font-black tracking-tighter text-zinc-800">
                        {t.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0A0A0A] via-[#0A0A0A]/25 to-transparent" />

                    <span className="relative z-10 inline-flex items-center gap-1 border-l-[3px] border-[#FF5500] bg-[#0A0A0A]/85 px-2.5 py-1 text-[11px] font-bold uppercase text-zinc-200">
                      <MapPin className="h-3 w-3 text-[#FF5500]" />
                      {t.branchCode ?? t.branchName}
                    </span>

                    <span className="relative z-10 inline-flex items-center gap-1 bg-[#0A0A0A]/90 px-2.5 py-1 text-xs font-extrabold tabular-nums text-white">
                      <Star className="h-3.5 w-3.5 fill-[#FF5500] text-[#FF5500]" />
                      {t.rating !== null ? `${t.rating.toFixed(1)} (${t.reviewCount})` : 'Mới'}
                    </span>
                  </Link>

                  {/* Body — Pixel-Locked Horizontal Slots (zero vertical jumping across columns) */}
                  <div className="p-5">
                    <Link href={`/trainers/${t.id}`} className="fc-no-brutal">
                      <h2 className="h-7 truncate text-lg font-extrabold uppercase tracking-tight text-white transition group-hover:text-[#FF5500]">
                        {t.name}
                      </h2>
                    </Link>

                    <p className="mt-1 flex h-5 items-center gap-1.5 text-xs font-semibold text-zinc-300">
                      <Award className="h-3.5 w-3.5 shrink-0 text-[#FF5500]" />
                      <span className="truncate">{t.spec}</span>
                    </p>

                    <p className="mt-2 h-10 line-clamp-2 text-xs leading-5 text-zinc-400">
                      {t.bio || 'Huấn luyện viên cá nhân FitCore đạt chứng chỉ quốc tế.'}
                    </p>

                    {/* Locked Single-Row Specialty Tags + Locked Single-Row Classes Taught */}
                    <div className="mt-4 space-y-2">
                      <div className="flex h-6 items-center gap-1.5 overflow-hidden">
                        {t.tags.slice(0, 4).map((tag) => (
                          <span
                            key={tag}
                            className="shrink-0 bg-[#0A0A0A] px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider text-[#FF5500]"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                      <div className="flex h-5 items-center gap-1.5 overflow-hidden text-[11px] text-zinc-300">
                        <Dumbbell className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                        <span className="shrink-0 font-semibold text-zinc-400">Bộ môn:</span>
                        <span className="truncate">
                          {(t.classesTaught ?? []).length > 0
                            ? t.classesTaught!.join(', ')
                            : 'Kèm riêng 1:1 & Định hướng thể lực'}
                        </span>
                      </div>
                    </div>

                    {/* Locked Exact-Height Real Trainee Review Snippet */}
                    <div className="mt-4 flex h-[108px] flex-col justify-between border-l-2 border-[#FF5500] bg-[#0A0A0A] p-3 text-[11px]">
                      {t.latestReview ? (
                        <>
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="line-clamp-1 font-bold text-white">
                                &ldquo;{t.latestReview.title}&rdquo;
                              </span>
                              <span className="shrink-0 font-mono font-bold text-[#FF5500]">
                                ★ {t.latestReview.rating}/5
                              </span>
                            </div>
                            <p className="mt-1 line-clamp-2 text-zinc-400">
                              {t.latestReview.content}
                            </p>
                          </div>
                          <p className="truncate font-semibold text-zinc-500">
                            — {t.latestReview.memberName}
                          </p>
                        </>
                      ) : (
                        <div className="flex h-full items-center text-zinc-400">
                          Chưa có đánh giá công khai — hãy là học viên đầu tiên trải nghiệm cùng{' '}
                          {t.name}.
                        </div>
                      )}
                    </div>

                    <div className="mt-4 flex h-9 items-center justify-between border-t border-[#262626] pt-3 text-xs">
                      <span className="inline-flex items-center gap-1 truncate font-mono text-[11px] text-zinc-400">
                        <Clock className="h-3.5 w-3.5 shrink-0 text-[#FF5500]" />
                        <span className="truncate">{t.nextSlot}</span>
                      </span>
                      <span className="shrink-0 font-extrabold tabular-nums text-white">
                        {formatVnd(t.price)}
                        <span className="text-[10px] font-normal text-zinc-400"> / buổi</span>
                      </span>
                    </div>
                  </div>
                </div>

                <div className="border-t border-[#262626] p-4">
                  <Link
                    href={`/trainers/${t.id}`}
                    className="flex w-full items-center justify-center gap-2 bg-[#FF5500] py-3 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-[#E04B00]"
                  >
                    <span>XEM ĐÁNH GIÁ &amp; BOOK PT</span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              </article>
            ))}
            </div>
            {hasMoreTrainers && (
              <div ref={trainerSentinelRef} className="mt-8 text-center">
                <button
                  type="button"
                  onClick={loadMoreTrainers}
                  className="border border-[#FF5500] bg-[#161616] px-6 py-3 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-[#FF5500]"
                >
                  XEM THÊM HUẤN LUYỆN VIÊN ({visibleTrainers.length}/{filtered.length})
                </button>
              </div>
            )}
          </>
        )}
      </section>

      <PublicFooter />
    </div>
  );
}
