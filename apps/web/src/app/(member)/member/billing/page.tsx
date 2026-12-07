'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Copy, CreditCard, ExternalLink, FileText, Plus, QrCode, X } from 'lucide-react';
import type { ApiResponse } from '@gympilot/shared';
import { InvoiceDetailModal } from '@/components/invoices/InvoiceDetailModal';
import { NotificationBell } from '@/components/notifications/NotificationBell';
import { apiClient } from '@/lib/api';
import { useRealtimeListener } from '@/lib/realtime-sync';
import { toast } from '@/lib/toast';
import { formatVnd } from '@/lib/utils';

interface MemberPaymentItem {
  id: string;
  invoiceCode: string;
  subtotalAmount: number;
  discountAmount: number;
  finalAmount: number;
  method: string;
  status: string;
  providerRef?: string | null;
  sandboxToken?: string | null;
  paidAt: string | null;
  createdAt: string;
  membership?: { plan?: { name: string } };
}

interface PublicPaymentConfig {
  activeGateway?: 'SANDBOX' | 'SEPAY' | 'PAYOS';
  bankShortName: string;
  accountNo: string;
  accountName: string;
}

const DEFAULT_BANK_CFG: PublicPaymentConfig = {
  activeGateway: 'SANDBOX',
  bankShortName: 'MBBank',
  accountNo: '0901000001',
  accountName: 'CONG TY TNHH FITCORE VIET NAM',
};

function toSepayTransferContent(invoiceCode: string): string {
  return invoiceCode.replace(/[^A-Z0-9]/gi, '').toUpperCase();
}

function buildSepayVietQrUrl(cfg: PublicPaymentConfig, amount: number, invoiceCode: string): string {
  const des = toSepayTransferContent(invoiceCode);
  return `https://qr.sepay.vn/img?acc=${encodeURIComponent(cfg.accountNo)}&bank=${encodeURIComponent(cfg.bankShortName)}&amount=${amount}&des=${encodeURIComponent(des)}&template=compact`;
}

