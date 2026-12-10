'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarClock, Search, Star, User, X } from 'lucide-react';
import type { ApiResponse } from '@gympilot/shared';
import { apiClient } from '@/lib/api';
import { NotificationBell } from '@/components/notifications/NotificationBell';
import { FitTag } from '@/components/ui/FitTag';
import { TrainerGridSkeleton } from '@/components/ui/FitCoreSkeletons';
import { ScrollRevealSection } from '@/components/ui/ScrollRevealSection';
import {
  buildRecurringPtSlots,
  getPtTierLabel,
  WEEKDAY_OPTIONS,
  type PtBookingMode,
} from '@/lib/pt-booking-slots';
import { toast } from '@/lib/toast';
import { useLazySlice } from '@/lib/use-lazy-slice';
import { formatVnd } from '@/lib/utils';

interface ApiTrainer {
  id: string;
  name: string;
  avatarUrl?: string | null;
  branchName?: string;
  spec: string;
  bio?: string;
  tags: string[];
  classesTaught?: string[];
  latestReview?: {
    memberName: string;
    rating: number;
    title: string;
    content: string;
  } | null;
  workStartHour?: number;
  workEndHour?: number;
  offDays?: number[];
  nextSlot: string;
  price: number;
  rating: number | null;
  reviewCount?: number;
}

interface PtPlanOption {
  id: string;
  name: string;
  type: string;
  price: number;
  totalSessions: number | null;
}

interface MemberOverviewPtQuota {
  activePtMembership: {
    id: string;
    planName: string;
    sessionsLeft: number;
    reservedSessions?: number;
    bookableSessions?: number;
    totalSessions: number | null;
    endDate: string | null;
  } | null;
}

interface PtBookingItem {
  id: string;
  trainerId: string;
  trainerName: string;
  trainerSpecialty: string;
  branchName: string;
  scheduledAt: string;
  durationMin: number;
  note: string | null;
  status: 'PENDING' | 'CONFIRMED' | 'COMPLETED' | 'CANCELLED';
}

const STATUS_META: Record<PtBookingItem['status'], { label: string; cls: string }> = {
  PENDING: { label: 'CHỜ HLV XÁC NHẬN', cls: 'bg-[#FF5500] text-white' },
  CONFIRMED: { label: 'ĐÃ XÁC NHẬN', cls: 'bg-[#16A34A] text-white' },
  COMPLETED: { label: 'HOÀN THÀNH', cls: 'bg-[#0A0A0A] text-white' },
  CANCELLED: { label: 'ĐÃ HỦY', cls: 'bg-zinc-200 text-zinc-600' },
};

function defaultTomorrowDate(): string {
  const vnTomorrow = new Date(Date.now() + 24 * 3_600_000 + 7 * 3_600_000);
  if (vnTomorrow.getUTCDay() === 0) {
    vnTomorrow.setUTCDate(vnTomorrow.getUTCDate() + 1);
  }
  return vnTomorrow.toISOString().slice(0, 10);
}

