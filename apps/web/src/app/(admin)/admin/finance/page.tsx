'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useState } from 'react';
import { Award, Download, FileSpreadsheet, RotateCcw, Search, ShieldCheck } from 'lucide-react';
import type { ApiResponse } from '@gympilot/shared';
import { NotificationBell } from '@/components/notifications/NotificationBell';
import { ExpandableText } from '@/components/ui/ExpandableText';
import { LuxuryStageEntrance, ScrollRevealSection } from '@/components/ui/ScrollRevealSection';
import { useAdminBranchStore } from '@/lib/admin-branch-store';
import { apiClient } from '@/lib/api';
import { PAYMENT_METHOD_LABELS } from '@/lib/display-labels';
import { toast } from '@/lib/toast';
import { formatVnd } from '@/lib/utils';

const FinanceDailyBarChart = dynamic(
  () => import('@/components/charts/FinanceDailyBarChart').then((m) => m.FinanceDailyBarChart),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full items-center justify-center bg-[#F5F5F7] font-mono text-xs font-bold uppercase text-zinc-400">
        ĐANG TẢI BIỂU ĐỒ...
      </div>
    ),
  }
);

interface FinanceReportData {
  branchScope: string;
  kpis: {
    grossRevenue: number;
    totalDiscount: number;
    totalRefunded: number;
    netRevenue: number;
    pendingAmount: number;
    paidCount: number;
    refundCount: number;
  };
  byMethod: Array<{ method: string; count: number; totalAmount: number }>;
  dailySeries: Array<{ date: string; paid: number; refunded: number }>;
  refunds: Array<{
    id: string;
    paymentId: string;
    invoiceCode: string;
    memberName: string;
    amount: number;
    reason: string;
    status: string;
    processedByName: string;
    processedAt: string;
  }>;
}

interface AuditLogItem {
  id: string;
  actorName?: string | null;
  actorEmail?: string | null;
  actorRole?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  outcome: string;
  createdAt: string;
}

interface TrainerCommissionReport {
  branchScope: string;
  totals: {
    totalCompletedSessions: number;
    totalConfirmedSessions: number;
    totalGrossRevenue: number;
    totalCommissionAmount: number;
    commissionRate: number;
  };
  items: Array<{
    trainerId: string;
    trainerName: string;
    branchName: string;
    specialty: string;
    completedSessions: number;
    confirmedSessions: number;
    unitSessionPrice: number;
    grossRevenue: number;
    commissionRate: number;
    commissionAmount: number;
  }>;
}

