'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  Activity,
  ArrowRight,
  CalendarCheck2,
  CalendarClock,
  Check,
  CreditCard,
  Dumbbell,
  Flame,
  QrCode,
  Sparkles,
  Ticket,
  TrendingDown,
  TrendingUp,
  User,
} from 'lucide-react';
import type { ApiResponse } from '@gympilot/shared';
import { NotificationBell } from '@/components/notifications/NotificationBell';
import { LuxuryStageEntrance, ScrollRevealSection } from '@/components/ui/ScrollRevealSection';
import { apiClient } from '@/lib/api';
import { useRealtimeListener } from '@/lib/realtime-sync';

interface PortalMeData {
  user: { id: string; fullName: string; email: string; role: string } | null;
  qrToken: string | null;
  dynamicQrToken?: string | null;
  qrExpiresAt?: string | null;
  homeBranch: { id: string; code: string; name: string } | null;
  activeMembership: {
    id: string;
    planName: string;
    planType: string;
    status: string;
    startDate?: string;
    endDate?: string | null;
    daysLeft: number | null;
    totalDurationDays?: number | null;
    sessionsLeft: number | null;
  } | null;
  activePtMembership?: {
    id: string;
    planName: string;
    sessionsLeft: number;
    reservedSessions?: number;
    bookableSessions?: number;
    totalSessions: number | null;
    endDate: string | null;
  } | null;
  totalCheckIns: number;
  availableVouchers: number;
  weeklyStreak?: {
    checkedInDays: number[];
    weekCount: number;
    weeklyGoal: number;
  };
  bodyMetricSummary?: {
    latest: {
      date: string;
      weightKg: number;
      bodyFatPct: number;
      muscleMassKg: number;
      bmi: number;
    };
    weightDeltaKg: number | null;
    bodyFatDeltaPct: number | null;
    muscleDeltaKg: number | null;
  } | null;
  upcomingPtBookings?: Array<{
    id: string;
    status: 'PENDING' | 'CONFIRMED' | 'COMPLETED' | 'CANCELLED';
    trainerName: string;
    trainerSpecialty: string;
    branchName: string;
    scheduledAt: string;
    durationMin: number;
    note: string | null;
  }>;
  upcomingBookings: Array<{
    id: string;
    status: string;
    className: string;
    room: string;
    trainerName: string;
    startsAt: string;
  }>;
}

const WEEK_DAYS = [
  { day: 1, short: 'T2' },
  { day: 2, short: 'T3' },
  { day: 3, short: 'T4' },
  { day: 4, short: 'T5' },
  { day: 5, short: 'T6' },
  { day: 6, short: 'T7' },
  { day: 0, short: 'CN' },
] as const;

function getTodayVnDay(): number {
  return new Date(Date.now() + 7 * 3_600_000).getUTCDay();
}

