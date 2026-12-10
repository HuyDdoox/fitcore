'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, CreditCard, FileText, QrCode, RotateCcw, Search, X, XCircle } from 'lucide-react';
import { Role, type ApiResponse } from '@gympilot/shared';
import { NotificationBell } from '@/components/notifications/NotificationBell';
import { useAdminBranchStore } from '@/lib/admin-branch-store';
import { apiClient } from '@/lib/api';
import { LuxuryStageEntrance } from '@/components/ui/ScrollRevealSection';
import { useAuthStore } from '@/lib/auth-store';
import { formatPaymentStatusLabel, PAYMENT_METHOD_LABELS } from '@/lib/display-labels';
import { toast } from '@/lib/toast';
import { formatVnd } from '@/lib/utils';

const InvoiceDetailModal = dynamic(
  () => import('@/components/invoices/InvoiceDetailModal').then((m) => m.InvoiceDetailModal),
  { ssr: false }
);

const PAGE_SIZE = 15;

interface PaymentItem {
  id: string;
  invoiceCode: string;
  subtotalAmount: number;
  discountAmount: number;
  finalAmount: number;
  method: string;
  status: string;
  note?: string | null;
  createdAt: string;
  membership?: { plan?: { name: string } };
  member?: { user?: { fullName: string; email: string; phone?: string | null } };
}

interface CheckInItem {
  id: string;
  memberId: string;
  memberName?: string;
  planName?: string;
  branchId: string;
  method: string;
  createdAt: string;
}

interface BranchOption {
  id: string;
  code: string;
  name: string;
}

