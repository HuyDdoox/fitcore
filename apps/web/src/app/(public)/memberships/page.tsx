'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ArrowRight, Check, Crown, Dumbbell, Gift, QrCode, Tag } from 'lucide-react';
import type { ApiResponse } from '@gympilot/shared';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { apiClient } from '@/lib/api';
import { useAuthStore } from '@/lib/auth-store';
import { toast } from '@/lib/toast';
import { formatVnd } from '@/lib/utils';

type Cycle =
  | 'ALL'
  | 'DROP_IN'
  | 'WEEKLY'
  | 'MONTHLY'
  | 'QUARTERLY'
  | 'YEARLY'
  | 'SESSION_PACK'
  | 'PT_PACK';

interface ApiPlan {
  id: string;
  name: string;
  type: string;
  price: number;
  durationDays: number | null;
  totalSessions: number | null;
  description: string | null;
  isActive: boolean;
}

interface PublicVoucherItem {
  id: string;
  code: string;
  campaignName: string;
  audience: 'PUBLIC' | 'MEMBER_ONLY';
  description: string | null;
  discountType: 'PERCENT' | 'FIXED';
  discountValue: number;
  maxDiscountAmount: number | null;
  minOrderAmount: number;
  validTo: string;
}

const PLAN_TYPE_LABELS: Record<string, string> = {
  DROP_IN: 'THEO NGÀY',
  WEEKLY: 'THEO TUẦN',
  MONTHLY: 'THEO THÁNG',
  QUARTERLY: 'THEO QUÝ',
  YEARLY: 'THEO NĂM',
  SESSION_PACK: 'THEO BUỔI',
  PT_PACK: 'PT 1:1',
};

const PLAN_ORDER: Record<string, number> = {
  DROP_IN: 1,
  WEEKLY: 2,
  MONTHLY: 3,
  QUARTERLY: 4,
  YEARLY: 5,
  SESSION_PACK: 6,
  PT_PACK: 7,
};