export default function MemberOverviewPage() {
  const [me, setMe] = useState<PortalMeData | null>(null);
  const [meLoading, setMeLoading] = useState(true);
  const [row2Revealed, setRow2Revealed] = useState(false);
  const [scheduleTab, setScheduleTab] = useState<'CLASSES' | 'PT'>('CLASSES');

  useEffect(() => {
    void apiClient
      .get<ApiResponse<PortalMeData>>('/portal/member-overview')
      .then((res) => {
        if (res.data.success) setMe(res.data.data);
      })
      .catch(() => {})
      .finally(() => setMeLoading(false));
  }, []);

  useRealtimeListener(
    ['overview', 'checkins', 'classes', 'pt-bookings', 'vouchers', 'profile', 'payments'],
    () => {
      void apiClient
        .get<ApiResponse<PortalMeData>>('/portal/member-overview', {
          headers: { 'x-bypass-cache': '1' },
        })
        .then((res) => {
          if (res.data.success) setMe(res.data.data);
        })
        .catch(() => {});
    }
  );

  const displayName = me?.user?.fullName?.toUpperCase() ?? 'HỘI VIÊN FITCORE';
  const active = me?.activeMembership;
  const activePt = me?.activePtMembership;
  const activeQr = me?.dynamicQrToken ?? me?.qrToken ?? null;
  const qrUrl = activeQr
    ? `https://api.qrserver.com/v1/create-qr-code/?size=140x140&margin=4&data=${encodeURIComponent(activeQr)}`
    : '';

  // Compute remaining membership percentage bar cleanly
  const totalDur = active?.totalDurationDays ?? 30;
  const remainPct =
    active?.daysLeft !== null && active?.daysLeft !== undefined && totalDur > 0
      ? Math.min(100, Math.max(5, Math.round((active.daysLeft / totalDur) * 100)))
      : active
        ? 100
        : 0;

  const streak = me?.weeklyStreak ?? { checkedInDays: [], weekCount: 0, weeklyGoal: 4 };
  const streakPct = Math.min(100, Math.round((streak.weekCount / Math.max(1, streak.weeklyGoal)) * 100));
  const todayVnDay = getTodayVnDay();
  const metric = me?.bodyMetricSummary ?? null;
  const upcomingClasses = me?.upcomingBookings ?? [];
  const upcomingPts = me?.upcomingPtBookings ?? [];

  return (
    <div className="flex flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b-2 border-[#0A0A0A] bg-white px-6 py-4">
        <div>
          <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#B53800]">
            MEMBER PORTAL / TỔNG QUAN TẬP LUYỆN
          </p>
          <h1 className="text-2xl font-extrabold uppercase tracking-tight text-[#0A0A0A]">
            XIN CHÀO, {displayName}
          </h1>
        </div>
        <div className="flex items-center gap-2.5">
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
        {/* Row 1: 4 High-Contrast Athletic Editorial KPI Cards */}
        <LuxuryStageEntrance>
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
          {/* KPI 1: Obsidian Hero Membership Card with Duration Progress Bar */}
          <div className="fc-kpi-hero flex flex-col justify-between p-5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  GÓI HIỆN TẠI
                </p>
                <span className="flex h-7 w-7 items-center justify-center bg-[#FF5500] text-[#0A0A0A]">
                  <Flame className="h-4 w-4" />
                </span>
              </div>
              {meLoading ? (
                <div className="mt-3 space-y-2.5">
                  <div className="h-6 w-40 animate-pulse bg-[#262626]" />
                  <div className="h-1.5 w-full animate-pulse bg-[#262626]" />
                </div>
              ) : (
                <>
                  <p className="mt-2 text-xl font-extrabold uppercase tracking-tight text-white">
                    {active ? active.planName : 'CHƯA KÍCH HOẠT'}
                  </p>
                  {active && (
                    <div className="mt-2.5">
                      <div className="h-1.5 w-full bg-[#262626]">
                        <div
                          className="h-full bg-[#10B981] transition-all"
                          style={{ width: `${remainPct}%` }}
                        />
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="mt-3 space-y-2">
              <div className="flex items-center justify-between">
                {meLoading ? (
                  <div className="h-5 w-24 animate-pulse bg-[#262626]" />
                ) : (
                  <span className="bg-[#10B981] px-2 py-0.5 text-[11px] font-extrabold uppercase text-[#0A0A0A]">
                    {active?.daysLeft !== null && active?.daysLeft !== undefined
                      ? `CÒN ${active.daysLeft} NGÀY`
                      : active
                        ? 'ĐANG HOẠT ĐỘNG'
                        : 'ĐĂNG KÝ NGAY'}
                  </span>
                )}
                <Link
                  href="/checkout"
                  className="text-xs font-extrabold uppercase text-[#FF5500] hover:underline"
                >
                  Gia hạn →
                </Link>
              </div>
              {activePt && (
                <div className="flex items-center justify-between border border-[#262626] bg-[#161616] px-2.5 py-1.5 text-[11px] font-extrabold uppercase text-white">
                  <span className="truncate text-zinc-300">{activePt.planName}</span>
                  <span className="shrink-0 font-mono text-[#FF5500]">
                    PT 1:1: CÒN {activePt.sessionsLeft} BUỔI
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* KPI 2: Electric Cobalt Check-ins */}
          <div className="fc-card flex flex-col justify-between border-t-[4px] border-t-[#2563EB] p-5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
                  TỔNG LƯỢT CHECK-IN
                </p>
                <span className="flex h-8 w-8 items-center justify-center bg-[#2563EB]/12 text-[#2563EB]">
                  <Activity className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-2 text-3xl font-extrabold tabular-nums text-[#0A0A0A]">
                {me?.totalCheckIns ?? 0}{' '}
                <span className="text-sm font-bold text-slate-500">lượt</span>
              </p>
            </div>
            <div className="mt-3 flex items-center justify-between border-t border-slate-200 pt-2.5 text-xs">
              <span className="font-medium text-slate-600">
                {active?.sessionsLeft !== null && active?.sessionsLeft !== undefined
                  ? `Còn lại ${active.sessionsLeft} buổi tập`
                  : 'Không giới hạn lượt tập'}
              </span>
              <Link
                href="/member/profile"
                className="font-extrabold uppercase text-[#2563EB] hover:underline"
              >
                Nhật ký →
              </Link>
            </div>
          </div>

          {/* KPI 3: Royal Amber Vouchers */}
          <div className="fc-card flex flex-col justify-between border-t-[4px] border-t-[#D97706] p-5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
                  VÍ VOUCHER KHẢ DỤNG
                </p>
                <span className="flex h-8 w-8 items-center justify-center bg-[#D97706]/12 text-[#D97706]">
                  <Ticket className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-2 text-3xl font-extrabold tabular-nums text-[#0A0A0A]">
                {me?.availableVouchers ?? 0}{' '}
                <span className="text-sm font-bold text-slate-500">Voucher</span>
              </p>
            </div>
            <div className="mt-3 flex items-center justify-between border-t border-slate-200 pt-2.5 text-xs">
              <span className="font-medium text-slate-600">Áp dụng trực tiếp khi thanh toán</span>
              <Link
                href="/member/vouchers"
                className="font-extrabold uppercase text-[#D97706] hover:underline"
              >
                MỞ VÍ →
              </Link>
            </div>
          </div>

          {/* KPI 4: Vivid Emerald Dynamic QR */}
          <Link
            href="/member/profile"
            className="fc-card flex flex-col justify-between border-t-[4px] border-t-[#059669] p-5"
          >
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
                MÃ QR CHECK-IN
              </p>
              <span className="bg-[#166534]/10 px-2 py-0.5 text-[11px] font-extrabold uppercase text-[#166534]">
                PHÓNG TO →
              </span>
            </div>
            <div className="mt-2 flex items-center gap-3">
              {qrUrl ? (
                <img
                  src={qrUrl}
                  alt="QR Check-in"
                  loading="lazy"
                  decoding="async"
                  className="h-14 w-14 shrink-0 border-2 border-[#0A0A0A] bg-white object-contain"
                />
              ) : (
                <QrCode className="h-14 w-14 shrink-0 text-[#0A0A0A]" />
              )}
              <div className="overflow-hidden text-left text-xs">
                <p className="inline-flex items-center gap-1.5 font-mono font-extrabold text-[#166534]">
                  <span className="h-2 w-2 bg-[#166534]" />
                  {me?.dynamicQrToken ? 'QR ĐỘNG 60S' : me?.qrToken ?? '—'}
                </p>
                <p className="mt-0.5 truncate font-semibold text-slate-600">
                  {me?.homeBranch?.name ?? 'FitCore Studio'}
                </p>
              </div>
            </div>
          </Link>
        </div>
        </LuxuryStageEntrance>

        {/* Row 2 (Scroll-to-Load): Weekly Workout Streak (T2 -> CN) & Latest InBody Snapshot */}
        <ScrollRevealSection
          surface="light"
          gateLabel="CUỘN XUỐNG ĐỂ XEM CHUỖI TẬP TUẦN & CHỈ SỐ INBODY"
          onReveal={() => setRow2Revealed(true)}
        >
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left: Weekly Check-in Streak */}
          <section className="fc-card border-t-[4px] border-t-[#166534] p-5 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#166534]">
                  WEEKLY MOMENTUM / MỤC TIÊU TUẦN NÀY
                </p>
                <h2 className="mt-0.5 text-base font-extrabold uppercase tracking-tight text-[#0A0A0A]">
                  CHUỖI ĐI TẬP TRONG TUẦN ({streak.weekCount}/{streak.weeklyGoal} BUỔI)
                </h2>
              </div>
              <Link
                href="/member/profile"
                className="text-[11px] font-extrabold uppercase text-[#059669] hover:underline"
              >
                Đổi mục tiêu tuần →
              </Link>
            </div>

            <div className="mt-4 grid grid-cols-7 gap-2">
              {WEEK_DAYS.map((wd) => {
                const done = streak.checkedInDays.includes(wd.day);
                const isToday = wd.day === todayVnDay;
                return (
                  <div
                    key={wd.day}
                    className={`flex flex-col items-center justify-center border py-3 text-center transition ${
                      done
                        ? 'border-[#059669] bg-[#059669] text-white'
                        : isToday
                          ? 'border-2 border-[#FF5500] bg-[#FFF7ED] text-[#0A0A0A]'
                          : 'border-slate-200 bg-[#F8FAFC] text-slate-500'
                    }`}
                  >
                    <span className="font-mono text-[11px] font-extrabold">{wd.short}</span>
                    <span className="mt-1.5 flex h-5 w-5 items-center justify-center">
                      {done ? (
                        <Check className="h-4 w-4 stroke-[3]" />
                      ) : isToday ? (
                        <span className="h-2 w-2 bg-[#FF5500]" />
                      ) : (
                        <span className="h-1.5 w-1.5 bg-slate-300" />
                      )}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="mt-4">
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span className="text-slate-600">
                  {streak.weekCount >= streak.weeklyGoal
                    ? 'Xuất sắc! Bạn đã hoàn thành mục tiêu tuần này.'
                    : `Còn ${streak.weeklyGoal - streak.weekCount} buổi nữa để chạm mục tiêu tuần.`}
                </span>
                <span className="font-mono font-extrabold text-[#059669]">{streakPct}%</span>
              </div>
              <div className="mt-1.5 h-2 w-full bg-slate-200">
                <div
                  className="h-full bg-[#059669] transition-all"
                  style={{ width: `${streakPct}%` }}
                />
              </div>
            </div>
          </section>

          {/* Right: Latest InBody Snapshot & Delta */}
          <section className="fc-card flex flex-col justify-between border-t-[4px] border-t-[#FF5500] p-5 lg:col-span-5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#FF5500]">
                    INBODY SNAPSHOT
                  </p>
                  <h2 className="mt-0.5 text-base font-extrabold uppercase tracking-tight text-[#0A0A0A]">
                    CHỈ SỐ CƠ THỂ MỚI NHẤT
                  </h2>
                </div>
                <Link
                  href="/member/progress"
                  className="text-[11px] font-extrabold uppercase text-[#FF5500] hover:underline"
                >
                  Biểu đồ →
                </Link>
              </div>

              {metric ? (
                <div className="mt-4 grid grid-cols-3 gap-2.5">
                  <div className="border border-slate-200 bg-[#F8FAFC] p-3">
                    <p className="text-[10px] font-bold uppercase text-slate-500">CÂN NẶNG</p>
                    <p className="mt-1 font-mono text-lg font-extrabold text-[#0A0A0A]">
                      {metric.latest.weightKg}
                      <span className="text-[10px] font-semibold text-slate-500"> kg</span>
                    </p>
                    {metric.weightDeltaKg !== null && (
                      <p
                        className={`mt-1 inline-flex items-center gap-0.5 font-mono text-[10px] font-extrabold ${
                          metric.weightDeltaKg <= 0 ? 'text-[#059669]' : 'text-[#D97706]'
                        }`}
                      >
                        {metric.weightDeltaKg <= 0 ? (
                          <TrendingDown className="h-3 w-3" />
                        ) : (
                          <TrendingUp className="h-3 w-3" />
                        )}
                        {metric.weightDeltaKg > 0 ? `+${metric.weightDeltaKg}` : metric.weightDeltaKg}
                      </p>
                    )}
                  </div>

                  <div className="border border-slate-200 bg-[#F8FAFC] p-3">
                    <p className="text-[10px] font-bold uppercase text-slate-500">MỠ CƠ THỂ</p>
                    <p className="mt-1 font-mono text-lg font-extrabold text-[#FF5500]">
                      {metric.latest.bodyFatPct}
                      <span className="text-[10px] font-semibold text-slate-500">%</span>
                    </p>
                    {metric.bodyFatDeltaPct !== null && (
                      <p
                        className={`mt-1 inline-flex items-center gap-0.5 font-mono text-[10px] font-extrabold ${
                          metric.bodyFatDeltaPct <= 0 ? 'text-[#059669]' : 'text-[#DC2626]'
                        }`}
                      >
                        {metric.bodyFatDeltaPct <= 0 ? (
                          <TrendingDown className="h-3 w-3" />
                        ) : (
                          <TrendingUp className="h-3 w-3" />
                        )}
                        {metric.bodyFatDeltaPct > 0
                          ? `+${metric.bodyFatDeltaPct}%`
                          : `${metric.bodyFatDeltaPct}%`}
                      </p>
                    )}
                  </div>

                  <div className="border border-slate-200 bg-[#F8FAFC] p-3">
                    <p className="text-[10px] font-bold uppercase text-slate-500">CƠ XƯƠNG</p>
                    <p className="mt-1 font-mono text-lg font-extrabold text-[#2563EB]">
                      {metric.latest.muscleMassKg}
                      <span className="text-[10px] font-semibold text-slate-500"> kg</span>
                    </p>
                    {metric.muscleDeltaKg !== null && (
                      <p
                        className={`mt-1 inline-flex items-center gap-0.5 font-mono text-[10px] font-extrabold ${
                          metric.muscleDeltaKg >= 0 ? 'text-[#059669]' : 'text-[#DC2626]'
                        }`}
                      >
                        {metric.muscleDeltaKg >= 0 ? (
                          <TrendingUp className="h-3 w-3" />
                        ) : (
                          <TrendingDown className="h-3 w-3" />
                        )}
                        {metric.muscleDeltaKg > 0 ? `+${metric.muscleDeltaKg}` : metric.muscleDeltaKg}
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <div className="mt-4 border border-dashed border-slate-300 bg-[#F8FAFC] p-4 text-center text-xs text-slate-600">
                  Chưa có bản ghi InBody. Cập nhật lần đo đầu tiên để theo dõi tiến bộ!
                </div>
              )}
            </div>

            <div className="mt-3 flex items-center justify-between border-t border-slate-200 pt-2.5 text-[11px]">
              <span className="font-medium text-slate-500">
                {metric ? `Đo gần nhất: ${metric.latest.date} • BMI ${metric.latest.bmi}` : 'Đồng bộ tự động với HLV'}
              </span>
              <Link
                href="/member/progress"
                className="px-2 py-1 font-extrabold uppercase text-[#0A0A0A] hover:text-[#FF5500]"
              >
                + CẬP NHẬT
              </Link>
            </div>
          </section>
        </div>
        </ScrollRevealSection>

        {/* Row 3 (Chained Scroll-to-Load): Dual Timeline (Studio Classes + PT 1:1 Bookings) & VIP Shortcuts */}
        <ScrollRevealSection
          surface="light"
          enabled={row2Revealed}
          gateLabel="CUỘN TIẾP ĐỂ XEM LỊCH ĐẶT CHỖ & ĐẶC QUYỀN HỘI VIÊN"
        >
        <div className="grid gap-6 lg:grid-cols-12">
          <section className="fc-card flex flex-col justify-between border-t-[4px] border-t-[#2563EB] p-6 lg:col-span-7">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3.5">
                <div className="inline-flex flex-wrap gap-2.5 text-[11px] font-extrabold uppercase">
                  <button
                    type="button"
                    onClick={() => setScheduleTab('CLASSES')}
                    className={`inline-flex items-center gap-1.5 border border-[#0A0A0A] px-3.5 py-2 transition ${
                      scheduleTab === 'CLASSES'
                        ? 'bg-[#2563EB] text-white'
                        : 'bg-white text-slate-700 hover:bg-[#F1F5F9]'
                    }`}
                  >
                    <CalendarCheck2 className="h-3.5 w-3.5" />
                    LỚP STUDIO ({upcomingClasses.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setScheduleTab('PT')}
                    className={`inline-flex items-center gap-1.5 border border-[#0A0A0A] px-3.5 py-2 transition ${
                      scheduleTab === 'PT'
                        ? 'bg-[#FF5500] text-[#0A0A0A]'
                        : 'bg-white text-slate-700 hover:bg-[#F1F5F9]'
                    }`}
                  >
                    <CalendarClock className="h-3.5 w-3.5" />
                    LỊCH PT 1:1 ({upcomingPts.length})
                  </button>
                </div>

                <Link
                  href={scheduleTab === 'CLASSES' ? '/member/classes' : '/member/trainers'}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-extrabold uppercase text-[#0A0A0A] hover:text-[#FF5500]"
                >
                  {scheduleTab === 'CLASSES' ? 'Đặt thêm lớp' : 'Quản lý lịch PT'}{' '}
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              {scheduleTab === 'CLASSES' ? (
                <div className="mt-4 divide-y divide-slate-200">
                  {upcomingClasses.length === 0 ? (
                    <div className="border border-dashed border-slate-300 bg-[#F8FAFC] p-6 text-center text-xs text-slate-600">
                      <p className="font-bold text-[#0A0A0A]">
                        Bạn chưa giữ chỗ lớp nhóm nào trong tuần này.
                      </p>
                      <Link
                        href="/member/classes"
                        className="mt-3 inline-flex items-center gap-1.5 bg-[#2563EB] px-4 py-2 text-[11px] font-extrabold uppercase text-white transition hover:bg-[#1D4ED8]"
                      >
                        XEM LỊCH LỚP NGAY <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  ) : (
                    upcomingClasses.map((b) => (
                      <div
                        key={b.id}
                        className="flex flex-wrap items-center justify-between gap-3 py-3.5"
                      >
                        <div>
                          <p className="text-sm font-extrabold uppercase text-[#0A0A0A]">
                            {b.className}{' '}
                            <span className="font-mono text-xs font-semibold text-[#2563EB]">
                              • {b.room}
                            </span>
                          </p>
                          <p className="mt-0.5 text-xs font-medium text-slate-600">
                            HLV {b.trainerName} • {new Date(b.startsAt).toLocaleString('vi-VN')}
                          </p>
                        </div>
                        <span
                          className={`px-2.5 py-1 text-[11px] font-extrabold uppercase text-white ${
                            b.status === 'BOOKED' ? 'bg-[#166534]' : 'bg-[#B53800]'
                          }`}
                        >
                          {b.status === 'BOOKED' ? 'ĐÃ GIỮ CHỖ' : b.status}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              ) : (
                <div className="mt-4 divide-y divide-slate-200">
                  {upcomingPts.length === 0 ? (
                    <div className="border border-dashed border-slate-300 bg-[#F8FAFC] p-6 text-center text-xs text-slate-600">
                      <p className="font-bold text-[#0A0A0A]">
                        Bạn chưa có lịch hẹn PT 1:1 sắp tới.
                      </p>
                      <Link
                        href="/member/trainers"
                        className="mt-3 inline-flex items-center gap-1.5 bg-[#FF5500] px-4 py-2 text-[11px] font-extrabold uppercase text-[#0A0A0A] transition hover:bg-[#E04B00]"
                      >
                        ĐẶT LỊCH PT 1:1 NGAY <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  ) : (
                    upcomingPts.map((pt) => (
                      <div
                        key={pt.id}
                        className="flex flex-wrap items-center justify-between gap-3 py-3.5"
                      >
                        <div>
                          <p className="text-sm font-extrabold uppercase text-[#0A0A0A]">
                            HLV {pt.trainerName}{' '}
                            <span className="font-mono text-xs font-semibold text-[#FF5500]">
                              • {pt.durationMin} phút
                            </span>
                          </p>
                          <p className="mt-0.5 text-xs font-medium text-slate-600">
                            {new Date(pt.scheduledAt).toLocaleString('vi-VN')} • {pt.branchName}
                          </p>
                        </div>
                        <span
                          className={`px-2.5 py-1 text-[11px] font-extrabold uppercase ${
                            pt.status === 'CONFIRMED'
                              ? 'bg-[#166534] text-white'
                              : 'bg-[#FF5500] text-[#0A0A0A]'
                          }`}
                        >
                          {pt.status === 'CONFIRMED' ? 'ĐÃ XÁC NHẬN' : 'CHỜ HLV DUYỆT'}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </section>

          {/* Right: VIP Promo & Colorful Quick Shortcuts */}
          <section className="flex flex-col justify-between gap-4 lg:col-span-5">
            <div className="border-2 border-[#0A0A0A] bg-[#0A0A0A] p-5 text-white shadow-[5px_5px_0px_#FF5500]">
              <div className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-widest text-[#F59E0B]">
                <Sparkles className="h-3.5 w-3.5" /> ĐẶC QUYỀN HỘI VIÊN FITCORE
              </div>
              <p className="mt-2 text-lg font-extrabold uppercase tracking-tight">
                GIẢM 20% KHI GIA HẠN VỚI MÃ <span className="text-[#FF5500]">FITCORE20</span>
              </p>
              <p className="mt-1 text-xs text-zinc-400">
                Áp dụng ngay tại bước thanh toán cho gói Tháng, Quý, Năm và PT 1:1.
              </p>
              <Link
                href="/member/vouchers"
                className="mt-4 inline-flex items-center gap-2 bg-[#FF5500] px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#0A0A0A] transition hover:bg-[#E04B00]"
              >
                MỞ VÍ VOUCHER NGAY <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <Link
                href="/member/trainers"
                className="fc-card flex flex-col justify-between border-t-[3px] border-t-[#FF5500] p-3.5"
              >
                <span className="flex h-8 w-8 items-center justify-center bg-[#FF5500] text-[#0A0A0A]">
                  <Dumbbell className="h-4 w-4" />
                </span>
                <p className="mt-3 text-[11px] font-extrabold uppercase leading-tight text-[#0A0A0A]">
                  Đặt lịch PT 1:1
                </p>
              </Link>

              <Link
                href="/member/profile"
                className="fc-card flex flex-col justify-between border-t-[3px] border-t-[#2563EB] p-3.5"
              >
                <span className="flex h-8 w-8 items-center justify-center bg-[#2563EB] text-white">
                  <User className="h-4 w-4" />
                </span>
                <p className="mt-3 text-[11px] font-extrabold uppercase leading-tight text-[#0A0A0A]">
                  Gói &amp; Bảo lưu
                </p>
              </Link>

              <Link
                href="/member/billing"
                className="fc-card flex flex-col justify-between border-t-[3px] border-t-[#059669] p-3.5"
              >
                <span className="flex h-8 w-8 items-center justify-center bg-[#059669] text-white">
                  <CreditCard className="h-4 w-4" />
                </span>
                <p className="mt-3 text-[11px] font-extrabold uppercase leading-tight text-[#0A0A0A]">
                  Hóa đơn &amp; Bill
                </p>
              </Link>
            </div>
          </section>
        </div>
        </ScrollRevealSection>
      </main>
    </div>
  );
}