export default function MemberBillingPage() {
  const [payments, setPayments] = useState<MemberPaymentItem[]>([]);
  const [bankCfg, setBankCfg] = useState<PublicPaymentConfig>(DEFAULT_BANK_CFG);
  const [loading, setLoading] = useState(true);
  const [qrInvoice, setQrInvoice] = useState<MemberPaymentItem | null>(null);
  const [detailInvoiceId, setDetailInvoiceId] = useState<string | null>(null);

  const loadPayments = useCallback(async (silent = false) => {
    try {
      const res = await apiClient.get<ApiResponse<MemberPaymentItem[]>>('/payments', {
        headers: silent ? { 'x-bypass-cache': '1' } : undefined,
      });
      if (res.data.success) {
        const rows = res.data.data;
        setPayments(rows);
        setQrInvoice((curr) => {
          if (!curr) return null;
          const updated = rows.find((item) => item.id === curr.id);
          if (updated && updated.status === 'PAID') {
            toast.success(
              'Thanh toán thành công!',
              `Hóa đơn ${updated.invoiceCode} đã được xác nhận và kích hoạt gói.`
            );
            return null;
          }
          if (updated && updated.status === 'FAILED') {
            toast.error('Giao dịch đã bị hủy', `Hóa đơn ${updated.invoiceCode} chưa thanh toán.`);
            return null;
          }
          return updated ?? curr;
        });
      }
    } catch {
      if (!silent) {
        toast.error('Không thể tải lịch sử hóa đơn', 'Vui lòng thử tải lại trang.');
      }
    }
  }, []);

  useEffect(() => {
    void Promise.all([
      loadPayments(false),
      apiClient
        .get<ApiResponse<PublicPaymentConfig>>('/integrations/public-payment-config')
        .then((res) => {
          if (res.data.success && res.data.data) setBankCfg(res.data.data);
        })
        .catch(() => {}),
    ]).finally(() => setLoading(false));
  }, [loadPayments]);

  useRealtimeListener(['payments', 'overview'], () => {
    void loadPayments(true);
  });

  useEffect(() => {
    if (!qrInvoice) return;
    const timer = window.setInterval(() => {
      void loadPayments(true);
    }, 2500);
    return () => window.clearInterval(timer);
  }, [qrInvoice, loadPayments]);

  const totalPaid = payments
    .filter((p) => p.status === 'PAID')
    .reduce((sum, p) => sum + p.finalAmount, 0);
  const pendingCount = payments.filter((p) => p.status === 'PENDING').length;
  const totalSaved = payments
    .filter((p) => p.status === 'PAID')
    .reduce((sum, p) => sum + p.discountAmount, 0);

  const copyMemo = (memo: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(memo);
      toast.success('Đã sao chép mã hóa đơn', memo);
    }
  };

  return (
    <div className="flex flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b-2 border-[#0A0A0A] bg-white px-6 py-4">
        <div>
          <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#FF5500]">
            MEMBER PORTAL / HÓA ĐƠN &amp; THANH TOÁN
          </p>
          <h1 className="text-2xl font-extrabold uppercase tracking-tight text-[#0A0A0A]">HÓA ĐƠN CỦA TÔI</h1>
        </div>
        <div className="flex items-center gap-2.5">
          <NotificationBell variant="light" />
          <Link
            href="/checkout"
            className="inline-flex items-center gap-2 bg-[#FF5500] px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-white hover:bg-[#E04B00]"
          >
            <Plus className="h-4 w-4" /> MUA / GIA HẠN GÓI
          </Link>
        </div>
      </header>

      <main className="space-y-6 p-6">
        {/* 3 Summary KPI Cards */}
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="border border-[#E4E4E7] border-t-[3px] border-t-[#16A34A] bg-white p-5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
              TỔNG ĐÃ THANH TOÁN
            </p>
            <p className="mt-2 text-2xl font-extrabold tabular-nums">{formatVnd(totalPaid)}</p>
          </div>

          <div className="border border-[#E4E4E7] border-t-[3px] border-t-[#FF5500] bg-white p-5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
              HÓA ĐƠN CHỜ DUYỆT (PENDING)
            </p>
            <p className="mt-2 text-2xl font-extrabold tabular-nums">{pendingCount}</p>
          </div>

          <div className="border border-[#E4E4E7] border-t-[3px] border-t-[#0A0A0A] bg-white p-5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
              TIẾT KIỆM TỪ VÍ VOUCHER
            </p>
            <p className="mt-2 text-2xl font-extrabold tabular-nums text-[#16A34A]">
              {formatVnd(totalSaved)}
            </p>
          </div>
        </div>

        {/* Invoice History Table */}
        <div className="border border-[#E4E4E7] bg-white">
          <div className="flex items-center gap-2 border-b border-[#E4E4E7] px-6 py-4 text-sm font-extrabold uppercase">
            <CreditCard className="h-4 w-4 text-[#FF5500]" />
            <span>LỊCH SỬ HÓA ĐƠN ({payments.length})</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E4E4E7] bg-[#F5F5F7] font-bold uppercase text-zinc-600">
                <tr>
                  <th className="px-5 py-3">MÃ HÓA ĐƠN</th>
                  <th className="px-5 py-3">GÓI TẬP</th>
                  <th className="px-5 py-3">PHƯƠNG THỨC / MÃ GD</th>
                  <th className="px-5 py-3">TẠM TÍNH</th>
                  <th className="px-5 py-3">GIẢM VOUCHER</th>
                  <th className="px-5 py-3">THÀNH TIỀN</th>
                  <th className="px-5 py-3">TRẠNG THÁI</th>
                  <th className="px-5 py-3 text-right">THAO TÁC</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7] tabular-nums">
                {loading ? (
                  <tr>
                    <td colSpan={8} className="px-5 py-8 text-center text-zinc-500">
                      Đang tải lịch sử hóa đơn...
                    </td>
                  </tr>
                ) : payments.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-5 py-8 text-center text-zinc-500">
                      Bạn chưa có hóa đơn nào.{' '}
                      <Link href="/memberships" className="font-bold text-[#FF5500]">
                        Chọn gói tập ngay →
                      </Link>
                    </td>
                  </tr>
                ) : (
                  payments.map((p) => (
                    <tr key={p.id} className="hover:bg-[#F5F5F7]/60">
                      <td className="px-5 py-3.5 font-mono font-bold">
                        <p>{p.invoiceCode}</p>
                        <p className="text-[10px] font-normal text-zinc-400">
                          Tạo: {new Date(p.createdAt).toLocaleString('vi-VN')}
                        </p>
                      </td>
                      <td className="px-5 py-3.5 font-semibold">
                        {p.membership?.plan?.name ?? 'Gói hội viên'}
                      </td>
                      <td className="px-5 py-3.5">
                        <p className="font-bold text-[#0A0A0A]">
                          {p.method === 'CASH' ? 'Tiền mặt tại quầy' : 'QR Ngân hàng 24/7'}
                        </p>
                        {p.providerRef ? (
                          <p className="font-mono text-[10px] font-bold text-[#059669]">
                            {p.providerRef}
                          </p>
                        ) : p.paidAt ? (
                          <p className="text-[10px] text-zinc-500">
                            TT: {new Date(p.paidAt).toLocaleString('vi-VN')}
                          </p>
                        ) : (
                          <p className="text-[10px] text-zinc-400">Chưa đối soát</p>
                        )}
                      </td>
                      <td className="px-5 py-3.5">{formatVnd(p.subtotalAmount)}</td>
                      <td className="px-5 py-3.5 font-bold text-[#16A34A]">
                        {p.discountAmount > 0 ? `- ${formatVnd(p.discountAmount)}` : '—'}
                      </td>
                      <td className="px-5 py-3.5 font-extrabold text-[#FF5500]">
                        {formatVnd(p.finalAmount)}
                      </td>
                      <td className="px-5 py-3.5">
                        <span
                          className={`px-2.5 py-1 text-[10px] font-extrabold uppercase text-white ${
                            p.status === 'PAID'
                              ? 'bg-[#16A34A]'
                              : p.status === 'PENDING'
                                ? 'bg-[#FF5500]'
                                : 'bg-zinc-500'
                          }`}
                        >
                          {p.status}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDetailInvoiceId(p.id)}
                            className="inline-flex items-center gap-1.5 border border-[#0A0A0A] bg-white px-3 py-1.5 text-[10px] font-extrabold uppercase text-[#0A0A0A] transition hover:bg-[#0A0A0A] hover:text-white"
                          >
                            <FileText className="h-3.5 w-3.5" /> CHI TIẾT / IN
                          </button>
                          {p.status === 'PENDING' && p.method === 'BANK_TRANSFER' && (
                            <button
                              type="button"
                              onClick={() => setQrInvoice(p)}
                              className="inline-flex items-center gap-1.5 bg-[#FF5500] px-3 py-1.5 text-[10px] font-extrabold uppercase text-white hover:bg-[#E04B00]"
                            >
                              <QrCode className="h-3.5 w-3.5" /> VIETQR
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

      {/* VietQR Modal for Pending Invoices */}
      {qrInvoice && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setQrInvoice(null)}
        >
          <div
            className="w-full max-w-md border border-[#262626] bg-[#0A0A0A] text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#262626] bg-[#161616] px-5 py-4">
              <div>
                <p className="font-mono text-[10px] font-bold uppercase text-[#FF5500]">
                  CHUYỂN KHOẢN VIETQR
                </p>
                <h2 className="text-sm font-extrabold uppercase">{qrInvoice.invoiceCode}</h2>
              </div>
              <button
                type="button"
                onClick={() => setQrInvoice(null)}
                className="flex h-8 w-8 items-center justify-center border border-[#262626] text-zinc-400 hover:border-white hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex flex-col items-center p-6 text-center">
              {(() => {
                const useSandbox = bankCfg.activeGateway === 'SANDBOX' && Boolean(qrInvoice.sandboxToken);
                const sandboxUrl =
                  useSandbox && qrInvoice.sandboxToken
                    ? `${typeof window !== 'undefined' ? window.location.origin : 'https://fitcore-huydo2.vercel.app'}/pay-sandbox/${qrInvoice.sandboxToken}`
                    : '';
                const qrSrc = useSandbox
                  ? `https://api.qrserver.com/v1/create-qr-code/?size=260x260&margin=8&data=${encodeURIComponent(sandboxUrl)}`
                  : buildSepayVietQrUrl(bankCfg, qrInvoice.finalAmount, qrInvoice.invoiceCode);
                return (
                  <>
                    <img
                      src={qrSrc}
                      alt={`VietQR ${qrInvoice.invoiceCode}`}
                      className="w-60 border border-[#262626] bg-white p-1"
                    />
                    <p className="mt-3 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                      {useSandbox ? 'FitPay Virtual Bank' : bankCfg.bankShortName} •{' '}
                      <span className="font-mono text-white">{bankCfg.accountNo}</span>
                    </p>
                    <p className="text-[11px] font-semibold uppercase text-zinc-400">
                      {bankCfg.accountName}
                    </p>
                    <p className="mt-3 font-mono text-lg font-extrabold text-[#FF5500]">
                      {formatVnd(qrInvoice.finalAmount)}
                    </p>
                    <button
                      type="button"
                      onClick={() => copyMemo(toSepayTransferContent(qrInvoice.invoiceCode))}
                      className="mt-3 inline-flex items-center gap-2 border border-[#262626] bg-[#161616] px-4 py-2 font-mono text-xs font-bold hover:border-[#FF5500]"
                    >
                      <Copy className="h-3.5 w-3.5 text-[#FF5500]" />
                      {toSepayTransferContent(qrInvoice.invoiceCode)}
                    </button>
                    {useSandbox && sandboxUrl && (
                      <a
                        href={sandboxUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-3 inline-flex w-full items-center justify-center gap-2 bg-[#FF5500] px-4 py-2.5 text-[11px] font-extrabold uppercase tracking-wider text-white hover:bg-[#E04B00]"
                      >
                        <span>MỞ APP NGÂN HÀNG ẢO THANH TOÁN</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}
      <InvoiceDetailModal
        paymentId={detailInvoiceId}
        onClose={() => setDetailInvoiceId(null)}
      />
    </div>
  );
}