export default function AdminFinancePage() {
  const { selectedBranchId } = useAdminBranchStore();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [method, setMethod] = useState('ALL');
  const [auditSearch, setAuditSearch] = useState('');
  const [report, setReport] = useState<FinanceReportData | null>(null);
  const [commissions, setCommissions] = useState<TrainerCommissionReport | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [exportingComm, setExportingComm] = useState(false);
  const [finStage2, setFinStage2] = useState(false);

  const loadFinance = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (selectedBranchId && selectedBranchId !== 'ALL') params.set('branchId', selectedBranchId);
      if (from) params.set('from', from);
      if (to) params.set('to', to);
      if (method !== 'ALL') params.set('method', method);

      const auditParams = new URLSearchParams({ limit: '50' });
      if (selectedBranchId && selectedBranchId !== 'ALL') auditParams.set('branchId', selectedBranchId);
      if (auditSearch.trim()) auditParams.set('action', auditSearch.trim());

      const commParams = new URLSearchParams();
      if (selectedBranchId && selectedBranchId !== 'ALL') commParams.set('branchId', selectedBranchId);
      if (from) commParams.set('from', from);
      if (to) commParams.set('to', to);

      const [finRes, audRes, commRes] = await Promise.all([
        apiClient.get<ApiResponse<FinanceReportData>>(
          `/reports/finance${params.toString() ? `?${params.toString()}` : ''}`
        ),
        apiClient.get<ApiResponse<AuditLogItem[]>>(`/audit-logs?${auditParams.toString()}`),
        apiClient
          .get<ApiResponse<TrainerCommissionReport>>(
            `/reports/trainer-commissions${commParams.toString() ? `?${commParams.toString()}` : ''}`
          )
          .catch(() => null),
      ]);

      if (finRes.data.success) setReport(finRes.data.data);
      if (audRes.data.success) setAuditLogs(audRes.data.data);
      if (commRes?.data.success) setCommissions(commRes.data.data);
    } catch {
      toast.error(
        'Không thể tải báo cáo tài chính',
        'Chỉ tài khoản Kế toán, Quản lý chi nhánh hoặc Super Admin mới có quyền truy cập.'
      );
    } finally {
      setLoading(false);
    }
  }, [selectedBranchId, from, to, method, auditSearch]);

  useEffect(() => {
    void loadFinance();
  }, [loadFinance]);

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const params = new URLSearchParams();
      if (selectedBranchId && selectedBranchId !== 'ALL') params.set('branchId', selectedBranchId);
      if (from) params.set('from', from);
      if (to) params.set('to', to);
      if (method !== 'ALL') params.set('method', method);

      const res = await apiClient.get<Blob>(
        `/reports/export-csv${params.toString() ? `?${params.toString()}` : ''}`,
        { responseType: 'blob' }
      );
      const url = window.URL.createObjectURL(res.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = `fitcore-finance-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      toast.success('Đã xuất file CSV tài chính', 'Mở bằng Microsoft Excel để đối soát tiếng Việt không lỗi font.');
    } catch {
      toast.error('Xuất CSV thất bại', 'Không thể tải báo cáo CSV lúc này.');
    } finally {
      setExporting(false);
    }
  };

  const handleExportCommissionsCsv = async () => {
    setExportingComm(true);
    try {
      const params = new URLSearchParams();
      if (selectedBranchId && selectedBranchId !== 'ALL') params.set('branchId', selectedBranchId);
      if (from) params.set('from', from);
      if (to) params.set('to', to);

      const res = await apiClient.get<Blob>(
        `/reports/export-commissions-csv${params.toString() ? `?${params.toString()}` : ''}`,
        { responseType: 'blob' }
      );
      const url = window.URL.createObjectURL(res.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = `fitcore-pt-commissions-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      toast.success('Đã xuất bảng lương hoa hồng PT', 'File CSV UTF-8 BOM sẵn sàng mở bằng Excel.');
    } catch {
      toast.error('Xuất CSV hoa hồng thất bại', 'Không thể tải báo cáo hoa hồng PT lúc này.');
    } finally {
      setExportingComm(false);
    }
  };

  const kpis = report?.kpis;
  const totalMethodSum = Math.max(
    1,
    (report?.byMethod ?? []).reduce((sum, m) => sum + m.totalAmount, 0)
  );

  return (
    <div className="flex flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b-2 border-[#0A0A0A] bg-white px-6 py-4">
        <div>
          <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#FF5500]">
            FINANCE &amp; RECONCILIATION / KẾ TOÁN &amp; ĐỐI SOÁT
          </p>
          <h1 className="text-2xl font-extrabold uppercase tracking-tight text-[#0A0A0A]">
            TRUNG TÂM TÀI CHÍNH &amp; KIỂM TOÁN
          </h1>
        </div>
        <div className="flex items-center gap-2.5">
          <NotificationBell variant="light" viewport="desktop-only" />
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleExportCsv()}
            className="inline-flex items-center gap-2 bg-[#FF5500] px-5 py-2.5 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-[#E04B00] disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            <span>{exporting ? 'ĐANG XUẤT...' : 'XUẤT EXCEL (CSV)'}</span>
          </button>
        </div>
      </header>

      <main className="space-y-6 p-6">
        {/* Stage 1: Filter Bar + 4 Finance KPI Cards + Daily Revenue Chart */}
        <LuxuryStageEntrance className="space-y-6">
        {/* Filter Bar */}
        <div className="flex flex-wrap items-end gap-3 border border-[#E4E4E7] bg-white p-4 text-xs">
          <div>
            <label className="mb-1 block font-bold uppercase text-zinc-500">Từ ngày</label>
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="border border-[#E4E4E7] px-3 py-2 outline-none focus:border-[#0A0A0A]"
            />
          </div>
          <div>
            <label className="mb-1 block font-bold uppercase text-zinc-500">Đến ngày</label>
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="border border-[#E4E4E7] px-3 py-2 outline-none focus:border-[#0A0A0A]"
            />
          </div>
          <div>
            <label className="mb-1 block font-bold uppercase text-zinc-500">Phương thức</label>
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value)}
              className="border border-[#E4E4E7] bg-white px-3 py-2 font-bold outline-none"
            >
              <option value="ALL">Tất cả phương thức</option>
              <option value="BANK_TRANSFER">Chuyển khoản VietQR</option>
              <option value="CASH">Tiền mặt tại quầy</option>
              <option value="MOMO">Ví MoMo</option>
              <option value="VNPAY">VNPay</option>
            </select>
          </div>
          <button
            type="button"
            onClick={() => {
              setFrom('');
              setTo('');
              setMethod('ALL');
            }}
            className="border border-[#E4E4E7] px-4 py-2 font-bold uppercase text-zinc-600 hover:border-[#0A0A0A]"
          >
            ĐẶT LẠI
          </button>
        </div>

        {/* 4 High-Contrast Finance KPI Cards */}
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
          <div className="fc-kpi-hero p-5">
            <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              DOANH THU RÒNG (NET)
            </p>
            <p className="mt-2 text-2xl font-extrabold tabular-nums text-[#10B981]">
              {kpis ? formatVnd(kpis.netRevenue) : '—'}
            </p>
            <p className="mt-2 text-xs text-zinc-400">
              Chờ thu (PENDING): {kpis ? formatVnd(kpis.pendingAmount) : '—'}
            </p>
          </div>

          <div className="fc-card border-t-[4px] border-t-[#2563EB] p-5">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
              TỔNG THU (GROSS PAID)
            </p>
            <p className="mt-2 text-2xl font-extrabold tabular-nums text-[#0A0A0A]">
              {kpis ? formatVnd(kpis.grossRevenue) : '—'}
            </p>
            <p className="mt-2 text-xs font-medium text-slate-600">
              {kpis ? `${kpis.paidCount} hóa đơn PAID` : 'Đang tải...'}
            </p>
          </div>

          <div className="fc-card border-t-[4px] border-t-[#D97706] p-5">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
              TỔNG GIẢM VOUCHER
            </p>
            <p className="mt-2 text-2xl font-extrabold tabular-nums text-[#D97706]">
              {kpis ? formatVnd(kpis.totalDiscount) : '—'}
            </p>
            <p className="mt-2 text-xs font-medium text-slate-600">Chi phí ưu đãi đã áp dụng</p>
          </div>

          <div className="fc-card border-t-[4px] border-t-[#DC2626] p-5">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
              TỔNG HOÀN TIỀN (REFUND)
            </p>
            <p className="mt-2 text-2xl font-extrabold tabular-nums text-[#DC2626]">
              {kpis ? formatVnd(kpis.totalRefunded) : '—'}
            </p>
            <p className="mt-2 text-xs font-medium text-slate-600">
              {kpis ? `${kpis.refundCount} lệnh hoàn tiền` : 'Đang tải...'}
            </p>
          </div>
        </div>

        {/* Daily Revenue Chart & Payment Method Breakdown */}
        <div className="grid gap-6 lg:grid-cols-12">
          <section className="border border-[#E4E4E7] bg-white p-6 lg:col-span-8">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-[#FF5500]" />
              <h2 className="text-sm font-extrabold uppercase tracking-tight">
                BIỂU ĐỒ THU &amp; HOÀN TIỀN THEO NGÀY (14 NGÀY GẦN NHẤT)
              </h2>
            </div>
            <div className="mt-4 h-60 w-full">
              {loading ? (
                <div className="flex h-full items-center justify-center text-xs font-bold uppercase text-zinc-400">
                  ĐANG TẢI BIỂU ĐỒ...
                </div>
              ) : (
                <FinanceDailyBarChart data={report?.dailySeries ?? []} />
              )}
            </div>
          </section>

          <section className="border border-[#E4E4E7] bg-white p-6 lg:col-span-4">
            <h2 className="text-sm font-extrabold uppercase tracking-tight">
              CƠ CẤU THEO PHƯƠNG THỨC
            </h2>
            <div className="mt-5 space-y-4">
              {(report?.byMethod ?? []).length === 0 ? (
                <p className="text-xs text-zinc-500">Chưa có giao dịch đã thanh toán trong kỳ lọc.</p>
              ) : (
                report!.byMethod.map((m) => {
                  const pct = Math.round((m.totalAmount / totalMethodSum) * 100);
                  return (
                    <div key={m.method}>
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span>{PAYMENT_METHOD_LABELS[m.method] ?? m.method}</span>
                        <span className="tabular-nums">
                          {formatVnd(m.totalAmount)} ({m.count})
                        </span>
                      </div>
                      <div className="mt-1.5 h-2.5 w-full bg-[#F5F5F7]">
                        <div className="h-full bg-[#FF5500]" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>
        </LuxuryStageEntrance>

        {/* Stage 2 (Scroll-to-Load): Trainer PT 1:1 Commission (35%) & Refund History */}
        <ScrollRevealSection
          surface="light"
          gateLabel="CUỘN XUỐNG ĐỂ TẢI BẢNG HOA HỒNG HLV 35% & LỊCH SỬ HOÀN TIỀN"
          onReveal={() => setFinStage2(true)}
          className="space-y-6"
        >
        {/* Trainer PT 1:1 Commission Reconciliation Table (35%) */}
        <section className="border border-[#E4E4E7] bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E4E7] px-6 py-4">
            <div className="flex items-center gap-2 text-sm font-extrabold uppercase">
              <Award className="h-4 w-4 text-[#FF5500]" />
              <span>BẢNG ĐỐI SOÁT HOA HỒNG DẠY PT 1:1 CỦA HLV (35%)</span>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs font-bold">
              {commissions && (
                <>
                  <span className="border border-[#E4E4E7] bg-[#F5F5F7] px-3 py-1 font-mono">
                    {commissions.totals.totalCompletedSessions} BUỔI HOÀN THÀNH
                  </span>
                  <span className="bg-[#0A0A0A] px-3 py-1 font-mono text-[#FF5500]">
                    TỔNG HOA HỒNG: {formatVnd(commissions.totals.totalCommissionAmount)}
                  </span>
                </>
              )}
              <button
                type="button"
                disabled={exportingComm}
                onClick={() => void handleExportCommissionsCsv()}
                className="inline-flex items-center gap-1.5 border border-[#0A0A0A] bg-white px-3 py-1.5 text-[11px] font-extrabold uppercase text-[#0A0A0A] transition hover:bg-[#0A0A0A] hover:text-white disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{exportingComm ? 'ĐANG XUẤT...' : 'XUẤT EXCEL HOA HỒNG PT'}</span>
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E4E4E7] bg-[#F5F5F7] font-bold uppercase text-zinc-600">
                <tr>
                  <th className="whitespace-nowrap px-5 py-3">HUẤN LUYỆN VIÊN</th>
                  <th className="whitespace-nowrap px-5 py-3">CHI NHÁNH</th>
                  <th className="whitespace-nowrap px-5 py-3 text-right">BUỔI HOÀN THÀNH</th>
                  <th className="whitespace-nowrap px-5 py-3 text-right">ĐƠN GIÁ / BUỔI</th>
                  <th className="whitespace-nowrap px-5 py-3 text-right">DOANH THU PT</th>
                  <th className="whitespace-nowrap px-5 py-3 text-right">HOA HỒNG HLV (35%)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7] tabular-nums">
                {(commissions?.items ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-6 text-center text-zinc-500">
                      Chưa có dữ liệu hoa hồng PT trong kỳ lọc.
                    </td>
                  </tr>
                ) : (
                  commissions!.items.map((item) => (
                    <tr key={item.trainerId} className="hover:bg-[#F5F5F7]/60">
                      <td className="px-5 py-3">
                        <p className="font-bold uppercase">{item.trainerName}</p>
                        <p className="text-[11px] text-zinc-500">{item.specialty}</p>
                      </td>
                      <td className="px-5 py-3 text-zinc-600">{item.branchName}</td>
                      <td className="px-5 py-3 text-right font-mono font-bold">
                        {item.completedSessions}
                        {item.confirmedSessions > 0 && (
                          <span className="ml-1 text-[10px] font-normal text-zinc-400">
                            (+{item.confirmedSessions} sắp dạy)
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3 text-right font-mono">
                        {formatVnd(item.unitSessionPrice)}
                      </td>
                      <td className="px-5 py-3 text-right font-mono font-bold">
                        {formatVnd(item.grossRevenue)}
                      </td>
                      <td className="px-5 py-3 text-right font-mono font-extrabold text-[#FF5500]">
                        {formatVnd(item.commissionAmount)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Refund History Table */}
        <section className="border border-[#E4E4E7] bg-white">
          <div className="flex items-center gap-2 border-b border-[#E4E4E7] px-6 py-4 text-sm font-extrabold uppercase">
            <RotateCcw className="h-4 w-4 text-[#FF5500]" />
            <span>LỊCH SỬ HOÀN TIỀN ({report?.refunds.length ?? 0})</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E4E4E7] bg-[#F5F5F7] font-bold uppercase text-zinc-600">
                <tr>
                  <th className="whitespace-nowrap px-5 py-3">MÃ HÓA ĐƠN</th>
                  <th className="whitespace-nowrap px-5 py-3">HỘI VIÊN</th>
                  <th className="whitespace-nowrap px-5 py-3">SỐ TIỀN HOÀN</th>
                  <th className="whitespace-nowrap px-5 py-3">LÝ DO</th>
                  <th className="whitespace-nowrap px-5 py-3">NGƯỜI DUYỆT</th>
                  <th className="whitespace-nowrap px-5 py-3">THỜI GIAN</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7] tabular-nums">
                {(report?.refunds ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-6 text-center text-zinc-500">
                      Chưa có lệnh hoàn tiền nào trong kỳ lọc.
                    </td>
                  </tr>
                ) : (
                  report!.refunds.map((r) => (
                    <tr key={r.id}>
                      <td className="whitespace-nowrap px-5 py-3 align-top font-mono font-bold">
                        {r.invoiceCode}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 align-top font-bold">
                        {r.memberName}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 align-top font-extrabold text-[#DC2626]">
                        - {formatVnd(r.amount)}
                      </td>
                      <td className="min-w-[200px] max-w-[280px] px-5 py-3 align-top text-zinc-600">
                        <ExpandableText
                          text={r.reason}
                          threshold={65}
                          maxWidthClass="max-w-[260px]"
                          className="text-zinc-600"
                        />
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 align-top font-semibold">
                        {r.processedByName}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 align-top font-mono text-zinc-500">
                        {new Date(r.processedAt).toLocaleString('vi-VN')}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
        </ScrollRevealSection>

        {/* Stage 3 (Chained Scroll-to-Load): Append-Only Finance Audit Trail */}
        <ScrollRevealSection
          surface="light"
          enabled={finStage2}
          forceReveal={Boolean(auditSearch.trim())}
          gateLabel={`CUỘN TIẾP ĐỂ TẢI NHẬT KÝ KIỂM TOÁN TÀI CHÍNH (${auditLogs.length})`}
        >
        {/* Append-Only Finance Audit Trail */}
        <section className="border border-[#E4E4E7] bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E4E7] px-6 py-4">
            <div className="flex items-center gap-2 text-sm font-extrabold uppercase">
              <ShieldCheck className="h-4 w-4 text-[#FF5500]" />
              <span>NHẬT KÝ KIỂM TOÁN TÀI CHÍNH — APPEND-ONLY ({auditLogs.length})</span>
            </div>
            <div className="relative text-xs">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-zinc-400" />
              <input
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Lọc hành động (VD: REFUNDED)..."
                className="w-60 border border-[#E4E4E7] bg-[#F5F5F7] py-2 pl-8 pr-3 outline-none focus:border-[#0A0A0A]"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E4E4E7] bg-[#F5F5F7] font-bold uppercase text-zinc-600">
                <tr>
                  <th className="whitespace-nowrap px-5 py-3">THỜI GIAN</th>
                  <th className="whitespace-nowrap px-5 py-3">HÀNH ĐỘNG</th>
                  <th className="whitespace-nowrap px-5 py-3">ĐỐI TƯỢNG</th>
                  <th className="whitespace-nowrap px-5 py-3">NGƯỜI THAO TÁC</th>
                  <th className="whitespace-nowrap px-5 py-3">KẾT QUẢ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7]">
                {auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-6 text-center text-zinc-500">
                      Chưa có nhật ký kiểm toán khớp bộ lọc.
                    </td>
                  </tr>
                ) : (
                  auditLogs.map((a) => (
                    <tr key={a.id}>
                      <td className="whitespace-nowrap px-5 py-3 font-mono text-zinc-600">
                        {new Date(a.createdAt).toLocaleString('vi-VN')}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 font-mono font-bold text-[#0A0A0A]">
                        {a.action}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 font-mono text-zinc-500">
                        {a.entityType} {a.entityId ? `• ${a.entityId.slice(0, 10)}…` : ''}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3">
                        <p className="font-bold">{a.actorName ?? a.actorRole ?? 'Hệ thống'}</p>
                        {a.actorEmail && (
                          <p className="font-mono text-[11px] text-zinc-500">{a.actorEmail}</p>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3">
                        <span
                          className={`inline-block whitespace-nowrap px-2 py-0.5 text-[10px] font-extrabold uppercase text-white ${
                            a.outcome === 'SUCCESS'
                              ? 'bg-[#16A34A]'
                              : a.outcome === 'DENIED'
                                ? 'bg-[#FF5500]'
                                : 'bg-[#DC2626]'
                          }`}
                        >
                          {a.outcome === 'SUCCESS'
                            ? 'THÀNH CÔNG'
                            : a.outcome === 'DENIED'
                              ? 'TỪ CHỐI'
                              : 'THẤT BẠI'}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
        </ScrollRevealSection>
      </main>
    </div>
  );
}
