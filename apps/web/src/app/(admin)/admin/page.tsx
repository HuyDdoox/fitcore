'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { Activity, Building2, CreditCard, Download, FileText, Flame, Search, Ticket, User } from 'lucide-react';
import type { ApiResponse } from '@gympilot/shared';
import { NotificationBell } from '@/components/notifications/NotificationBell';
import { LuxuryStageEntrance, ScrollRevealSection } from '@/components/ui/ScrollRevealSection';
import { useAdminBranchStore } from '@/lib/admin-branch-store';
import { apiClient } from '@/lib/api';
import { formatPaymentStatusLabel } from '@/lib/display-labels';
import { useRealtimeListener } from '@/lib/realtime-sync';
import { formatVnd } from '@/lib/utils';

const AdminPlanBarChart = dynamic(
  () => import('@/components/charts/AdminPlanBarChart').then((m) => m.AdminPlanBarChart),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full items-center justify-center bg-[#F5F5F7] font-mono text-xs font-bold uppercase text-zinc-400">
        ĐANG TẢI BIỂU ĐỒ...
      </div>
    ),
  }
);

const InvoiceDetailModal = dynamic(
  () => import('@/components/invoices/InvoiceDetailModal').then((m) => m.InvoiceDetailModal),
  { ssr: false }
);

interface OverviewData {
  branchScope: string;
  kpis: {
    totalRevenue: number;
    paidTransactions: number;
    activeSubscriptions: number;
    totalCheckIns: number;
    vouchersRedeemed: number;
  };
  planDistribution: Array<{ name: string; percent: number }>;
  branchComparison?: Array<{
    branchId: string;
    code: string;
    name: string;
    status: string;
    revenue: number;
    activeSubscriptions: number;
    checkIns: number;
    classOccupancyPct: number;
  }>;
  recentPayments?: Array<{
    id: string;
    invoiceCode: string;
    memberName: string;
    planName: string;
    finalAmount: number;
    method: string;
    status: string;
    createdAt: string;
  }>;
}