export default function AdminPaymentsCheckInPage() {
  const { user } = useAuthStore();
  const { selectedBranchId } = useAdminBranchStore();
  const canCheckIn =
    user?.role === Role.RECEPTIONIST ||
    user?.role === Role.BRANCH_MANAGER ||
    user?.role === Role.SUPER_ADMIN;
  const canRefund = user?.role === Role.ACCOUNTANT || user?.role === Role.SUPER_ADMIN;

  const [payments, setPayments] = useState<PaymentItem[]>([]);
  const [checkIns, setCheckIns] = useState<CheckInItem[]>([]);
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [qrToken, setQrToken] = useState('');
  const [branchId, setBranchId] = useState('');

  // Payment filters & pagination
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [methodFilter, setMethodFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  // Refund modal state (supports partial/full refund + auto membership revocation)
  const [refundTarget, setRefundTarget] = useState<PaymentItem | null>(null);
  const [refundReason, setRefundReason] = useState('');
  const [refundAmount, setRefundAmount] = useState('');
  const [revokeMembership, setRevokeMembership] = useState(true);
  const [refunding, setRefunding] = useState(false);

  // 360° Invoice Detail & Print Bill Modal
  const [detailInvoiceId, setDetailInvoiceId] = useState<string | null>(null);
  const [detailPrintMode, setDetailPrintMode] = useState<'A4' | 'K80'>('A4');

  const loadAll = useCallback(async () => {
    try {
      const payQuery =
        selectedBranchId && selectedBranchId !== 'ALL'
          ? `/payments?branchId=${encodeURIComponent(selectedBranchId)}`
          : '/payments';
      const [payRes, brRes] = await Promise.all([
        apiClient.get<ApiResponse<PaymentItem[]>>(payQuery),
        apiClient.get<ApiResponse<BranchOption[]>>('/branches'),
      ]);
      if (payRes.data.success) setPayments(payRes.data.data);
      if (brRes.data.success && brRes.data.data.length > 0) {
        const firstBranchId = brRes.data.data[0].id;
        setBranches(brRes.data.data);
        setBranchId((prev) => prev || firstBranchId);
      }
      if (canCheckIn) {
        const chkRes = await apiClient.get<ApiResponse<CheckInItem[]>>('/checkins');
        if (chkRes.data.success) setCheckIns(chkRes.data.data);
      }
    } catch {
      toast.error('Không thể tải dữ liệu thanh toán', 'Vui lòng kiểm tra phiên đăng nhập.');
    }
  }, [canCheckIn, selectedBranchId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    setPage(1);
  }, [statusFilter, methodFilter, search, selectedBranchId]);

  const filteredPayments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((p) => {
      if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
      if (methodFilter !== 'ALL' && p.method !== methodFilter) return false;
      if (!q) return true;
      const memberName = p.member?.user?.fullName ?? '';
      const planName = p.membership?.plan?.name ?? '';
      return (
        p.invoiceCode.toLowerCase().includes(q) ||
        memberName.toLowerCase().includes(q) ||
        planName.toLowerCase().includes(q)
      );
    });
  }, [payments, statusFilter, methodFilter, search]);

  const totalPages = Math.max(1, Math.ceil(filteredPayments.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedPayments = useMemo(
    () => filteredPayments.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredPayments, safePage]
  );

  const handleConfirm = async (id: string) => {
    try {
      await apiClient.post(`/payments/${id}/confirm`);
      toast.success(
        'Đã duyệt thu tiền thật (PAID)!',
        'Gói hội viên đã kích hoạt — mở sẵn biên lai để in bill cho khách.'
      );
      await loadAll();
      setDetailPrintMode('K80');
      setDetailInvoiceId(id);
    } catch (err) {
      toast.error(
        'Xác nhận thất bại',
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
          'Không thể xác nhận thanh toán.'
      );
    }
  };

  const handleFail = async (id: string) => {
    try {
      await apiClient.post(`/payments/${id}/fail`);
      toast.info('Đã đánh dấu FAILED', 'Voucher của khách vẫn giữ nguyên trạng thái AVAILABLE.');
      await loadAll();
    } catch (err) {
      toast.error(
        'Thao tác thất bại',
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
          'Không thể cập nhật thất bại.'
      );
    }
  };

  const handleRefundSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundTarget) return;
    if (refundReason.trim().length < 5) {
      toast.error('Lý do quá ngắn', 'Vui lòng nhập lý do hoàn tiền tối thiểu 5 ký tự để ghi AuditLog.');
      return;
    }
    const parsedAmount = Number(refundAmount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > refundTarget.finalAmount) {
      toast.error(
        'Số tiền hoàn không hợp lệ',
        `Số tiền hoàn phải > 0 và không vượt quá ${formatVnd(refundTarget.finalAmount)}.`
      );
      return;
    }
    setRefunding(true);
    try {
      await apiClient.post(`/payments/${refundTarget.id}/refund`, {
        reason: refundReason.trim(),
        amount: parsedAmount,
        revokeMembership,
      });
      toast.success(
        'Hoàn tiền thành công',
        `Đã hoàn ${formatVnd(parsedAmount)} cho hóa đơn ${refundTarget.invoiceCode}${
          revokeMembership ? ' và thu hồi gói tập.' : '.'
        }`
      );
      setRefundTarget(null);
      setRefundReason('');
      setRefundAmount('');
      await loadAll();
    } catch (err) {
      toast.error(
        'Hoàn tiền bị từ chối',
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
          'Chỉ ACCOUNTANT hoặc SUPER_ADMIN mới được hoàn tiền.'
      );
    } finally {
      setRefunding(false);
    }
  };

  const handleQrCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qrToken.trim() || !branchId) return;
    try {
      await apiClient.post('/checkins/qr', {
        qrToken: qrToken.trim(),
        branchId,
      });
      toast.success('Check-in QR thành công', `Mã thẻ ${qrToken.trim()} đã được ghi nhận.`);
      setQrToken('');
      await loadAll();
    } catch (err) {
      toast.error(
        'Check-in thất bại',
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
          'Kiểm tra mã QR hoặc cooldown chống trùng 30 phút.'
      );
    }
  };

  return (
    <div className="flex flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b-2 border-[#0A0A0A] bg-white px-6 py-4">
        <div>
          <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#FF5500]">
            ADMIN PORTAL / QUẦY LỄ TÂN &amp; KẾ TOÁN
          </p>
          <h1 className="text-xl font-extrabold uppercase tracking-tight text-[#0A0A0A]">
            {canCheckIn ? 'THANH TOÁN & CHECK-IN QR' : 'ĐỐI SOÁT HÓA ĐƠN & HOÀN TIỀN'}
          </h1>
        </div>
        <NotificationBell variant="light" viewport="desktop-only" />
      </header>

      <main className="space-y-6 p-6">
        <LuxuryStageEntrance className="space-y-6">
        {/* Quick QR Check-in Desk: Only rendered for RECEPTIONIST / BRANCH_MANAGER / SUPER_ADMIN */}
        {canCheckIn && (
          <div className="grid gap-6 lg:grid-cols-12">
            <form
              onSubmit={(e) => void handleQrCheckIn(e)}
              className="min-w-0 border border-[#0A0A0A] bg-white p-6 lg:col-span-5"
            >
              <div className="flex items-center gap-2 text-sm font-extrabold uppercase">
                <QrCode className="h-4 w-4 text-[#FF5500]" />
                <span>QUẦY CHECK-IN QR NHANH</span>
              </div>
              <p className="mt-1 text-xs text-zinc-500">
                Nhập mã QR từ trang /admin/members hoặc thẻ hội viên để check-in (chống trùng 30 phút).
              </p>
              <div className="mt-4 space-y-3 text-xs">
                <div>
                  <label className="block font-bold text-zinc-600">Chi nhánh</label>
                  <select
                    value={branchId}
                    onChange={(e) => setBranchId(e.target.value)}
                    className="mt-1 w-full border border-[#E4E4E7] bg-white px-3 py-2"
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.code})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-zinc-600">Mã QR Hội viên *</label>
                  <input
                    required
                    value={qrToken}
                    onChange={(e) => setQrToken(e.target.value)}
                    placeholder="Dán mã QR hội viên..."
                    className="mt-1 w-full border border-[#E4E4E7] px-3 py-2 font-mono"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full bg-[#FF5500] py-3 text-xs font-extrabold uppercase tracking-wider text-white hover:bg-[#E04B00]"
                >
                  XÁC NHẬN CHECK-IN QR
                </button>
              </div>
            </form>

            <div className="min-w-0 border border-[#E4E4E7] bg-white p-6 lg:col-span-7">
              <h2 className="text-sm font-extrabold uppercase">
                LỊCH SỬ CHECK-IN GẦN NHẤT ({checkIns.length})
              </h2>
              <div className="mt-4 max-h-52 overflow-x-auto overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#E4E4E7] bg-[#F5F5F7] font-bold uppercase text-zinc-600">
                    <tr>
                      <th className="whitespace-nowrap px-4 py-2.5">HỘI VIÊN</th>
                      <th className="whitespace-nowrap px-4 py-2.5">GÓI TẬP</th>
                      <th className="whitespace-nowrap px-4 py-2.5">PHƯƠNG THỨC</th>
                      <th className="whitespace-nowrap px-4 py-2.5">THỜI GIAN</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4E4E7]">
                    {checkIns.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-6 text-center text-zinc-500">
                          Chưa có lượt check-in nào.
                        </td>
                      </tr>
                    ) : (
                      checkIns.slice(0, 8).map((c) => (
                        <tr key={c.id}>
                          <td className="whitespace-nowrap px-4 py-2.5 font-bold">
                            {c.memberName ?? `${c.id.slice(0, 10)}…`}
                          </td>
                          <td className="px-4 py-2.5 text-zinc-600">
                            {c.planName ?? 'Gói hội viên'}
                          </td>
                          <td className="whitespace-nowrap px-4 py-2.5 font-mono font-bold text-[#FF5500]">
                            {c.method}
                          </td>
                          <td className="whitespace-nowrap px-4 py-2.5 font-mono text-zinc-600">
                            {new Date(c.createdAt).toLocaleString('vi-VN')}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Payments Table with Filters */}
        <div className="border border-[#E4E4E7] bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E4E7] px-6 py-4">
            <div className="flex items-center gap-2 text-sm font-extrabold uppercase">
              <CreditCard className="h-4 w-4 text-[#FF5500]" />
              <span>DANH SÁCH HÓA ĐƠN THANH TOÁN ({filteredPayments.length})</span>
            </div>

            <div className="flex w-full flex-wrap items-center gap-2 text-xs sm:w-auto">
              <div className="relative w-full sm:w-auto">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-zinc-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm mã HĐ / hội viên..."
                  className="w-full border border-[#E4E4E7] bg-[#F5F5F7] py-2 pl-8 pr-3 outline-none focus:border-[#0A0A0A] sm:w-48"
                />
              </div>
              <select
                aria-label="Lọc trạng thái hóa đơn"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="max-w-full border border-[#E4E4E7] bg-white px-3 py-2 font-bold uppercase"
              >
                <option value="ALL">TẤT CẢ TRẠNG THÁI</option>
                <option value="PENDING">CHỜ THU (PENDING)</option>
                <option value="PAID">ĐÃ THU (PAID)</option>
                <option value="REFUNDED">ĐÃ HOÀN (REFUNDED)</option>
                <option value="FAILED">THẤT BẠI (FAILED)</option>
              </select>
              <select
                aria-label="Lọc phương thức thanh toán"
                value={methodFilter}
                onChange={(e) => setMethodFilter(e.target.value)}
                className="max-w-full border border-[#E4E4E7] bg-white px-3 py-2 font-bold uppercase"
              >
                <option value="ALL">TẤT CẢ PHƯƠNG THỨC</option>
                <option value="BANK_TRANSFER">Chuyển khoản QR</option>
                <option value="CASH">Tiền mặt</option>
                <option value="MOMO">Ví MoMo</option>
                <option value="VNPAY">VNPay</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E4E4E7] bg-[#F5F5F7] font-bold uppercase text-zinc-600">
                <tr>
                  <th className="whitespace-nowrap px-5 py-3">MÃ HÓA ĐƠN</th>
                  <th className="whitespace-nowrap px-5 py-3">HỘI VIÊN</th>
                  <th className="whitespace-nowrap px-5 py-3">GÓI TẬP</th>
                  <th className="whitespace-nowrap px-5 py-3">THÀNH TIỀN</th>
                  <th className="whitespace-nowrap px-5 py-3">PHƯƠNG THỨC</th>
                  <th className="whitespace-nowrap px-5 py-3">TRẠNG THÁI</th>
                  <th className="sticky right-0 z-10 whitespace-nowrap bg-[#F5F5F7] px-5 py-3 text-right shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.08)]">
                    THAO TÁC
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7] tabular-nums">
                {pagedPayments.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-8 text-center text-zinc-500">
                      Chưa có hóa đơn nào khớp bộ lọc.
                    </td>
                  </tr>
                ) : (
                  pagedPayments.map((p, rowIdx) => {
                    const qrReported =
                      p.status === 'PENDING' && Boolean(p.note?.includes('[KHÁCH ĐÃ QUÉT QR]'));
                    const tooltipPos =
                      pagedPayments.length === 1 || rowIdx === 0
                        ? 'right-full top-1/2 mr-2 -translate-y-1/2'
                        : 'bottom-full right-0 mb-1.5';
                    const tooltipCls = `pointer-events-none invisible absolute ${tooltipPos} z-30 whitespace-nowrap bg-[#0A0A0A] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white opacity-0 shadow-md transition-opacity duration-100 group-hover:visible group-hover:opacity-100 group-focus-visible:visible group-focus-visible:opacity-100`;
                    return (
                    <tr key={p.id} className="group/row hover:bg-[#F5F5F7]/60">
                      <td className="whitespace-nowrap px-5 py-3.5 font-mono font-bold">
                        <button
                          type="button"
                          onClick={() => {
                            setDetailPrintMode('A4');
                            setDetailInvoiceId(p.id);
                          }}
                          className="text-left underline-offset-2 hover:text-[#FF5500] hover:underline"
                        >
                          {p.invoiceCode}
                        </button>
                        {qrReported && (
                          <span className="mt-1 block w-fit whitespace-nowrap border border-[#FF5500] bg-orange-50 px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-[#FF5500]">
                            KHÁCH BÁO ĐÃ QUÉT QR
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 font-bold">
                        {p.member?.user?.fullName ?? 'Hội viên'}
                      </td>
                      <td className="min-w-[180px] max-w-[260px] px-5 py-3.5 font-semibold">
                        {p.membership?.plan?.name ?? 'Gói hội viên'}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 font-extrabold text-[#FF5500]">
                        {formatVnd(p.finalAmount)}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-[11px] font-semibold text-zinc-700">
                        {PAYMENT_METHOD_LABELS[p.method] ?? p.method}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5">
                        <span
                          className={`inline-block whitespace-nowrap px-2.5 py-1 text-[10px] font-extrabold uppercase text-white ${
                            p.status === 'PAID'
                              ? 'bg-[#16A34A]'
                              : p.status === 'PENDING'
                                ? 'bg-[#FF5500]'
                                : p.status === 'REFUNDED'
                                  ? 'bg-[#0A0A0A]'
                                  : 'bg-zinc-500'
                          }`}
                        >
                          {formatPaymentStatusLabel(p.status)}
                        </span>
                      </td>
                      <td className="sticky right-0 whitespace-nowrap bg-white px-5 py-3.5 text-right shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.06)] group-hover/row:bg-[#F5F5F7]">
                        <div className="inline-flex flex-nowrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            aria-label="CHI TIẾT"
                            title="Xem chi tiết & In hóa đơn"
                            onClick={() => {
                              setDetailPrintMode('A4');
                              setDetailInvoiceId(p.id);
                            }}
                            className="group relative inline-flex h-8 w-8 items-center justify-center border border-[#E4E4E7] bg-white text-[#0A0A0A] transition hover:border-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-white"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            <span role="tooltip" className={tooltipCls}>
                              Xem chi tiết &amp; In hóa đơn
                            </span>
                          </button>
                          {p.status === 'PENDING' && (
                            <>
                              <button
                                type="button"
                                aria-label="DUYỆT PAID & IN BILL"
                                title="Duyệt thanh toán (PAID) & In Bill"
                                onClick={() => void handleConfirm(p.id)}
                                className="group relative inline-flex h-8 w-8 items-center justify-center border border-[#16A34A] bg-[#16A34A] text-white transition hover:bg-[#15803D]"
                              >
                                <Check className="h-3.5 w-3.5" />
                                <span role="tooltip" className={tooltipCls}>
                                  Duyệt PAID &amp; In Bill
                                </span>
                              </button>
                              <button
                                type="button"
                                aria-label="THẤT BẠI"
                                title="Đánh dấu thanh toán thất bại"
                                onClick={() => void handleFail(p.id)}
                                className="group relative inline-flex h-8 w-8 items-center justify-center border border-[#DC2626] bg-white text-[#DC2626] transition hover:bg-[#DC2626] hover:text-white"
                              >
                                <XCircle className="h-3.5 w-3.5" />
                                <span role="tooltip" className={tooltipCls}>
                                  Đánh dấu thất bại
                                </span>
                              </button>
                            </>
                          )}
                          {p.status === 'PAID' && canRefund && p.finalAmount > 0 && (
                            <button
                              type="button"
                              aria-label="HOÀN TIỀN"
                              title="Hoàn tiền hóa đơn"
                              onClick={() => {
                                setRefundTarget(p);
                                setRefundReason('');
                                setRefundAmount(String(p.finalAmount));
                                setRevokeMembership(true);
                              }}
                              className="group relative inline-flex h-8 w-8 items-center justify-center border border-[#0A0A0A] bg-white text-[#0A0A0A] transition hover:bg-[#0A0A0A] hover:text-white"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              <span role="tooltip" className={tooltipCls}>
                                Hoàn tiền hóa đơn
                              </span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {filteredPayments.length > PAGE_SIZE && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E4E4E7] bg-[#F5F5F7] px-5 py-3 text-xs">
              <span className="font-mono text-zinc-600">
                Trang <strong>{safePage}</strong> / {totalPages} • Hiển thị {pagedPayments.length} /{' '}
                {filteredPayments.length} hóa đơn
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="border border-[#0A0A0A] bg-white px-3 py-1.5 text-[11px] font-extrabold uppercase text-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-white disabled:opacity-40"
                >
                  ← TRANG TRƯỚC
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="border border-[#0A0A0A] bg-white px-3 py-1.5 text-[11px] font-extrabold uppercase text-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-white disabled:opacity-40"
                >
                  TRANG SAU →
                </button>
              </div>
            </div>
          )}
        </div>
        </LuxuryStageEntrance>
      </main>

      {/* Sharp 0px Refund Confirmation Modal */}
      {refundTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md border border-[#0A0A0A] bg-white">
            <div className="flex items-center justify-between bg-[#0A0A0A] px-5 py-4 text-white">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-[#FF5500]">
                  XÁC NHẬN HOÀN TIỀN GIAO DỊCH
                </p>
                <h3 className="font-mono text-base font-extrabold">{refundTarget.invoiceCode}</h3>
              </div>
              <button
                type="button"
                onClick={() => setRefundTarget(null)}
                aria-label="Đóng"
                className="text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleRefundSubmit(e)} className="space-y-4 p-5 text-xs">
              <div className="border border-[#E4E4E7] bg-[#F5F5F7] p-3">
                <p className="text-zinc-500">Giá trị gốc hóa đơn đã thu</p>
                <p className="mt-1 text-xl font-extrabold tabular-nums text-[#0A0A0A]">
                  {formatVnd(refundTarget.finalAmount)}
                </p>
                <p className="mt-0.5 text-zinc-600">
                  Hội viên: <strong>{refundTarget.member?.user?.fullName ?? 'Hội viên'}</strong>
                </p>
              </div>

              <div>
                <label className="mb-1.5 block font-bold uppercase text-zinc-600">
                  Số tiền hoàn lại (VND — hỗ trợ hoàn 1 phần hoặc toàn phần) *
                </label>
                <input
                  type="number"
                  required
                  min={1000}
                  max={refundTarget.finalAmount}
                  step={1000}
                  value={refundAmount}
                  onChange={(e) => setRefundAmount(e.target.value)}
                  className="w-full border border-[#E4E4E7] px-3 py-2.5 font-mono text-sm font-extrabold text-[#DC2626] outline-none focus:border-[#0A0A0A]"
                />
                <p className="mt-1 text-[11px] text-zinc-500">
                  Tối đa: {formatVnd(refundTarget.finalAmount)}
                </p>
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 border border-[#E4E4E7] bg-red-50/60 p-3 text-zinc-800">
                <input
                  type="checkbox"
                  checked={revokeMembership}
                  onChange={(e) => setRevokeMembership(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#DC2626]"
                />
                <span>
                  <strong className="uppercase text-[#DC2626]">
                    Thu hồi ngay gói tập của hội viên (CANCELLED)
                  </strong>
                  <span className="block text-[11px] text-zinc-600">
                    Ngăn hội viên tiếp tục check-in sau khi đã hoàn tiền. Bỏ chọn nếu chỉ hoàn 1 phần phí chênh lệch.
                  </span>
                </span>
              </label>

              <div>
                <label className="mb-1.5 block font-bold uppercase text-zinc-600">
                  Lý do hoàn tiền (tối thiểu 5 ký tự) *
                </label>
                <textarea
                  required
                  minLength={5}
                  rows={3}
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  placeholder="VD: Khách chuyển công tác, đã đối chiếu chứng từ hoàn tiền..."
                  className="w-full border border-[#E4E4E7] p-3 text-sm outline-none focus:border-[#0A0A0A]"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRefundTarget(null)}
                  className="border border-[#E4E4E7] px-4 py-2.5 font-bold uppercase text-zinc-600"
                >
                  HỦY
                </button>
                <button
                  type="submit"
                  disabled={refunding}
                  className="bg-[#DC2626] px-5 py-2.5 font-extrabold uppercase text-white transition hover:bg-red-700 disabled:opacity-50"
                >
                  {refunding ? 'ĐANG XỬ LÝ...' : 'XÁC NHẬN HOÀN TIỀN'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {detailInvoiceId && (
        <InvoiceDetailModal
          paymentId={detailInvoiceId}
          defaultPrintMode={detailPrintMode}
          onClose={() => setDetailInvoiceId(null)}
        />
      )}
    </div>
  );
}
