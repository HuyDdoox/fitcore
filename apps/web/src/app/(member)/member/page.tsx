'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  Activity,
  ArrowRight,
  CalendarCheck2,
  CreditCard,
  Dumbbell,
  Flame,
  QrCode,
  Sparkles,
  Ticket,
  User,
} from 'lucide-react';
import type { ApiResponse } from '@gympilot/shared';
import { NotificationBell } from '@/components/notifications/NotificationBell';
import { apiClient } from '@/lib/api';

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
    daysLeft: number | null;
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
  upcomingBookings: Array<{
    id: string;
    status: string;
    className: string;
    room: string;
    trainerName: string;
    startsAt: string;
  }>;
}

export default function MemberOverviewPage() {
  const [me, setMe] = useState<PortalMeData | null>(null);

  useEffect(() => {
    void apiClient
      .get<ApiResponse<PortalMeData>>('/portal/member-overview')
      .then((res) => {
        if (res.data.success) setMe(res.data.data);
      })
      .catch(() => {});
  }, []);

  const displayName = me?.user?.fullName?.toUpperCase() ?? 'HỘI VIÊN FITCORE';
  const active = me?.activeMembership;
  const activePt = me?.activePtMembership;
  const activeQr = me?.dynamicQrToken ?? me?.qrToken ?? null;
  const qrUrl = activeQr
    ? `https://api.qrserver.com/v1/create-qr-code/?size=140x140&margin=4&data=${encodeURIComponent(activeQr)}`
    : '';

  return (
    <div className="flex flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b-2 border-[#0A0A0A] bg-white px-6 py-4">
        <div>
          <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#FF5500]">
            MEMBER PORTAL / TỔNG QUAN TẬP LUYỆN
          </p>
          <h1 className="text-2xl font-extrabold uppercase tracking-tight text-[#0A0A0A]">
            XIN CHÀO, {displayName}
          </h1>
        </div>
        <div className="flex items-center gap-2.5">
          <NotificationBell variant="light" />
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
        {/* 4 High-Contrast Athletic Editorial KPI Cards */}
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
          {/* KPI 1: Obsidian Hero Membership Card */}
          <div className="fc-kpi-hero flex flex-col justify-between p-5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  GÓI HIỆN TẠI
                </p>
                <span className="flex h-7 w-7 items-center justify-center bg-[#FF5500] text-white">
                  <Flame className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-2 text-xl font-extrabold uppercase tracking-tight text-white">
                {active ? active.planName : 'CHƯA KÍCH HOẠT'}
              </p>
            </div>

            <div className="mt-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="bg-[#10B981] px-2 py-0.5 text-[10px] font-extrabold uppercase text-[#0A0A0A]">
                  {active?.daysLeft !== null && active?.daysLeft !== undefined
                    ? `CÒN ${active.daysLeft} NGÀY`
                    : active
                      ? 'ĐANG HOẠT ĐỘNG'
                      : 'ĐĂNG KÝ NGAY'}
                </span>
                <Link
                  href="/checkout"
                  className="text-xs font-extrabold uppercase text-[#FF5500] hover:underline"
                >
                  Gia hạn →
                </Link>
              </div>
              {activePt && (
                <div className="flex items-center justify-between border border-[#262626] bg-[#161616] px-2.5 py-1.5 text-[10px] font-extrabold uppercase text-white">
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
                Lịch sử →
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
              <span className="bg-[#059669]/12 px-2 py-0.5 text-[10px] font-extrabold uppercase text-[#059669]">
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
                <p className="inline-flex items-center gap-1.5 font-mono font-extrabold text-[#059669]">
                  <span className="h-2 w-2 bg-[#059669]" />
                  {me?.dynamicQrToken ? 'QR ĐỘNG 60S' : me?.qrToken ?? '—'}
                </p>
                <p className="mt-0.5 truncate font-semibold text-slate-600">
                  {me?.homeBranch?.name ?? 'FitCore Studio'}
                </p>
              </div>
            </div>
          </Link>
        </div>

        {/* Bottom 2-Column Athletic Action Workspace (Notifications moved to top Bell Popover) */}
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left: Upcoming Studio Classes */}
          <section className="fc-card flex flex-col justify-between border-t-[4px] border-t-[#2563EB] p-6 lg:col-span-7">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3.5">
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center bg-[#2563EB] text-white">
                    <CalendarCheck2 className="h-4 w-4" />
                  </span>
                  <div>
                    <h2 className="text-base font-extrabold uppercase tracking-tight text-[#0A0A0A]">
                      LỊCH LỚP STUDIO ĐÃ ĐẶT
                    </h2>
                    <p className="text-[11px] font-medium text-slate-500">
                      Thông báo xác nhận &amp; nhắc lịch hiển thị tại biểu tượng Chuông phía trên
                    </p>
                  </div>
                </div>
                <Link
                  href="/member/classes"
                  className="inline-flex items-center gap-1 border border-[#2563EB] bg-[#2563EB]/10 px-3 py-1.5 text-[11px] font-extrabold uppercase text-[#2563EB] transition hover:bg-[#2563EB] hover:text-white"
                >
                  ĐẶT THÊM LỚP <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              <div className="mt-4 divide-y divide-slate-200">
                {(me?.upcomingBookings ?? []).length === 0 ? (
                  <div className="border border-dashed border-slate-300 bg-[#F8FAFC] p-6 text-center text-xs text-slate-600">
                    <p className="font-bold text-[#0A0A0A]">
                      Bạn chưa giữ chỗ lớp nhóm nào trong tuần này.
                    </p>
                    <p className="mt-1">
                      Khám phá hơn 25+ ca Yoga, Pilates, HIIT và Boxing Studio đang mở đặt chỗ.
                    </p>
                    <Link
                      href="/member/classes"
                      className="mt-3 inline-flex items-center gap-1.5 bg-[#2563EB] px-4 py-2 text-[11px] font-extrabold uppercase text-white transition hover:bg-[#1D4ED8]"
                    >
                      XEM LỊCH LỚP NGAY <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                ) : (
                  me!.upcomingBookings.map((b) => (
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
                        className={`px-2.5 py-1 text-[10px] font-extrabold uppercase text-white ${
                          b.status === 'BOOKED' ? 'bg-[#059669]' : 'bg-[#D97706]'
                        }`}
                      >
                        {b.status === 'BOOKED' ? 'ĐÃ GIỮ CHỖ' : b.status}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </section>

          {/* Right: VIP Promo & Colorful Quick Shortcuts */}
          <section className="flex flex-col justify-between gap-4 lg:col-span-5">
            <div className="border-2 border-[#0A0A0A] bg-[#0A0A0A] p-5 text-white shadow-[5px_5px_0px_#FF5500]">
              <div className="flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-widest text-[#F59E0B]">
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
                className="mt-4 inline-flex items-center gap-2 bg-[#FF5500] px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-[#E04B00]"
              >
                MỞ VÍ VOUCHER NGAY <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <Link
                href="/member/trainers"
                className="fc-card flex flex-col justify-between border-t-[3px] border-t-[#FF5500] p-3.5"
              >
                <span className="flex h-8 w-8 items-center justify-center bg-[#FF5500] text-white">
                  <Dumbbell className="h-4 w-4" />
                </span>
                <p className="mt-3 text-[11px] font-extrabold uppercase leading-tight text-[#0A0A0A]">
                  Đặt lịch PT 1:1
                </p>
              </Link>

              <Link
                href="/member/progress"
                className="fc-card flex flex-col justify-between border-t-[3px] border-t-[#2563EB] p-3.5"
              >
                <span className="flex h-8 w-8 items-center justify-center bg-[#2563EB] text-white">
                  <Activity className="h-4 w-4" />
                </span>
                <p className="mt-3 text-[11px] font-extrabold uppercase leading-tight text-[#0A0A0A]">
                  Chỉ số InBody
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
      </main>
    </div>
  );
}
