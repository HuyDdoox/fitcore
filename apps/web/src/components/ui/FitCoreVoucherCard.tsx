'use client';

import { Crown, Gift, Tag } from 'lucide-react';
import { formatVnd } from '@/lib/utils';

export interface FitCoreVoucherItem {
  id: string;
  code: string;
  campaignName: string;
  audience: 'PUBLIC' | 'MEMBER_ONLY';
  description?: string | null;
  discountType: 'PERCENT' | 'FIXED';
  discountValue: number;
  minOrderAmount: number;
  validTo: string;
}

export interface FitCoreVoucherCardProps {
  voucher: FitCoreVoucherItem;
  variant?: 'card' | 'compact';
  isBusy?: boolean;
  isOwned?: boolean;
  onAction: () => void;
  onInspect?: () => void;
  actionLabel?: string;
}

/**
 * FitCoreVoucherCard — Standardized fixed-geometry Neo-Brutalist Voucher Card.
 * Locks card height (min-h-[116px] in card mode, min-h-[76px] in compact mode),
 * reserves exact 2-line description height (min-h-[2.25rem] + line-clamp-2),
 * and locks CTA column width so every row aligns cleanly across Guest & Member tabs.
 */
export function FitCoreVoucherCard({
  voucher,
  variant = 'card',
  isBusy = false,
  isOwned = false,
  onAction,
  onInspect,
  actionLabel,
}: FitCoreVoucherCardProps) {
  const isMemberOnly = voucher.audience === 'MEMBER_ONLY';
  const discountLabel =
    voucher.discountType === 'PERCENT'
      ? `GIẢM ${voucher.discountValue}%`
      : `GIẢM ${formatVnd(voucher.discountValue)}`;
  const fallbackDescription = `Đơn tối thiểu ${formatVnd(voucher.minOrderAmount)} • HSD: ${new Date(voucher.validTo).toLocaleDateString('vi-VN')}`;
  const descriptionText = voucher.description?.trim() || fallbackDescription;
  const resolvedActionLabel =
    actionLabel ??
    (isBusy ? 'ĐANG LƯU...' : isMemberOnly ? 'NHẬN ĐẶC QUYỀN' : 'LƯU VÀO VÍ');

  if (variant === 'compact') {
    const bodyContent = (
      <>
        <div className="flex flex-wrap items-center gap-2">
          <span className="bg-[#FF5500] px-2 py-0.5 font-mono text-[11px] font-extrabold text-[#0A0A0A]">
            {discountLabel}
          </span>
          <span className="border border-[#0A0A0A] bg-[#F5F5F7] px-2 py-0.5 font-mono text-[11px] font-extrabold text-[#0A0A0A]">
            {voucher.code}
          </span>
          {isMemberOnly ? (
            <span className="inline-flex items-center gap-1 border border-[#0A0A0A] bg-[#0A0A0A] px-2 py-0.5 text-[11px] font-extrabold uppercase text-[#FF5500]">
              <Crown className="h-3 w-3" /> HỘI VIÊN
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 border border-[#166534]/30 bg-[#16A34A]/10 px-2 py-0.5 text-[11px] font-extrabold uppercase text-[#166534]">
              <Gift className="h-3 w-3" /> CHO KHÁCH
            </span>
          )}
        </div>
        <p className="mt-1.5 line-clamp-1 text-xs font-semibold text-[#0A0A0A]">
          {voucher.description?.trim() || voucher.campaignName}
        </p>
      </>
    );

    return (
      <div
        data-testid="fitcore-voucher-compact-row"
        className="flex min-h-[76px] flex-wrap items-center justify-between gap-3 bg-white px-5 py-3 transition hover:bg-[#F5F5F7]"
      >
        {onInspect ? (
          <button
            type="button"
            onClick={onInspect}
            className="fc-no-brutal min-w-0 flex-1 text-left"
          >
            {bodyContent}
          </button>
        ) : (
          <div className="min-w-0 flex-1">{bodyContent}</div>
        )}

        {isOwned ? (
          <span className="inline-flex min-w-[140px] shrink-0 items-center justify-center border border-[#166534] bg-[#16A34A]/10 px-3.5 py-2 text-[11px] font-extrabold uppercase tracking-wider text-[#166534]">
            ĐÃ TRONG VÍ
          </span>
        ) : (
          <button
            type="button"
            disabled={isBusy}
            onClick={onAction}
            className={`inline-flex min-w-[140px] shrink-0 items-center justify-center px-3.5 py-2 text-[11px] font-extrabold uppercase tracking-wider transition disabled:opacity-50 ${
              isMemberOnly
                ? 'bg-[#FF5500] text-[#0A0A0A] hover:bg-[#E04B00]'
                : 'bg-[#0A0A0A] text-white hover:bg-[#FF5500] hover:text-[#0A0A0A]'
            }`}
          >
            {resolvedActionLabel}
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      data-testid="fitcore-voucher-card"
      className={`flex min-h-[116px] flex-col justify-between gap-3 border p-4 sm:flex-row sm:items-center sm:gap-4 ${
        isMemberOnly
          ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white'
          : 'border-[#E4E4E7] bg-white text-[#0A0A0A]'
      }`}
    >
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="bg-[#FF5500] px-2 py-0.5 font-mono text-[11px] font-extrabold text-[#0A0A0A]">
            {discountLabel}
          </span>
          <span
            className={`border px-2 py-0.5 font-mono text-[11px] font-extrabold ${
              isMemberOnly
                ? 'border-[#262626] bg-[#161616] text-white'
                : 'border-[#0A0A0A] bg-[#F5F5F7] text-[#0A0A0A]'
            }`}
          >
            {voucher.code}
          </span>
          {isMemberOnly ? (
            <span className="inline-flex items-center gap-1 border border-[#FF5500]/60 px-2 py-0.5 text-[11px] font-extrabold uppercase text-[#FF5500]">
              <Tag className="h-3 w-3" /> ĐẶC QUYỀN HỘI VIÊN
            </span>
          ) : (
            <span className="text-[11px] font-bold uppercase text-[#166534]">
              ÁP DỤNG MỌI KHÁCH HÀNG
            </span>
          )}
        </div>
        <p className="mt-1.5 line-clamp-1 text-xs font-bold">{voucher.campaignName}</p>
        <p
          className={`mt-0.5 min-h-[2.25rem] line-clamp-2 text-xs leading-[1.125rem] ${
            isMemberOnly ? 'text-zinc-300' : 'text-zinc-600'
          }`}
        >
          {descriptionText}
        </p>
      </div>

      {isOwned ? (
        <span
          className={`inline-flex min-w-[148px] shrink-0 items-center justify-center border px-4 py-2.5 text-[11px] font-extrabold uppercase tracking-wider ${
            isMemberOnly
              ? 'border-emerald-400/70 bg-emerald-950/60 text-emerald-300'
              : 'border-[#166534] bg-[#16A34A]/10 text-[#166534]'
          }`}
        >
          ĐÃ TRONG VÍ
        </span>
      ) : (
        <button
          type="button"
          disabled={isBusy}
          onClick={onAction}
          className={`inline-flex min-w-[148px] shrink-0 items-center justify-center px-4 py-2.5 text-[11px] font-extrabold uppercase tracking-wider transition disabled:opacity-50 ${
            isMemberOnly
              ? 'bg-[#FF5500] text-[#0A0A0A] hover:bg-[#E04B00]'
              : 'bg-[#0A0A0A] text-white hover:bg-[#FF5500] hover:text-[#0A0A0A]'
          }`}
        >
          {resolvedActionLabel}
        </button>
      )}
    </div>
  );
}