export default function AdminOverviewPage() {
  const { selectedBranchId } = useAdminBranchStore();
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [search, setSearch] = useState('');
  const [adminStage2, setAdminStage2] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [detailInvoiceId, setDetailInvoiceId] = useState<string | null>(null);

  const query =
    selectedBranchId && selectedBranchId !== 'ALL'
      ? `?branchId=${encodeURIComponent(selectedBranchId)}`
      : '';

  useEffect(() => {
    void apiClient
      .get<ApiResponse<OverviewData>>(`/reports/overview${query}`)
      .then((res) => {
        if (res.data.success) {
          setOverview(res.data.data);
          setErrorMsg(null);
        }
      })
      .catch(() => {
        setErrorMsg('Cần đăng nhập tài khoản Quản trị (SUPER_ADMIN / BRANCH_MANAGER / ACCOUNTANT) để xem số liệu.');
      });
  }, [query]);

  useRealtimeListener(['reports', 'payments', 'checkins', 'members'], () => {
    void apiClient
      .get<ApiResponse<OverviewData>>(`/reports/overview${query}`, {
        headers: { 'x-bypass-cache': '1' },
      })
      .then((res) => {
        if (res.data.success) {
          setOverview(res.data.data);
          setErrorMsg(null);
        }
      })
      .catch(() => {});
  });

  const kpis = overview?.kpis;
  const dist = overview?.planDistribution ?? [];
  const payments = (overview?.recentPayments ?? []).filter(
    (p) =>
      !search ||
      p.memberName.toLowerCase().includes(search.toLowerCase()) ||
      p.invoiceCode.toLowerCase().includes(search.toLowerCase())
  );

  const chartData = dist.map((d) => ({
    name: d.name.slice(0, 14),
    percent: d.percent,
  }));

  return (
    <div className="flex flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b-2 border-[#0A0A0A] bg-white px-6 py-4">
        <div>
          <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#FF5500]">
            ADMIN PORTAL / TỔNG QUAN ĐIỀU HÀNH
          </p>
          <h1 className="text-xl font-extrabold uppercase tracking-tight text-[#0A0A0A]">QUẢN TRỊ HỆ THỐNG</h1>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 border-2 border-[#0A0A0A] bg-white px-4 py-2 text-xs font-extrabold uppercase tracking-wider text-[#0A0A0A] transition hover:bg-[#0A0A0A] hover:text-white"
          >
            <Download className="h-3.5 w-3.5" /> XUẤT BÁO CÁO
          </button>
          <NotificationBell variant="light" viewport="desktop-only" />
          <button
            type="button"
            aria-label="Hồ sơ cá nhân quản trị"
            title="Hồ sơ cá nhân & Đổi mật khẩu"
            onClick={() => window.dispatchEvent(new CustomEvent('fitcore:open-staff-profile'))}
            className="flex h-9 w-9 items-center justify-center bg-[#0A0A0A] text-white transition hover:bg-[#FF5500]"
          >
            <User className="h-4 w-4" />
          </button>
        </div>
      </header>

      <main className="space-y-6 p-6">
        {errorMsg && (
          <div className="border border-[#FF5500] bg-[#FF5500]/10 p-4 text-xs font-bold text-[#0A0A0A]">
            {errorMsg}
          </div>
        )}

        {/* Stage 1: 4 High-Contrast Athletic KPI Cards + Distribution Chart */}
        <LuxuryStageEntrance className="space-y-6">
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
          <div className="fc-kpi-hero p-5">
            <div className="flex items-center justify-between">
              <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                TỔNG DOANH THU ĐÃ THU
              </p>
              <span className="flex h-7 w-7 items-center justify-center bg-[#FF5500] text-white">
                <CreditCard className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 text-3xl font-extrabold tabular-nums text-[#FF5500]">
              {kpis ? formatVnd(kpis.totalRevenue) : '—'}
            </p>
          </div>

          <div className="fc-card border-t-[4px] border-t-[#059669] p-5">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
                GÓI ĐANG HOẠT ĐỘNG
              </p>
              <span className="flex h-8 w-8 items-center justify-center bg-[#059669]/12 text-[#059669]">
                <Flame className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 text-3xl font-extrabold tabular-nums text-[#0A0A0A]">
              {kpis ? kpis.activeSubscriptions : '—'}
            </p>
          </div>

          <div className="fc-card border-t-[4px] border-t-[#2563EB] p-5">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
                LƯỢT CHECK-IN QR
              </p>
              <span className="flex h-8 w-8 items-center justify-center bg-[#2563EB]/12 text-[#2563EB]">
                <Activity className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 text-3xl font-extrabold tabular-nums text-[#0A0A0A]">
              {kpis ? kpis.totalCheckIns : '—'}
            </p>
          </div>

          <div className="fc-card border-t-[4px] border-t-[#D97706] p-5">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
                VOUCHER ĐÃ ĐỔI
              </p>
              <span className="flex h-8 w-8 items-center justify-center bg-[#D97706]/12 text-[#D97706]">
                <Ticket className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 text-3xl font-extrabold tabular-nums text-[#0A0A0A]">
              {kpis ? kpis.vouchersRedeemed : '—'}
            </p>
          </div>
        </div>

        {/* Distribution Chart + Breakdown */}
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="border border-[#E4E4E7] bg-white p-6 lg:col-span-8">
            <h2 className="text-base font-extrabold uppercase tracking-tight">
              TỶ TRỌNG GÓI HỘI VIÊN (%)
            </h2>
            <div className="mt-4 h-60 w-full">
              <AdminPlanBarChart data={chartData} />
            </div>
          </div>

          <div className="flex flex-col justify-between border border-[#E4E4E7] bg-white p-6 lg:col-span-4">
            <h2 className="text-base font-extrabold uppercase tracking-tight">CƠ CẤU GÓI TẬP</h2>
            <div className="my-4 space-y-4">
              {dist.map((item, idx) => (
                <div key={item.name}>
                  <div className="flex justify-between text-xs font-extrabold uppercase">
                    <span>{item.name}</span>
                    <span className="tabular-nums">{item.percent}%</span>
                  </div>
                  <div className="mt-1.5 h-3 w-full bg-[#F5F5F7]">
                    <div
                      className={`h-full ${idx % 2 === 0 ? 'bg-[#0A0A0A]' : 'bg-[#FF5500]'}`}
                      style={{ width: `${item.percent}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
            <p className="text-xs text-zinc-500">
              Phạm vi chi nhánh:{' '}
              <strong>
                {!overview?.branchScope || overview.branchScope === 'ALL'
                  ? 'Toàn hệ thống'
                  : overview.branchScope}
              </strong>
            </p>
          </div>
        </div>
        </LuxuryStageEntrance>

        {/* Stage 2 (Scroll-to-Load): Multi-Branch Performance & Class Occupancy Leaderboard */}
        {(overview?.branchComparison ?? []).length > 0 && (
          <ScrollRevealSection
            surface="light"
            gateLabel="CUỘN XUỐNG ĐỂ XEM BẢNG HIỆU SUẤT LIÊN CHI NHÁNH"
            onReveal={() => setAdminStage2(true)}
          >
          <section className="border border-[#0A0A0A] bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E4E7] px-6 py-4">
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-[#FF5500]" />
                <h2 className="text-base font-extrabold uppercase tracking-tight">
                  BẢNG SO SÁNH HIỆU SUẤT LIÊN CHI NHÁNH &amp; TỶ LỆ LẤP ĐẦY LỚP
                </h2>
              </div>
              <span className="font-mono text-[11px] font-bold uppercase text-zinc-500">
                {overview!.branchComparison!.length} CHI NHÁNH
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E4E4E7] bg-[#F5F5F7] font-bold uppercase text-zinc-600">
                  <tr>
                    <th className="whitespace-nowrap px-6 py-3">CHI NHÁNH</th>
                    <th className="whitespace-nowrap px-6 py-3 text-right">DOANH THU ĐÃ THU</th>
                    <th className="whitespace-nowrap px-6 py-3 text-right">GÓI ĐANG TẬP</th>
                    <th className="whitespace-nowrap px-6 py-3 text-right">LƯỢT CHECK-IN</th>
                    <th className="whitespace-nowrap px-6 py-3">LẤP ĐẦY LỚP NHÓM</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E4E7] tabular-nums">
                  {overview!.branchComparison!.map((b) => (
                    <tr key={b.branchId} className="hover:bg-[#F5F5F7]/60">
                      <td className="whitespace-nowrap px-6 py-3.5">
                        <p className="font-extrabold uppercase">{b.name}</p>
                        <p className="font-mono text-[10px] text-zinc-500">
                          {b.code} • {b.status === 'ACTIVE' ? 'ĐANG HOẠT ĐỘNG' : 'TẠM LƯU TRỮ'}
                        </p>
                      </td>
                      <td className="px-6 py-3.5 text-right font-extrabold text-[#FF5500]">
                        {formatVnd(b.revenue)}
                      </td>
                      <td className="px-6 py-3.5 text-right font-mono font-bold">
                        {b.activeSubscriptions}
                      </td>
                      <td className="px-6 py-3.5 text-right font-mono font-bold">{b.checkIns}</td>
                      <td className="px-6 py-3.5">
                        <div className="flex items-center gap-2.5">
                          <div className="h-2.5 w-28 bg-[#F5F5F7]">
                            <div
                              className="h-full bg-[#0A0A0A]"
                              style={{ width: `${Math.min(100, b.classOccupancyPct)}%` }}
                            />
                          </div>
                          <span className="font-mono font-bold">{b.classOccupancyPct}%</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          </ScrollRevealSection>
        )}

        {/* Stage 3 (Chained Scroll-to-Load): Recent Transactions Table */}
        <ScrollRevealSection
          surface="light"
          enabled={(overview?.branchComparison ?? []).length === 0 || adminStage2}
          forceReveal={Boolean(search.trim())}
          gateLabel="CUỘN TIẾP ĐỂ TẢI DANH SÁCH GIAO DỊCH GẦN NHẤT"
        >
        <div id="members" className="border border-[#E4E4E7] bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E4E7] px-6 py-4">
            <h2 className="text-base font-extrabold uppercase tracking-tight">
              GIAO DỊCH GẦN NHẤT
            </h2>
            <div className="flex items-center border border-[#E4E4E7] bg-[#F5F5F7] px-3 py-2 text-xs">
              <Search className="mr-2 h-3.5 w-3.5 text-zinc-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm mã HĐ / hội viên..."
                className="w-44 bg-transparent outline-none"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E4E4E7] bg-[#F5F5F7] uppercase text-zinc-600">
                <tr>
                  <th className="whitespace-nowrap px-6 py-3">MÃ HÓA ĐƠN</th>
                  <th className="whitespace-nowrap px-6 py-3">HỘI VIÊN</th>
                  <th className="whitespace-nowrap px-6 py-3">GÓI TẬP</th>
                  <th className="whitespace-nowrap px-6 py-3">SỐ TIỀN</th>
                  <th className="whitespace-nowrap px-6 py-3">TRẠNG THÁI</th>
                  <th className="whitespace-nowrap px-6 py-3 text-right">CHI TIẾT</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7] tabular-nums">
                {payments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-6 text-center text-zinc-500">
                      Chưa có giao dịch nào.
                    </td>
                  </tr>
                ) : (
                  payments.map((row) => (
                    <tr key={row.id} className="hover:bg-[#F5F5F7]/60">
                      <td className="px-6 py-3.5 font-mono font-bold">
                        <button
                          type="button"
                          onClick={() => setDetailInvoiceId(row.id)}
                          className="underline-offset-2 hover:text-[#FF5500] hover:underline"
                        >
                          {row.invoiceCode}
                        </button>
                      </td>
                      <td className="whitespace-nowrap px-6 py-3.5 font-bold">{row.memberName}</td>
                      <td className="px-6 py-3.5 font-semibold">{row.planName}</td>
                      <td className="whitespace-nowrap px-6 py-3.5 font-bold">
                        {formatVnd(row.finalAmount)}
                      </td>
                      <td className="whitespace-nowrap px-6 py-3.5">
                        <span
                          className={`inline-block whitespace-nowrap px-2.5 py-1 text-[10px] font-extrabold uppercase text-white ${
                            row.status === 'PAID'
                              ? 'bg-[#16A34A]'
                              : row.status === 'PENDING'
                                ? 'bg-[#FF5500]'
                                : row.status === 'REFUNDED'
                                  ? 'bg-[#0A0A0A]'
                                  : 'bg-zinc-500'
                          }`}
                        >
                          {formatPaymentStatusLabel(row.status)}
                        </span>
                      </td>
                      <td className="px-6 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => setDetailInvoiceId(row.id)}
                          className="inline-flex items-center gap-1 border border-[#0A0A0A] px-2.5 py-1 text-[10px] font-extrabold uppercase hover:bg-[#0A0A0A] hover:text-white"
                        >
                          <FileText className="h-3 w-3" /> XEM
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
        </ScrollRevealSection>
      </main>

      {detailInvoiceId && (
        <InvoiceDetailModal
          paymentId={detailInvoiceId}
          onClose={() => setDetailInvoiceId(null)}
        />
      )}
    </div>
  );
}
