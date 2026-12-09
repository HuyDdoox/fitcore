'use client';

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  CreditCard,
  FileText,
  Printer,
  Receipt,
  RotateCcw,
  Tag,
  User,
  X,
} from 'lucide-react';
import type { ApiResponse } from '@gympilot/shared';
import { apiClient } from '@/lib/api';
import { formatVnd } from '@/lib/utils';

export interface InvoiceDetailData {
  id: string;
  invoiceCode: string;
  subtotalAmount: number;
  discountAmount: number;
  finalAmount: number;
  method: string;
  status: string;
  providerRef?: string | null;
  note?: string | null;
  paidAt: string | null;
  createdAt: string;
  branch?: {
    id: string;
    code: string;
    name: string;
    address?: string | null;
    phone?: string | null;
  } | null;
  member?: {
    id: string;
    fullName: string;
    email: string;
    phone?: string | null;
    qrToken?: string | null;
  } | null;
  membership?: {
    id: string;
    planName: string;
    planType: string;
    durationDays: number | null;
    totalSessions: number | null;
    sessionsLeft: number | null;
    startDate: string | null;
    endDate: string | null;
    status: string;
  } | null;
  voucher?: {
    code: string;
    campaignName?: string;
    discountType: string;
    discountValue: number;
  } | null;
  createdByName?: string | null;
  confirmedByName?: string | null;
  refunds?: Array<{
    id: string;
    amount: number;
    reason: string;
    status: string;
    processedByName?: string | null;
    processedAt: string;
  }>;
}

interface InvoiceDetailModalProps {
  paymentId: string | null;
  onClose: () => void;
  defaultPrintMode?: 'A4' | 'K80';
}

const STATUS_STYLE: Record<string, { label: string; cls: string }> = {
  PAID: { label: 'ĐÃ THANH TOÁN (PAID)', cls: 'bg-[#16A34A] text-white' },
  PENDING: { label: 'CHỜ DUYỆT THU TIỀN (PENDING)', cls: 'bg-[#FF5500] text-white' },
  REFUNDED: { label: 'ĐÃ HOÀN TIỀN (REFUNDED)', cls: 'bg-[#0A0A0A] text-white' },
  FAILED: { label: 'THẤT BẠI / HỦY (FAILED)', cls: 'bg-zinc-600 text-white' },
};

const METHOD_LABELS: Record<string, string> = {
  BANK_TRANSFER: 'Chuyển khoản VietQR',
  CASH: 'Tiền mặt tại quầy',
  MOMO: 'Ví MoMo',
  VNPAY: 'VNPay',
};

