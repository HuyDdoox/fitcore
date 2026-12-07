'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  CreditCard,
  Loader2,
  Lock,
  ShieldCheck,
  Wallet,
  XCircle,
} from 'lucide-react';
import type { ApiResponse } from '@gympilot/shared';
import { apiClient } from '@/lib/api';
import { formatVnd } from '@/lib/utils';

interface SandboxSessionData {
  paymentId: string;
  invoiceCode: string;
  status: string;
  subtotalAmount: number;
  discountAmount: number;
  finalAmount: number;
  paidAt: string | null;
  providerRef: string | null;
  createdAt: string;
  planName: string;
  branchName: string;
  sandboxEnabled: boolean;
  receiver: {
    bankName: string;
    accountNo: string;
    accountName: string;
  };
  sender: {
    accountNo: string;
    holderName: string;
    virtualBalance: number;
  };
}

export default function SandboxVirtualBankPage() {
  const params = useParams<{ token: string }>();
  const token = typeof params?.token === 'string' ? params.token : '';

  const [session, setSession] = useState<SandboxSessionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<'APPROVE' | 'CANCEL' | null>(null);

  useEffect(() => {
    if (!token) {
      setErrorMsg('Thiếu mã phiên giao dịch QR.');
      setLoading(false);
      return;
    }
    void apiClient
      .get<ApiResponse<SandboxSessionData>>(`/payments/sandbox/${encodeURIComponent(token)}`, {
        headers: { 'x-bypass-cache': '1' },
      })
      .then((res) => {
        if (res.data.success) {
          setSession(res.data.data);
          setErrorMsg(null);
        } else {
          setErrorMsg('Không thể tải thông tin giao dịch.');
        }
      })
      .catch((err) => {
        const msg =
          (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
          'Mã QR thanh toán ảo không hợp lệ hoặc đã hết hạn.';
        setErrorMsg(msg);
      })
      .finally(() => setLoading(false));
  }, [token]);

  const handleAction = async (action: 'APPROVE' | 'CANCEL') => {
    if (!session || submitting) return;
    setSubmitting(action);
    setErrorMsg(null);
    try {
      const res = await apiClient.post<
        ApiResponse<{
          status: string;
          providerRef?: string | null;
        }>
      >(`/payments/sandbox/${encodeURIComponent(token)}/authorize`, { action });

      if (res.data.success) {
        const payload = res.data.data;
        setSession((prev) =>
          prev
            ? {
                ...prev,
                status: payload.status,
                providerRef: payload.providerRef ?? prev.providerRef,
                paidAt:
                  payload.status === 'PAID'
                    ? new Date().toISOString()
                    : prev.paidAt,
              }
            : prev
        );
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể xử lý giao dịch ngân hàng ảo.';
      setErrorMsg(msg);
    } finally {
      setSubmitting(null);
    }
  };

  const balanceAfter = session
    ? Math.max(0, session.sender.virtualBalance - session.finalAmount)
    : 0;

  return (
    <div className="min-h-screen bg-[#0A0A0A] px-4 py-6 text-white sm:py-10">
      <div className="mx-auto max-w-md border-2 border-[#262626] bg-[#111111] shadow-[0_24px_64px_rgba(0,0,0,0.65)]">
        {/* Mobile Banking App Top Header */}
        <header className="flex items-center justify-between border-b border-[#262626] bg-[#0A0A0A] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center bg-[#FF5500] text-white">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <p className="font-mono text-[10px] font-extrabold uppercase tracking-widest text-[#FF5500]">
                FITPAY DIGITAL BANK
              </p>
              <h1 className="text-sm font-extrabold uppercase tracking-tight">
                CHUYỂN KHOẢN QR 24/7 (ẢO)
              </h1>
            </div>
          </div>
          <span className="border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 font-mono text-[10px] font-bold uppercase text-emerald-400">
            SANDBOX
          </span>
        </header>

        <div className="p-5">
          {loading ? (
            <div className="flex flex-col items-center justify-center gap-3 py-14 text-xs font-bold uppercase tracking-wider text-zinc-400">
              <Loader2 className="h-6 w-6 animate-spin text-[#FF5500]" />
              <span>ĐANG ĐỌC THÔNG TIN MÃ QR...</span>
            </div>
          ) : !session ? (
            <div className="space-y-4 border border-red-500/40 bg-red-950/30 p-5 text-center">
              <AlertTriangle className="mx-auto h-8 w-8 text-red-400" />
              <p className="text-sm font-extrabold uppercase text-red-300">
                MÃ QR KHÔNG HỢP LỆ
              </p>
              <p className="text-xs text-zinc-300">
                {errorMsg ?? 'Không tìm thấy lệnh thanh toán khớp với mã QR này.'}
              </p>
              <Link
                href="/checkout"
                className="inline-block bg-[#FF5500] px-5 py-2.5 text-xs font-extrabold uppercase text-white"
              >
                QUAY VỀ FITCORE
              </Link>
            </div>
          ) : session.status === 'PAID' ? (
            <div className="space-y-5">
              <div className="border border-emerald-500/50 bg-emerald-950/30 p-5 text-center">
                <CheckCircle2 className="mx-auto h-11 w-11 text-emerald-400" />
                <p className="mt-3 font-mono text-[11px] font-extrabold uppercase tracking-widest text-emerald-400">
                  GIAO DỊCH THÀNH CÔNG
                </p>
                <p className="mt-1 text-3xl font-extrabold tabular-nums text-white">
                  {formatVnd(session.finalAmount)}
                </p>
                <p className="mt-2 text-xs text-zinc-300">
                  Gói tập trên màn hình máy tính FitCore của bạn đã tự động kích hoạt ngay lập tức!
                </p>
              </div>

              <div className="space-y-2.5 border border-[#262626] bg-[#0A0A0A] p-4 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-zinc-400">Mã giao dịch NH ảo</span>
                  <span className="font-mono font-extrabold text-emerald-400">
                    {session.providerRef ?? 'VTBANK-OK'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-zinc-400">Mã hóa đơn FitCore</span>
                  <span className="font-mono font-bold text-white">{session.invoiceCode}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-zinc-400">Người thụ hưởng</span>
                  <span className="font-bold uppercase text-white">{session.receiver.accountName}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-zinc-400">Gói dịch vụ</span>
                  <span className="text-right font-semibold text-zinc-200">{session.planName}</span>
                </div>
                <div className="flex justify-between gap-2 border-t border-[#262626] pt-2.5">
                  <span className="text-zinc-400">Số dư tài khoản ảo còn lại</span>
                  <span className="font-mono font-extrabold tabular-nums text-[#FF5500]">
                    {formatVnd(balanceAfter)}
                  </span>
                </div>
              </div>

              <div className="flex flex-col gap-2.5">
                <Link
                  href="/member/billing"
                  className="flex w-full items-center justify-center bg-[#FF5500] py-3.5 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-[#E04B00]"
                >
                  XEM LỊCH SỬ GIAO DỊCH &amp; HÓA ĐƠN
                </Link>
                <Link
                  href="/member"
                  className="flex w-full items-center justify-center border border-[#262626] bg-[#161616] py-3 text-xs font-bold uppercase tracking-wider text-zinc-200 transition hover:border-white"
                >
                  VÀO MEMBER PORTAL
                </Link>
              </div>
            </div>
          ) : session.status === 'FAILED' ? (
            <div className="space-y-5">
              <div className="border border-red-500/40 bg-red-950/30 p-5 text-center">
                <XCircle className="mx-auto h-11 w-11 text-red-400" />
                <p className="mt-3 font-mono text-[11px] font-extrabold uppercase tracking-widest text-red-400">
                  ĐÃ HỦY GIAO DỊCH
                </p>
                <p className="mt-2 text-xs text-zinc-300">
                  Lệnh chuyển khoản cho hóa đơn <strong className="font-mono text-white">{session.invoiceCode}</strong> đã
                  bị hủy. Tài khoản ảo không bị trừ tiền và gói tập chưa được kích hoạt.
                </p>
              </div>
              <Link
                href="/checkout"
                className="flex w-full items-center justify-center bg-[#FF5500] py-3.5 text-xs font-extrabold uppercase tracking-wider text-white hover:bg-[#E04B00]"
              >
                TẠO ĐƠN THANH TOÁN MỚI
              </Link>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Virtual Source Card */}
              <div className="border border-[#262626] bg-gradient-to-br from-[#1B1B1E] to-[#0E0E10] p-4">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    <Wallet className="h-3.5 w-3.5 text-[#FF5500]" /> TÀI KHOẢN NGUỒN (TIỀN ẢO)
                  </span>
                  <CreditCard className="h-4 w-4 text-zinc-500" />
                </div>
                <p className="mt-2 font-mono text-sm font-extrabold tracking-wider text-white">
                  {session.sender.accountNo}
                </p>
                <div className="mt-2 flex items-end justify-between border-t border-[#262626] pt-2.5">
                  <div>
                    <p className="text-[10px] uppercase text-zinc-500">Chủ tài khoản</p>
                    <p className="text-xs font-bold text-zinc-200">{session.sender.holderName}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] uppercase text-zinc-500">Số dư ảo khả dụng</p>
                    <p className="font-mono text-sm font-extrabold tabular-nums text-emerald-400">
                      {formatVnd(session.sender.virtualBalance)}
                    </p>
                  </div>
                </div>
              </div>

              {/* Transfer Details */}
              <div className="space-y-3 border border-[#262626] bg-[#0A0A0A] p-4 text-xs">
                <div className="border-b border-[#262626] pb-3 text-center">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                    SỐ TIỀN CHUYỂN KHOẢN
                  </p>
                  <p className="mt-1 font-mono text-3xl font-black tabular-nums text-[#FF5500]">
                    {formatVnd(session.finalAmount)}
                  </p>
                  <p className="mt-1 text-[11px] text-zinc-400">Miễn phí chuyển tiền nhanh 24/7</p>
                </div>

                <div className="space-y-2 pt-1">
                  <div className="flex justify-between gap-2">
                    <span className="text-zinc-400">Ngân hàng nhận</span>
                    <span className="text-right font-semibold text-zinc-200">
                      {session.receiver.bankName}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-zinc-400">Số tài khoản nhận</span>
                    <span className="font-mono font-bold text-white">
                      {session.receiver.accountNo}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-zinc-400">Tên thụ hưởng</span>
                    <span className="font-extrabold uppercase text-white">
                      {session.receiver.accountName}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-zinc-400">Nội dung chuyển khoản</span>
                    <span className="font-mono font-extrabold text-[#FF5500]">
                      {session.invoiceCode.replace(/[^A-Z0-9]/gi, '').toUpperCase()}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-zinc-400">Dịch vụ</span>
                    <span className="text-right font-semibold text-zinc-200">{session.planName}</span>
                  </div>
                </div>
              </div>

              {errorMsg && (
                <div className="border border-red-500/50 bg-red-950/40 p-3 text-xs font-semibold text-red-300">
                  {errorMsg}
                </div>
              )}

              {!session.sandboxEnabled ? (
                <div className="border border-amber-500/50 bg-amber-950/30 p-3.5 text-xs text-amber-200">
                  Hệ thống đang chạy chế độ <strong>Thu tiền thật</strong>. Vui lòng bật chế độ{' '}
                  <strong>SANDBOX</strong> trong trang <code>/admin/integrations</code> để thực
                  hiện chuyển khoản ảo.
                </div>
              ) : (
                <div className="space-y-2.5 pt-1">
                  <button
                    type="button"
                    disabled={submitting !== null}
                    data-testid="sandbox-approve-btn"
                    onClick={() => void handleAction('APPROVE')}
                    className="flex w-full items-center justify-center gap-2 bg-[#16A34A] py-4 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-[#15803D] disabled:opacity-50"
                  >
                    {submitting === 'APPROVE' ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>ĐANG CHUYỂN TIỀN ẢO...</span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="h-4 w-4" />
                        <span>XÁC NHẬN CHUYỂN TIỀN ẢO ({formatVnd(session.finalAmount)})</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={submitting !== null}
                    data-testid="sandbox-cancel-btn"
                    onClick={() => void handleAction('CANCEL')}
                    className="flex w-full items-center justify-center gap-2 border border-[#262626] bg-[#161616] py-3 text-xs font-bold uppercase tracking-wider text-zinc-300 transition hover:border-red-500 hover:text-red-400 disabled:opacity-50"
                  >
                    {submitting === 'CANCEL' ? 'ĐANG HỦY...' : 'HỦY GIAO DỊCH (KHÔNG THANH TOÁN)'}
                  </button>
                </div>
              )}

              <p className="flex items-center justify-center gap-1.5 pt-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                <Lock className="h-3 w-3 text-[#FF5500]" />
                Xác thực HMAC-SHA256 • Không trừ tiền thật
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
