'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Crown, Gift, Search, TicketPlus, User } from 'lucide-react';
import type { ApiResponse } from '@gympilot/shared';
import { NotificationBell } from '@/components/notifications/NotificationBell';
import { LuxuryStageEntrance, ScrollRevealSection } from '@/components/ui/ScrollRevealSection';
import { apiClient } from '@/lib/api';
import { toast } from '@/lib/toast';
import { formatVnd } from '@/lib/utils';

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

interface DiscoverVoucher {
  id: string;
  code: string;
  campaignName: string;
  audience: 'PUBLIC' | 'MEMBER_ONLY';
  description: string | null;
  discountType: 'PERCENT' | 'FIXED';
  discountValue: number;
  minOrderAmount: number;
  validTo: string;
}

export default function MemberVouchersPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'AVAILABLE' | 'USED' | 'EXPIRED'>('AVAILABLE');
  const [search, setSearch] = useState('');
  const [claimCode, setClaimCode] = useState('');
  const [claiming, setClaiming] = useState(false);
  const [claimingCatalogCode, setClaimingCatalogCode] = useState<string | null>(null);

  const { data: discoverVouchers = [] } = useQuery({
    queryKey: ['public-vouchers-catalog'],
    queryFn: async () => {
      const res = await apiClient.get<ApiResponse<DiscoverVoucher[]>>('/vouchers/public');
      return res.data.success ? res.data.data : [];
    },
    retry: false,
  });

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

  const handleQuickClaim = async (codeToClaim: string) => {
    const previous = queryClient.getQueryData<WalletItem[]>(['member-vouchers-wallet']);
    const matched = discoverVouchers.find((v) => v.code === codeToClaim);
    setClaimingCatalogCode(codeToClaim);

    if (matched) {
      const optimisticItem: WalletItem = {
        id: `optimistic_${matched.id}`,
        code: matched.code,
        value:
          matched.discountType === 'PERCENT'
            ? `-${matched.discountValue}%`
            : `-${Math.round(matched.discountValue / 1000)}K`,
        tag: 'ƯU ĐÃI HỘI VIÊN',
        title: matched.campaignName,
        exp: new Date(matched.validTo).toLocaleDateString('vi-VN'),
        accent: 'orange',
        status: 'AVAILABLE',
      };
      queryClient.setQueryData<WalletItem[]>(['member-vouchers-wallet'], (prev) => [
        optimisticItem,
        ...(prev ?? []).filter((item) => item.code !== matched.code),
      ]);
      setTab('AVAILABLE');
    }

    try {
      const res = await apiClient.post<ApiResponse<{ voucher: { code: string } }>>('/vouchers/claim', {
        code: codeToClaim,
      });
      if (res.data.success) {
        toast.success(
          `Đã lưu ${res.data.data.voucher.code} vào ví!`,
          'Sẵn sàng áp dụng giảm giá ngay tại trang thanh toán.'
        );
        setTab('AVAILABLE');
        void refetch();
      }
    } catch (err) {
      if (previous) queryClient.setQueryData(['member-vouchers-wallet'], previous);
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể lưu mã ưu đãi này.';
      toast.error('Nhận voucher thất bại', msg);
    } finally {
      setClaimingCatalogCode(null);
    }
  };

  const ownedCodes = new Set(vouchers.map((v) => v.code));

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
      <header className="flex flex-wrap items-center justify-between gap-4 border-b-2 border-[#0A0A0A] bg-white px-6 py-4">
        <div>
          <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#FF5500]">
            MEMBER PORTAL / VÍ VOUCHER
          </p>
          <h1 className="text-2xl font-extrabold uppercase tracking-tight text-[#0A0A0A]">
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
          <NotificationBell variant="light" viewport="desktop-only" />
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
        {/* Stage 1: Claim Voucher by Code Bar + My Voucher Wallet */}
        <LuxuryStageEntrance className="space-y-6">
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
              <p className="mt-0.5 text-xs text-zinc-400">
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
              className="shrink-0 bg-[#FF5500] px-5 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#0A0A0A] transition hover:bg-[#E04B00] disabled:opacity-50"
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
          <div className="border border-[#E4E4E7] bg-white p-8 text-center text-xs font-bold uppercase tracking-widest text-zinc-600">
            ĐANG TẢI VÍ VOUCHER...
          </div>
        ) : visible.length === 0 ? (
          <div className="border border-[#E4E4E7] bg-white p-10 text-center">
            <p className="text-sm font-extrabold uppercase">CHƯA CÓ VOUCHER Ở MỤC NÀY</p>
            <p className="mt-1 text-xs text-zinc-600">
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
                  className={`col-span-4 flex items-center justify-center p-4 text-center text-2xl font-extrabold uppercase tracking-tight ${
                    v.accent === 'orange' ? 'bg-[#FF5500] text-[#0A0A0A]' : 'bg-[#0A0A0A] text-white'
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
                        className={`px-4 py-2 text-xs font-bold uppercase tracking-wider ${
                          v.accent === 'orange'
                            ? 'bg-[#FF5500] text-[#0A0A0A] hover:bg-[#E04B00]'
                            : 'bg-[#0A0A0A] text-white hover:bg-zinc-800'
                        }`}
                      >
                        SỬ DỤNG NGAY
                      </Link>
                    ) : (
                      <span className="text-xs font-bold uppercase text-zinc-500">{v.status}</span>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
        </LuxuryStageEntrance>

        {/* Stage 2 (Scroll-to-Load): Discoverable 2-Tier Promotions (Public + Member Exclusive) */}
        {discoverVouchers.length > 0 && (
          <ScrollRevealSection
            surface="light"
            gateLabel={`CUỘN XUỐNG ĐỂ KHÁM PHÁ KHO MÃ GIẢM GIÁ (${discoverVouchers.length} MÃ)`}
          >
            <section className="border border-[#E4E4E7] bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E4E7] pb-3">
                <div>
                  <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#B53800]">
                    ƯU ĐÃI CHUNG &amp; ĐẶC QUYỀN THÀNH VIÊN FITCORE
                  </p>
                  <h2 className="text-sm font-extrabold uppercase">
                    KHO MÃ GIẢM GIÁ ĐANG MỞ ({discoverVouchers.length})
                  </h2>
                </div>
              </div>
              <div className="mt-4 grid gap-3 md:grid-cols-2">
                {discoverVouchers.map((dv) => {
                  const isMemberOnly = dv.audience === 'MEMBER_ONLY';
                  const alreadyOwned = ownedCodes.has(dv.code);
                  return (
                    <div
                      key={dv.id}
                      className={`flex flex-wrap items-center justify-between gap-3 border p-4 text-xs ${
                        isMemberOnly
                          ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white'
                          : 'border-[#E4E4E7] bg-[#F5F5F7] text-[#0A0A0A]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="bg-[#FF5500] px-2 py-0.5 font-mono text-[11px] font-extrabold text-[#0A0A0A]">
                            {dv.discountType === 'PERCENT'
                              ? `-${dv.discountValue}%`
                              : `-${formatVnd(dv.discountValue)}`}
                          </span>
                          <span
                            className={`px-2 py-0.5 font-mono text-[11px] font-bold ${
                              isMemberOnly ? 'bg-[#161616] text-white' : 'bg-white text-[#0A0A0A]'
                            }`}
                          >
                            {dv.code}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-extrabold uppercase ${
                              isMemberOnly
                                ? 'border border-[#FF5500]/60 text-[#FF5500]'
                                : 'bg-[#166534]/12 text-[#166534]'
                            }`}
                          >
                            {isMemberOnly ? (
                              <>
                                <Crown className="h-3 w-3" /> ĐẶC QUYỀN HỘI VIÊN
                              </>
                            ) : (
                              <>
                                <Gift className="h-3 w-3" /> ƯU ĐÃI CHUNG
                              </>
                            )}
                          </span>
                        </div>
                        <p className="mt-1.5 font-bold">{dv.campaignName}</p>
                        <p className={`mt-0.5 text-xs ${isMemberOnly ? 'text-zinc-400' : 'text-zinc-600'}`}>
                          {dv.description ?? `Đơn tối thiểu ${formatVnd(dv.minOrderAmount)}`}
                        </p>
                      </div>
                      {alreadyOwned ? (
                        <span className="border border-[#166534] px-3 py-1.5 text-[11px] font-extrabold uppercase text-[#166534]">
                          ĐÃ TRONG VÍ
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={claimingCatalogCode === dv.code}
                          onClick={() => void handleQuickClaim(dv.code)}
                          className="shrink-0 bg-[#FF5500] px-3.5 py-2 text-[11px] font-extrabold uppercase tracking-wider text-[#0A0A0A] hover:bg-[#E04B00] disabled:opacity-50"
                        >
                          {claimingCatalogCode === dv.code ? 'ĐANG LƯU...' : 'LƯU NGAY'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          </ScrollRevealSection>
        )}
      </main>
    </div>
  );
}
