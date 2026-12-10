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

  useEffect(() => {
    setDeckIndex(0);
  }, [selectedBranch, selectedTag, search]);

  const trainerRows = useMemo(() => {
    const rows: PublicTrainerItem[][] = [];
    for (let i = 0; i < filtered.length; i += 3) {
      rows.push(filtered.slice(i, i + 3));
    }
    return rows;
  }, [filtered]);

  const renderTrainerCard = (t: PublicTrainerItem) => (
    <article
      key={t.id}
      className="cv-auto group flex flex-col justify-between border border-[#262626] bg-[#161616] transition duration-150 hover:-translate-x-[1px] hover:-translate-y-[1px] hover:border-[#FF5500] hover:shadow-[0_0_0_1.5px_#FF5500,4px_4px_0px_#FF5500]"
    >
      <div>
        {/* Portrait Header — Fixed Height + object-top for clean Vietnamese PT framing */}
        <Link
          href={`/trainers/${t.id}`}
          className="fc-no-brutal relative flex h-56 items-end justify-between overflow-hidden bg-[#0A0A0A] p-4"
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
            <div className="flex h-7 items-center gap-2 overflow-hidden">
              {t.tags.slice(0, 4).map((tag) => (
                <FitTag key={tag} label={tag} surface="dark" />
              ))}
            </div>
            <div className="flex h-5 items-center gap-1.5 overflow-hidden text-xs text-zinc-300">
              <Dumbbell className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
              <span className="shrink-0 font-semibold text-zinc-400">Bộ môn:</span>
              <span className="truncate">
                {(t.classesTaught ?? []).length > 0
                  ? t.classesTaught!.join(', ')
                  : 'Kèm riêng 1:1 & Định hướng thể lực'}
              </span>
            </div>
          </div>

          {/* Locked Exact-Height Real Trainee Review Snippet */}
          <div className="mt-4 flex h-[118px] flex-col justify-between border-l-2 border-[#FF5500] bg-[#0A0A0A] p-3 text-xs">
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
                  <p className="mt-1 line-clamp-2 text-zinc-400">{t.latestReview.content}</p>
                </div>
                <p className="truncate font-semibold text-zinc-400">— {t.latestReview.memberName}</p>
              </>
            ) : (
              <div className="flex h-full items-center text-zinc-400">
                Chưa có đánh giá công khai — hãy là học viên đầu tiên trải nghiệm cùng {t.name}.
              </div>
            )}
          </div>

          <div className="mt-4 flex h-9 items-center justify-between border-t border-[#262626] pt-3 text-xs">
            <span className="inline-flex items-center gap-1 truncate font-mono text-xs text-zinc-400">
              <Clock className="h-3.5 w-3.5 shrink-0 text-[#FF5500]" />
              <span className="truncate">{t.nextSlot}</span>
            </span>
            <span className="shrink-0 font-extrabold tabular-nums text-white">
              {formatVnd(t.price)}
              <span className="text-xs font-normal text-zinc-400"> / buổi</span>
            </span>
          </div>
        </div>
      </div>

      <div className="border-t border-[#262626] p-4">
        <Link
          href={`/trainers/${t.id}`}
          className="flex w-full items-center justify-center gap-2 bg-[#FF5500] py-3 text-xs font-extrabold uppercase tracking-wider text-[#0A0A0A] transition hover:bg-[#E04B00]"
        >
          <span>XEM ĐÁNH GIÁ &amp; BOOK PT</span>
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </article>
  );

  const renderFilterControls = (compact = false) => (
    <div
      className={`${
        compact ? '' : 'mt-6 border-t border-[#262626] pt-5'
      } flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between`}
    >
      <div className="flex flex-wrap gap-2">
        {SPECIALTY_TABS.map((tab) => (
          <button
            key={tab}
            type="button"
            data-active={selectedTag === tab ? 'true' : undefined}
            aria-pressed={selectedTag === tab}
            onClick={() => setSelectedTag(tab)}
            className={`border px-3.5 py-2 text-xs font-extrabold uppercase tracking-wider transition ${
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
          className="border border-[#262626] bg-[#161616] px-3 py-2 font-bold uppercase text-white outline-none focus:border-[#FF5500]"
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
            className="w-56 border border-[#262626] bg-[#161616] py-2 pl-9 pr-3 text-white placeholder:text-zinc-400 outline-none focus:border-[#FF5500]"
          />
        </div>
      </div>
    </div>
  );

  const renderFullHeader = () => (
    <section className="border-b border-[#262626] bg-[#0A0A0A]">
      <div className="mx-auto max-w-7xl px-6 py-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#FF5500]">
              FITCORE COACHING DIRECTORY • PT 1:1 CHỨNG CHỈ QUỐC TẾ
            </p>
            <h1 className="mt-1.5 text-2xl font-extrabold uppercase tracking-tight sm:text-4xl">
              ĐỘI NGŨ HUẤN LUYỆN VIÊN{' '}
              <span className="text-[#FF5500]">({filtered.length} PT)</span>
            </h1>
            <p className="mt-2 max-w-2xl text-xs leading-relaxed text-zinc-400 sm:text-sm">
              Khám phá hồ sơ chuyên môn, các bộ môn giảng dạy và đánh giá thực tế từ học viên của
              từng Huấn luyện viên. Ấn trực tiếp vào PT để xem chi tiết nhận xét và đặt lịch tập
              1:1.
            </p>
          </div>
          <Link
            href="/memberships"
            className="inline-flex items-center gap-2 bg-[#FF5500] px-5 py-3 text-xs font-extrabold uppercase tracking-wider text-[#0A0A0A] transition hover:bg-[#E04B00]"
          >
            XEM GÓI PT 1:1 <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
        {renderFilterControls(false)}
      </div>
    </section>
  );

  const deckSections: FitCoreDeckSection[] =
    loading || filtered.length === 0
      ? [
          {
            id: 'trainers-initial',
            label: 'ĐỘI NGŨ HUẤN LUYỆN VIÊN',
            hasEmbeddedFooter: true,
            content: (
              <div className="flex flex-1 flex-col justify-between bg-[#0A0A0A]">
                <div>
                  {renderFullHeader()}
                  <section className="mx-auto max-w-7xl px-6 py-8">
                    {loading ? (
                      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                        {[1, 2, 3].map((k) => (
                          <div
                            key={k}
                            className="h-[460px] animate-pulse border border-[#262626] bg-[#161616]"
                          />
                        ))}
                      </div>
                    ) : (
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
                          className="mt-4 border border-[#FF5500] px-4 py-2 text-xs font-extrabold uppercase text-[#FF5500] hover:bg-[#FF5500] hover:text-[#0A0A0A]"
                        >
                          ĐẶT LẠI BỘ LỌC
                        </button>
                      </div>
                    )}
                  </section>
                </div>
                <PublicFooter />
              </div>
            ),
          },
        ]
      : trainerRows.map((row, rowIdx) => {
          const isLastRow = rowIdx === trainerRows.length - 1;
          const startNum = rowIdx * 3 + 1;
          const endNum = rowIdx * 3 + row.length;
          return {
            id: `trainer-row-${rowIdx}-${selectedBranch}-${selectedTag}-${search}`,
            label: `NHÓM HLV ${String(startNum).padStart(2, '0')}–${String(endNum).padStart(2, '0')} / ${filtered.length} PT`,
            hasEmbeddedFooter: isLastRow,
            content: (
              <div className="flex flex-1 flex-col justify-between bg-[#0A0A0A]">
                <div>
                  {rowIdx === 0 ? (
                    renderFullHeader()
                  ) : (
                    <section className="border-b border-[#262626] bg-[#0A0A0A]">
                      <div className="mx-auto max-w-7xl px-6 py-4">
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                          <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#FF5500]">
                            HÀNG {String(rowIdx + 1).padStart(2, '0')} / {String(trainerRows.length).padStart(2, '0')} • ĐỘI NGŨ HUẤN LUYỆN VIÊN ({filtered.length} PT)
                          </p>
                          <Link
                            href="/memberships"
                            className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#FF5500] hover:underline"
                          >
                            XEM GÓI PT 1:1 <ArrowRight className="h-3.5 w-3.5" />
                          </Link>
                        </div>
                        {renderFilterControls(true)}
                      </div>
                    </section>
                  )}

                  <section className="mx-auto max-w-7xl px-6 py-7">
                    <div
                      data-testid={`trainer-row-${rowIdx}`}
                      className="grid gap-6 md:grid-cols-2 lg:grid-cols-3"
                    >
                      {row.map((t) => renderTrainerCard(t))}
                    </div>
                  </section>
                </div>
                {isLastRow && <PublicFooter onScrollTop={() => setDeckIndex(0)} />}
              </div>
            ),
          };
        });

  return (
    <div className="bg-[#0A0A0A] text-white">
      <FitCoreSectionDeck
        surface="dark"
        activeIndex={deckIndex}
        onActiveIndexChange={setDeckIndex}
        sections={deckSections}
      />
    </div>
  );
}
