'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  Lock,
  Radio,
  ShieldCheck,
  Smartphone,
  X,
  XCircle,
} from 'lucide-react';
import type { ApiResponse } from '@gympilot/shared';
import { InvoiceDetailModal } from '@/components/invoices/InvoiceDetailModal';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { FitTag } from '@/components/ui/FitTag';
import { apiClient } from '@/lib/api';
import { useAuthStore } from '@/lib/auth-store';
import { useRealtimeListener } from '@/lib/realtime-sync';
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
    method: 'BANK_TRANSFER';
    status: string;
    providerRef?: string | null;
    paidAt?: string | null;
  };
  membership: { id: string; status: string } | null;
  sandboxToken?: string | null;
  payos?: { checkoutUrl: string; qrCode: string | null; orderCode: number } | null;
}

export default function CheckoutPage() {
  const { user } = useAuthStore();
  const [plans, setPlans] = useState<ApiPlan[]>([]);
  const [branches, setBranches] = useState<ApiBranch[]>([]);
  const [wallet, setWallet] = useState<WalletItem[]>([]);
  const [selectedPlanId, setSelectedPlanId] = useState('');
  const [branchId, setBranchId] = useState('');
  const [selectedVoucherId, setSelectedVoucherId] = useState('');
  const [walletLoading, setWalletLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [payosLoading, setPayosLoading] = useState(false);
  const [result, setResult] = useState<CheckoutResult | null>(null);
  const [detailInvoiceId, setDetailInvoiceId] = useState<string | null>(null);
  const [acceptedContract, setAcceptedContract] = useState(false);
  const [showContractModal, setShowContractModal] = useState(false);
  const [cancellingOrder, setCancellingOrder] = useState(false);
  const [qrExpiresAtMs, setQrExpiresAtMs] = useState<number | null>(null);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const [bankCfg, setBankCfg] = useState<{
    activeGateway: 'SANDBOX' | 'SEPAY' | 'PAYOS';
    bankCode: string;
    bankShortName: string;
    accountNo: string;
    accountName: string;
    orderPrefix: string;
    payosEnabled: boolean;
  }>({
    activeGateway: 'SANDBOX',
    bankCode: 'MB',
    bankShortName: 'MBBank',
    accountNo: '0901000001',
    accountName: 'FITCORE STUDIO',
    orderPrefix: 'INV',
    payosEnabled: false,
  });

  const checkPaymentStatusNow = useCallback((paymentId: string) => {
    void apiClient
      .get<ApiResponse<{ status: string; providerRef?: string | null; paidAt?: string | null }>>(
        `/payments/${paymentId}/status`,
        { headers: { 'x-bypass-cache': '1' } }
      )
      .then((res) => {
        if (!res.data.success) return;
        const st = res.data.data;
        if (st.status === 'PAID') {
          setResult((prev) => {
            if (!prev || prev.payment.status === 'PAID') return prev;
            toast.success(
              'Thanh toán thành công!',
              'Gói hội viên của bạn đã được kích hoạt tự động.'
            );
            return {
              ...prev,
              payment: {
                ...prev.payment,
                status: 'PAID',
                providerRef: st.providerRef ?? prev.payment.providerRef,
                paidAt: st.paidAt ?? new Date().toISOString(),
              },
            };
          });
        } else if (st.status === 'FAILED' || st.status === 'CANCELLED') {
          setResult((prev) => {
            if (!prev || prev.payment.status === st.status) return prev;
            toast.error(
              'Giao dịch đã bị hủy',
              'Đơn chờ thanh toán đã được hủy hoặc hết hạn 15 phút — gói tập chưa kích hoạt.'
            );
            return {
              ...prev,
              payment: { ...prev.payment, status: st.status },
            };
          });
        }
      })
      .catch(() => {});
  }, []);

  // Instant SSE Realtime listener (< 0.5s activation right when phone/bank confirms!)
  useRealtimeListener(['payments', 'overview'], () => {
    if (result && result.payment.status === 'PENDING') {
      checkPaymentStatusNow(result.payment.id);
    }
  });

  // Fallback fast polling every 2s while PENDING (detects PayOS/SePay webhook or Virtual Bank confirm)
  useEffect(() => {
    if (!result || result.payment.status !== 'PENDING') return;
    const paymentId = result.payment.id;
    const timer = window.setInterval(() => {
      checkPaymentStatusNow(paymentId);
    }, 2000);
    return () => window.clearInterval(timer);
  }, [result, checkPaymentStatusNow]);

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
        method: 'BANK_TRANSFER',
        memberVoucherId: selectedVoucherId || undefined,
        idempotencyKey,
      });
      if (res.data.success) {
        setResult(res.data.data);
        if (res.data.data.payment.status === 'PAID') {
          toast.success(
            'Kích hoạt gói thành công!',
            `Mã HĐ ${res.data.data.payment.invoiceCode} (0₫) đã kích hoạt tự động — thẻ QR của bạn đã sẵn sàng sử dụng ngay.`
          );
        } else {
          toast.success(
            'Đã tạo mã QR thanh toán!',
            `Mã HĐ ${res.data.data.payment.invoiceCode} — quét mã QR để thanh toán, hệ thống sẽ tự kích hoạt gói ngay khi thành công.`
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

  const isSandboxMode = bankCfg.activeGateway === 'SANDBOX' && Boolean(result?.sandboxToken);
  const sandboxPayUrl =
    isSandboxMode && result?.sandboxToken
      ? `${typeof window !== 'undefined' ? window.location.origin : 'https://fitcore-huydo2.vercel.app'}/pay-sandbox/${result.sandboxToken}`
      : '';

  const vietQrUrl = result
    ? isSandboxMode
      ? `https://api.qrserver.com/v1/create-qr-code/?size=280x280&margin=8&data=${encodeURIComponent(sandboxPayUrl)}`
      : bankCfg.activeGateway === 'PAYOS' && result.payos?.qrCode
        ? `https://api.qrserver.com/v1/create-qr-code/?size=280x280&margin=8&data=${encodeURIComponent(result.payos.qrCode)}`
        : `https://qr.sepay.vn/img?acc=${encodeURIComponent(bankCfg.accountNo)}&bank=${encodeURIComponent(bankCfg.bankShortName)}&amount=${result.payment.finalAmount}&des=${encodeURIComponent(transferContent)}&template=compact`
    : '';

  useEffect(() => {
    if (!result || result.payment.status !== 'PENDING') {
      setQrExpiresAtMs(null);
      return;
    }
    setQrExpiresAtMs((prev) => prev ?? Date.now() + 15 * 60 * 1000);
    const id = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [result]);

  const handleCancelPending = async () => {
    if (!result || result.payment.status !== 'PENDING') return;
    setCancellingOrder(true);
    try {
      const res = await apiClient.post<ApiResponse<{ status: string }>>(
        `/payments/${result.payment.id}/cancel`,
        { reason: 'Hội viên chủ động hủy đơn chờ trên trang thanh toán.' }
      );
      if (res.data.success) {
        setResult((prev) =>
          prev ? { ...prev, payment: { ...prev.payment, status: 'CANCELLED' } } : null
        );
        toast.info(
          'Đã hủy đơn chờ thanh toán',
          'Voucher (nếu có) vẫn được giữ nguyên trạng thái khả dụng trong ví của bạn.'
        );
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể hủy đơn chờ thanh toán.';
      toast.error('Hủy đơn thất bại', msg);
    } finally {
      setCancellingOrder(false);
    }
  };

  const qrRemainingSec =
    qrExpiresAtMs && result?.payment.status === 'PENDING'
      ? Math.max(0, Math.floor((qrExpiresAtMs - nowTick) / 1000))
      : null;
  const qrCountdownText =
    qrRemainingSec !== null
      ? `${String(Math.floor(qrRemainingSec / 60)).padStart(2, '0')}:${String(qrRemainingSec % 60).padStart(2, '0')}`
      : '15:00';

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
              <div className="border-2 border-[#16A34A] bg-white p-8">
                <div className="inline-flex items-center gap-2 bg-[#16A34A] px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-white">
                  <Check className="h-4 w-4" /> THANH TOÁN THÀNH CÔNG
                </div>
                <h2 className="mt-4 text-2xl font-extrabold uppercase tracking-tight">
                  GÓI HỘI VIÊN ĐÃ ĐƯỢC KÍCH HOẠT!
                </h2>
                <p className="mt-2 text-sm text-zinc-600">
                  Hóa đơn <strong className="font-mono">{result.payment.invoiceCode}</strong> (
                  <strong>{formatVnd(result.payment.finalAmount)}</strong>) đã được xác nhận tự
                  động và lưu vào Lịch sử giao dịch. Thẻ QR Check-in của bạn đã sẵn sàng sử dụng ngay.
                </p>
                {result.payment.providerRef && (
                  <p className="mt-2 inline-flex items-center gap-2 border border-emerald-200 bg-emerald-50 px-3 py-1.5 font-mono text-xs font-bold text-emerald-800">
                    <ShieldCheck className="h-4 w-4 text-[#16A34A]" />
                    Mã GD ngân hàng: {result.payment.providerRef}
                  </p>
                )}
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
                  <Link
                    href="/member/billing"
                    className="inline-flex items-center gap-2 border border-[#E4E4E7] bg-[#F5F5F7] px-5 py-3.5 text-xs font-extrabold uppercase text-[#0A0A0A] hover:border-[#0A0A0A]"
                  >
                    LỊCH SỬ GIAO DỊCH
                  </Link>
                </div>
              </div>
            ) : result.payment.status === 'FAILED' || result.payment.status === 'CANCELLED' ? (
              <div className="border-2 border-[#DC2626] bg-white p-8">
                <div className="inline-flex items-center gap-2 bg-[#DC2626] px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-white">
                  <XCircle className="h-4 w-4" /> GIAO DỊCH ĐÃ BỊ HỦY
                </div>
                <h2 className="mt-4 text-2xl font-extrabold uppercase tracking-tight">
                  CHƯA THANH TOÁN — GÓI TẬP CHƯA KÍCH HOẠT
                </h2>
                <p className="mt-2 text-sm text-zinc-600">
                  Lệnh thanh toán cho hóa đơn <strong className="font-mono">{result.payment.invoiceCode}</strong> đã
                  bị hủy trên ứng dụng ngân hàng. Voucher (nếu có) vẫn được bảo toàn nguyên vẹn trong ví của bạn.
                </p>
                <div className="mt-6 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => setResult(null)}
                    className="inline-flex items-center gap-2 bg-[#FF5500] px-6 py-3.5 text-xs font-extrabold uppercase tracking-wider text-white hover:bg-[#E04B00]"
                  >
                    TẠO MÃ QR THANH TOÁN MỚI <ArrowRight className="h-4 w-4" />
                  </button>
                  <Link
                    href="/member/billing"
                    className="inline-flex items-center gap-2 border border-[#0A0A0A] px-5 py-3.5 text-xs font-extrabold uppercase hover:bg-[#0A0A0A] hover:text-white"
                  >
                    XEM LỊCH SỬ HÓA ĐƠN
                  </Link>
                </div>
              </div>
            ) : (
            <div className="border-2 border-[#0A0A0A] bg-white p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E4E7] pb-4">
                <div>
                  <p className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase text-[#FF5500]">
                    <Radio className="h-3.5 w-3.5 animate-pulse" />
                    {isSandboxMode
                      ? 'CỔNG NGÂN HÀNG ẢO SANDBOX — TỰ KÍCH HOẠT NGAY'
                      : 'TỰ ĐỘNG CHỜ TÍN HIỆU NGÂN HÀNG 24/7'}
                  </p>
                  <h2 className="mt-1 text-lg font-extrabold uppercase">
                    QUÉT MÃ VIETQR ĐỂ THANH TOÁN
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    data-testid="qr-countdown-badge"
                    className="inline-flex items-center gap-1.5 border border-[#FF5500] bg-[#FF5500]/10 px-3 py-1.5 font-mono text-xs font-extrabold text-[#FF5500]"
                  >
                    <Clock className="h-3.5 w-3.5" /> HẾT HẠN SAU {qrCountdownText}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyInvoiceCode(result.payment.invoiceCode)}
                    className="inline-flex items-center gap-1.5 border border-[#0A0A0A] px-3 py-1.5 font-mono text-xs font-bold hover:bg-[#0A0A0A] hover:text-white"
                  >
                    <Copy className="h-3.5 w-3.5" /> {result.payment.invoiceCode}
                  </button>
                </div>
              </div>

              <div className="mt-6 grid items-center gap-6 sm:grid-cols-2">
                <div className="flex flex-col items-center border border-[#E4E4E7] bg-[#F5F5F7] p-4">
                  <img
                    src={vietQrUrl}
                    alt={`VietQR ${result.payment.invoiceCode}`}
                    className="h-56 w-56 bg-white object-contain p-1"
                  />
                  <p className="mt-2.5 text-center font-mono text-[11px] font-bold uppercase text-zinc-700">
                    {isSandboxMode ? 'FitPay Virtual Bank' : bankCfg.bankShortName} •{' '}
                    {bankCfg.accountNo}
                  </p>
                  <p className="text-center font-mono text-[10px] font-bold uppercase text-zinc-500">
                    {bankCfg.accountName}
                  </p>
                </div>

                <div className="space-y-3 text-xs">
                  <div className="border border-[#E4E4E7] p-3">
                    <p className="text-zinc-500">Số tiền cần thanh toán</p>
                    <p className="mt-1 text-xl font-extrabold tabular-nums text-[#FF5500]">
                      {formatVnd(result.payment.finalAmount)}
                    </p>
                  </div>
                  <div className="border border-[#E4E4E7] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-zinc-500">Nội dung chuyển khoản</p>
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

                  <div className="border border-emerald-200 bg-emerald-50 p-3 text-[11px] text-emerald-950">
                    <p className="flex items-center gap-1.5 font-extrabold uppercase text-[#059669]">
                      <Smartphone className="h-4 w-4 shrink-0" />
                      {isSandboxMode
                        ? 'QUÉT BẰNG CAMERA ĐIỆN THOẠI ĐỂ MỞ APP NGÂN HÀNG ẢO'
                        : 'QUÉT QR ĐỂ KÍCH HOẠT GÓI TỰ ĐỘNG'}
                    </p>
                    <p className="mt-1 leading-relaxed text-emerald-900">
                      {isSandboxMode
                        ? 'Dùng Camera iPhone/Android hoặc Zalo quét mã QR bên trái, bấm Xác nhận chuyển tiền ảo — màn hình này sẽ tự nhảy kích hoạt gói ngay lập tức.'
                        : 'Chỉ khi giao dịch chuyển khoản thành công và đủ tiền, hệ thống sẽ tự động kích hoạt gói & lưu hóa đơn mà không cần tải lại trang.'}
                    </p>
                  </div>

                  {isSandboxMode && sandboxPayUrl && (
                    <a
                      href={sandboxPayUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="open-sandbox-bank"
                      className="flex w-full items-center justify-center gap-2 bg-[#0A0A0A] py-3 text-[11px] font-extrabold uppercase tracking-wider text-white transition hover:bg-[#FF5500]"
                    >
                      <span>MỞ APP NGÂN HÀNG ẢO TRÊN TAB MỚI</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}

                  {!isSandboxMode && (bankCfg.payosEnabled || result.payos?.checkoutUrl) && (
                    <button
                      type="button"
                      disabled={payosLoading}
                      onClick={() => {
                        if (result.payos?.checkoutUrl) {
                          window.open(result.payos.checkoutUrl, '_blank', 'noopener,noreferrer');
                        } else {
                          void handleOpenPayosLink();
                        }
                      }}
                      className="w-full border border-[#0A0A0A] bg-[#0A0A0A] py-2.5 text-[11px] font-extrabold uppercase tracking-wider text-white transition hover:border-[#FF5500] hover:bg-[#FF5500] disabled:opacity-50"
                    >
                      {payosLoading ? 'ĐANG TẠO LINK PAYOS...' : 'MỞ TRANG THANH TOÁN PAYOS ↗'}
                    </button>
                  )}
                </div>
              </div>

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
                  data-testid="cancel-pending-payment"
                  disabled={cancellingOrder}
                  onClick={() => void handleCancelPending()}
                  className="inline-flex items-center gap-1.5 border border-[#DC2626] bg-white px-5 py-3 text-xs font-extrabold uppercase tracking-wider text-[#DC2626] transition hover:bg-[#DC2626] hover:text-white disabled:opacity-50"
                >
                  <XCircle className="h-4 w-4" />
                  {cancellingOrder ? 'ĐANG HỦY...' : 'HỦY ĐƠN CHỜ'}
                </button>
                <button
                  type="button"
                  onClick={() => setResult(null)}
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
                  02. PHƯƠNG THỨC THANH TOÁN TRỰC TUYẾN
                </h2>
                <div className="mt-4 border-2 border-[#FF5500] bg-[#FF5500]/5 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-extrabold uppercase text-[#0A0A0A]">
                      QUÉT MÃ QR NGÂN HÀNG TỰ ĐỘNG 24/7
                    </p>
                    <FitTag
                      label={
                        bankCfg.activeGateway === 'SANDBOX'
                          ? 'NGÂN HÀNG ẢO SANDBOX'
                          : bankCfg.activeGateway === 'PAYOS'
                            ? 'PAYOS VIETQR'
                            : 'SEPAY VIETQR'
                      }
                      surface="light"
                    />
                  </div>
                  <p className="mt-1.5 text-xs text-zinc-600">
                    {bankCfg.activeGateway === 'SANDBOX'
                      ? 'Quét mã QR bằng Camera điện thoại mở App Ngân hàng ảo — chuyển tiền ảo thành công gói tự kích hoạt ngay tức thì.'
                      : 'Tự động điền sẵn số tiền & nội dung hóa đơn — gói tập tự kích hoạt ngay khi ngân hàng xác nhận thanh toán thành công.'}
                  </p>
                </div>
                <p className="mt-3 text-[11px] font-medium text-zinc-500">
                  * Lưu ý: Thanh toán <strong>Tiền mặt</strong> chỉ áp dụng khi đăng ký trực tiếp cùng
                  nhân viên tại Quầy Lễ tân phòng tập FitCore.
                </p>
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
              <>
                <div className="mt-5 border border-[#E4E4E7] bg-[#F5F5F7] p-3.5 text-xs">
                  <label className="flex cursor-pointer items-start gap-2.5 leading-relaxed text-zinc-700">
                    <input
                      id="acceptEContract"
                      type="checkbox"
                      data-testid="checkout-econtract-checkbox"
                      checked={acceptedContract}
                      onChange={(e) => setAcceptedContract(e.target.checked)}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-[#FF5500]"
                    />
                    <span>
                      Tôi xác nhận đủ điều kiện sức khỏe tập luyện và đồng ý với{' '}
                      <button
                        type="button"
                        onClick={() => setShowContractModal(true)}
                        className="font-extrabold text-[#FF5500] underline underline-offset-2 hover:text-[#0A0A0A]"
                      >
                        Hợp đồng Hội viên Điện tử &amp; Cam kết Sức khỏe
                      </button>{' '}
                      của FitCore.
                    </span>
                  </label>
                </div>

                <button
                  type="button"
                  disabled={submitting || walletLoading || !currentPlan || !user || !acceptedContract}
                  onClick={handleCheckout}
                  className="mt-4 flex w-full items-center justify-center gap-2 bg-[#FF5500] py-4 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-[#E04B00] disabled:opacity-50"
                >
                  {submitting
                    ? 'ĐANG XỬ LÝ...'
                    : total === 0
                      ? 'KÍCH HOẠT MIỄN PHÍ NGAY'
                      : 'XÁC NHẬN THANH TOÁN'}{' '}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </>
            )}
          </div>
        </div>
      </main>

      {showContractModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setShowContractModal(false)}
        >
          <div
            className="w-full max-w-lg border-2 border-[#0A0A0A] bg-white text-[#0A0A0A]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between bg-[#0A0A0A] px-5 py-4 text-white">
              <div>
                <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#FF5500]">
                  FITCORE E-CONTRACT &amp; HEALTH WAIVER
                </p>
                <h3 className="text-sm font-extrabold uppercase">
                  HỢP ĐỒNG HỘI VIÊN &amp; CAM KẾT SỨC KHỎE
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowContractModal(false)}
                aria-label="Đóng điều khoản"
                className="flex h-8 w-8 items-center justify-center border border-[#262626] text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 p-5 text-xs leading-relaxed text-zinc-700">
              <p>
                <strong>1. Cam kết sức khỏe:</strong> Hội viên xác nhận đủ thể lực để tham gia tập
                luyện thể hình, Yoga, Pilates, Boxing và chủ động thông báo tiền sử chấn thương/bệnh
                lý cho Huấn luyện viên trước buổi tập.
              </p>
              <p>
                <strong>2. Thẻ QR định danh cá nhân:</strong> Mã QR check-in động thay đổi mỗi 60
                giây chỉ áp dụng cho chính chủ tài khoản, không chia sẻ hoặc chuyển nhượng trái phép.
              </p>
              <p>
                <strong>3. Quy định đặt &amp; hủy lớp nhóm:</strong> Mỗi hội viên giữ tối đa 3 lớp
                sắp tới cùng lúc; hủy lớp miễn phí trước giờ tập ít nhất 4 giờ.
              </p>
              <p>
                <strong>4. Thanh toán QR &amp; Bảo lưu gói:</strong> Mã QR chờ thanh toán có hiệu
                lực trong 15 phút; bảo lưu hoặc hoàn phí được đối soát minh bạch kèm chứng từ tại
                Quầy Lễ tân / Kế toán chi nhánh.
              </p>
              <button
                type="button"
                onClick={() => {
                  setAcceptedContract(true);
                  setShowContractModal(false);
                }}
                className="mt-2 w-full bg-[#FF5500] py-3 text-xs font-extrabold uppercase tracking-wider text-white hover:bg-[#E04B00]"
              >
                TÔI ĐÃ ĐỌC &amp; ĐỒNG Ý ĐIỀU KHOẢN
              </button>
            </div>
          </div>
        </div>
      )}

      <InvoiceDetailModal
        paymentId={detailInvoiceId}
        onClose={() => setDetailInvoiceId(null)}
      />

      <PublicFooter />
    </div>
  );
}
