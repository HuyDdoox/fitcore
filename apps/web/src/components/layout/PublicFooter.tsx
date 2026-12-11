'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowUp, Clock, MapPin, Phone } from 'lucide-react';
import type { ApiResponse, BranchDto } from '@gympilot/shared';
import { FitCoreLogo } from './FitCoreLogo';
import { apiClient } from '@/lib/api';

interface FooterBranchItem {
  id: string;
  code: string;
  name: string;
  address?: string | null;
  phone?: string | null;
  openTime?: string | null;
  closeTime?: string | null;
}

const FALLBACK_LOCATIONS: FooterBranchItem[] = [
  {
    id: 'branch_q1',
    code: 'Q1-MAIN',
    name: 'FitCore Signature — Quận 1',
    address: '128 Nguyễn Huệ, Phường Bến Nghé, Quận 1, TP.HCM',
    phone: '028-3822-0001',
    openTime: '05:30',
    closeTime: '22:30',
  },
];

export function PublicFooter({
  onScrollTop,
  compact = false,
}: { onScrollTop?: () => void; compact?: boolean } = {}) {
  const [branches, setBranches] = useState(FALLBACK_LOCATIONS);

  useEffect(() => {
    void apiClient
      .get<ApiResponse<BranchDto[]>>('/branches')
      .then((res) => {
        if (res.data.success && res.data.data.length > 0) {
          setBranches(res.data.data);
        }
      })
      .catch(() => {});
  }, []);

  return (
    <footer className="border-t border-[#262626] bg-[#0A0A0A] text-white">
      <div
        className={`mx-auto grid max-w-7xl px-6 sm:pl-14 xl:px-6 md:grid-cols-12 ${
          compact ? 'gap-6 py-5' : 'gap-10 py-12'
        }`}
      >
        <div className={`${compact ? 'space-y-2.5' : 'space-y-4'} md:col-span-4`}>
          <FitCoreLogo href="/" />
          <p className="text-xs leading-relaxed text-zinc-400">
            Hệ thống phòng tập kiến trúc tối giản chuẩn thi đấu, tích hợp thẻ Check-in QR không chạm,
            lịch lớp nhóm tự động, huấn luyện PT 1:1 và theo dõi chỉ số InBody theo thời gian thực.
          </p>
        </div>

        <div className={`${compact ? 'space-y-2' : 'space-y-3'} md:col-span-3`}>
          <p className="text-[11px] font-extrabold uppercase tracking-widest text-[#FF5500]">
            KHÁM PHÁ FITCORE
          </p>
          <ul
            className={`${
              compact
                ? 'grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]'
                : 'space-y-1.5 text-xs'
            } font-semibold text-zinc-300`}
          >
            <li>
              <Link href="/spaces" className="inline-block px-1.5 py-0.5 transition hover:text-white">
                Không gian Studio
              </Link>
            </li>
            <li>
              <Link href="/equipment" className="inline-block px-1.5 py-0.5 transition hover:text-white">
                Hệ thống Thiết bị
              </Link>
            </li>
            <li>
              <Link href="/trainers" className="inline-block px-1.5 py-0.5 transition hover:text-white">
                Đội ngũ HLV
              </Link>
            </li>
            <li>
              <Link href="/memberships" className="inline-block px-1.5 py-0.5 transition hover:text-white">
                Bảng giá Gói tập
              </Link>
            </li>
            <li>
              <Link href="/community" className="inline-block px-1.5 py-0.5 transition hover:text-white">
                Cộng đồng
              </Link>
            </li>
            <li>
              <Link href="/login" className="inline-block px-1.5 py-0.5 transition hover:text-white">
                Member Portal
              </Link>
            </li>
          </ul>
        </div>

        <div className={`${compact ? 'space-y-2' : 'space-y-3'} md:col-span-5`}>
          <p className="text-[11px] font-extrabold uppercase tracking-widest text-[#FF5500]">
            HỆ THỐNG CHI NHÁNH ĐANG HOẠT ĐỘNG
          </p>
          <div
            className={
              compact && branches.length > 1 ? 'grid gap-2.5 sm:grid-cols-2' : 'space-y-3'
            }
          >
            {branches.map((b) => (
              <div
                key={b.id}
                className={`border border-[#262626] bg-[#161616] text-xs text-zinc-300 ${
                  compact ? 'p-2.5' : 'p-4'
                }`}
              >
                <p className="truncate font-extrabold uppercase text-white">
                  {b.name}{' '}
                  <span className="ml-1 font-mono text-[11px] text-[#FF5500]">{b.code}</span>
                </p>
                {b.address && (
                  <p className="mt-1 flex items-start gap-1.5 text-[11px] text-zinc-400">
                    <MapPin className="mt-0.5 h-3 w-3 shrink-0 text-[#FF5500]" />
                    <span className={compact ? 'line-clamp-1' : ''}>{b.address}</span>
                  </p>
                )}
                <div className="mt-1 flex flex-wrap gap-3 font-mono text-[11px] text-zinc-400">
                  {b.phone && (
                    <span className="inline-flex items-center gap-1">
                      <Phone className="h-3 w-3 text-[#FF5500]" /> {b.phone}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3 text-[#FF5500]" /> {b.openTime ?? '05:30'} –{' '}
                    {b.closeTime ?? '22:30'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className={`border-t border-[#262626] px-6 sm:pl-14 xl:px-6 ${compact ? 'py-2.5' : 'py-4'}`}>
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 text-xs font-bold uppercase tracking-wider text-zinc-400">
          <span>© 2026 FITCORE STUDIO VIETNAM</span>
          <div className="flex items-center gap-4">
            <span className="hidden sm:inline">FITNESS &amp; PERFORMANCE CLUB</span>
            <button
              type="button"
              data-testid="scroll-top-footer"
              onClick={() => {
                if (onScrollTop) {
                  onScrollTop();
                } else {
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }
              }}
              className="inline-flex items-center gap-1.5 border border-[#262626] bg-[#161616] px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-zinc-300 transition hover:border-[#FF5500] hover:text-white"
            >
              <ArrowUp className="h-3.5 w-3.5 text-[#FF5500]" />
              <span>LÊN ĐẦU TRANG</span>
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}
