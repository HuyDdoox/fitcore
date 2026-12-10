'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Banknote, Check, Star, X } from 'lucide-react';
import type { ApiResponse } from '@gympilot/shared';
import { NotificationBell } from '@/components/notifications/NotificationBell';
import { LuxuryStageEntrance, ScrollRevealSection } from '@/components/ui/ScrollRevealSection';
import { apiClient } from '@/lib/api';
import { toast } from '@/lib/toast';
import { formatVnd } from '@/lib/utils';

interface TrainerCommissionResponse {
  totals: {
    totalCompletedSessions: number;
    totalConfirmedSessions: number;
    totalGrossRevenue: number;
    totalCommissionAmount: number;
    commissionRate: number;
  };
}

interface TrainerOverviewData {
  trainer: {
    id: string;
    fullName: string;
    email: string;
    specialty: string;
    branchName: string;
  } | null;
  stats: {
    upcomingClasses: number;
    pendingPtBookings: number;
    confirmedPtBookings: number;
    totalClients: number;
    avgRating: number | null;
    reviewCount: number;
  };
  pendingPtList: Array<{
    id: string;
    memberId: string;
    memberName: string;
    memberPhone: string | null;
    scheduledAt: string;
    durationMin: number;
    note: string | null;
    status: string;
  }>;
  upcomingSessions: Array<{
    id: string;
    className: string;
    category: string;
    room: string;
    startsAt: string;
    endsAt: string;
    capacity: number;
    bookedCount: number;
  }>;
}

