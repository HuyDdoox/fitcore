'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BadgeCheck,
  CalendarClock,
  CheckCircle2,
  Clock,
  Dumbbell,
  MapPin,
  MessageSquareQuote,
  Star,
} from 'lucide-react';
import { Role, type ApiResponse } from '@gympilot/shared';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { ScrollRevealSection } from '@/components/ui/ScrollRevealSection';
import { apiClient } from '@/lib/api';
import { useAuthStore } from '@/lib/auth-store';
import {
  buildRecurringPtSlots,
  getPtTierLabel,
  WEEKDAY_OPTIONS,
  type PtBookingMode,
} from '@/lib/pt-booking-slots';
import { toast } from '@/lib/toast';
import { formatVnd } from '@/lib/utils';

interface TrainerDetailData {
  id: string;
  userId: string;
  name: string;
  avatarUrl: string | null;
  branchId: string;
  branchCode: string;
  branchName: string;
  branchAddress: string | null;
  spec: string;
  bio: string;
  tags: string[];
  classesTaught: Array<{
    id: string;
    name: string;
    categoryName: string;
    durationMin: number;
  }>;
  upcomingClassSessions: Array<{
    id: string;
    className: string;
    categoryName: string;
    room: string;
    startsAt: string;
    bookedCount: number;
    capacity: number;
  }>;
  price: number;
  workStartHour: number;
  workEndHour: number;
  offDays: number[];
  nextSlot: string;
  completedPtSessions: number;
  rating: number | null;
  reviewCount: number;
  reviews: Array<{
    id: string;
    memberName: string;
    verifiedBuyer: boolean;
    rating: number;
    title: string;
    content: string;
    createdAt: string;
  }>;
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

interface PlanOption {
  id: string;
  name: string;
  type: string;
  price: number;
  totalSessions: number | null;
}

const DAY_LABELS: Record<number, string> = {
  0: 'Chủ nhật',
  1: 'Thứ 2',
  2: 'Thứ 3',
  3: 'Thứ 4',
  4: 'Thứ 5',
  5: 'Thứ 6',
  6: 'Thứ 7',
};

function defaultTomorrowDate(): string {
  const vnTomorrow = new Date(Date.now() + 24 * 3_600_000 + 7 * 3_600_000);
  if (vnTomorrow.getUTCDay() === 0) {
    vnTomorrow.setUTCDate(vnTomorrow.getUTCDate() + 1);
  }
  return vnTomorrow.toISOString().slice(0, 10);
}

export default function PublicTrainerDetailPage() {
  const params = useParams<{ id: string }>();
  const trainerId = params?.id ?? '';
  const { user } = useAuthStore();

  const [trainer, setTrainer] = useState<TrainerDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [stage2Revealed, setStage2Revealed] = useState(false);

  // Member PT Quota & 3-tier PT_PACK Plans (Day / Week / Month)
  const [ptQuota, setPtQuota] = useState<MemberOverviewPtQuota['activePtMembership']>(null);
  const [ptPackPlans, setPtPackPlans] = useState<PlanOption[]>([]);

  // Booking Form State
  const [bookingMode, setBookingMode] = useState<PtBookingMode>('SINGLE');
  const [dateVal, setDateVal] = useState(defaultTomorrowDate);
  const [timeVal, setTimeVal] = useState('17:00');
  const [selectedWeekdays, setSelectedWeekdays] = useState<number[]>([1, 3, 5]);
  const [fitToQuota, setFitToQuota] = useState(false);
  const [durationMin, setDurationMin] = useState(60);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [bookedSuccess, setBookedSuccess] = useState<{
    count: number;
    scheduledLabel: string;
    durationMin: number;
    previewLabels: string[];
  } | null>(null);

  const refreshPtQuota = useCallback(() => {
    if (user?.role !== Role.MEMBER) {
      setPtQuota(null);
      return;
    }
    void apiClient
      .get<ApiResponse<MemberOverviewPtQuota>>('/portal/member-overview')
      .then((res) => {
        if (res.data.success) setPtQuota(res.data.data.activePtMembership);
      })
      .catch(() => {});
  }, [user]);

  useEffect(() => {
    if (!trainerId) return;
    setLoading(true);
    setNotFound(false);

    void apiClient
      .get<ApiResponse<TrainerDetailData>>(`/trainers/${encodeURIComponent(trainerId)}`)
      .then((res) => {
        if (res.data.success) {
          const t = res.data.data;
          setTrainer(t);
          const safeHour = Math.min(Math.max(t.workStartHour, 9), Math.max(t.workStartHour, t.workEndHour - 1));
          setTimeVal(`${String(safeHour).padStart(2, '0')}:00`);
          const defaultDays = [1, 3, 5].filter((d) => !t.offDays.includes(d));
          const fallbackDays = [1, 2, 3, 4, 5, 6, 0].filter((d) => !t.offDays.includes(d)).slice(0, 3);
          setSelectedWeekdays(defaultDays.length > 0 ? defaultDays : fallbackDays);
        } else {
          setNotFound(true);
        }
      })
      .catch(() => {
        setNotFound(true);
      })
      .finally(() => setLoading(false));
  }, [trainerId]);

  useEffect(() => {
    void apiClient
      .get<ApiResponse<PlanOption[]>>('/plans?isActive=true')
      .then((res) => {
        if (res.data.success) {
          const packs = res.data.data
            .filter((p) => p.type === 'PT_PACK')
            .sort((a, b) => a.price - b.price);
          setPtPackPlans(packs);
        }
      })
      .catch(() => {});

    refreshPtQuota();
  }, [refreshPtQuota]);

  const generatedSlots = useMemo(
    () =>
      buildRecurringPtSlots({
        mode: bookingMode,
        startDate: dateVal,
        timeVal,
        weekdays: selectedWeekdays,
        offDays: trainer?.offDays ?? [],
      }),
    [bookingMode, dateVal, timeVal, selectedWeekdays, trainer?.offDays]
  );

  const bookableSessions = ptQuota ? (ptQuota.bookableSessions ?? ptQuota.sessionsLeft) : 0;
  const effectiveSlots =
    bookingMode !== 'SINGLE' && fitToQuota && bookableSessions > 0
      ? generatedSlots.slice(0, bookableSessions)
      : generatedSlots;
  const exceedsQuota = Boolean(
    user?.role === Role.MEMBER && ptQuota && effectiveSlots.length > bookableSessions
  );

  const toggleWeekday = (day: number) => {
    setSelectedWeekdays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  const handleBookPt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trainer) return;
    if (effectiveSlots.length === 0) {
      toast.error(
        'Chưa có buổi tập hợp lệ',
        'Vui lòng chọn ít nhất 1 thứ trong tuần (khác ngày nghỉ của HLV) và khung giờ ở tương lai.'
      );
      return;
    }
    setSubmitting(true);
    setBookedSuccess(null);
    try {
      const payload =
        bookingMode === 'SINGLE'
          ? {
              trainerId: trainer.id,
              bookingMode,
              scheduledAt: effectiveSlots[0]!.iso,
              durationMin,
              note: note.trim() || undefined,
            }
          : {
              trainerId: trainer.id,
              bookingMode,
              scheduledSlots: effectiveSlots.map((s) => s.iso),
              durationMin,
              note: note.trim() || undefined,
            };

      const res = await apiClient.post<ApiResponse<{ id: string; createdCount?: number }>>(
        '/portal/pt-bookings',
        payload
      );
      if (res.data.success) {
        const count = res.data.data.createdCount ?? effectiveSlots.length;
        const label =
          count > 1
            ? `${count} buổi cố định lúc ${timeVal} (từ ${effectiveSlots[0]!.shortLabel} đến ${effectiveSlots[effectiveSlots.length - 1]!.shortLabel})`
            : `${timeVal} ngày ${dateVal}`;
        setBookedSuccess({
          count,
          scheduledLabel: label,
          durationMin,
          previewLabels: effectiveSlots.map((s) => s.shortLabel),
        });
        setNote('');
        refreshPtQuota();
        toast.success(
          count > 1 ? `Đặt lịch PT định kỳ (${count} buổi) thành công!` : 'Đặt lịch tập PT thành công!',
          `Đã gửi yêu cầu hẹn tập cùng ${trainer.name} — ${label}.`
        );
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể đặt lịch PT lúc này. Vui lòng kiểm tra khung giờ làm việc của HLV hoặc gói PT 1:1.';
      toast.error('Đặt lịch PT thất bại', msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[calc(100vh-65px)] bg-[#0A0A0A] px-6 py-12 text-white">
        <div className="mx-auto max-w-7xl space-y-6">
          <div className="h-6 w-48 animate-pulse bg-[#161616]" />
          <div className="grid gap-8 lg:grid-cols-12">
            <div className="h-96 animate-pulse border border-[#262626] bg-[#161616] lg:col-span-7" />
            <div className="h-96 animate-pulse border border-[#262626] bg-[#161616] lg:col-span-5" />
          </div>
        </div>
      </div>
    );
  }

  if (notFound || !trainer) {
    return (
      <div className="flex min-h-[calc(100vh-65px)] flex-col items-center justify-center bg-[#0A0A0A] px-6 text-center text-white">
        <p className="font-mono text-xs font-bold uppercase tracking-widest text-[#FF5500]">
          404 • TRAINER NOT FOUND
        </p>
        <h1 className="mt-2 text-2xl font-extrabold uppercase">
          KHÔNG TÌM THẤY HỒ SƠ HUẤN LUYỆN VIÊN
        </h1>
        <p className="mt-2 text-sm text-zinc-400">
          Huấn luyện viên này có thể đã ngừng hoạt động hoặc đường dẫn không chính xác.
        </p>
        <Link
          href="/trainers"
          className="mt-6 inline-flex items-center gap-2 bg-[#FF5500] px-5 py-3 text-xs font-extrabold uppercase tracking-wider text-white hover:bg-[#E04B00]"
        >
          <ArrowLeft className="h-4 w-4" /> QUAY LẠI DANH SÁCH HLV
        </Link>
      </div>
    );
  }

  const offDayLabels = trainer.offDays.map((d) => DAY_LABELS[d] ?? `Thứ ${d + 1}`);
  const loginRedirectHref = `/login?redirect=${encodeURIComponent(`/trainers/${trainer.id}`)}`;
  const buyPtPackHref = ptPackPlans[0]
    ? `/checkout?planId=${ptPackPlans[0].id}`
    : '/memberships?section=plans&tab=pt';

  return (
    <div className="min-h-[calc(100vh-65px)] bg-[#0A0A0A] text-white">
      <div className="mx-auto max-w-7xl px-6 py-8">
        {/* Back Breadcrumb */}
        <Link
          href="/trainers"
          className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-zinc-400 transition hover:text-[#FF5500]"
        >
          <ArrowLeft className="h-4 w-4" /> QUAY LẠI DANH SÁCH HUẤN LUYỆN VIÊN
        </Link>

        <div className="mt-6 grid gap-8 lg:grid-cols-12">
          {/* LEFT COLUMN: Trainer Profile, Specialties, Classes Taught & Verified Member Reviews */}
          <div className="space-y-6 lg:col-span-7">
            {/* Hero Profile Card */}
            <section className="border border-[#262626] bg-[#161616]">
              <div className="grid sm:grid-cols-12">
                <div className="relative h-64 bg-[#0A0A0A] sm:col-span-5 sm:h-auto">
                  {trainer.avatarUrl ? (
                    <img
                      src={trainer.avatarUrl}
                      alt={trainer.name}
                      decoding="async"
                      fetchPriority="high"
                      className="h-full w-full object-cover object-top"
                    />
                  ) : (
                    <div className="flex h-full min-h-[240px] items-center justify-center bg-[#111111] text-6xl font-black tracking-tighter text-zinc-700">
                      {trainer.name.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <span className="absolute left-3 top-3 bg-[#FF5500] px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase text-white">
                    {trainer.branchCode}
                  </span>
                </div>

                <div className="flex flex-col justify-between p-6 sm:col-span-7">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 bg-[#0A0A0A] px-2.5 py-1 text-xs font-extrabold text-white">
                        <Star className="h-3.5 w-3.5 fill-[#FF5500] text-[#FF5500]" />
                        {trainer.rating !== null
                          ? `${trainer.rating.toFixed(1)} / 5.0 (${trainer.reviewCount} đánh giá)`
                          : 'HLV mới gia nhập'}
                      </span>
                      {trainer.completedPtSessions > 0 && (
                        <span className="border border-[#262626] bg-[#0A0A0A] px-2.5 py-1 font-mono text-[11px] font-bold text-zinc-300">
                          {trainer.completedPtSessions}+ CA PT ĐÃ DẠY
                        </span>
                      )}
                    </div>

                    <h1 className="mt-3 text-2xl font-extrabold uppercase tracking-tight sm:text-3xl">
                      {trainer.name}
                    </h1>
                    <p className="mt-1.5 flex items-center gap-1.5 text-xs font-bold text-[#FF5500]">
                      <Award className="h-4 w-4 shrink-0" />
                      <span>{trainer.spec}</span>
                    </p>
                    <p className="mt-2 flex items-center gap-1.5 text-xs text-zinc-400">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                      <span>
                        {trainer.branchName}
                        {trainer.branchAddress ? ` — ${trainer.branchAddress}` : ''}
                      </span>
                    </p>
                  </div>

                  {trainer.bio && (
                    <p className="mt-4 border-t border-[#262626] pt-4 text-xs leading-relaxed text-zinc-300">
                      {trainer.bio}
                    </p>
                  )}
                </div>
              </div>
            </section>

            {/* Stage 2 (Scroll-to-Load): Specialties, Subjects & Working Schedule */}
            <ScrollRevealSection
              surface="dark"
              gateLabel="CUỘN XUỐNG ĐỂ XEM CHUYÊN MÔN & LỊCH DẠY CỦA HLV"
              onReveal={() => setStage2Revealed(true)}
            >
            <section className="border border-[#262626] bg-[#161616] p-6">
              <div className="flex items-center gap-2 border-b border-[#262626] pb-3">
                <Dumbbell className="h-4 w-4 text-[#FF5500]" />
                <h2 className="text-sm font-extrabold uppercase tracking-wider">
                  CHUYÊN MÔN, BỘ MÔN GIẢNG DẠY &amp; LỊCH LÀM VIỆC
                </h2>
              </div>

              <div className="mt-4 space-y-4 text-xs">
                <div>
                  <p className="mb-2 font-bold uppercase text-zinc-400">Lĩnh vực chuyên sâu</p>
                  <div className="flex flex-wrap gap-2">
                    {trainer.tags.map((tag) => (
                      <span
                        key={tag}
                        className="border border-[#FF5500]/40 bg-[#0A0A0A] px-3 py-1.5 text-[11px] font-extrabold uppercase text-[#FF5500]"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="grid gap-3 border-t border-[#262626] pt-4 sm:grid-cols-2">
                  <div className="border border-[#262626] bg-[#0A0A0A] p-3.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                      KHUNG GIỜ NHẬN LỊCH PT 1:1
                    </p>
                    <p className="mt-1 flex items-center gap-1.5 font-mono text-sm font-extrabold text-white">
                      <Clock className="h-4 w-4 text-[#FF5500]" />
                      {String(trainer.workStartHour).padStart(2, '0')}:00 –{' '}
                      {String(trainer.workEndHour).padStart(2, '0')}:00
                    </p>
                  </div>
                  <div className="border border-[#262626] bg-[#0A0A0A] p-3.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                      NGÀY NGHỈ TRONG TUẦN
                    </p>
                    <p className="mt-1 text-sm font-extrabold text-white">
                      {offDayLabels.length > 0 ? offDayLabels.join(', ') : 'Làm việc tất cả các ngày'}
                    </p>
                  </div>
                </div>

                {trainer.classesTaught.length > 0 && (
                  <div className="border-t border-[#262626] pt-4">
                    <p className="mb-2 font-bold uppercase text-zinc-400">
                      Các bộ môn lớp nhóm đang phụ trách ({trainer.classesTaught.length})
                    </p>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {trainer.classesTaught.map((cls) => (
                        <div
                          key={cls.id}
                          className="flex items-center justify-between border border-[#262626] bg-[#0A0A0A] px-3.5 py-2.5"
                        >
                          <div>
                            <p className="font-extrabold uppercase text-white">{cls.name}</p>
                            <p className="font-mono text-[10px] text-[#FF5500]">
                              {cls.categoryName}
                            </p>
                          </div>
                          <span className="font-mono text-[11px] text-zinc-400">
                            {cls.durationMin} phút
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {trainer.upcomingClassSessions.length > 0 && (
                  <div className="border-t border-[#262626] pt-4">
                    <div className="mb-2 flex items-center justify-between">
                      <p className="font-bold uppercase text-zinc-400">
                        Ca lớp nhóm sắp đứng lớp
                      </p>
                      <Link
                        href="/member/classes"
                        className="text-[11px] font-extrabold uppercase text-[#FF5500] hover:underline"
                      >
                        Đặt lớp nhóm →
                      </Link>
                    </div>
                    <div className="divide-y divide-[#262626] border border-[#262626] bg-[#0A0A0A]">
                      {trainer.upcomingClassSessions.slice(0, 4).map((s) => (
                        <div
                          key={s.id}
                          className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5"
                        >
                          <div>
                            <p className="font-bold uppercase text-white">{s.className}</p>
                            <p className="font-mono text-[11px] text-zinc-400">
                              {new Date(s.startsAt).toLocaleString('vi-VN')} • {s.room}
                            </p>
                          </div>
                          <span className="font-mono text-[11px] font-bold text-[#FF5500]">
                            {s.bookedCount}/{s.capacity} chỗ
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </section>
            </ScrollRevealSection>

            {/* Stage 3 (Chained Scroll-to-Load): Full Trainee Reviews Section */}
            <ScrollRevealSection
              surface="dark"
              enabled={stage2Revealed}
              gateLabel={`CUỘN TIẾP ĐỂ XEM ĐÁNH GIÁ CỦA HỌC VIÊN (${trainer.reviews.length})`}
            >
            <section className="border border-[#262626] bg-[#161616] p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#262626] pb-3">
                <div className="flex items-center gap-2">
                  <MessageSquareQuote className="h-4 w-4 text-[#FF5500]" />
                  <h2 className="text-sm font-extrabold uppercase tracking-wider">
                    ĐÁNH GIÁ CỦA NGƯỜI TẬP VỚI {trainer.name} ({trainer.reviews.length})
                  </h2>
                </div>
                <Link
                  href={`/community?action=write-review&type=TRAINER&trainerId=${encodeURIComponent(trainer.id)}`}
                  className="text-[11px] font-extrabold uppercase text-[#FF5500] hover:underline"
                >
                  Viết đánh giá →
                </Link>
              </div>

              {trainer.reviews.length === 0 ? (
                <div className="mt-4 border border-[#262626] bg-[#0A0A0A] p-6 text-center text-xs text-zinc-400">
                  Chưa có bài đánh giá nào cho HLV {trainer.name}. Nếu bạn đã tập luyện cùng HLV,
                  hãy chia sẻ trải nghiệm tại mục{' '}
                  <Link
                    href={`/community?action=write-review&type=TRAINER&trainerId=${encodeURIComponent(trainer.id)}`}
                    className="font-bold text-[#FF5500] hover:underline"
                  >
                    Cộng đồng
                  </Link>
                  .
                </div>
              ) : (
                <div className="mt-4 space-y-3">
                  {trainer.reviews.map((rev) => (
                    <div
                      key={rev.id}
                      className="border border-[#262626] bg-[#0A0A0A] p-4 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1">
                          {Array.from({ length: 5 }).map((_, idx) => (
                            <Star
                              key={idx}
                              className={`h-3.5 w-3.5 ${
                                idx < rev.rating
                                  ? 'fill-[#FF5500] text-[#FF5500]'
                                  : 'text-zinc-700'
                              }`}
                            />
                          ))}
                          <span className="ml-1.5 font-mono font-bold text-[#FF5500]">
                            {rev.rating}.0
                          </span>
                        </div>
                        <span className="font-mono text-[10px] text-zinc-500">
                          {new Date(rev.createdAt).toLocaleDateString('vi-VN')}
                        </span>
                      </div>

                      <h3 className="mt-2 text-sm font-extrabold uppercase text-white">
                        {rev.title}
                      </h3>
                      <p className="mt-1 leading-relaxed text-zinc-300">{rev.content}</p>

                      <div className="mt-3 flex items-center gap-1.5 text-[11px] font-bold text-zinc-400">
                        <BadgeCheck className="h-3.5 w-3.5 text-[#16A34A]" />
                        <span className="text-zinc-200">{rev.memberName}</span>
                        <span>• Hội viên xác thực</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
            </ScrollRevealSection>
          </div>

          {/* RIGHT COLUMN: Sticky Direct PT 1:1 Booking Panel */}
          <aside className="lg:col-span-5">
            <div className="sticky top-24 border border-[#FF5500] bg-[#161616]">
              <div className="border-b border-[#262626] bg-[#0A0A0A] px-6 py-4">
                <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#FF5500]">
                  BOOK PERSONAL TRAINER 1:1
                </p>
                <div className="mt-1 flex items-baseline justify-between gap-2">
                  <h2 className="text-lg font-extrabold uppercase">ĐẶT LỊCH TẬP CÙNG PT</h2>
                  <span className="font-mono text-base font-extrabold text-[#FF5500]">
                    {formatVnd(trainer.price)}
                    <span className="text-[10px] font-normal text-zinc-400"> / buổi</span>
                  </span>
                </div>
              </div>

              <div className="space-y-4 p-6 text-xs">
                {/* Logged-in MEMBER Quota Banner */}
                {user?.role === Role.MEMBER && (
                  <div
                    className={`border p-3.5 ${
                      ptQuota && bookableSessions > 0
                        ? 'border-[#16A34A] bg-emerald-950/40 text-emerald-200'
                        : 'border-[#FF5500] bg-[#FF5500]/10 text-orange-100'
                    }`}
                  >
                    {ptQuota && ptQuota.sessionsLeft > 0 ? (
                      <div className="space-y-1">
                        <p className="font-extrabold uppercase text-[#16A34A]">
                          ĐÃ SẴN SÀNG ĐẶT LỊCH PT 1:1
                        </p>
                        <p className="text-zinc-200">
                          {ptQuota.planName} • Còn{' '}
                          <strong className="font-mono text-[#FF5500]">
                            {ptQuota.sessionsLeft} buổi
                          </strong>
                          {(ptQuota.reservedSessions ?? 0) > 0 && (
                            <span className="text-zinc-400">
                              {' '}
                              (đang giữ {ptQuota.reservedSessions} lịch • đặt thêm tối đa{' '}
                              <strong className="text-white">{bookableSessions} buổi</strong>)
                            </span>
                          )}
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        <p className="font-extrabold uppercase text-[#FF5500]">
                          CHỌN GÓI PT 1:1 THEO NGÀY / TUẦN / THÁNG
                        </p>
                        <p className="text-zinc-300">
                          Tài khoản của bạn hiện chưa có buổi PT khả dụng. Mua nhanh gói phù hợp để
                          đặt lịch cùng {trainer.name}:
                        </p>
                        {ptPackPlans.length > 0 ? (
                          <div className="grid gap-2">
                            {ptPackPlans.map((pack) => (
                              <Link
                                key={pack.id}
                                href={`/checkout?planId=${pack.id}`}
                                className="flex items-center justify-between border border-[#FF5500]/60 bg-[#0A0A0A] px-3 py-2 text-[11px] font-bold transition hover:border-[#FF5500] hover:bg-[#FF5500] hover:text-white"
                              >
                                <span className="uppercase">{getPtTierLabel(pack)}</span>
                                <span className="font-mono font-extrabold text-[#FF5500] group-hover:text-white">
                                  {formatVnd(pack.price)} →
                                </span>
                              </Link>
                            ))}
                          </div>
                        ) : (
                          <Link
                            href={buyPtPackHref}
                            className="inline-flex items-center gap-1.5 bg-[#FF5500] px-3.5 py-2 text-[11px] font-extrabold uppercase text-white hover:bg-[#E04B00]"
                          >
                            MUA GÓI PT 1:1 NGAY <ArrowRight className="h-3.5 w-3.5" />
                          </Link>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {bookedSuccess && (
                  <div className="border border-[#16A34A] bg-emerald-950/60 p-4 text-emerald-200">
                    <div className="flex items-center gap-2 font-extrabold uppercase text-[#16A34A]">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>
                        {bookedSuccess.count > 1
                          ? `ĐÃ GỬI CHUỖI ${bookedSuccess.count} BUỔI PT ĐỊNH KỲ!`
                          : 'ĐÃ GỬI YÊU CẦU ĐẶT LỊCH PT!'}
                      </span>
                    </div>
                    <p className="mt-1 text-zinc-200">
                      Ca tập cùng <strong>{trainer.name}</strong> —{' '}
                      <strong>{bookedSuccess.scheduledLabel}</strong> ({bookedSuccess.durationMin}{' '}
                      phút/buổi) đang chờ HLV xác nhận.
                    </p>
                    {bookedSuccess.previewLabels.length > 1 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {bookedSuccess.previewLabels.map((lbl) => (
                          <span
                            key={lbl}
                            className="border border-[#16A34A]/50 bg-[#0A0A0A] px-1.5 py-0.5 font-mono text-[10px] text-emerald-200"
                          >
                            {lbl}
                          </span>
                        ))}
                      </div>
                    )}
                    <Link
                      href="/member/trainers"
                      className="mt-2.5 inline-flex items-center gap-1 font-extrabold uppercase text-[#FF5500] hover:underline"
                    >
                      QUẢN LÝ LỊCH HẸN PT CỦA TÔI <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                )}

                <form onSubmit={(e) => void handleBookPt(e)} className="space-y-4">
                  {/* 3-Mode Booking Switcher: Day / Week / Month */}
                  <div>
                    <label className="mb-1.5 block font-bold uppercase text-zinc-400">
                      Hình thức đặt lịch PT 1:1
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
                          className={`border border-[#262626] px-2 py-2 text-center transition ${
                            bookingMode === tab.id
                              ? 'border-[#FF5500] bg-[#FF5500] text-white'
                              : 'bg-[#0A0A0A] text-zinc-300 hover:bg-[#1E1E1E] hover:text-white'
                          }`}
                        >
                          <p className="text-[11px] font-extrabold uppercase">{tab.label}</p>
                          <p
                            className={`text-[9px] font-medium ${
                              bookingMode === tab.id ? 'text-orange-100' : 'text-zinc-500'
                            }`}
                          >
                            {tab.sub}
                          </p>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1.5 block font-bold uppercase text-zinc-400">
                        {bookingMode === 'SINGLE' ? 'Ngày tập *' : 'Ngày bắt đầu *'}
                      </label>
                      <input
                        type="date"
                        required
                        min={new Date().toISOString().slice(0, 10)}
                        value={dateVal}
                        onChange={(e) => setDateVal(e.target.value)}
                        className="w-full border border-[#262626] bg-[#0A0A0A] px-3 py-2.5 text-sm text-white outline-none focus:border-[#FF5500]"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block font-bold uppercase text-zinc-400">
                        {bookingMode === 'SINGLE' ? 'Giờ bắt đầu *' : 'Giờ tập cố định *'}
                      </label>
                      <input
                        type="time"
                        required
                        value={timeVal}
                        onChange={(e) => setTimeVal(e.target.value)}
                        className="w-full border border-[#262626] bg-[#0A0A0A] px-3 py-2.5 text-sm text-white outline-none focus:border-[#FF5500]"
                      />
                    </div>
                  </div>

                  {/* Recurring Weekday Picker & Live Slot Preview */}
                  {bookingMode !== 'SINGLE' && (
                    <div className="space-y-3 border border-[#262626] bg-[#0A0A0A] p-3.5">
                      <div>
                        <p className="mb-2 text-[11px] font-bold uppercase text-zinc-400">
                          Chọn các thứ tập cố định trong tuần
                        </p>
                        <div className="grid grid-cols-7 gap-1">
                          {WEEKDAY_OPTIONS.map((opt) => {
                            const isOff = trainer.offDays.includes(opt.day);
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
                                    ? 'cursor-not-allowed border-[#262626] bg-[#141414] text-zinc-600 line-through'
                                    : active
                                      ? 'border-[#FF5500] bg-[#FF5500] text-white'
                                      : 'border-[#262626] bg-[#161616] text-zinc-300 hover:border-white'
                                }`}
                              >
                                {opt.short}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="border-t border-[#262626] pt-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-bold uppercase text-zinc-300">
                            Lịch dự kiến ({bookingMode === 'WEEKLY' ? '7 ngày' : '4 tuần'}):{' '}
                            <strong className="font-mono text-[#FF5500]">
                              {effectiveSlots.length} buổi
                            </strong>{' '}
                            lúc {timeVal}
                          </span>
                          {user?.role === Role.MEMBER &&
                            ptQuota &&
                            bookableSessions > 0 &&
                            generatedSlots.length > bookableSessions && (
                              <button
                                type="button"
                                onClick={() => setFitToQuota((prev) => !prev)}
                                className="border border-[#FF5500] px-2 py-0.5 text-[10px] font-extrabold uppercase text-[#FF5500] transition hover:bg-[#FF5500] hover:text-white"
                              >
                                {fitToQuota
                                  ? `Hiện đủ ${generatedSlots.length} buổi`
                                  : `Khớp ${bookableSessions} buổi khả dụng`}
                              </button>
                            )}
                        </div>

                        {effectiveSlots.length === 0 ? (
                          <p className="mt-1.5 text-[11px] text-amber-400">
                            Chọn ít nhất 1 thứ (khác ngày nghỉ của HLV) ở thời điểm tương lai.
                          </p>
                        ) : (
                          <div className="mt-2 flex max-h-24 flex-wrap gap-1 overflow-y-auto">
                            {effectiveSlots.map((slot) => (
                              <span
                                key={slot.iso}
                                className="border border-[#262626] bg-[#161616] px-2 py-0.5 font-mono text-[10px] text-zinc-200"
                              >
                                {slot.shortLabel}
                              </span>
                            ))}
                          </div>
                        )}

                        {exceedsQuota && (
                          <div className="mt-2.5 border border-[#FF5500]/60 bg-[#FF5500]/10 p-2.5 text-[11px] text-orange-200">
                            <p>
                              Bạn đang chọn <strong>{effectiveSlots.length} buổi</strong> nhưng chỉ
                              còn <strong>{bookableSessions} buổi khả dụng</strong>. Bấm nút khớp
                              số buổi bên trên hoặc mua thêm gói PT:
                            </p>
                            {ptPackPlans.length > 0 && (
                              <div className="mt-2 flex flex-wrap gap-1.5">
                                {ptPackPlans.map((pack) => (
                                  <Link
                                    key={pack.id}
                                    href={`/checkout?planId=${pack.id}`}
                                    className="border border-[#FF5500] bg-[#0A0A0A] px-2 py-1 font-mono text-[10px] font-bold uppercase text-white hover:bg-[#FF5500]"
                                  >
                                    +{pack.totalSessions ?? 1} buổi ({formatVnd(pack.price)})
                                  </Link>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="mb-1.5 block font-bold uppercase text-zinc-400">
                      Thời lượng buổi tập
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {[60, 90].map((min) => (
                        <button
                          key={min}
                          type="button"
                          onClick={() => setDurationMin(min)}
                          className={`border py-2.5 font-mono text-xs font-extrabold uppercase transition ${
                            durationMin === min
                              ? 'border-[#FF5500] bg-[#FF5500] text-white'
                              : 'border-[#262626] bg-[#0A0A0A] text-zinc-300 hover:border-white'
                          }`}
                        >
                          {min} PHÚT
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block font-bold uppercase text-zinc-400">
                      Mục tiêu buổi tập / Lưu ý chấn thương
                    </label>
                    <textarea
                      rows={3}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="VD: Chỉnh kỹ thuật Squat, mục tiêu giảm mỡ bụng, tiền sử đau vai nhẹ..."
                      className="w-full border border-[#262626] bg-[#0A0A0A] p-3 text-sm text-white placeholder:text-zinc-500 outline-none focus:border-[#FF5500]"
                    />
                  </div>

                  <p className="text-[11px] text-zinc-400">
                    • Khung giờ nhận khách: <strong className="text-white">{trainer.nextSlot}</strong>
                    {offDayLabels.length > 0 ? ` (Nghỉ: ${offDayLabels.join(', ')})` : ''}
                    <br />• Buổi PT chỉ trừ vào gói khi HLV xác nhận hoàn thành ca dạy.
                  </p>

                  {!user ? (
                    <div className="space-y-2.5 pt-1">
                      <Link
                        href={loginRedirectHref}
                        className="flex w-full items-center justify-center gap-2 bg-[#FF5500] py-3.5 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-[#E04B00]"
                      >
                        <CalendarClock className="h-4 w-4" />
                        <span>ĐĂNG NHẬP ĐỂ BOOK PT NÀY</span>
                      </Link>
                      {ptPackPlans.length > 0 ? (
                        <div className="grid gap-1.5 pt-1">
                          {ptPackPlans.map((pack) => (
                            <Link
                              key={pack.id}
                              href={`/checkout?planId=${pack.id}`}
                              className="flex items-center justify-between border border-[#262626] bg-[#0A0A0A] px-3 py-2 text-[11px] font-bold text-zinc-300 transition hover:border-[#FF5500] hover:text-white"
                            >
                              <span className="uppercase">{getPtTierLabel(pack)}</span>
                              <span className="font-mono text-[#FF5500]">
                                {formatVnd(pack.price)} →
                              </span>
                            </Link>
                          ))}
                        </div>
                      ) : (
                        <Link
                          href={buyPtPackHref}
                          className="flex w-full items-center justify-center gap-2 border border-[#262626] bg-[#0A0A0A] py-3 text-xs font-bold uppercase tracking-wider text-zinc-300 transition hover:border-white hover:text-white"
                        >
                          XEM BẢNG GIÁ GÓI PT 1:1
                        </Link>
                      )}
                    </div>
                  ) : user.role === Role.MEMBER ? (
                    <button
                      type="submit"
                      disabled={submitting || effectiveSlots.length === 0}
                      className="flex w-full items-center justify-center gap-2 bg-[#FF5500] py-3.5 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-[#E04B00] disabled:opacity-50"
                    >
                      <CalendarClock className="h-4 w-4" />
                      <span>
                        {submitting
                          ? 'ĐANG GỬI YÊU CẦU...'
                          : bookingMode === 'SINGLE'
                            ? 'XÁC NHẬN BOOK PT 1:1 NGAY'
                            : `XÁC NHẬN BOOK ${effectiveSlots.length} BUỔI PT`}
                      </span>
                    </button>
                  ) : (
                    <div className="border border-[#262626] bg-[#0A0A0A] p-3.5 text-center text-[11px] text-zinc-400">
                      Bạn đang đăng nhập bằng tài khoản <strong className="text-white">{user.role}</strong>.
                      Chức năng tự đặt lịch PT 1:1 dành cho tài khoản Hội viên.
                    </div>
                  )}
                </form>
              </div>
            </div>
          </aside>
        </div>
      </div>

      <PublicFooter />
    </div>
  );
}
