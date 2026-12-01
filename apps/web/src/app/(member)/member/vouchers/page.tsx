'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search, TicketPlus, User } from 'lucide-react';
import type { ApiResponse } from '@gympilot/shared';
import { apiClient } from '@/lib/api';
import { toast } from '@/lib/toast';

interface WalletItem {
  id: string;
  code: string;
  value: string;
  tag: string;
  title: string;
  exp: string;
  accent: 'orange' | 'dark';
  status: 'AVAILABLE' | 'USED' | 'EXPIRED';
}

interface ApiWalletRow {
  id: string;
  status: 'AVAILABLE' | 'USED' | 'EXPIRED' | 'REVOKED';
  expiresAt: string;
  voucher: {
    code: string;
    campaignName: string;
    discountType: 'PERCENT' | 'FIXED';
    discountValue: number;
  } | null;
}

export default function MemberVouchersPage() {
  const [tab, setTab] = useState<'AVAILABLE' | 'USED' | 'EXPIRED'>('AVAILABLE');
  const [search, setSearch] = useState('');
  const [claimCode, setClaimCode] = useState('');
  const [claiming, setClaiming] = useState(false);

  const { data: vouchers = [], isLoading, refetch } = useQuery({
    queryKey: ['member-vouchers-wallet'],
    queryFn: async () => {
      const res = await apiClient.get<ApiResponse<ApiWalletRow[]>>('/vouchers/wallet');
      if (!res.data.success) return [];
      return res.data.data
        .filter((row) => row.voucher && row.status !== 'REVOKED')
        .map<WalletItem>((row, idx) => {
          const v = row.voucher!;
          const val =
            v.discountType === 'PERCENT'
              ? `-${v.discountValue}%`
              : `-${Math.round(v.discountValue / 1000)}K`;
          return {
            id: row.id,
            code: v.code,
            value: val,
            tag:
              row.status === 'AVAILABLE'
                ? 'ƯU ĐÃI HỘI VIÊN'
                : row.status === 'USED'
                  ? 'ĐÃ SỬ DỤNG'
                  : 'HẾT HẠN',
            title: v.campaignName,
            exp: new Date(row.expiresAt).toLocaleDateString('vi-VN'),
            accent: idx % 2 === 0 ? 'orange' : 'dark',
            status: row.status as 'AVAILABLE' | 'USED' | 'EXPIRED',
          };
        });
    },
    retry: false,
  });

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = claimCode.trim().toUpperCase();
    if (clean.length < 3) {
      toast.error('Mã ưu đãi chưa hợp lệ', 'Vui lòng nhập mã có ít nhất 3 ký tự.');
      return;
    }
    setClaiming(true);
    try {
      const res = await apiClient.post<ApiResponse<{ voucher: { code: string } }>>('/vouchers/claim', {
        code: clean,
      });
      if (res.data.success) {
        toast.success('Đã lưu voucher vào ví!', `Mã ${res.data.data.voucher.code} sẵn sàng áp dụng khi thanh toán.`);
        setClaimCode('');
        setTab('AVAILABLE');
        await refetch();
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể lưu mã ưu đãi này.';
      toast.error('Nhận voucher thất bại', msg);
    } finally {
      setClaiming(false);
    }
  };

  const visible = vouchers.filter(
    (v) =>
      v.status === tab &&
      (!search.trim() ||
        v.code.toLowerCase().includes(search.toLowerCase()) ||
        v.title.toLowerCase().includes(search.toLowerCase()))
  );

  const count = (st: 'AVAILABLE' | 'USED' | 'EXPIRED') =>
    vouchers.filter((v) => v.status === st).length;

  return (
    <div className="flex flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E4E4E7] bg-white px-6 py-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            MEMBER PORTAL / VÍ VOUCHER
          </p>
          <h1 className="text-2xl font-extrabold uppercase tracking-tight">
            VÍ VOUCHER ƯU ĐÃI
          </h1>
        </div>
        <div className="flex items-center gap-2.5">
          <Link
            href="/checkout"
            className="bg-[#0A0A0A] px-4 py-2 text-xs font-bold uppercase tracking-wider text-white transition hover:bg-[#FF5500]"
          >
            ĐI THANH TOÁN →
          </Link>
          <Link
            href="/member/profile"
            aria-label="Hồ sơ cá nhân"
            className="flex h-9 w-9 items-center justify-center bg-[#0A0A0A] text-white transition hover:bg-[#FF5500]"
          >
            <User className="h-4 w-4" />
          </Link>
        </div>
      </header>

      <main className="space-y-6 p-6">
        {/* Claim Voucher by Code Bar */}
        <form
          onSubmit={(e) => void handleClaim(e)}
          className="flex flex-wrap items-center justify-between gap-4 border border-[#0A0A0A] bg-[#0A0A0A] p-5 text-white"
        >
          <div className="flex items-center gap-3">
            <TicketPlus className="h-5 w-5 shrink-0 text-[#FF5500]" />
            <div>
              <p className="text-xs font-extrabold uppercase tracking-wider">
                NHẬP MÃ ƯU ĐÃI ĐỂ LƯU VÀO VÍ
              </p>
              <p className="mt-0.5 text-[11px] text-zinc-400">
                Nhập mã khuyến mãi từ FitCore (ví dụ: FITCORE20, GYMNEW150K) để áp dụng giảm giá gói tập.
              </p>
            </div>
          </div>

          <div className="flex w-full sm:w-auto">
            <input
              value={claimCode}
              onChange={(e) => setClaimCode(e.target.value.toUpperCase())}
              placeholder="NHẬP MÃ VOUCHER..."
              className="w-full border border-[#262626] bg-[#161616] px-4 py-2.5 font-mono text-xs font-bold uppercase text-white placeholder:text-zinc-500 outline-none focus:border-[#FF5500] sm:w-56"
            />
            <button
              type="submit"
              disabled={claiming}
              className="shrink-0 bg-[#FF5500] px-5 py-2.5 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-[#E04B00] disabled:opacity-50"
            >
              {claiming ? 'ĐANG LƯU...' : 'LƯU VÀO VÍ'}
            </button>
          </div>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap gap-2 text-xs font-bold uppercase tracking-wider">
            {(
              [
                ['AVAILABLE', `CÓ THỂ DÙNG (${count('AVAILABLE')})`],
                ['USED', `ĐÃ SỬ DỤNG (${count('USED')})`],
                ['EXPIRED', `HẾT HẠN (${count('EXPIRED')})`],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`border px-4 py-2 transition ${
                  tab === id
                    ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white'
                    : 'border-[#E4E4E7] bg-white text-zinc-700 hover:border-[#0A0A0A]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative text-xs">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-zinc-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Lọc mã trong ví..."
              className="w-56 border border-[#E4E4E7] bg-white py-2 pl-8 pr-3 outline-none focus:border-[#FF5500]"
            />
          </div>
        </div>

        {isLoading ? (
          <div className="border border-[#E4E4E7] bg-white p-8 text-center text-xs font-bold uppercase tracking-widest text-zinc-400">
            ĐANG TẢI VÍ VOUCHER...
          </div>
        ) : visible.length === 0 ? (
          <div className="border border-[#E4E4E7] bg-white p-10 text-center">
            <p className="text-sm font-extrabold uppercase">CHƯA CÓ VOUCHER Ở MỤC NÀY</p>
            <p className="mt-1 text-xs text-zinc-500">
              {tab === 'AVAILABLE'
                ? 'Hãy nhập mã ưu đãi ở khung phía trên (VD: FITCORE20 hoặc GYMNEW150K) để lưu vào ví của bạn.'
                : 'Chưa có lịch sử voucher ở trạng thái này.'}
            </p>
          </div>
        ) : (
          <div className="grid gap-5 md:grid-cols-2">
            {visible.map((v) => (
              <div key={v.id} className="grid grid-cols-12 border border-[#E4E4E7] bg-white">
                <div
                  className={`col-span-4 flex items-center justify-center p-4 text-center text-2xl font-extrabold uppercase tracking-tight text-white ${
                    v.accent === 'orange' ? 'bg-[#FF5500]' : 'bg-[#0A0A0A]'
                  }`}
                >
                  {v.value}
                </div>
                <div className="col-span-8 flex flex-col justify-between p-5">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-400">
                      {v.tag}
                    </p>
                    <h3 className="mt-1 text-base font-extrabold">{v.title}</h3>
                    <p className="mt-1 text-xs text-zinc-500">HSD: {v.exp}</p>
                  </div>
                  <div className="mt-4 flex items-center justify-between gap-2">
                    <span className="border border-[#E4E4E7] bg-[#F5F5F7] px-3 py-1.5 font-mono text-xs font-bold">
                      {v.code}
                    </span>
                    {v.status === 'AVAILABLE' ? (
                      <Link
                        href={`/checkout?voucherId=${encodeURIComponent(v.id)}`}
                        className={`px-4 py-2 text-xs font-bold uppercase tracking-wider text-white ${
                          v.accent === 'orange'
                            ? 'bg-[#FF5500] hover:bg-[#E04B00]'
                            : 'bg-[#0A0A0A] hover:bg-zinc-800'
                        }`}
                      >
                        SỬ DỤNG NGAY
                      </Link>
                    ) : (
                      <span className="text-xs font-bold uppercase text-zinc-400">{v.status}</span>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