export default function MembershipsPage() {
  const router = useRouter();
  const { user } = useAuthStore();
  const [cycle, setCycle] = useState<Cycle>('ALL');
  const [plans, setPlans] = useState<ApiPlan[]>([]);
  const [vouchers, setVouchers] = useState<PublicVoucherItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [claimingCode, setClaimingCode] = useState<string | null>(null);

  useEffect(() => {
    void Promise.all([
      apiClient
        .get<ApiResponse<ApiPlan[]>>('/plans?isActive=true')
        .then((res) => {
          if (res.data.success) {
            const sorted = [...res.data.data].sort(
              (a, b) => (PLAN_ORDER[a.type] ?? 99) - (PLAN_ORDER[b.type] ?? 99)
            );
            setPlans(sorted);
          }
        })
        .catch(() => setPlans([])),
      apiClient
        .get<ApiResponse<PublicVoucherItem[]>>('/vouchers/public')
        .then((res) => {
          if (res.data.success) setVouchers(res.data.data);
        })
        .catch(() => setVouchers([])),
    ]).finally(() => setLoading(false));
  }, []);

  const visiblePlans = cycle === 'ALL' ? plans : plans.filter((p) => p.type === cycle);
  const publicVouchers = vouchers.filter((v) => v.audience === 'PUBLIC');
  const memberOnlyVouchers = vouchers.filter((v) => v.audience === 'MEMBER_ONLY');

  const handleClaimVoucher = async (v: PublicVoucherItem) => {
    if (!user) {
      toast.info('Vui lòng đăng nhập', `Đăng nhập để lưu mã ${v.code} vào Ví Voucher của bạn.`);
      router.push(`/login?redirect=${encodeURIComponent('/memberships')}`);
      return;
    }
    setClaimingCode(v.code);
    try {
      const res = await apiClient.post<ApiResponse<{ voucher: { code: string } }>>('/vouchers/claim', {
        code: v.code,
      });
      if (res.data.success) {
        toast.success(
          `Đã lưu mã ${v.code} vào ví!`,
          'Bạn có thể áp dụng trực tiếp khi thanh toán tại /checkout.'
        );
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể lưu mã ưu đãi lúc này.';
      toast.error('Chưa thể nhận ưu đãi', msg);
    } finally {
      setClaimingCode(null);
    }
  };

  return (
    <div className="min-h-[calc(100vh-65px)] bg-[#F5F5F7] text-[#0A0A0A]">
      {/* Dark Header Strip */}
      <section className="bg-[#0A0A0A] px-6 py-14 text-center text-white">
        <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#FF5500]">
          NGÀY • TUẦN • THÁNG • QUÝ • NĂM • THEO BUỔI • PT 1:1
        </p>
        <h1 className="mt-2 text-3xl font-extrabold uppercase tracking-tight sm:text-4xl">
          GÓI HỘI VIÊN &amp; ƯU ĐÃI FITCORE
        </h1>
        <p className="mx-auto mt-2 max-w-2xl text-sm text-zinc-400">
          Lựa chọn lộ trình linh hoạt theo đúng nhu cầu tập tự do, lớp nhóm Studio hay huấn luyện kèm
          riêng 1:1 cùng PT chuyên nghiệp.
        </p>

        {/* 0px Cycle Switcher covering ALL 7 plan categories */}
        <div className="mt-7 inline-flex flex-wrap justify-center border border-[#262626] bg-[#161616]">
          {(
            [
              ['ALL', 'TẤT CẢ'],
              ['DROP_IN', 'THEO NGÀY'],
              ['WEEKLY', 'THEO TUẦN'],
              ['MONTHLY', 'THEO THÁNG'],
              ['QUARTERLY', 'THEO QUÝ'],
              ['YEARLY', 'THEO NĂM'],
              ['SESSION_PACK', 'THEO BUỔI'],
              ['PT_PACK', 'PT 1:1'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setCycle(key)}
              className={`px-4 py-2.5 text-xs font-bold uppercase tracking-wider transition ${
                cycle === key
                  ? 'bg-[#FF5500] text-white'
                  : 'text-zinc-300 hover:bg-[#262626] hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      {/* Free-Gym vs PT 1:1 Clarity Strip */}
      <section className="border-b border-[#E4E4E7] bg-white px-6 py-4">
        <div className="mx-auto grid max-w-7xl gap-4 text-xs sm:grid-cols-2">
          <div className="flex items-start gap-3 border-l-[3px] border-[#16A34A] bg-[#F5F5F7] p-3.5">
            <QrCode className="mt-0.5 h-4 w-4 shrink-0 text-[#16A34A]" />
            <div>
              <p className="font-extrabold uppercase text-[#0A0A0A]">
                MUA GÓI XONG KHÔNG ĐĂNG KÝ LỚP VẪN TẬP TỰ DO BÌNH THƯỜNG
              </p>
              <p className="mt-0.5 text-zinc-600">
                Mọi gói Ngày / Tuần / Tháng / Quý / Năm đều cấp thẻ QR Check-in ngay để vào phòng
                tập tự do toàn bộ khu tạ &amp; máy Cardio mà không bắt buộc đặt lớp nhóm.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3 border-l-[3px] border-[#FF5500] bg-[#F5F5F7] p-3.5">
            <Dumbbell className="mt-0.5 h-4 w-4 shrink-0 text-[#FF5500]" />
            <div>
              <p className="font-extrabold uppercase text-[#0A0A0A]">
                QUY TRÌNH HUẤN LUYỆN CÁ NHÂN PT 1:1
              </p>
              <p className="mt-0.5 text-zinc-600">
                Đăng ký gói PT 1:1 → Chọn HLV tại mục{' '}
                <Link href="/trainers" className="font-bold text-[#FF5500] underline">
                  Đội ngũ HLV
                </Link>{' '}
                → Đặt ngày/giờ phù hợp. Hệ thống chỉ trừ 1 buổi khi HLV xác nhận hoàn thành ca dạy.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Light Alabaster Pricing Grid — Pixel-Locked Slots */}
      <section className="mx-auto max-w-7xl px-6 py-12">
        {loading ? (
          <div className="border border-[#E4E4E7] bg-white p-10 text-center text-sm text-zinc-500">
            Đang tải danh sách gói tập từ cơ sở dữ liệu...
          </div>
        ) : visiblePlans.length === 0 ? (
          <div className="border border-[#E4E4E7] bg-white p-10 text-center text-sm text-zinc-500">
            Chưa có gói tập nào thuộc nhóm này.
          </div>
        ) : (
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {visiblePlans.map((plan, idx) => {
              const featured = plan.type === 'QUARTERLY' || plan.type === 'YEARLY';
              const isPtPack = plan.type === 'PT_PACK';
              const features = isPtPack
                ? [
                    plan.totalSessions
                      ? `Kèm riêng 1:1 cùng HLV FitCore (${plan.totalSessions} buổi)`
                      : 'Huấn luyện kèm riêng 1:1 cùng HLV FitCore',
                    plan.durationDays
                      ? `Hạn sử dụng linh hoạt trong ${plan.durationDays} ngày`
                      : 'Linh hoạt thời gian đặt lịch',
                    'Chỉ trừ 1 buổi khi HLV hoàn thành ca dạy',
                    'Đo InBody & theo dõi giáo án cá nhân trên Portal',
                  ]
                : [
                    plan.durationDays
                      ? `Thời hạn sử dụng: ${plan.durationDays} ngày`
                      : 'Linh hoạt thời gian',
                    plan.totalSessions
                      ? `Bao gồm ${plan.totalSessions} lượt check-in QR`
                      : 'Quét QR tập tự do không giới hạn lượt',
                    'Không cần đăng ký lớp vẫn vào tập tự do full khu máy',
                    'Áp dụng mã giảm giá từ Ví Voucher trực tiếp',
                  ];
              return (
                <article
                  key={plan.id}
                  className={`relative flex flex-col justify-between border p-7 ${
                    featured
                      ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white'
                      : 'border-[#E4E4E7] bg-white text-[#0A0A0A]'
                  }`}
                >
                  {featured && (
                    <div className="absolute left-0 right-0 top-0 flex justify-end border-t-[3px] border-[#FF5500]">
                      <span className="bg-[#FF5500] px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-white">
                        {plan.type === 'YEARLY' ? 'TIẾT KIỆM NHẤT' : 'PHỔ BIẾN NHẤT'}
                      </span>
                    </div>
                  )}

                  <div>
                    <p className="h-4 font-mono text-[11px] font-bold uppercase tracking-widest text-[#FF5500]">
                      0{idx + 1} / {PLAN_TYPE_LABELS[plan.type] ?? plan.type}
                    </p>
                    <h2 className="mt-2 h-14 line-clamp-2 text-lg font-extrabold uppercase leading-7 tracking-tight">
                      {plan.name}
                    </h2>
                    <p
                      className={`mt-1 h-10 line-clamp-2 text-xs leading-5 ${
                        featured ? 'text-zinc-400' : 'text-zinc-500'
                      }`}
                    >
                      {plan.description ?? 'Gói hội viên tiêu chuẩn FitCore'}
                    </p>

                    <div className="mt-5 flex h-11 items-baseline gap-1.5 border-y border-current/10 py-1.5">
                      <span className="text-2xl font-extrabold tabular-nums">
                        {formatVnd(plan.price)}
                      </span>
                    </div>

                    <ul className="mt-5 h-[168px] space-y-2.5 overflow-hidden text-xs leading-5">
                      {features.map((feat) => (
                        <li key={feat} className="flex items-start gap-2">
                          <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FF5500]" />
                          <span className={featured ? 'text-zinc-200' : 'text-zinc-700'}>
                            {feat}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <Link
                    href={`/checkout?planId=${encodeURIComponent(plan.id)}`}
                    className={`mt-6 block w-full py-3.5 text-center text-xs font-extrabold uppercase tracking-wider transition ${
                      featured
                        ? 'bg-[#FF5500] text-white hover:bg-[#E04B00]'
                        : 'border border-[#0A0A0A] bg-white text-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-white'
                    }`}
                  >
                    ĐĂNG KÝ NGAY
                  </Link>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* 2-Tier Promotions & Vouchers Section (PUBLIC vs MEMBER_ONLY) */}
      {vouchers.length > 0 && (
        <section className="border-t border-[#E4E4E7] bg-white px-6 py-14">
          <div className="mx-auto max-w-7xl">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E4E4E7] pb-5">
              <div>
                <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#FF5500]">
                  CHƯƠNG TRÌNH KHUYẾN MÃI 2 TẦNG • ÁP DỤNG TRỰC TIẾP TẠI CHECKOUT
                </p>
                <h2 className="mt-1 text-2xl font-extrabold uppercase tracking-tight">
                  ƯU ĐÃI CHUNG &amp; ĐẶC QUYỀN HỘI VIÊN
                </h2>
              </div>
              <Link
                href="/member/vouchers"
                className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase text-[#FF5500] hover:underline"
              >
                MỞ VÍ VOUCHER CỦA TÔI <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="mt-8 grid gap-6 lg:grid-cols-2">
              {/* Tier 1: PUBLIC Vouchers */}
              <div className="border border-[#E4E4E7] bg-[#F5F5F7] p-6">
                <div className="flex items-center gap-2 border-b border-[#E4E4E7] pb-3">
                  <Gift className="h-4 w-4 text-[#FF5500]" />
                  <h3 className="text-sm font-extrabold uppercase">
                    ƯU ĐÃI CHUNG CHO MỌI KHÁCH HÀNG ({publicVouchers.length})
                  </h3>
                </div>
                <div className="mt-4 space-y-3">
                  {publicVouchers.map((v) => (
                    <div
                      key={v.id}
                      className="flex flex-wrap items-center justify-between gap-4 border border-[#E4E4E7] bg-white p-4"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="bg-[#FF5500] px-2 py-0.5 font-mono text-[10px] font-extrabold text-white">
                            {v.discountType === 'PERCENT'
                              ? `GIẢM ${v.discountValue}%`
                              : `GIẢM ${formatVnd(v.discountValue)}`}
                          </span>
                          <span className="border border-[#E4E4E7] bg-[#F5F5F7] px-2 py-0.5 font-mono text-[11px] font-extrabold text-[#0A0A0A]">
                            {v.code}
                          </span>
                          <span className="text-[10px] font-bold uppercase text-[#16A34A]">
                            CÔNG KHAI
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs font-bold text-[#0A0A0A]">{v.campaignName}</p>
                        <p className="mt-0.5 text-[11px] text-zinc-500">
                          {v.description ??
                            `Đơn tối thiểu ${formatVnd(v.minOrderAmount)} • HSD: ${new Date(v.validTo).toLocaleDateString('vi-VN')}`}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={claimingCode === v.code}
                        onClick={() => void handleClaimVoucher(v)}
                        className="shrink-0 bg-[#0A0A0A] px-4 py-2.5 text-[11px] font-extrabold uppercase tracking-wider text-white transition hover:bg-[#FF5500] disabled:opacity-50"
                      >
                        {claimingCode === v.code ? 'ĐANG LƯU...' : 'LƯU VÀO VÍ'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Tier 2: MEMBER_ONLY Exclusive Vouchers */}
              <div className="border border-[#0A0A0A] bg-[#0A0A0A] p-6 text-white">
                <div className="flex items-center gap-2 border-b border-[#262626] pb-3">
                  <Crown className="h-4 w-4 text-[#FF5500]" />
                  <h3 className="text-sm font-extrabold uppercase">
                    ƯU ĐÃI ĐẶC QUYỀN THÀNH VIÊN ({memberOnlyVouchers.length})
                  </h3>
                </div>
                <div className="mt-4 space-y-3">
                  {memberOnlyVouchers.map((v) => (
                    <div
                      key={v.id}
                      className="flex flex-wrap items-center justify-between gap-4 border border-[#262626] bg-[#161616] p-4"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="bg-[#FF5500] px-2 py-0.5 font-mono text-[10px] font-extrabold text-white">
                            {v.discountType === 'PERCENT'
                              ? `GIẢM ${v.discountValue}%`
                              : `GIẢM ${formatVnd(v.discountValue)}`}
                          </span>
                          <span className="border border-[#262626] bg-[#0A0A0A] px-2 py-0.5 font-mono text-[11px] font-extrabold text-white">
                            {v.code}
                          </span>
                          <span className="inline-flex items-center gap-1 border border-[#FF5500]/50 px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-[#FF5500]">
                            <Tag className="h-2.5 w-2.5" /> MEMBER ONLY
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs font-bold text-white">{v.campaignName}</p>
                        <p className="mt-0.5 text-[11px] text-zinc-400">
                          {v.description ??
                            `Đơn tối thiểu ${formatVnd(v.minOrderAmount)} • Dành riêng hội viên đang có gói`}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={claimingCode === v.code}
                        onClick={() => void handleClaimVoucher(v)}
                        className="shrink-0 bg-[#FF5500] px-4 py-2.5 text-[11px] font-extrabold uppercase tracking-wider text-white transition hover:bg-[#E04B00] disabled:opacity-50"
                      >
                        {claimingCode === v.code ? 'ĐANG LƯU...' : 'NHẬN ĐẶC QUYỀN'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Bottom Promo Banner */}
      <section className="border-t border-[#262626] bg-[#0A0A0A] px-6 py-6 text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
          <p className="text-base font-extrabold uppercase tracking-tight sm:text-lg">
            ƯU ĐÃI HỘI VIÊN —{' '}
            <span className="text-[#FF5500]">GIẢM ĐẾN 300.000₫ / 20%</span> KHI ÁP MÃ TẠI CHECKOUT
          </p>
          <Link
            href="/checkout"
            className="inline-flex items-center gap-2 bg-[#FF5500] px-5 py-3 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-[#E04B00]"
          >
            ĐĂNG KÝ GÓI NGAY <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      <PublicFooter />
    </div>
  );
}
