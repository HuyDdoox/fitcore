'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, CreditCard, QrCode, RotateCcw, Search, X, XCircle } from 'lucide-react';
import { Role, type ApiResponse } from '@gympilot/shared';
import { apiClient } from '@/lib/api';
import { useAuthStore } from '@/lib/auth-store';
import { toast } from '@/lib/toast';
import { formatVnd } from '@/lib/utils';

interface PaymentItem {
  id: string;
  invoiceCode: string;
  subtotalAmount: number;
  discountAmount: number;
  finalAmount: number;
  method: string;
  status: string;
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

  // Payment filters
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [methodFilter, setMethodFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  // Refund modal state (replaces window.prompt)
  const [refundTarget, setRefundTarget] = useState<PaymentItem | null>(null);
  const [refundReason, setRefundReason] = useState('');
  const [refunding, setRefunding] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [payRes, brRes] = await Promise.all([
        apiClient.get<ApiResponse<PaymentItem[]>>('/payments'),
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
  }, [canCheckIn]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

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

  const handleConfirm = async (id: string) => {
    try {
      await apiClient.post(`/payments/${id}/confirm`);
      toast.success('Đã duyệt thanh toán PAID', 'Gói hội viên đã được kích hoạt tự động.');
      await loadAll();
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
    setRefunding(true);
    try {
      await apiClient.post(`/payments/${refundTarget.id}/refund`, {
        reason: refundReason.trim(),
      });
      toast.success(
        'Hoàn tiền thành công',
        `Hóa đơn ${refundTarget.invoiceCode} đã chuyển sang REFUNDED và ghi nhận AuditLog.`
      );
      setRefundTarget(null);
      setRefundReason('');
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
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E4E4E7] bg-white px-6 py-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-zinc-400">
            ADMIN PORTAL / QUẦY LỄ TÂN &amp; KẾ TOÁN
          </p>
          <h1 className="text-xl font-extrabold uppercase tracking-tight">
            {canCheckIn ? 'THANH TOÁN & CHECK-IN QR' : 'ĐỐI SOÁT HÓA ĐƠN & HOÀN TIỀN'}
          </h1>
        </div>
      </header>

      <main className="space-y-6 p-6">
        {/* Quick QR Check-in Desk: Only rendered for RECEPTIONIST / BRANCH_MANAGER / SUPER_ADMIN */}
        {canCheckIn && (
          <div className="grid gap-6 lg:grid-cols-12">
            <form
              onSubmit={(e) => void handleQrCheckIn(e)}
              className="border border-[#0A0A0A] bg-white p-6 lg:col-span-5"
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

            <div className="border border-[#E4E4E7] bg-white p-6 lg:col-span-7">
              <h2 className="text-sm font-extrabold uppercase">
                LỊCH SỬ CHECK-IN GẦN NHẤT ({checkIns.length})
              </h2>
              <div className="mt-4 max-h-52 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#E4E4E7] bg-[#F5F5F7] font-bold uppercase text-zinc-600">
                    <tr>
                      <th className="px-4 py-2.5">HỘI VIÊN</th>
                      <th className="px-4 py-2.5">GÓI TẬP</th>
                      <th className="px-4 py-2.5">PHƯƠNG THỨC</th>
                      <th className="px-4 py-2.5">THỜI GIAN</th>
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
                          <td className="px-4 py-2.5 font-bold">
                            {c.memberName ?? `${c.id.slice(0, 10)}…`}
                          </td>
                          <td className="px-4 py-2.5 text-zinc-600">
                            {c.planName ?? 'Gói hội viên'}
                          </td>
                          <td className="px-4 py-2.5 font-mono font-bold text-[#FF5500]">
                            {c.method}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-zinc-600">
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

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-zinc-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm mã HĐ / hội viên..."
                  className="w-48 border border-[#E4E4E7] bg-[#F5F5F7] py-2 pl-8 pr-3 outline-none focus:border-[#0A0A0A]"
                />
              </div>
              <select
                aria-label="Lọc trạng thái hóa đơn"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="border border-[#E4E4E7] bg-white px-3 py-2 font-bold uppercase"
              >
                <option value="ALL">TẤT CẢ TRẠNG THÁI</option>
                <option value="PENDING">PENDING</option>
                <option value="PAID">PAID</option>
                <option value="REFUNDED">REFUNDED</option>
                <option value="FAILED">FAILED</option>
              </select>
              <select
                aria-label="Lọc phương thức thanh toán"
                value={methodFilter}
                onChange={(e) => setMethodFilter(e.target.value)}
                className="border border-[#E4E4E7] bg-white px-3 py-2 font-bold uppercase"
              >
                <option value="ALL">TẤT CẢ PHƯƠNG THỨC</option>
                <option value="BANK_TRANSFER">BANK_TRANSFER</option>
                <option value="CASH">CASH</option>
                <option value="MOMO">MOMO</option>
                <option value="VNPAY">VNPAY</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E4E4E7] bg-[#F5F5F7] font-bold uppercase text-zinc-600">
                <tr>
                  <th className="px-5 py-3">MÃ HÓA ĐƠN</th>
                  <th className="px-5 py-3">HỘI VIÊN</th>
                  <th className="px-5 py-3">GÓI TẬP</th>
                  <th className="px-5 py-3">THÀNH TIỀN</th>
                  <th className="px-5 py-3">PHƯƠNG THỨC</th>
                  <th className="px-5 py-3">TRẠNG THÁI</th>
                  <th className="px-5 py-3 text-right">THAO TÁC</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7] tabular-nums">
                {filteredPayments.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-8 text-center text-zinc-500">
                      Chưa có hóa đơn nào khớp bộ lọc.
                    </td>
                  </tr>
                ) : (
                  filteredPayments.map((p) => (
                    <tr key={p.id} className="hover:bg-[#F5F5F7]/60">
                      <td className="px-5 py-3.5 font-mono font-bold">{p.invoiceCode}</td>
                      <td className="px-5 py-3.5 font-bold">
                        {p.member?.user?.fullName ?? 'Hội viên'}
                      </td>
                      <td className="px-5 py-3.5 font-semibold">
                        {p.membership?.plan?.name ?? 'Gói hội viên'}
                      </td>
                      <td className="px-5 py-3.5 font-extrabold text-[#FF5500]">
                        {formatVnd(p.finalAmount)}
                      </td>
                      <td className="px-5 py-3.5 font-mono text-[11px]">{p.method}</td>
                      <td className="px-5 py-3.5">
                        <span
                          className={`px-2.5 py-1 text-[10px] font-extrabold uppercase text-white ${
                            p.status === 'PAID'
                              ? 'bg-[#16A34A]'
                              : p.status === 'PENDING'
                                ? 'bg-[#FF5500]'
                                : p.status === 'REFUNDED'
                                  ? 'bg-[#0A0A0A]'
                                  : 'bg-zinc-500'
                          }`}
                        >
                          {p.status}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {p.status === 'PENDING' && (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleConfirm(p.id)}
                                className="inline-flex items-center gap-1 bg-[#16A34A] px-2.5 py-1.5 text-[10px] font-extrabold uppercase text-white"
                              >
                                <Check className="h-3 w-3" /> DUYỆT PAID
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleFail(p.id)}
                                className="inline-flex items-center gap-1 border border-[#DC2626] px-2.5 py-1.5 text-[10px] font-extrabold uppercase text-[#DC2626]"
                              >
                                <XCircle className="h-3 w-3" /> THẤT BẠI
                              </button>
                            </>
                          )}
                          {p.status === 'PAID' && canRefund && (
                            <button
                              type="button"
                              onClick={() => {
                                setRefundTarget(p);
                                setRefundReason('');
                              }}
                              className="inline-flex items-center gap-1 border border-[#0A0A0A] px-2.5 py-1.5 text-[10px] font-extrabold uppercase hover:bg-[#0A0A0A] hover:text-white"
                            >
                              <RotateCcw className="h-3 w-3" /> HOÀN TIỀN
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </main>

      {/* Sharp 0px Refund Confirmation Modal */}
      {refundTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md border border-[#0A0A0A] bg-white">
            <div className="flex items-center justify-between bg-[#0A0A0A] px-5 py-4 text-white">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-[#FF5500]">
                  XỬ LÝ HOÀN TIỀN (GHI AUDITLOG)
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
                <p className="text-zinc-500">Số tiền hoàn lại cho khách</p>
                <p className="mt-1 text-xl font-extrabold tabular-nums text-[#DC2626]">
                  {formatVnd(refundTarget.finalAmount)}
                </p>
                <p className="mt-0.5 text-zinc-600">
                  Hội viên: <strong>{refundTarget.member?.user?.fullName ?? 'Hội viên'}</strong>
                </p>
              </div>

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
    </div>
  );
}