export default function MemberTrainersPage() {
  const [filter, setFilter] = useState('TẤT CẢ');
  const [search, setSearch] = useState('');
  const [selectedTrainer, setSelectedTrainer] = useState<ApiTrainer | null>(null);
  const [bookingMode, setBookingMode] = useState<PtBookingMode>('SINGLE');
  const [dateVal, setDateVal] = useState(defaultTomorrowDate);
  const [timeVal, setTimeVal] = useState('17:00');
  const [selectedWeekdays, setSelectedWeekdays] = useState<number[]>([1, 3, 5]);
  const [fitToQuota, setFitToQuota] = useState(false);
  const [durationMin, setDurationMin] = useState(60);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [forceRevealPtTable, setForceRevealPtTable] = useState(false);

  const openBookingModal = (t: ApiTrainer) => {
    setSelectedTrainer(t);
    setBookingMode('SINGLE');
    setFitToQuota(false);
    const off = t.offDays ?? [0];
    const defaultDays = [1, 3, 5].filter((d) => !off.includes(d));
    const fallbackDays = [1, 2, 3, 4, 5, 6, 0].filter((d) => !off.includes(d)).slice(0, 3);
    setSelectedWeekdays(defaultDays.length > 0 ? defaultDays : fallbackDays);
  };

  const { data: trainers = [], isLoading } = useQuery({
    queryKey: ['trainers', filter],
    queryFn: async () => {
      const res = await apiClient.get<ApiResponse<ApiTrainer[]>>('/trainers', {
        params: filter === 'TẤT CẢ' ? undefined : { tag: filter },
      });
      return res.data.success ? res.data.data : [];
    },
    retry: false,
  });

  useEffect(() => {
    if (typeof window === 'undefined' || trainers.length === 0) return;
    const presetId = new URLSearchParams(window.location.search).get('trainerId');
    if (!presetId) return;
    const match = trainers.find((t) => t.id === presetId);
    if (match) openBookingModal(match);
  }, [trainers]);

  const { data: ptBookings = [], refetch: refetchBookings } = useQuery({
    queryKey: ['member-pt-bookings'],
    queryFn: async () => {
      const res = await apiClient.get<ApiResponse<PtBookingItem[]>>('/portal/pt-bookings');
      return res.data.success ? res.data.data : [];
    },
    retry: false,
  });

  const { data: ptQuota, refetch: refetchQuota } = useQuery({
    queryKey: ['member-pt-quota'],
    queryFn: async () => {
      const res = await apiClient.get<ApiResponse<MemberOverviewPtQuota>>('/portal/member-overview');
      return res.data.success ? res.data.data.activePtMembership : null;
    },
    retry: false,
  });

  const { data: ptPlans = [] } = useQuery({
    queryKey: ['pt-pack-plans'],
    queryFn: async () => {
      const res = await apiClient.get<ApiResponse<PtPlanOption[]>>('/plans?isActive=true');
      return res.data.success
        ? res.data.data.filter((p) => p.type === 'PT_PACK').sort((a, b) => a.price - b.price)
        : [];
    },
    retry: false,
  });

  const trainerOffDays = selectedTrainer?.offDays ?? [0];
  const generatedSlots = useMemo(
    () =>
      buildRecurringPtSlots({
        mode: bookingMode,
        startDate: dateVal,
        timeVal,
        weekdays: selectedWeekdays,
        offDays: trainerOffDays,
      }),
    [bookingMode, dateVal, timeVal, selectedWeekdays, trainerOffDays]
  );

  const bookableSessions = ptQuota ? (ptQuota.bookableSessions ?? ptQuota.sessionsLeft) : 0;
  const effectiveSlots =
    bookingMode !== 'SINGLE' && fitToQuota && bookableSessions > 0
      ? generatedSlots.slice(0, bookableSessions)
      : generatedSlots;
  const exceedsQuota = Boolean(ptQuota && effectiveSlots.length > bookableSessions);

  const toggleWeekday = (day: number) => {
    setSelectedWeekdays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return trainers;
    return trainers.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.spec.toLowerCase().includes(q) ||
        t.tags.some((tag) => tag.toLowerCase().includes(q))
    );
  }, [trainers, search]);

  const {
    visibleItems: renderedTrainers,
    hasMore: hasMoreTrainers,
    sentinelRef: memberTrainerSentinelRef,
    loadMore: loadMoreTrainers,
  } = useLazySlice(visible, 6, 6);

  const handleBookPt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTrainer) return;
    if (effectiveSlots.length === 0) {
      toast.error(
        'Chưa có buổi tập hợp lệ',
        'Vui lòng chọn ít nhất 1 thứ trong tuần (khác ngày nghỉ của HLV) và khung giờ ở tương lai.'
      );
      return;
    }
    setSubmitting(true);
    try {
      const payload =
        bookingMode === 'SINGLE'
          ? {
              trainerId: selectedTrainer.id,
              bookingMode,
              scheduledAt: effectiveSlots[0]!.iso,
              durationMin,
              note: note.trim() || undefined,
            }
          : {
              trainerId: selectedTrainer.id,
              bookingMode,
              scheduledSlots: effectiveSlots.map((s) => s.iso),
              durationMin,
              note: note.trim() || undefined,
            };

      const res = await apiClient.post<ApiResponse<PtBookingItem & { createdCount?: number }>>(
        '/portal/pt-bookings',
        payload
      );
      if (res.data.success) {
        const count = res.data.data.createdCount ?? effectiveSlots.length;
        toast.success(
          count > 1
            ? `Đã gửi yêu cầu đặt ${count} buổi PT định kỳ!`
            : 'Đã gửi yêu cầu đặt lịch PT!',
          count > 1
            ? `Chuỗi ${count} buổi cùng ${selectedTrainer.name} lúc ${timeVal} (${effectiveSlots[0]!.shortLabel} → ${effectiveSlots[effectiveSlots.length - 1]!.shortLabel}).`
            : `Hẹn tập cùng ${selectedTrainer.name} lúc ${timeVal} ngày ${dateVal}.`
        );
        setSelectedTrainer(null);
        setNote('');
        setForceRevealPtTable(true);
        await Promise.all([refetchBookings(), refetchQuota()]);
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể tạo lịch hẹn PT.';
      toast.error('Đặt lịch PT thất bại', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelPt = async (bookingId: string) => {
    setCancellingId(bookingId);
    try {
      await apiClient.patch(`/portal/pt-bookings/${bookingId}/cancel`);
      toast.info('Đã hủy lịch hẹn PT', 'Khung giờ đã được giải phóng.');
      await Promise.all([refetchBookings(), refetchQuota()]);
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể hủy lịch hẹn PT.';
      toast.error('Hủy lịch thất bại', msg);
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <div className="flex flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b-2 border-[#0A0A0A] bg-white px-6 py-4">
        <div>
          <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#FF5500]">
            MEMBER PORTAL / HLV CÁ NHÂN
          </p>
          <h1 className="text-2xl font-extrabold uppercase tracking-tight">
            HUẤN LUYỆN VIÊN CÁ NHÂN (1:1)
          </h1>
        </div>
        <div className="flex items-center gap-2.5 text-xs">
          <span className="hidden border border-slate-300 bg-[#E8ECF2] px-3 py-2 font-bold uppercase text-slate-800 sm:inline-block">
            FITCORE QUẬN 1
          </span>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm kiếm HLV..."
              className="w-48 border border-slate-300 bg-[#F8FAFC] py-2 pl-9 pr-3 outline-none focus:border-[#FF5500]"
            />
          </div>
          <NotificationBell variant="light" viewport="desktop-only" />
          <Link
            href="/member/profile"
            aria-label="Hồ sơ cá nhân"
            className="flex h-9 w-9 items-center justify-center border border-[#0A0A0A] bg-[#0A0A0A] text-white transition hover:border-[#FF5500] hover:bg-[#FF5500]"
          >
            <User className="h-4 w-4" />
          </Link>
        </div>
      </header>

      <main className="space-y-6 p-6">
        {/* PT 1:1 Session Pack Quota Banner */}
        <div
          className={`space-y-3 border p-4 text-xs ${
            ptQuota && ptQuota.sessionsLeft > 0
              ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white'
              : 'border-[#FF5500] bg-orange-50 text-[#0A0A0A]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#FF5500]">
                GÓI HUẤN LUYỆN CÁ NHÂN PT 1:1 (NGÀY • TUẦN • THÁNG)
              </p>
              {ptQuota && ptQuota.sessionsLeft > 0 ? (
                <p className="mt-1 font-bold">
                  {ptQuota.planName} • Còn{' '}
                  <span className="font-mono text-base font-extrabold text-[#FF5500]">
                    {ptQuota.sessionsLeft}
                  </span>{' '}
                  buổi hiệu lực
                  {(ptQuota.reservedSessions ?? 0) > 0 && (
                    <span className="font-normal text-zinc-300">
                      {' '}
                      (đang giữ {ptQuota.reservedSessions} lịch • đặt thêm tối đa{' '}
                      <strong className="text-white">{bookableSessions} buổi</strong>)
                    </span>
                  )}
                </p>
              ) : (
                <p className="mt-1 font-bold">
                  Bạn chưa có Gói PT 1:1 còn buổi hiệu lực. Chọn nhanh gói Ngày / Tuần / Tháng bên dưới để đặt lịch!
                </p>
              )}
            </div>
            <Link
              href="/memberships"
              className="bg-[#FF5500] px-4 py-2 text-[11px] font-extrabold uppercase tracking-wider text-white transition hover:bg-[#E04B00]"
            >
              {ptQuota && ptQuota.sessionsLeft > 0 ? 'XEM TẤT CẢ GÓI PT' : 'ĐĂNG KÝ GÓI PT 1:1 →'}
            </Link>
          </div>
          {ptPlans.length > 0 && (
            <div className="grid gap-2 border-t border-white/15 pt-3 sm:grid-cols-3">
              {ptPlans.map((pack) => (
                <Link
                  key={pack.id}
                  href={`/checkout?planId=${pack.id}`}
                  className={`flex items-center justify-between border px-3 py-2 text-[11px] font-bold transition ${
                    ptQuota && ptQuota.sessionsLeft > 0
                      ? 'border-[#262626] bg-[#161616] text-zinc-200 hover:border-[#FF5500] hover:text-white'
                      : 'border-[#0A0A0A]/20 bg-white text-[#0A0A0A] hover:border-[#FF5500]'
                  }`}
                >
                  <span className="uppercase">{getPtTierLabel(pack)}</span>
                  <span className="font-mono font-extrabold text-[#FF5500]">
                    {formatVnd(pack.price)} →
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Specialty Filter Tabs */}
        <div className="flex flex-wrap gap-2 text-xs font-bold uppercase tracking-wider">
          {['TẤT CẢ', 'TĂNG CƠ', 'GIẢM MỠ', 'YOGA', 'BOXING', 'PHỤC HỒI'].map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`border px-4 py-2 transition ${
                filter === tab
                  ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white'
                  : 'border-[#E4E4E7] bg-white text-zinc-700 hover:border-[#0A0A0A]'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        {isLoading ? (
          <TrainerGridSkeleton cards={3} />
        ) : visible.length === 0 ? (
          <div className="border border-[#E4E4E7] bg-white p-8 text-center text-xs text-zinc-500">
            Không tìm thấy huấn luyện viên phù hợp với bộ lọc.
          </div>
        ) : (
          <>
            <div className="grid gap-5 md:grid-cols-3">
              {renderedTrainers.map((t) => (
                <div key={t.id} className="cv-auto flex flex-col justify-between border border-[#E4E4E7] bg-white">
                  <div>
                    <div className="relative flex h-52 items-end justify-between overflow-hidden bg-[#0A0A0A] p-4 text-white">
                      {t.avatarUrl && (
                        <img
                          src={t.avatarUrl}
                          alt={t.name}
                          loading="lazy"
                          decoding="async"
                          className="absolute inset-0 h-full w-full object-cover object-top opacity-85"
                        />
                      )}
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0A0A0A] via-[#0A0A0A]/25 to-transparent" />
                    <span className="relative z-10 border-l-[3px] border-[#FF5500] bg-black/70 pl-2.5 pr-2 py-0.5 text-xs font-bold uppercase tracking-wider text-zinc-200">
                      {t.branchName ?? 'FITCORE COACH'}
                    </span>
                    <span className="relative z-10 inline-flex items-center gap-1 bg-[#161616]/90 px-2.5 py-1 text-xs font-bold tabular-nums">
                      <Star className="h-3.5 w-3.5 fill-[#FF5500] text-[#FF5500]" />
                      {t.rating !== null ? `${t.rating.toFixed(1)} (${t.reviewCount ?? 0})` : 'Mới'}
                    </span>
                  </div>

                  <div className="p-5">
                    <h2 className="h-7 truncate text-lg font-extrabold uppercase tracking-tight">
                      {t.name}
                    </h2>
                    <p className="mt-0.5 h-5 truncate text-xs text-zinc-500">{t.spec}</p>
                    <p className="mt-2 h-10 line-clamp-2 text-xs leading-5 text-zinc-600">
                      {t.bio || 'Huấn luyện viên cá nhân FitCore đạt chứng chỉ quốc tế.'}
                    </p>
                    <div className="mt-3 flex h-7 items-center gap-2 overflow-hidden">
                      {t.tags.slice(0, 4).map((tag) => (
                        <FitTag key={tag} label={tag} surface="light" />
                      ))}
                    </div>
                    <p className="mt-2 h-5 truncate text-[11px] text-zinc-600">
                      <span className="font-bold text-[#0A0A0A]">Môn giảng dạy:</span>{' '}
                      {(t.classesTaught ?? []).length > 0
                        ? t.classesTaught!.join(', ')
                        : 'Kèm riêng 1:1 cá nhân hóa'}
                    </p>
                    <div className="mt-3 flex h-[60px] flex-col justify-center border-l-2 border-[#FF5500] bg-[#F5F5F7] p-2.5 text-[11px]">
                      {t.latestReview ? (
                        <>
                          <p className="line-clamp-1 font-bold text-[#0A0A0A]">
                            ★ {t.latestReview.rating}/5 — &ldquo;{t.latestReview.title}&rdquo;
                          </p>
                          <p className="mt-0.5 truncate text-zinc-500">— {t.latestReview.memberName}</p>
                        </>
                      ) : (
                        <p className="text-zinc-500">Chưa có đánh giá — Đặt buổi tập đầu tiên ngay.</p>
                      )}
                    </div>
                    <p className="mt-4 h-5 truncate text-xs text-zinc-600">
                      <span className="font-semibold text-[#FF5500]">Lịch nhận:</span> {t.nextSlot}
                    </p>
                    <p className="mt-1 h-7 text-lg font-extrabold tabular-nums">
                      {formatVnd(t.price)}{' '}
                      <span className="text-xs font-normal text-zinc-500">/ buổi 60 phút</span>
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 px-5 pb-5">
                  <Link
                    href={`/trainers/${t.id}`}
                    className="flex items-center justify-center border border-[#0A0A0A] py-2.5 text-[11px] font-extrabold uppercase tracking-wider text-[#0A0A0A] transition hover:bg-[#0A0A0A] hover:text-white"
                  >
                    XEM ĐÁNH GIÁ
                  </Link>
                  <button
                    type="button"
                    onClick={() => openBookingModal(t)}
                    className="bg-[#FF5500] py-2.5 text-[11px] font-extrabold uppercase tracking-wider text-[#0A0A0A] transition hover:bg-[#E04B00]"
                  >
                    ĐẶT LỊCH PT 1:1
                  </button>
                </div>
              </div>
            ))}
            </div>
            {hasMoreTrainers && (
              <div ref={memberTrainerSentinelRef} className="pt-2 text-center">
                <button
                  type="button"
                  onClick={loadMoreTrainers}
                  className="border border-[#0A0A0A] bg-white px-5 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#0A0A0A] transition hover:bg-[#0A0A0A] hover:text-white"
                >
                  TẢI THÊM HUẤN LUYỆN VIÊN ({renderedTrainers.length}/{visible.length})
                </button>
              </div>
            )}
          </>
        )}

        {/* Persisted Member PT Bookings Table (Scroll-to-Load; auto-opens right after booking) */}
        <ScrollRevealSection
          surface="light"
          forceReveal={forceRevealPtTable}
          gateLabel={`CUỘN XUỐNG ĐỂ XEM LỊCH HẸN PT 1:1 CỦA TÔI (${ptBookings.length})`}
        >
        <section className="border border-[#E4E4E7] bg-white p-6">
          <div className="flex items-center justify-between border-b border-[#E4E4E7] pb-3">
            <div className="flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-[#B53800]" />
              <h2 className="text-base font-extrabold uppercase tracking-tight">
                LỊCH HẸN PT 1:1 CỦA TÔI ({ptBookings.length})
              </h2>
            </div>
            <Link
              href="/community"
              className="text-xs font-bold uppercase text-[#B53800] hover:underline"
            >
              Đánh giá HLV tại Cộng đồng →
            </Link>
          </div>

          {ptBookings.length === 0 ? (
            <p className="py-6 text-xs text-zinc-500">
              Bạn chưa có lịch hẹn PT 1:1 nào. Chọn một huấn luyện viên phía trên để đặt buổi tập!
            </p>
          ) : (
            <div className="mt-4 divide-y divide-[#E4E4E7]">
              {ptBookings.map((b) => {
                const meta = STATUS_META[b.status];
                const canCancel = b.status === 'PENDING' || b.status === 'CONFIRMED';
                return (
                  <div
                    key={b.id}
                    className="flex flex-wrap items-center justify-between gap-4 py-4"
                  >
                    <div>
                      <p className="text-sm font-extrabold uppercase">
                        HLV {b.trainerName}{' '}
                        <span className="font-mono text-xs font-semibold text-zinc-500">
                          • {b.durationMin} phút
                        </span>
                      </p>
                      <p className="mt-0.5 text-xs text-zinc-600">
                        {new Date(b.scheduledAt).toLocaleString('vi-VN')} • {b.branchName}
                      </p>
                      {b.note && <p className="mt-1 text-xs italic text-zinc-500">Ghi chú: {b.note}</p>}
                    </div>

                    <div className="flex items-center gap-3">
                      <span className={`px-2.5 py-1 text-[11px] font-extrabold uppercase ${meta.cls}`}>
                        {meta.label}
                      </span>
                      {canCancel && (
                        <button
                          type="button"
                          disabled={cancellingId === b.id}
                          onClick={() => void handleCancelPt(b.id)}
                          className="border border-[#0A0A0A] px-3 py-1.5 text-[11px] font-bold uppercase transition hover:bg-[#0A0A0A] hover:text-white disabled:opacity-50"
                        >
                          {cancellingId === b.id ? 'ĐANG HỦY...' : 'HỦY LỊCH'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
        </ScrollRevealSection>
      </main>

      {/* Sharp 0px Modal for PT 1:1 Booking (Day / Week / Month) */}
      {selectedTrainer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto border border-[#0A0A0A] bg-white">
            <div className="flex items-center justify-between border-b border-[#E4E4E7] bg-[#0A0A0A] px-5 py-4 text-white">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-[#FF5500]">
                  ĐẶT LỊCH TẬP 1:1 • NGÀY / TUẦN / THÁNG
                </p>
                <h3 className="text-base font-extrabold uppercase">{selectedTrainer.name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTrainer(null)}
                aria-label="Đóng"
                className="flex h-8 w-8 items-center justify-center border border-[#262626] text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleBookPt(e)} className="space-y-4 p-5 text-xs">
              {/* 3-Mode Booking Tabs */}
              <div>
                <label className="mb-1.5 block font-bold uppercase text-zinc-600">
                  Chế độ đặt lịch
                </label>
                <div className="grid grid-cols-3 gap-2.5">
                  {(
                    [
                      { id: 'SINGLE', label: 'THEO NGÀY', sub: '1 buổi lẻ' },
                      { id: 'WEEKLY', label: 'THEO TUẦN', sub: 'Chuỗi 7 ngày' },
                      { id: 'MONTHLY', label: 'THEO THÁNG', sub: '4 tuần cố định' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setBookingMode(tab.id);
                        setFitToQuota(false);
                      }}
                      className={`border border-[#CBD5E1] px-2 py-2 text-center transition ${
                        bookingMode === tab.id
                          ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white'
                          : 'bg-[#F5F5F7] text-zinc-700 hover:bg-white'
                      }`}
                    >
                      <p className="text-[11px] font-extrabold uppercase">{tab.label}</p>
                      <p
                        className={`text-[9px] ${
                          bookingMode === tab.id ? 'text-[#FF5500]' : 'text-zinc-500'
                        }`}
                      >
                        {tab.sub}
                      </p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block font-bold uppercase text-zinc-600">
                    {bookingMode === 'SINGLE' ? 'Ngày tập *' : 'Ngày bắt đầu *'}
                  </label>
                  <input
                    type="date"
                    required
                    value={dateVal}
                    onChange={(e) => setDateVal(e.target.value)}
                    className="w-full border border-[#E4E4E7] px-3 py-2 text-sm outline-none focus:border-[#0A0A0A]"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block font-bold uppercase text-zinc-600">
                    {bookingMode === 'SINGLE' ? 'Giờ tập *' : 'Giờ tập cố định *'}
                  </label>
                  <input
                    type="time"
                    required
                    value={timeVal}
                    onChange={(e) => setTimeVal(e.target.value)}
                    className="w-full border border-[#E4E4E7] px-3 py-2 text-sm outline-none focus:border-[#0A0A0A]"
                  />
                </div>
              </div>

              {bookingMode !== 'SINGLE' && (
                <div className="space-y-3 border border-[#E4E4E7] bg-[#F5F5F7] p-3.5">
                  <div>
                    <p className="mb-2 text-[11px] font-bold uppercase text-zinc-600">
                      Chọn các thứ tập trong tuần
                    </p>
                    <div className="grid grid-cols-7 gap-1">
                      {WEEKDAY_OPTIONS.map((opt) => {
                        const isOff = trainerOffDays.includes(opt.day);
                        const active = !isOff && selectedWeekdays.includes(opt.day);
                        return (
                          <button
                            key={opt.day}
                            type="button"
                            disabled={isOff}
                            title={isOff ? `HLV nghỉ ${opt.label}` : opt.label}
                            onClick={() => toggleWeekday(opt.day)}
                            className={`border py-1.5 font-mono text-[11px] font-extrabold transition ${
                              isOff
                                ? 'cursor-not-allowed border-[#E4E4E7] bg-zinc-200 text-zinc-400 line-through'
                                : active
                                  ? 'border-[#FF5500] bg-[#FF5500] text-white'
                                  : 'border-[#E4E4E7] bg-white text-zinc-700 hover:border-[#0A0A0A]'
                            }`}
                          >
                            {opt.short}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="border-t border-[#E4E4E7] pt-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-[#0A0A0A]">
                        Dự kiến đặt:{' '}
                        <strong className="font-mono text-[#FF5500]">
                          {effectiveSlots.length} buổi
                        </strong>{' '}
                        lúc {timeVal}
                      </span>
                      {ptQuota && bookableSessions > 0 && generatedSlots.length > bookableSessions && (
                        <button
                          type="button"
                          onClick={() => setFitToQuota((prev) => !prev)}
                          className="border border-[#FF5500] bg-white px-2 py-0.5 text-[10px] font-extrabold uppercase text-[#FF5500] hover:bg-[#FF5500] hover:text-white"
                        >
                          {fitToQuota
                            ? `Hiện đủ ${generatedSlots.length} buổi`
                            : `Khớp ${bookableSessions} buổi khả dụng`}
                        </button>
                      )}
                    </div>

                    {effectiveSlots.length === 0 ? (
                      <p className="mt-1.5 text-[11px] text-amber-700">
                        Chọn ít nhất 1 thứ (khác ngày nghỉ của HLV) ở thời điểm tương lai.
                      </p>
                    ) : (
                      <div className="mt-2 flex max-h-24 flex-wrap gap-1 overflow-y-auto">
                        {effectiveSlots.map((slot) => (
                          <span
                            key={slot.iso}
                            className="border border-[#E4E4E7] bg-white px-2 py-0.5 font-mono text-[10px] text-zinc-700"
                          >
                            {slot.shortLabel}
                          </span>
                        ))}
                      </div>
                    )}

                    {exceedsQuota && (
                      <p className="mt-2 text-[11px] font-semibold text-[#FF5500]">
                        Vượt quá {bookableSessions} buổi PT khả dụng hiện có — bấm nút khớp số buổi
                        hoặc mua thêm gói PT Ngày/Tuần/Tháng phía trên.
                      </p>
                    )}
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1.5 block font-bold uppercase text-zinc-600">Thời lượng</label>
                <select
                  value={durationMin}
                  onChange={(e) => setDurationMin(Number(e.target.value))}
                  className="w-full border border-[#E4E4E7] bg-white px-3 py-2 text-sm outline-none focus:border-[#0A0A0A]"
                >
                  <option value={60}>60 phút — Tiêu chuẩn</option>
                  <option value={90}>90 phút — Chuyên sâu</option>
                </select>
              </div>

              <div>
                <label className="mb-1.5 block font-bold uppercase text-zinc-600">
                  Mục tiêu buổi tập (không bắt buộc)
                </label>
                <textarea
                  rows={3}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="VD: Chỉnh kỹ thuật Deadlift, giãn cơ vai gáy..."
                  className="w-full border border-[#E4E4E7] px-3 py-2 text-sm outline-none focus:border-[#0A0A0A]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedTrainer(null)}
                  className="border border-[#E4E4E7] px-4 py-2.5 font-bold uppercase text-zinc-600 hover:border-[#0A0A0A]"
                >
                  ĐÓNG
                </button>
                <button
                  type="submit"
                  disabled={submitting || effectiveSlots.length === 0}
                  className="bg-[#FF5500] px-5 py-2.5 font-extrabold uppercase tracking-wider text-white transition hover:bg-[#E04B00] disabled:opacity-50"
                >
                  {submitting
                    ? 'ĐANG GỬI...'
                    : bookingMode === 'SINGLE'
                      ? 'XÁC NHẬN ĐẶT LỊCH'
                      : `XÁC NHẬN ĐẶT ${effectiveSlots.length} BUỔI`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