export default function TrainerOverviewPage() {
  const [busyId, setBusyId] = useState<string | null>(null);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['trainer-overview'],
    queryFn: async () => {
      const res = await apiClient.get<ApiResponse<TrainerOverviewData>>('/trainer/overview');
      return res.data.success ? res.data.data : null;
    },
    retry: false,
  });

  const { data: commissionData } = useQuery({
    queryKey: ['trainer-own-commission'],
    queryFn: async () => {
      const res = await apiClient.get<ApiResponse<TrainerCommissionResponse>>(
        '/reports/trainer-commissions'
      );
      return res.data.success ? res.data.data.totals : null;
    },
    retry: false,
  });

  const handleQuickPt = async (id: string, status: 'CONFIRMED' | 'CANCELLED') => {
    setBusyId(id);
    try {
      await apiClient.patch(`/trainer/pt-bookings/${id}/status`, { status });
      toast.success(
        status === 'CONFIRMED' ? 'Đã xác nhận lịch PT!' : 'Đã từ chối lịch PT',
        'Hệ thống đã gửi thông báo tự động tới hội viên.'
      );
      await refetch();
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể cập nhật trạng thái lịch hẹn.';
      toast.error('Thao tác thất bại', msg);
    } finally {
      setBusyId(null);
    }
  };

  const stats = data?.stats;

  return (
    <div className="flex flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b-2 border-[#0A0A0A] bg-white px-6 py-4">
        <div>
          <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#FF5500]">
            TRAINER PORTAL / TỔNG QUAN CA DẠY
          </p>
          <h1 className="text-2xl font-extrabold uppercase tracking-tight text-[#0A0A0A]">
            XIN CHÀO, {data?.trainer?.fullName?.toUpperCase() ?? 'HUẤN LUYỆN VIÊN'}
          </h1>
        </div>
        <div className="flex items-center gap-2.5 text-xs">
          <span className="border border-slate-300 bg-[#E8ECF2] px-3 py-2 font-extrabold uppercase text-slate-800">
            {data?.trainer?.branchName ?? 'FITCORE STUDIO'}
          </span>
          <NotificationBell variant="light" viewport="desktop-only" />
        </div>
      </header>

      <main className="space-y-6 p-6">
        {isLoading ? (
          <div className="border border-slate-300 bg-white p-8 text-xs font-bold uppercase tracking-widest text-slate-500">
            ĐANG TẢI DỮ LIỆU CA DẠY...
          </div>
        ) : (
          <>
            {/* Stage 1: 4 High-Contrast Athletic KPI Cards + PT 1:1 Commission Strip */}
            <LuxuryStageEntrance className="space-y-6">
            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
              <div className="fc-kpi-hero p-5">
                <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  LỊCH PT 1:1 CHỜ DUYỆT
                </p>
                <p className="mt-2 text-3xl font-extrabold tabular-nums text-[#FF5500]">
                  {stats?.pendingPtBookings ?? 0}{' '}
                  <span className="text-sm font-semibold text-zinc-400">yêu cầu</span>
                </p>
                <p className="mt-3 text-xs text-zinc-300">
                  Đã xác nhận sắp tới: <strong className="text-white">{stats?.confirmedPtBookings ?? 0}</strong> buổi
                </p>
              </div>

              <div className="fc-card border-t-[4px] border-t-[#2563EB] p-5">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
                  LỚP NHÓM PHỤ TRÁCH
                </p>
                <p className="mt-2 text-3xl font-extrabold tabular-nums text-[#0A0A0A]">
                  {stats?.upcomingClasses ?? 0}{' '}
                  <span className="text-sm font-semibold text-slate-500">buổi</span>
                </p>
                <Link
                  href="/trainer/classes"
                  className="mt-3 inline-flex items-center gap-1 text-xs font-extrabold uppercase text-[#2563EB] hover:underline"
                >
                  Điểm danh Roster <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              <div className="fc-card border-t-[4px] border-t-[#059669] p-5">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
                  HỌC VIÊN PT ĐANG THEO
                </p>
                <p className="mt-2 text-3xl font-extrabold tabular-nums text-[#0A0A0A]">
                  {stats?.totalClients ?? 0}{' '}
                  <span className="text-sm font-semibold text-slate-500">hội viên</span>
                </p>
                <Link
                  href="/trainer/clients"
                  className="mt-3 inline-flex items-center gap-1 text-xs font-extrabold uppercase text-[#059669] hover:underline"
                >
                  Xem InBody học viên <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              <div className="fc-card border-t-[4px] border-t-[#D97706] p-5">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
                  ĐÁNH GIÁ TỪ HỌC VIÊN
                </p>
                <p className="mt-2 flex items-center gap-1.5 text-3xl font-extrabold tabular-nums text-[#0A0A0A]">
                  <Star className="h-6 w-6 fill-[#D97706] text-[#D97706]" />
                  {stats?.avgRating !== null && stats?.avgRating !== undefined ? stats.avgRating : '—'}
                </p>
                <Link
                  href="/trainer/profile"
                  className="mt-3 inline-flex items-center gap-1 text-xs font-extrabold uppercase text-[#D97706] hover:underline"
                >
                  {stats?.reviewCount ?? 0} lượt đánh giá →
                </Link>
              </div>
            </div>

            {/* Trainer PT 1:1 Commission Summary Strip */}
            <section className="grid gap-4 border border-[#0A0A0A] bg-[#0A0A0A] p-5 text-white sm:grid-cols-3">
              <div className="border-l-[3px] border-[#FF5500] pl-4">
                <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  <Banknote className="h-3.5 w-3.5 text-[#FF5500]" />
                  BUỔI PT 1:1 ĐÃ HOÀN THÀNH
                </p>
                <p className="mt-1.5 text-2xl font-extrabold tabular-nums">
                  {commissionData?.totalCompletedSessions ?? 0}{' '}
                  <span className="text-xs font-semibold text-zinc-400">buổi</span>
                </p>
              </div>
              <div className="border-l-[3px] border-[#262626] pl-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  DOANH THU DẠY PT 1:1
                </p>
                <p className="mt-1.5 text-2xl font-extrabold tabular-nums">
                  {formatVnd(commissionData?.totalGrossRevenue ?? 0)}
                </p>
              </div>
              <div className="border-l-[3px] border-[#16A34A] pl-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  HOA HỒNG THỰC NHẬN (35%)
                </p>
                <p className="mt-1.5 text-2xl font-extrabold tabular-nums text-[#FF5500]">
                  {formatVnd(commissionData?.totalCommissionAmount ?? 0)}
                </p>
              </div>
            </section>
            </LuxuryStageEntrance>

            {/* Stage 2 (Scroll-to-Load): Pending PT Requests & Upcoming Group Classes */}
            <ScrollRevealSection
              surface="light"
              gateLabel="CUỘN XUỐNG ĐỂ XEM YÊU CẦU PT 1:1 & LỚP NHÓM SẮP DẠY"
            >
            <div className="grid gap-6 lg:grid-cols-12">
              {/* Quick-Approve Pending PT Requests */}
              <section className="border border-[#E4E4E7] bg-white p-6 lg:col-span-7">
                <div className="flex items-center justify-between border-b border-[#E4E4E7] pb-3">
                  <h2 className="text-base font-extrabold uppercase tracking-tight">
                    YÊU CẦU PT 1:1 CHỜ XÁC NHẬN
                  </h2>
                  <Link
                    href="/trainer/pt-bookings"
                    className="text-xs font-bold uppercase text-[#FF5500] hover:underline"
                  >
                    Xem tất cả →
                  </Link>
                </div>

                {(data?.pendingPtList ?? []).length === 0 ? (
                  <p className="py-8 text-xs text-zinc-500">
                    Không có yêu cầu PT 1:1 nào đang chờ duyệt.
                  </p>
                ) : (
                  <div className="mt-4 divide-y divide-[#E4E4E7]">
                    {data!.pendingPtList.map((pt) => (
                      <div
                        key={pt.id}
                        className="flex flex-wrap items-center justify-between gap-4 py-4"
                      >
                        <div>
                          <p className="text-sm font-extrabold uppercase">{pt.memberName}</p>
                          <p className="mt-0.5 text-xs text-zinc-600">
                            {new Date(pt.scheduledAt).toLocaleString('vi-VN')} • {pt.durationMin} phút
                            {pt.memberPhone ? ` • ${pt.memberPhone}` : ''}
                          </p>
                          {pt.note && (
                            <p className="mt-1 text-xs italic text-zinc-500">Ghi chú: {pt.note}</p>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busyId === pt.id}
                            onClick={() => void handleQuickPt(pt.id, 'CONFIRMED')}
                            className="inline-flex items-center gap-1 bg-[#16A34A] px-3.5 py-2 text-[11px] font-extrabold uppercase text-white transition hover:bg-[#15803D] disabled:opacity-50"
                          >
                            <Check className="h-3.5 w-3.5" /> XÁC NHẬN
                          </button>
                          <button
                            type="button"
                            disabled={busyId === pt.id}
                            onClick={() => void handleQuickPt(pt.id, 'CANCELLED')}
                            className="inline-flex items-center gap-1 border border-[#0A0A0A] px-3 py-2 text-[11px] font-bold uppercase transition hover:bg-[#0A0A0A] hover:text-white disabled:opacity-50"
                          >
                            <X className="h-3.5 w-3.5" /> TỪ CHỐI
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Upcoming Assigned Group Classes */}
              <section className="border border-[#E4E4E7] bg-white p-6 lg:col-span-5">
                <div className="flex items-center justify-between border-b border-[#E4E4E7] pb-3">
                  <h2 className="text-base font-extrabold uppercase tracking-tight">
                    LỚP NHÓM SẮP DẠY
                  </h2>
                  <Link
                    href="/trainer/classes"
                    className="text-xs font-bold uppercase text-[#FF5500] hover:underline"
                  >
                    Mở điểm danh →
                  </Link>
                </div>

                {(data?.upcomingSessions ?? []).length === 0 ? (
                  <p className="py-8 text-xs text-zinc-500">
                    Bạn chưa được phân công buổi lớp nhóm nào.
                  </p>
                ) : (
                  <div className="mt-4 divide-y divide-[#E4E4E7]">
                    {data!.upcomingSessions.map((s) => (
                      <div key={s.id} className="flex items-center justify-between gap-3 py-3.5">
                        <div>
                          <p className="text-sm font-extrabold uppercase">{s.className}</p>
                          <p className="mt-0.5 text-xs text-zinc-500">
                            {s.room} • {new Date(s.startsAt).toLocaleString('vi-VN')}
                          </p>
                        </div>
                        <span className="bg-[#0A0A0A] px-2.5 py-1 font-mono text-xs font-bold text-white">
                          {s.bookedCount}/{s.capacity}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
            </ScrollRevealSection>
          </>
        )}
      </main>
    </div>
  );
}
