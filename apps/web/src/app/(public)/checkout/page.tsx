'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowRight, Check, CheckCircle2, Copy, FileText, Lock, QrCode } from 'lucide-react';
import type { ApiResponse } from '@gympilot/shared';
import { InvoiceDetailModal } from '@/components/invoices/InvoiceDetailModal';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { apiClient } from '@/lib/api';
import { useAuthStore } from '@/lib/auth-store';
import { toast } from '@/lib/toast';
import { formatVnd } from '@/lib/utils';

interface ApiPlan {
  id: string;
  name: string;
  type: string;
  price: number;
  durationDays: number | null;
}

interface ApiBranch {
  id: string;
  code: string;
  name: string;
}

interface WalletItem {
  id: string;
  status: string;
  voucher: {
    code: string;
    discountType: 'PERCENT' | 'FIXED';
    discountValue: number;
    maxDiscountAmount: number | null;
    minOrderAmount: number;
  } | null;
}

interface CheckoutResult {
  payment: {
    id: string;
    invoiceCode: string;
    subtotalAmount: number;
    discountAmount: number;
    finalAmount: number;
    method: 'BANK_TRANSFER' | 'CASH';
    status: string;
  };
  membership: { id: string; status: string } | null;
}

export default function CheckoutPage() {
  const { user } = useAuthStore();
  const [plans, setPlans] = useState<ApiPlan[]>([]);
  const [branches, setBranches] = useState<ApiBranch[]>([]);
  const [wallet, setWallet] = useState<WalletItem[]>([]);
  const [selectedPlanId, setSelectedPlanId] = useState('');
  const [branchId, setBranchId] = useState('');
  const [selectedVoucherId, setSelectedVoucherId] = useState('');
  const [method, setMethod] = useState<'BANK_TRANSFER' | 'CASH'>('BANK_TRANSFER');
  const [walletLoading, setWalletLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [reportingQr, setReportingQr] = useState(false);
  const [qrReported, setQrReported] = useState(false);
  const [payosLoading, setPayosLoading] = useState(false);
  const [result, setResult] = useState<CheckoutResult | null>(null);
  const [detailInvoiceId, setDetailInvoiceId] = useState<string | null>(null);
  const [bankCfg, setBankCfg] = useState<{
    activeGateway: 'SEPAY' | 'PAYOS';
    bankCode: string;
    bankShortName: string;
    accountNo: string;
    accountName: string;
    orderPrefix: string;
    payosEnabled: boolean;
  }>({
    activeGateway: 'SEPAY',
    bankCode: 'MB',
    bankShortName: 'MBBank',
    accountNo: '0901000001',
    accountName: 'FITCORE STUDIO',
    orderPrefix: 'INV',
    payosEnabled: false,
  });

  // Auto-poll payment status every 3s while PENDING (detects SePay/PayOS webhook or receptionist confirm)
  useEffect(() => {
    if (!result || result.payment.status !== 'PENDING') return;
    const paymentId = result.payment.id;
    const timer = window.setInterval(() => {
      void apiClient
        .get<ApiResponse<{ status: string }>>(`/payments/${paymentId}/status`)
        .then((res) => {
          if (res.data.success && res.data.data.status === 'PAID') {
            setResult((prev) =>
              prev ? { ...prev, payment: { ...prev.payment, status: 'PAID' } } : prev
            );
            toast.success(
              'Thanh toán thành công!',
              'Gói hội viên của bạn đã được kích hoạt tự động.'
            );
          }
        })
        .catch(() => {});
    }, 3000);
    return () => window.clearInterval(timer);
  }, [result]);

  const handleReportQrScanned = async () => {
    if (!result) return;
    setReportingQr(true);
    try {
      const res = await apiClient.post<ApiResponse<{ status: string; reported: boolean }>>(
        `/payments/${result.payment.id}/report-qr-scanned`
      );
      if (res.data.success) {
        setQrReported(true);
        toast.info(
          'Đã ghi nhận bạn đã quét mã QR!',
          'Hóa đơn đang ở trạng thái CHỜ DUYỆT. Nhân viên FitCore sẽ xác nhận tiền thật, kích hoạt gói và in bill cho bạn.'
        );
      }
    } catch (err) {
      toast.error(
        'Không thể gửi thông báo quét QR',
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
          'Vui lòng thử lại hoặc báo trực tiếp cho Lễ tân.'
      );
    } finally {
      setReportingQr(false);
    }
  };

  const handleOpenPayosLink = async () => {
    if (!result) return;
    setPayosLoading(true);
    try {
      const res = await apiClient.post<ApiResponse<{ checkoutUrl: string }>>(
        `/payments/${result.payment.id}/payos-link`
      );
      if (res.data.success && res.data.data.checkoutUrl) {
        window.open(res.data.data.checkoutUrl, '_blank', 'noopener,noreferrer');
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Chưa cấu hình PayOS hoặc cổng PayOS đang bận.';
      toast.error('Không thể mở PayOS', msg);
    } finally {
      setPayosLoading(false);
    }
  };

  useEffect(() => {
    const params =
      typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const queryPlanId = params?.get('planId') ?? null;
    const queryVoucherId = params?.get('voucherId') ?? null;

    void apiClient
      .get<ApiResponse<typeof bankCfg>>('/integrations/public-payment-config')
      .then((res) => {
        if (res.data.success) setBankCfg(res.data.data);
      })
      .catch(() => {});

    void apiClient
      .get<ApiResponse<ApiPlan[]>>('/plans?isActive=true')
      .then((res) => {
        if (res.data.success && res.data.data.length > 0) {
          setPlans(res.data.data);
          const match = queryPlanId ? res.data.data.find((p) => p.id === queryPlanId) : null;
          const preferred =
            match ??
            res.data.data.find((p) => p.type === 'MONTHLY' && p.price >= 500_000) ??
            res.data.data.find((p) => p.price >= 500_000) ??
            res.data.data[0];
          setSelectedPlanId(preferred.id);
        }
      })
      .catch(() => {});

    void apiClient
      .get<ApiResponse<ApiBranch[]>>('/branches')
      .then((res) => {
        if (res.data.success && res.data.data.length > 0) {
          setBranches(res.data.data);
          setBranchId(res.data.data[0].id);
        }
      })
      .catch(() => {});

    if (user) {
      setWalletLoading(true);
      void apiClient
        .get<ApiResponse<WalletItem[]>>('/vouchers/wallet')
        .then((res) => {
          if (res.data.success) {
            const available = res.data.data.filter((w) => w.status === 'AVAILABLE' && w.voucher);
            setWallet(available);
            const matchedVoucher = queryVoucherId
              ? available.find((w) => w.id === queryVoucherId)
              : null;
            if (matchedVoucher) {
              setSelectedVoucherId(matchedVoucher.id);
            } else if (available.length > 0) {
              setSelectedVoucherId(available[0].id);
            }
          }
        })
        .catch(() => {})
        .finally(() => setWalletLoading(false));
    }
  }, [user]);

  const currentPlan = plans.find((p) => p.id === selectedPlanId) ?? plans[0];
  const currentWallet = wallet.find((w) => w.id === selectedVoucherId);
  const subtotal = currentPlan?.price ?? 0;

  let discount = 0;
  if (currentWallet?.voucher && subtotal >= currentWallet.voucher.minOrderAmount) {
    const v = currentWallet.voucher;
    const raw =
      v.discountType === 'PERCENT'
        ? Math.floor((subtotal * v.discountValue) / 100)
        : v.discountValue;
    discount = Math.min(v.maxDiscountAmount ? Math.min(raw, v.maxDiscountAmount) : raw, subtotal);
  }
  const total = Math.max(0, subtotal - discount);

  const handleCheckout = async () => {
    if (!currentPlan) return;
    setSubmitting(true);
    const idempotencyKey = `web-co-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    try {
      const res = await apiClient.post<ApiResponse<CheckoutResult>>('/payments/checkout', {
        planId: currentPlan.id,
        branchId: branchId || 'Q1-MAIN',
        method,
        memberVoucherId: selectedVoucherId || undefined,
        idempotencyKey,
      });
      if (res.data.success) {
        setQrReported(false);
        setResult(res.data.data);
        if (res.data.data.payment.status === 'PAID') {
          toast.success(
            'Kích hoạt gói thành công!',
            `Mã HĐ ${res.data.data.payment.invoiceCode} (0₫) đã kích hoạt tự động — thẻ QR của bạn đã sẵn sàng sử dụng ngay.`
          );
        } else {
          toast.success(
            'Tạo hóa đơn thành công',
            `Mã HĐ ${res.data.data.payment.invoiceCode} — vui lòng quét QR hoặc thanh toán tại quầy để nhân viên duyệt.`
          );
        }
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Vui lòng đăng nhập tại /login trước khi tạo đơn thanh toán.';
      toast.error('Thanh toán thất bại', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const copyInvoiceCode = (code: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(code);
      toast.info('Đã sao chép mã chuyển khoản', code);
    }
  };

  const transferContent = result
    ? result.payment.invoiceCode.replace(/[^A-Z0-9]/gi, '').toUpperCase()
    : '';

  const vietQrUrl = result
    ? `https://qr.sepay.vn/img?acc=${encodeURIComponent(bankCfg.accountNo)}&bank=${encodeURIComponent(bankCfg.bankShortName)}&amount=${result.payment.finalAmount}&des=${encodeURIComponent(transferContent)}&template=compact`
    : '';

  return (
    <div className="min-h-[calc(100vh-65px)] bg-[#F5F5F7] text-[#0A0A0A]">
      {/* Dark Stepper Bar */}
      <div className="border-b border-[#262626] bg-[#0A0A0A] px-6 py-4 text-center text-xs font-extrabold uppercase tracking-widest">
        <span className="text-zinc-500">01 CHỌN GÓI</span>
        <span className="mx-3 text-zinc-700">———</span>
        <span className={result ? 'text-zinc-500' : 'text-[#FF5500]'}>02 THANH TOÁN</span>
        <span className="mx-3 text-zinc-700">———</span>
        <span className={result ? 'text-[#FF5500]' : 'text-zinc-500'}>03 KÍCH HOẠT</span>
      </div>

      <main className="mx-auto grid max-w-6xl gap-6 px-6 py-10 lg:grid-cols-12">
        {/* Left Column: Forms or VietQR Receipt */}
        <div className="space-y-6 lg:col-span-7">
          {!user && (
            <div className="flex flex-wrap items-center justify-between gap-4 border border-[#0A0A0A] bg-[#0A0A0A] p-5 text-white">
              <div className="flex items-center gap-3 text-xs">
                <Lock className="h-5 w-5 shrink-0 text-[#FF5500]" />
                <div>
                  <p className="font-extrabold uppercase">VUI LÒNG ĐĂNG NHẬP ĐỂ ĐĂNG KÝ GÓI</p>
                  <p className="mt-0.5 text-zinc-400">
                    Hóa đơn, thẻ QR Check-in và Ví Voucher được gắn trực tiếp vào tài khoản của bạn.
                  </p>
                </div>
              </div>
              <Link
                href="/login"
                className="bg-[#FF5500] px-4 py-2.5 text-xs font-extrabold uppercase text-white hover:bg-[#E04B00]"
              >
                ĐĂNG NHẬP NGAY →
              </Link>
            </div>
          )}

          {result ? (
            result.payment.status === 'PAID' ? (
              <div className="border border-[#16A34A] bg-white p-8">
                <div className="inline-flex items-center gap-2 bg-[#16A34A] px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-white">
                  <Check className="h-4 w-4" /> THANH TOÁN THÀNH CÔNG
                </div>
                <h2 className="mt-4 text-2xl font-extrabold uppercase tracking-tight">
                  GÓI HỘI VIÊN ĐÃ ĐƯỢC KÍCH HOẠT!
                </h2>
                <p className="mt-2 text-sm text-zinc-600">
                  Hóa đơn <strong className="font-mono">{result.payment.invoiceCode}</strong> (
                  <strong>{formatVnd(result.payment.finalAmount)}</strong>) đã được xác nhận. Thẻ
                  QR Check-in và quyền lợi hội viên của bạn đã sẵn sàng sử dụng ngay.
                </p>
                <div className="mt-6 flex flex-wrap gap-3">
                  <Link
                    href="/member"
                    className="inline-flex items-center gap-2 bg-[#FF5500] px-6 py-3.5 text-xs font-extrabold uppercase tracking-wider text-white hover:bg-[#E04B00]"
                  >
                    VÀO MEMBER PORTAL TẬP NGAY <ArrowRight className="h-4 w-4" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => setDetailInvoiceId(result.payment.id)}
                    className="inline-flex items-center gap-2 border border-[#0A0A0A] px-5 py-3.5 text-xs font-extrabold uppercase hover:bg-[#0A0A0A] hover:text-white"
                  >
                    <FileText className="h-4 w-4" /> XEM &amp; IN HÓA ĐƠN
                  </button>
                </div>
              </div>
            ) : (
            <div className="border border-[#0A0A0A] bg-white p-6">
              <div className="flex items-center justify-between border-b border-[#E4E4E7] pb-4">
                <div>
                  <p className="font-mono text-[11px] font-bold uppercase text-[#FF5500]">
                    ● ĐANG CHỜ XÁC NHẬN THANH TOÁN
                  </p>
                  <h2 className="mt-1 text-lg font-extrabold uppercase">
                    {result.payment.method === 'BANK_TRANSFER'
                      ? 'QUÉT MÃ VIETQR ĐỂ THANH TOÁN'
                      : 'THANH TOÁN TIỀN MẶT TẠI QUẦY'}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => copyInvoiceCode(result.payment.invoiceCode)}
                  className="inline-flex items-center gap-1.5 border border-[#0A0A0A] px-3 py-1.5 font-mono text-xs font-bold hover:bg-[#0A0A0A] hover:text-white"
                >
                  <Copy className="h-3.5 w-3.5" /> {result.payment.invoiceCode}
                </button>
              </div>

              {result.payment.method === 'BANK_TRANSFER' ? (
                <div className="mt-6 grid items-center gap-6 sm:grid-cols-2">
                  <div className="flex flex-col items-center border border-[#E4E4E7] bg-[#F5F5F7] p-4">
                    <img
                      src={vietQrUrl}
                      alt={`VietQR ${result.payment.invoiceCode}`}
                      className="h-56 w-56 object-contain"
                    />
                    <p className="mt-2 text-center font-mono text-[11px] font-bold uppercase text-zinc-700">
                      {bankCfg.bankShortName} • {bankCfg.accountNo}
                    </p>
                    <p className="text-center font-mono text-[10px] font-bold uppercase text-zinc-500">
                      {bankCfg.accountName}
                    </p>
                  </div>
                  <div className="space-y-3 text-xs">
                    <div className="border border-[#E4E4E7] p-3">
                      <p className="text-zinc-500">Số tiền cần chuyển</p>
                      <p className="mt-1 text-xl font-extrabold text-[#FF5500] tabular-nums">
                        {formatVnd(result.payment.finalAmount)}
                      </p>
                    </div>
                    <div className="border border-[#E4E4E7] p-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-zinc-500">Nội dung chuyển khoản (bắt buộc)</p>
                        <button
                          type="button"
                          onClick={() => copyInvoiceCode(transferContent)}
                          className="inline-flex items-center gap-1 font-mono text-[10px] font-bold text-[#FF5500] hover:underline"
                        >
                          <Copy className="h-3 w-3" /> COPY
                        </button>
                      </div>
                      <p className="mt-1 font-mono text-sm font-extrabold">{transferContent}</p>
                    </div>
                    <p className="text-zinc-500">
                      Sau khi quét mã QR, vui lòng bấm xác nhận bên dưới để báo cho Lễ tân/Kế toán
                      kiểm tra tiền thật, duyệt kích hoạt gói (PAID) và in bill chính thức.
                    </p>
                    {bankCfg.payosEnabled && (
                      <button
                        type="button"
                        disabled={payosLoading}
                        onClick={() => void handleOpenPayosLink()}
                        className="w-full border border-[#0A0A0A] bg-[#0A0A0A] py-2.5 text-[11px] font-extrabold uppercase tracking-wider text-white transition hover:bg-[#FF5500] hover:border-[#FF5500] disabled:opacity-50"
                      >
                        {payosLoading ? 'ĐANG TẠO LINK PAYOS...' : 'MỞ TRANG THANH TOÁN PAYOS'}
                      </button>
                    )}
                    {qrReported ? (
                      <div className="border border-[#FF5500] bg-orange-50 p-3 text-[#0A0A0A]">
                        <p className="flex items-center gap-1.5 font-extrabold uppercase text-[#FF5500]">
                          <CheckCircle2 className="h-4 w-4 shrink-0" />
                          ĐÃ GỬI BÁO QUÉT QR — CHỜ NHÂN VIÊN DUYỆT TIỀN THẬT
                        </p>
                        <p className="mt-1 text-[11px] text-zinc-600">
                          Hóa đơn vẫn ở trạng thái <strong>PENDING</strong> (chưa tính doanh thu)
                          cho đến khi Lễ tân / Kế toán FitCore đối soát tài khoản và xác nhận PAID.
                        </p>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={reportingQr}
                        onClick={() => void handleReportQrScanned()}
                        className="w-full border border-[#0A0A0A] bg-[#FF5500] py-3 text-[11px] font-extrabold uppercase tracking-wider text-white transition hover:bg-[#E04B00] disabled:opacity-50"
                      >
                        {reportingQr
                          ? 'ĐANG GỬI XÁC NHẬN...'
                          : 'XÁC NHẬN ĐÃ CHUYỂN KHOẢN'}
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="mt-6 border border-[#E4E4E7] bg-[#F5F5F7] p-5 text-xs">
                  <p className="flex items-center gap-2 font-extrabold uppercase">
                    <QrCode className="h-4 w-4 text-[#FF5500]" /> XUẤT TRÌNH MÃ HÓA ĐƠN TẠI QUẦY LỄ TÂN
                  </p>
                  <p className="mt-2 text-zinc-600">
                    Đọc mã <strong className="font-mono">{result.payment.invoiceCode}</strong> kèm
                    số tiền <strong>{formatVnd(result.payment.finalAmount)}</strong> để Lễ tân xác
                    nhận kích hoạt gói ngay lập tức.
                  </p>
                </div>
              )}

              <div className="mt-6 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => setDetailInvoiceId(result.payment.id)}
                  className="inline-flex items-center gap-2 border border-[#0A0A0A] bg-white px-5 py-3 text-xs font-extrabold uppercase tracking-wider text-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-white"
                >
                  <FileText className="h-4 w-4" /> XEM CHI TIẾT HÓA ĐƠN
                </button>
                <Link
                  href="/member/billing"
                  className="inline-flex items-center gap-2 bg-[#0A0A0A] px-5 py-3 text-xs font-extrabold uppercase tracking-wider text-white hover:bg-[#FF5500]"
                >
                  LỊCH SỬ HÓA ĐƠN <ArrowRight className="h-4 w-4" />
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setQrReported(false);
                    setResult(null);
                  }}
                  className="border border-[#E4E4E7] px-5 py-3 text-xs font-bold uppercase text-zinc-600 hover:border-[#0A0A0A]"
                >
                  TẠO ĐƠN KHÁC
                </button>
              </div>
            </div>
            )
          ) : (
            <>
              <div className="border border-[#E4E4E7] bg-white p-6">
                <h2 className="text-base font-extrabold uppercase tracking-tight">
                  01. CHỌN GÓI TẬP &amp; CHI NHÁNH
                </h2>
                <div className="mt-5 grid gap-4 text-xs sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block font-semibold text-zinc-600">Gói hội viên</label>
                    <select
                      value={selectedPlanId}
                      onChange={(e) => setSelectedPlanId(e.target.value)}
                      className="w-full border border-[#E4E4E7] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#0A0A0A]"
                    >
                      {plans.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} — {formatVnd(p.price)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1.5 block font-semibold text-zinc-600">Chi nhánh chính</label>
                    <select
                      value={branchId}
                      onChange={(e) => setBranchId(e.target.value)}
                      className="w-full border border-[#E4E4E7] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#0A0A0A]"
                    >
                      {branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name} ({b.code})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="border border-[#E4E4E7] bg-white p-6">
                <h2 className="text-base font-extrabold uppercase tracking-tight">
                  02. PHƯƠNG THỨC THANH TOÁN
                </h2>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setMethod('BANK_TRANSFER')}
                    className={`border p-4 text-left ${
                      method === 'BANK_TRANSFER'
                        ? 'border-[#FF5500] bg-[#FF5500]/5'
                        : 'border-[#E4E4E7] bg-white'
                    }`}
                  >
                    <p className="text-xs font-extrabold uppercase">CHUYỂN KHOẢN VIETQR</p>
                    <p className="mt-1 text-xs text-zinc-500">Sinh mã QR tự điền số tiền &amp; nội dung</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMethod('CASH')}
                    className={`border p-4 text-left ${
                      method === 'CASH'
                        ? 'border-[#FF5500] bg-[#FF5500]/5'
                        : 'border-[#E4E4E7] bg-white'
                    }`}
                  >
                    <p className="text-xs font-extrabold uppercase">TIỀN MẶT TẠI QUẦY</p>
                    <p className="mt-1 text-xs text-zinc-500">Thanh toán trực tiếp tại quầy Lễ tân</p>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Right Summary */}
        <div className="lg:col-span-5">
          <div className="border border-[#0A0A0A] bg-white p-6">
            <h2 className="text-base font-extrabold uppercase tracking-tight">TÓM TẮT ĐƠN HÀNG</h2>

            <div className="mt-5 border-b border-[#E4E4E7] pb-4">
              <p className="text-sm font-extrabold uppercase">{currentPlan?.name ?? 'Đang tải...'}</p>
              <p className="mt-1 text-xs text-zinc-500">
                {currentPlan?.durationDays ? `Thời hạn ${currentPlan.durationDays} ngày` : 'Gói tập FitCore'}
              </p>
            </div>

            {/* Voucher Wallet Selector */}
            <div className="mt-4 border-b border-[#E4E4E7] pb-4">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                VÍ VOUCHER KHẢ DỤNG ({wallet.length})
              </label>
              <select
                value={selectedVoucherId}
                disabled={Boolean(result)}
                onChange={(e) => setSelectedVoucherId(e.target.value)}
                className="mt-2 w-full border border-[#E4E4E7] bg-[#F5F5F7] px-3 py-2 text-xs font-bold outline-none disabled:opacity-60"
              >
                <option value="">— Không áp dụng voucher —</option>
                {wallet.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.voucher?.code} (
                    {w.voucher?.discountType === 'PERCENT'
                      ? `Giảm ${w.voucher.discountValue}%`
                      : `Giảm ${formatVnd(w.voucher?.discountValue ?? 0)}`}
                    )
                  </option>
                ))}
              </select>
              {currentWallet?.voucher && subtotal < currentWallet.voucher.minOrderAmount && (
                <p className="mt-1.5 text-[11px] font-bold text-[#DC2626]">
                  Mã {currentWallet.voucher.code} áp dụng cho gói từ{' '}
                  {formatVnd(currentWallet.voucher.minOrderAmount)} trở lên.
                </p>
              )}
            </div>

            <div className="mt-4 space-y-2.5 text-sm tabular-nums">
              <div className="flex justify-between">
                <span className="text-zinc-500">Tạm tính</span>
                <span className="font-semibold">{formatVnd(subtotal)}</span>
              </div>
              <div className="flex justify-between text-[#16A34A]">
                <span>Giảm giá Voucher</span>
                <span className="font-bold">- {formatVnd(discount)}</span>
              </div>
              <div className="flex justify-between border-t border-[#E4E4E7] pt-3 text-lg font-extrabold">
                <span>TỔNG CỘNG</span>
                <span className="text-[#FF5500]">{formatVnd(total)}</span>
              </div>
            </div>

            {!result && total === 0 && currentPlan && (
              <div className="mt-4 border border-[#16A34A] bg-[#16A34A]/10 p-3 text-xs font-semibold text-[#15803D]">
                Đơn hàng 0₫ — Gói trải nghiệm sẽ được kích hoạt tự động ngay lập tức, không cần quét mã chuyển khoản.
              </div>
            )}

            {!result && (
              <button
                type="button"
                disabled={submitting || walletLoading || !currentPlan || !user}
                onClick={handleCheckout}
                className="mt-6 flex w-full items-center justify-center gap-2 bg-[#FF5500] py-4 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-[#E04B00] disabled:opacity-50"
              >
                {submitting
                  ? 'ĐANG XỬ LÝ...'
                  : total === 0
                    ? 'KÍCH HOẠT MIỄN PHÍ NGAY'
                    : 'XÁC NHẬN THANH TOÁN'}{' '}
                <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </main>

      <InvoiceDetailModal
        paymentId={detailInvoiceId}
        onClose={() => setDetailInvoiceId(null)}
      />

      <PublicFooter />
    </div>
  );
}
