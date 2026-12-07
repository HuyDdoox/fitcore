'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, BellRing, ShieldAlert, X } from 'lucide-react';

export interface SoftDeleteModalProps {
  open: boolean;
  title: string;
  targetName: string;
  description?: string;
  confirmLabel?: string;
  presetReasons?: string[];
  notifiesUser?: boolean;
  defaultResolution?: string;
  loading?: boolean;
  onClose: () => void;
  onConfirm: (payload: { reason: string; resolution?: string }) => void | Promise<void>;
}

export function SoftDeleteModal({
  open,
  title,
  targetName,
  description,
  confirmLabel = 'XÁC NHẬN XÓA MỀM',
  presetReasons = [],
  notifiesUser = false,
  defaultResolution = '',
  loading = false,
  onClose,
  onConfirm,
}: SoftDeleteModalProps) {
  const [reason, setReason] = useState('');
  const [resolution, setResolution] = useState(defaultResolution);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setReason('');
      setResolution(defaultResolution);
      setError(null);
    }
  }, [open, defaultResolution, targetName]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanReason = reason.trim();
    if (cleanReason.length < 5) {
      setError('Vui lòng nhập nguyên nhân / lý do cụ thể tối thiểu 5 ký tự.');
      return;
    }
    setError(null);
    await onConfirm({
      reason: cleanReason,
      resolution: notifiesUser && resolution.trim() ? resolution.trim() : undefined,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A0A0A]/75 p-4"
    >
      <div className="w-full max-w-lg border-2 border-[#0A0A0A] bg-white shadow-[8px_8px_0px_#0A0A0A]">
        <div className="flex items-start justify-between gap-3 bg-[#0A0A0A] px-5 py-4 text-white">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#FF5500]" />
            <div>
              <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#FF5500]">
                XÓA MỀM CÓ KIỂM SOÁT • 0% XÓA CỨNG DỮ LIỆU
              </p>
              <h2 className="mt-0.5 text-sm font-extrabold uppercase tracking-tight">{title}</h2>
            </div>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            aria-label="Đóng hộp thoại"
            className="border border-zinc-700 p-1 text-zinc-400 transition hover:border-white hover:text-white disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-5 text-xs">
          <div className="border-l-[3px] border-l-[#FF5500] bg-[#FFF7ED] p-3.5 text-zinc-800">
            <p className="font-mono text-[10px] font-bold uppercase text-zinc-500">
              ĐỐI TƯỢNG ÁP DỤNG
            </p>
            <p className="mt-0.5 text-sm font-extrabold text-[#0A0A0A]">{targetName}</p>
            {description && <p className="mt-1.5 leading-relaxed text-zinc-600">{description}</p>}
          </div>

          {notifiesUser && (
            <div className="flex items-start gap-2.5 border border-emerald-200 bg-emerald-50 p-3 text-[11px] text-emerald-950">
              <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
              <p className="leading-relaxed">
                <strong>Tự động gửi Thông báo giải trình 3 phần</strong> (Chuông App + Email/ZNS +
                Màn hình Đăng nhập) gồm: <strong>Nguyên nhân</strong>,{' '}
                <strong>Đầu mối Hotline/Quản lý cần liên hệ</strong> và{' '}
                <strong>Cách xử lý để mở lại</strong>.
              </p>
            </div>
          )}

          {presetReasons.length > 0 && (
            <div>
              <p className="mb-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                CHỌN NHANH LÝ DO PHỔ BIẾN
              </p>
              <div className="flex flex-wrap gap-1.5">
                {presetReasons.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setReason(preset);
                      setError(null);
                    }}
                    className={`border px-2.5 py-1 text-[11px] font-semibold transition ${
                      reason === preset
                        ? 'border-[#FF5500] bg-[#FF5500] text-white'
                        : 'border-[#E4E4E7] bg-[#F5F5F7] text-zinc-700 hover:border-[#0A0A0A]'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className="mb-1.5 block font-extrabold uppercase tracking-wider text-[#0A0A0A]">
              NGUYÊN NHÂN / LÝ DO THỰC HIỆN <span className="text-[#DC2626]">*</span>
            </label>
            <textarea
              rows={3}
              data-testid="soft-delete-reason"
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Nhập nguyên nhân cụ thể (tối thiểu 5 ký tự) để lưu Nhật ký Kiểm toán AuditLog..."
              className="w-full border border-[#0A0A0A] bg-white px-3 py-2 text-xs text-[#0A0A0A] outline-none focus:border-[#FF5500]"
            />
            {error && (
              <p className="mt-1.5 flex items-center gap-1 font-bold text-[#DC2626]">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>{error}</span>
              </p>
            )}
          </div>

          {notifiesUser && (
            <div>
              <label className="mb-1.5 block font-bold uppercase tracking-wider text-zinc-700">
                HƯỚNG DẪN CÁCH GIẢI QUYẾT / MỞ LẠI CHO NGƯỜI DÙNG (TÙY CHỈNH)
              </label>
              <input
                type="text"
                data-testid="soft-delete-resolution"
                value={resolution}
                onChange={(e) => setResolution(e.target.value)}
                placeholder="VD: Liên hệ Quầy Lễ tân hoặc gọi Hotline chi nhánh để đối chiếu mở lại..."
                className="w-full border border-[#E4E4E7] bg-[#F5F5F7] px-3 py-2 text-xs text-[#0A0A0A] outline-none focus:border-[#0A0A0A] focus:bg-white"
              />
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 border-t border-[#E4E4E7] pt-4">
            <button
              type="button"
              disabled={loading}
              onClick={onClose}
              className="border border-[#E4E4E7] px-4 py-2.5 text-xs font-extrabold uppercase text-zinc-600 transition hover:border-[#0A0A0A] hover:text-[#0A0A0A] disabled:opacity-50"
            >
              HỦY BỎ
            </button>
            <button
              type="submit"
              disabled={loading}
              data-testid="soft-delete-confirm"
              className="bg-[#DC2626] px-5 py-2.5 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-[#B91C1C] disabled:opacity-50"
            >
              {loading ? 'ĐANG XỬ LÝ...' : confirmLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
