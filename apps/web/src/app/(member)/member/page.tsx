'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Bell, Check, CheckCheck, QrCode, User } from 'lucide-react';
import type { ApiResponse } from '@gympilot/shared';
import { apiClient } from '@/lib/api';
import { toast } from '@/lib/toast';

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

interface NotificationItem {
  id: string;
  title: string;
  content: string;
  isRead: boolean;
  sentAt?: string;
}

export default function MemberOverviewPage() {
  const [me, setMe] = useState<PortalMeData | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  useEffect(() => {
    void apiClient
      .get<ApiResponse<PortalMeData>>('/portal/member-overview')
      .then((res) => {
        if (res.data.success) setMe(res.data.data);
      })
      .catch(() => {});

    void apiClient
      .get<ApiResponse<NotificationItem[]>>('/notifications')
      .then((res) => {
        if (res.data.success) setNotifications(res.data.data);
      })
      .catch(() => {});
  }, []);

  const handleMarkRead = async (id: string) => {
    try {
      const res = await apiClient.patch<ApiResponse<{ id: string; isRead: boolean }>>(
        `/notifications/${id}/read`
      );
      if (res.data.success) {
        setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
        toast.info('Đã đánh dấu đã đọc');
      }
    } catch {
      toast.error('Không thể cập nhật thông báo');
    }
  };

  const handleMarkAllRead = async () => {
    try {
      const res = await apiClient.patch<ApiResponse<{ updatedCount: number }>>(
        '/notifications/read-all'
      );
      if (res.data.success) {
        setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
        toast.success('Đã đọc tất cả thông báo');
      }
    } catch {
      toast.error('Không thể cập nhật thông báo');
    }
  };

  const displayName = me?.user?.fullName?.toUpperCase() ?? 'HỘI VIÊN FITCORE';
  const active = me?.activeMembership;
  const activePt = me?.activePtMembership;
  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const activeQr = me?.dynamicQrToken ?? me?.qrToken ?? null;
  const qrUrl = activeQr
    ? `https://api.qrserver.com/v1/create-qr-code/?size=140x140&margin=4&data=${encodeURIComponent(activeQr)}`
    : '';

  return (
    <div className="flex flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E4E4E7] bg-white px-6 py-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            MEMBER PORTAL / TỔNG QUAN
          </p>
          <h1 className="text-2xl font-extrabold uppercase tracking-tight text-[#0A0A0A]">
            XIN CHÀO, {displayName}
          </h1>
        </div>
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 items-center gap-1.5 border border-[#E4E4E7] bg-white px-3 text-xs font-bold text-zinc-700">
            <Bell className="h-4 w-4 text-[#FF5500]" />
            <span>{unreadCount}</span>
          </div>
          <Link
            href="/member/profile"
            aria-label="Hồ sơ cá nhân"
            className="flex h-9 w-9 items-center justify-center bg-[#0A0A0A] text-white transition hover:bg-[#FF5500]"
          >
            <User className="h-4 w-4" />
          </Link>
        </div>
      </header>

      <main className="space-y-6 p-6">
        {/* 4 Top KPI Cards */}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="border border-[#E4E4E7] border-t-[3px] border-t-[#FF5500] bg-white p-5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
              GÓI HIỆN TẠI
            </p>
            <p className="mt-2 text-xl font-extrabold uppercase tracking-tight">
              {active ? active.planName : 'CHƯA KÍCH HOẠT'}
            </p>
            <div className="mt-2 flex items-center justify-between">
              <span className="bg-[#16A34A] px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                {active?.daysLeft !== null && active?.daysLeft !== undefined
                  ? `CÒN ${active.daysLeft} NGÀY`
                  : active
                    ? 'ĐANG HOẠT ĐỘNG'
                    : 'ĐĂNG KÝ NGAY'}
              </span>
              <Link href="/checkout" className="text-xs font-bold text-zinc-600 hover:text-[#FF5500]">
                Gia hạn →
              </Link>
            </div>
            {activePt && (
              <div className="mt-2.5 flex items-center justify-between border border-[#0A0A0A] bg-[#0A0A0A] px-2.5 py-1 text-[10px] font-extrabold uppercase text-white">
                <span className="truncate">{activePt.planName}</span>
                <span className="shrink-0 font-mono text-[#FF5500]">
                  PT 1:1: CÒN {activePt.sessionsLeft} BUỔI
                </span>
              </div>
            )}
          </div>

          <div className="border border-[#E4E4E7] border-t-[3px] border-t-[#FF5500] bg-white p-5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
              TỔNG LƯỢT CHECK-IN
            </p>
            <p className="mt-2 text-3xl font-extrabold tabular-nums">
              {me?.totalCheckIns ?? 0} <span className="text-sm font-semibold text-zinc-400">lượt</span>
            </p>
            <div className="mt-3 flex items-center justify-between text-xs">
              <span className="text-zinc-500">
                {active?.sessionsLeft !== null && active?.sessionsLeft !== undefined
                  ? `Còn lại ${active.sessionsLeft} buổi tập`
                  : 'Không giới hạn lượt tập'}
              </span>
              <Link href="/member/profile" className="font-bold text-zinc-700 hover:text-[#FF5500]">
                Lịch sử →
              </Link>
            </div>
          </div>

          <div className="border border-[#E4E4E7] border-t-[3px] border-t-[#FF5500] bg-white p-5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
              VÍ VOUCHER KHẢ DỤNG
            </p>
            <p className="mt-2 text-3xl font-extrabold tabular-nums">
              {me?.availableVouchers ?? 0}{' '}
              <span className="text-sm font-semibold text-zinc-400">Voucher</span>
            </p>
            <div className="mt-3 flex items-center justify-between text-xs">
              <span className="text-zinc-500">Áp dụng khi thanh toán</span>
              <Link href="/member/vouchers" className="font-bold uppercase text-[#FF5500]">
                MỞ VÍ →
              </Link>
            </div>
          </div>

          <Link
            href="/member/profile"
            className="flex flex-col justify-between border border-[#E4E4E7] border-t-[3px] border-t-[#0A0A0A] bg-white p-5 transition hover:border-[#FF5500]"
          >
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                MÃ QR CHECK-IN
              </p>
              <span className="text-[10px] font-bold uppercase text-[#FF5500]">PHÓNG TO →</span>
            </div>
            <div className="mt-2 flex items-center gap-3">
              {qrUrl ? (
                <img
                  src={qrUrl}
                  alt="QR Check-in"
                  className="h-14 w-14 shrink-0 border border-[#E4E4E7] bg-white object-contain"
                />
              ) : (
                <QrCode className="h-14 w-14 shrink-0 text-[#0A0A0A]" />
              )}
              <div className="overflow-hidden text-left text-xs">
                <p className="truncate font-mono font-bold">
                  {me?.dynamicQrToken ? 'QR ĐỘNG 60S ĐANG BẬT' : me?.qrToken ?? '—'}
                </p>
                <p className="truncate text-zinc-500">{me?.homeBranch?.name ?? 'FitCore Studio'}</p>
              </div>
            </div>
          </Link>
        </div>

        {/* Bottom 2-Column Notifications & Upcoming Bookings */}
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="border border-[#E4E4E7] bg-white p-6 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-extrabold uppercase tracking-tight">
                THÔNG BÁO MỚI NHẤT
              </h2>
              {unreadCount > 0 && (
                <div className="flex items-center gap-2">
                  <span className="bg-[#FF5500] px-2 py-0.5 text-[10px] font-extrabold uppercase text-white">
                    {unreadCount} CHƯA ĐỌC
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleMarkAllRead()}
                    className="inline-flex items-center gap-1 border border-[#0A0A0A] px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-[#0A0A0A] transition hover:bg-[#0A0A0A] hover:text-white"
                  >
                    <CheckCheck className="h-3 w-3" /> ĐỌC TẤT CẢ
                  </button>
                </div>
              )}
            </div>
            <div className="mt-4 divide-y divide-[#E4E4E7]">
              {notifications.length === 0 ? (
                <p className="py-6 text-xs text-zinc-500">Chưa có thông báo mới.</p>
              ) : (
                notifications.map((n) => (
                  <div
                    key={n.id}
                    className={`flex items-start justify-between gap-4 py-3.5 ${
                      n.isRead ? 'opacity-65' : ''
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        {!n.isRead && <span className="h-2 w-2 shrink-0 bg-[#FF5500]" />}
                        <p className="text-sm font-bold">{n.title}</p>
                      </div>
                      <p className="mt-1 text-xs text-zinc-600">{n.content}</p>
                    </div>
                    {!n.isRead ? (
                      <button
                        type="button"
                        onClick={() => void handleMarkRead(n.id)}
                        className="inline-flex shrink-0 items-center gap-1 border border-[#E4E4E7] px-2.5 py-1.5 text-[10px] font-bold uppercase text-zinc-700 transition hover:border-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-white"
                      >
                        <Check className="h-3 w-3" /> Đã đọc
                      </button>
                    ) : (
                      <span className="shrink-0 text-[10px] font-bold uppercase text-zinc-400">
                        ĐÃ XEM
                      </span>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="flex flex-col justify-between border border-[#E4E4E7] bg-white p-6 lg:col-span-5">
            <div>
              <h2 className="text-base font-extrabold uppercase tracking-tight">
                LỊCH LỚP ĐÃ ĐẶT
              </h2>
              <div className="mt-4 divide-y divide-[#E4E4E7]">
                {(me?.upcomingBookings ?? []).length === 0 ? (
                  <div className="py-4 text-xs text-zinc-500">
                    Bạn chưa đặt lịch lớp nào.{' '}
                    <Link href="/member/classes" className="font-bold text-[#FF5500]">
                      Đặt lớp ngay →
                    </Link>
                  </div>
                ) : (
                  me!.upcomingBookings.map((b) => (
                    <div key={b.id} className="flex items-center justify-between py-3.5">
                      <div>
                        <p className="text-sm font-bold">
                          {b.className} • {b.room}
                        </p>
                        <p className="text-xs text-zinc-500">
                          {b.trainerName} • {new Date(b.startsAt).toLocaleString('vi-VN')}
                        </p>
                      </div>
                      <span className="bg-[#0A0A0A] px-2.5 py-1 text-[10px] font-bold uppercase text-white">
                        {b.status}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="mt-6 flex items-center justify-between bg-[#0A0A0A] p-4 text-white">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-400">
                  ƯU ĐÃI THÀNH VIÊN
                </p>
                <p className="text-base font-extrabold uppercase">GIẢM 20% VỚI FITCORE20</p>
              </div>
              <Link
                href="/member/vouchers"
                className="bg-[#FF5500] px-3 py-2 text-[11px] font-bold uppercase text-white hover:bg-[#E04B00]"
              >
                NHẬN MÃ →
              </Link>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