export function InvoiceDetailModal({
  paymentId,
  onClose,
  defaultPrintMode = 'A4',
}: InvoiceDetailModalProps) {
  const [detail, setDetail] = useState<InvoiceDetailData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [printMode, setPrintMode] = useState<'A4' | 'K80'>(defaultPrintMode);

  useEffect(() => {
    setPrintMode(defaultPrintMode);
  }, [defaultPrintMode, paymentId]);

  useEffect(() => {
    if (!paymentId) {
      setDetail(null);
      setError(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    void apiClient
      .get<ApiResponse<InvoiceDetailData>>(`/payments/${encodeURIComponent(paymentId)}`)
      .then((res) => {
        if (!cancelled) {
          if (res.data.success) setDetail(res.data.data);
          else setError('Không thể tải chi tiết hóa đơn.');
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          const msg =
            (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
            'Không thể tải chi tiết hóa đơn hoặc bạn không có quyền xem hóa đơn này.';
          setError(msg);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [paymentId]);

  if (!paymentId) return null;

  const statusMeta = STATUS_STYLE[detail?.status ?? 'PENDING'] ?? {
    label: detail?.status ?? 'PENDING',
    cls: 'bg-zinc-600 text-white',
  };

  const isThermal = printMode === 'K80';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/80 p-4 backdrop-blur-sm print:static print:bg-white print:p-0"
      onClick={onClose}
    >
      <div
        className={`my-auto w-full border-2 border-[#0A0A0A] bg-white text-[#0A0A0A] print:border-0 ${
          isThermal ? 'max-w-sm print:max-w-[80mm]' : 'max-w-2xl print:max-w-none'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="flex items-center justify-between border-b-2 border-[#0A0A0A] bg-[#0A0A0A] px-5 py-4 text-white print:bg-white print:text-[#0A0A0A]">
          <div>
            <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#FF5500]">
              FITCORE FITNESS • CHI TIẾT HÓA ĐƠN &amp; BIÊN LAI
            </p>
            <h2 className="mt-0.5 font-mono text-base font-extrabold uppercase">
              {detail?.invoiceCode ?? 'ĐANG TẢI HÓA ĐƠN...'}
            </h2>
          </div>
          <div className="flex items-center gap-2 print:hidden">
            {detail && (
              <div className="inline-flex gap-2 text-[10px] font-extrabold uppercase">
                <button
                  type="button"
                  onClick={() => setPrintMode('A4')}
                  className={`border border-[#262626] px-2.5 py-1.5 ${
                    !isThermal ? 'border-[#FF5500] bg-[#FF5500] text-white' : 'bg-[#161616] text-zinc-400 hover:text-white'
                  }`}
                >
                  A4 / PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPrintMode('K80')}
                  className={`border border-[#262626] px-2.5 py-1.5 ${
                    isThermal ? 'border-[#FF5500] bg-[#FF5500] text-white' : 'bg-[#161616] text-zinc-400 hover:text-white'
                  }`}
                >
                  BILL K80
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng chi tiết hóa đơn"
              className="flex h-8 w-8 items-center justify-center border border-[#262626] text-zinc-400 hover:border-white hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="max-h-[80vh] overflow-y-auto p-5 text-xs print:max-h-none print:overflow-visible">
          {loading ? (
            <div className="py-12 text-center font-mono text-xs font-bold uppercase text-zinc-400">
              ĐANG TẢI ĐẦY ĐỦ DỮ LIỆU HÓA ĐƠN 360°...
            </div>
          ) : error ? (
            <div className="border border-[#DC2626] bg-red-50 p-4 text-[#DC2626]">
              <p className="font-extrabold uppercase">LỖI TẢI HÓA ĐƠN</p>
              <p className="mt-1">{error}</p>
            </div>
          ) : !detail ? null : isThermal ? (
            /* K80 POS Thermal Receipt Layout */
            <div className="space-y-3 font-mono text-[11px] leading-relaxed">
              <div className="border-b border-dashed border-zinc-400 pb-3 text-center">
                <p className="text-sm font-black uppercase">FITCORE FITNESS</p>
                <p>{detail.branch?.name ?? 'FitCore Signature — Quận 1'}</p>
                {detail.branch?.address && <p className="text-[10px] text-zinc-600">{detail.branch.address}</p>}
                {detail.branch?.phone && <p className="text-[10px]">Hotline: {detail.branch.phone}</p>}
              </div>

              <div className="space-y-1 border-b border-dashed border-zinc-400 pb-3">
                <div className="flex justify-between">
                  <span>MÃ HĐ:</span>
                  <span className="font-bold">{detail.invoiceCode}</span>
                </div>
                <div className="flex justify-between">
                  <span>TRẠNG THÁI:</span>
                  <span className="font-bold">{detail.status}</span>
                </div>
                <div className="flex justify-between">
                  <span>NGÀY TẠO:</span>
                  <span>{new Date(detail.createdAt).toLocaleString('vi-VN')}</span>
                </div>
                {detail.paidAt && (
                  <div className="flex justify-between">
                    <span>DUYỆT THU:</span>
                    <span>{new Date(detail.paidAt).toLocaleString('vi-VN')}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>HỘI VIÊN:</span>
                  <span className="font-bold">{detail.member?.fullName ?? 'Khách hàng'}</span>
                </div>
                <div className="flex justify-between">
                  <span>PT THANH TOÁN:</span>
                  <span>{METHOD_LABELS[detail.method] ?? detail.method}</span>
                </div>
              </div>

              <div className="space-y-1 border-b border-dashed border-zinc-400 pb-3">
                <p className="font-bold uppercase">
                  {detail.membership?.planName ?? 'Gói hội viên FitCore'}
                </p>
                <div className="flex justify-between">
                  <span>Tạm tính:</span>
                  <span>{formatVnd(detail.subtotalAmount)}</span>
                </div>
                {detail.discountAmount > 0 && (
                  <div className="flex justify-between">
                    <span>Voucher ({detail.voucher?.code ?? 'KM'}):</span>
                    <span>- {formatVnd(detail.discountAmount)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-zinc-300 pt-1 text-sm font-black">
                  <span>TỔNG THU:</span>
                  <span>{formatVnd(detail.finalAmount)}</span>
                </div>
              </div>

              <div className="space-y-1 text-[10px] text-zinc-600">
                {detail.createdByName && <p>Người lập: {detail.createdByName}</p>}
                {detail.confirmedByName && <p>Duyệt thu: {detail.confirmedByName}</p>}
                <p className="pt-2 text-center font-bold uppercase text-[#0A0A0A]">
                  CẢM ƠN QUÝ HỘI VIÊN — HẸN GẶP LẠI!
                </p>
              </div>
            </div>
          ) : (
            /* Full 360° A4 Official Invoice Layout */
            <div className="space-y-5">
              {/* Status Banner */}
              <div className="flex flex-wrap items-center justify-between gap-3 border border-[#E4E4E7] bg-[#F5F5F7] p-4">
                <div className="flex items-center gap-2.5">
                  <span className={`px-3 py-1 text-[10px] font-extrabold uppercase ${statusMeta.cls}`}>
                    {statusMeta.label}
                  </span>
                  {Boolean(detail.note?.includes('[KHÁCH ĐÃ QUÉT QR]')) && detail.status === 'PENDING' && (
                    <span className="inline-flex items-center gap-1 border border-[#FF5500] bg-orange-50 px-2.5 py-1 text-[10px] font-extrabold uppercase text-[#FF5500]">
                      <AlertTriangle className="h-3 w-3" /> KHÁCH BÁO ĐÃ QUÉT QR — CHỜ DUYỆT TIỀN THẬT
                    </span>
                  )}
                </div>
                <span className="font-mono text-[11px] font-bold text-zinc-600">
                  {METHOD_LABELS[detail.method] ?? detail.method}
                </span>
              </div>

              {/* Branch & Member Grid */}
              <div className="grid gap-4 border-b border-[#E4E4E7] pb-4 sm:grid-cols-2">
                <div className="space-y-1">
                  <p className="flex items-center gap-1.5 font-bold uppercase text-zinc-400">
                    <Building2 className="h-3.5 w-3.5 text-[#FF5500]" /> ĐƠN VỊ PHÁT HÀNH
                  </p>
                  <p className="font-extrabold uppercase">
                    {detail.branch?.name ?? 'FitCore Signature — Quận 1'}
                  </p>
                  <p className="text-zinc-600">
                    {detail.branch?.address ?? '128 Nguyễn Huệ, Phường Bến Nghé, Quận 1, TP.HCM'}
                  </p>
                  <p className="font-mono text-zinc-500">
                    Mã CN: {detail.branch?.code ?? 'Q1-MAIN'} • Hotline:{' '}
                    {detail.branch?.phone ?? '028-3822-0001'}
                  </p>
                </div>
                <div className="space-y-1 sm:text-right">
                  <p className="flex items-center gap-1.5 font-bold uppercase text-zinc-400 sm:justify-end">
                    <User className="h-3.5 w-3.5 text-[#FF5500]" /> THÔNG TIN HỘI VIÊN
                  </p>
                  <p className="font-extrabold uppercase">
                    {detail.member?.fullName ?? 'Hội viên FitCore'}
                  </p>
                  <p className="font-mono text-zinc-600">{detail.member?.email ?? '—'}</p>
                  {detail.member?.phone && (
                    <p className="font-mono text-zinc-500">SĐT: {detail.member.phone}</p>
                  )}
                </div>
              </div>

              {/* Itemized Service & Price Table */}
              <div className="border border-[#E4E4E7]">
                <div className="grid grid-cols-12 border-b border-[#E4E4E7] bg-[#F5F5F7] px-4 py-2.5 font-bold uppercase text-zinc-600">
                  <span className="col-span-6">GÓI DỊCH VỤ &amp; QUYỀN LỢI</span>
                  <span className="col-span-3 text-right">THỜI HẠN / BUỔI</span>
                  <span className="col-span-3 text-right">THÀNH TIỀN</span>
                </div>
                <div className="grid grid-cols-12 items-center px-4 py-3.5">
                  <div className="col-span-6">
                    <p className="font-extrabold uppercase text-[#0A0A0A]">
                      {detail.membership?.planName ?? 'Gói hội viên FitCore'}
                    </p>
                    <p className="mt-0.5 font-mono text-[10px] text-zinc-500">
                      Loại gói: {detail.membership?.planType ?? 'MEMBERSHIP'} • Trạng thái gói:{' '}
                      <strong>{detail.membership?.status ?? '—'}</strong>
                    </p>
                  </div>
                  <div className="col-span-3 text-right font-mono text-zinc-600">
                    {detail.membership?.durationDays
                      ? `${detail.membership.durationDays} ngày`
                      : 'Linh hoạt'}
                    {detail.membership?.totalSessions
                      ? ` / ${detail.membership.totalSessions} buổi`
                      : ''}
                  </div>
                  <div className="col-span-3 text-right font-mono font-bold tabular-nums">
                    {formatVnd(detail.subtotalAmount)}
                  </div>
                </div>

                {detail.discountAmount > 0 && (
                  <div className="grid grid-cols-12 border-t border-[#E4E4E7] px-4 py-2.5 text-[#16A34A]">
                    <span className="col-span-9 flex items-center gap-1.5 font-bold">
                      <Tag className="h-3.5 w-3.5" />
                      Giảm giá Voucher{' '}
                      {detail.voucher?.code ? `(${detail.voucher.code})` : ''}
                    </span>
                    <span className="col-span-3 text-right font-mono font-bold tabular-nums">
                      - {formatVnd(detail.discountAmount)}
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-12 border-t-2 border-[#0A0A0A] bg-[#F5F5F7] px-4 py-3 text-sm font-extrabold">
                  <span className="col-span-8 uppercase">
                    {detail.status === 'PAID' ? 'TỔNG TIỀN ĐÃ THU' : 'TỔNG GIÁ TRỊ HÓA ĐƠN'}
                  </span>
                  <span className="col-span-4 text-right font-mono text-[#FF5500] tabular-nums">
                    {formatVnd(detail.finalAmount)}
                  </span>
                </div>
              </div>

              {/* Audit Trail & Confirmation */}
              <div className="grid gap-3 border border-[#E4E4E7] bg-[#F5F5F7]/70 p-4 sm:grid-cols-2">
                <div className="space-y-1">
                  <p className="flex items-center gap-1.5 font-bold uppercase text-zinc-500">
                    <FileText className="h-3.5 w-3.5 text-[#0A0A0A]" /> CHỨNG TỪ &amp; THỜI GIAN
                  </p>
                  <p>
                    Tạo hóa đơn:{' '}
                    <strong className="font-mono">
                      {new Date(detail.createdAt).toLocaleString('vi-VN')}
                    </strong>
                  </p>
                  <p>
                    Xác nhận thu tiền:{' '}
                    <strong className="font-mono">
                      {detail.paidAt
                        ? new Date(detail.paidAt).toLocaleString('vi-VN')
                        : 'Chưa xác nhận tiền thật'}
                    </strong>
                  </p>
                  {detail.membership?.startDate && (
                    <p>
                      Hiệu lực gói:{' '}
                      <strong className="font-mono">
                        {new Date(detail.membership.startDate).toLocaleDateString('vi-VN')}
                        {detail.membership.endDate
                          ? ` → ${new Date(detail.membership.endDate).toLocaleDateString('vi-VN')}`
                          : ''}
                      </strong>
                    </p>
                  )}
                </div>

                <div className="space-y-1">
                  <p className="flex items-center gap-1.5 font-bold uppercase text-zinc-500">
                    <CreditCard className="h-3.5 w-3.5 text-[#0A0A0A]" /> NHÂN SỰ KIỂM SOÁT
                  </p>
                  <p>
                    Người khởi tạo:{' '}
                    <strong>{detail.createdByName ?? 'Khách tự đăng ký Online'}</strong>
                  </p>
                  <p>
                    Người duyệt thu:{' '}
                    <strong className={detail.confirmedByName ? 'text-[#16A34A]' : 'text-[#FF5500]'}>
                      {detail.confirmedByName ?? 'Đang chờ Lễ tân / Kế toán đối soát'}
                    </strong>
                  </p>
                  {detail.note && (
                    <p className="text-[11px] text-zinc-600">Ghi chú: {detail.note}</p>
                  )}
                </div>
              </div>

              {/* Refund History if any */}
              {detail.refunds && detail.refunds.length > 0 && (
                <div className="border border-[#0A0A0A] bg-red-50/60 p-4">
                  <p className="flex items-center gap-1.5 font-extrabold uppercase text-[#DC2626]">
                    <RotateCcw className="h-3.5 w-3.5" /> LỊCH SỬ HOÀN TIỀN ({detail.refunds.length})
                  </p>
                  <div className="mt-2 space-y-2">
                    {detail.refunds.map((rf) => (
                      <div
                        key={rf.id}
                        className="flex flex-wrap items-center justify-between gap-2 border-t border-red-200 pt-2"
                      >
                        <div>
                          <p className="font-bold text-[#0A0A0A]">Lý do: {rf.reason}</p>
                          <p className="font-mono text-[10px] text-zinc-500">
                            {new Date(rf.processedAt).toLocaleString('vi-VN')}
                            {rf.processedByName ? ` • ${rf.processedByName}` : ''} • {rf.status}
                          </p>
                        </div>
                        <span className="font-mono font-extrabold text-[#DC2626]">
                          - {formatVnd(rf.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {detail.status === 'PAID' && (
                <div className="flex items-start gap-2 border-l-[3px] border-[#16A34A] bg-emerald-50/70 p-3 text-[11px] text-emerald-900">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#16A34A]" />
                  <p>
                    Hóa đơn này đã được xác nhận thanh toán thực tế bởi nhân sự FitCore. Hội viên có
                    thể dùng mã QR để tập tự do ngay lập tức hoặc đặt lớp nhóm / PT 1:1.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Footer Action Bar */}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#E4E4E7] pt-4 print:hidden">
            <span className="inline-flex items-center gap-1.5 text-[11px] text-zinc-500">
              <Receipt className="h-3.5 w-3.5 text-[#FF5500]" />
              {detail?.status === 'PAID'
                ? 'Hóa đơn hợp lệ — sẵn sàng in biên lai cho khách'
                : 'Chỉ hóa đơn PAID mới tính vào doanh thu thực tế'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="border border-[#E4E4E7] px-4 py-2 text-xs font-bold uppercase text-zinc-600 hover:border-[#0A0A0A]"
              >
                ĐÓNG
              </button>
              {detail && (
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-2 bg-[#FF5500] px-5 py-2 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-[#E04B00]"
                >
                  <Printer className="h-4 w-4" />
                  {isThermal ? 'IN BILL K80' : 'IN HÓA ĐƠN / LƯU PDF'}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
