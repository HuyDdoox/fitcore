'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ArrowRight, Calendar, Check, Clock, Crown, Dumbbell, Gift, QrCode, Sparkles, Tag, Users } from 'lucide-react';
import type { ApiResponse } from '@gympilot/shared';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { apiClient } from '@/lib/api';
import { useAuthStore } from '@/lib/auth-store';
import { useRealtimeListener } from '@/lib/realtime-sync';
import { toast } from '@/lib/toast';
import { useLazySlice } from '@/lib/use-lazy-slice';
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

interface TrialClassSession {
  id: string;
  category: string;
  name: string;
  room: string;
  trainerName: string;
  startsAt: string;
  endsAt: string;
  capacity: number;
  bookedCount: number;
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
  const [trialSessions, setTrialSessions] = useState<TrialClassSession[]>([]);
  const [bookedSessionIds, setBookedSessionIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [claimingCode, setClaimingCode] = useState<string | null>(null);
  const [claimingTrial, setClaimingTrial] = useState(false);
  const [trialActivated, setTrialActivated] = useState(false);
  const [bookingSessionId, setBookingSessionId] = useState<string | null>(null);

  const refreshCatalog = (bypassCache = false) => {
    const cfg = bypassCache ? { headers: { 'x-bypass-cache': '1' } } : undefined;
    return Promise.all([
      apiClient
        .get<ApiResponse<ApiPlan[]>>('/plans?isActive=true', cfg)
        .then((res) => {
          if (res.data.success) {
            const sorted = [...res.data.data].sort(
              (a, b) => (PLAN_ORDER[a.type] ?? 99) - (PLAN_ORDER[b.type] ?? 99)
            );
            setPlans(sorted);
          }
        })
        .catch(() => {
          if (!bypassCache) setPlans([]);
        }),
      apiClient
        .get<ApiResponse<PublicVoucherItem[]>>('/vouchers/public', cfg)
        .then((res) => {
          if (res.data.success) setVouchers(res.data.data);
        })
        .catch(() => {
          if (!bypassCache) setVouchers([]);
        }),
      apiClient
        .get<ApiResponse<TrialClassSession[]>>('/classes/sessions', cfg)
        .then((res) => {
          if (res.data.success) {
            const nowMs = Date.now();
            const upcoming = res.data.data
              .filter((s) => new Date(s.startsAt).getTime() > nowMs)
              .slice(0, 4);
            setTrialSessions(upcoming);
          }
        })
        .catch(() => {
          if (!bypassCache) setTrialSessions([]);
        }),
    ]);
  };

  useEffect(() => {
    void refreshCatalog(false).finally(() => setLoading(false));
  }, []);

  useRealtimeListener(['plans', 'vouchers', 'classes'], () => {
    void refreshCatalog(true);
  });

  useEffect(() => {
    if (!user) {
      setBookedSessionIds([]);
      return;
    }
    void apiClient
      .get<ApiResponse<Array<{ sessionId: string }>>>('/classes/my-bookings')
      .then((res) => {
        if (res.data.success) {
          setBookedSessionIds(res.data.data.map((b) => b.sessionId));
        }
      })
      .catch(() => {});
  }, [user]);

  const trialPlan = plans.find((p) => p.price === 0) ?? null;
  const paidPlans = plans.filter((p) => p.price > 0);
  const visiblePlans = cycle === 'ALL' ? paidPlans : paidPlans.filter((p) => p.type === cycle);
  const {
    visibleItems: renderedPlans,
    hasMore: hasMorePlans,
    sentinelRef: planSentinelRef,
    loadMore: loadMorePlans,
  } = useLazySlice(visiblePlans, 8, 8);
  const publicVouchers = vouchers.filter((v) => v.audience === 'PUBLIC');
  const memberOnlyVouchers = vouchers.filter((v) => v.audience === 'MEMBER_ONLY');

  const handleClaimFreeTrial = async () => {
    if (!trialPlan) return;
    if (!user) {
      toast.info(
        'Đăng nhập hoặc tạo tài khoản miễn phí',
        'Tạo tài khoản trong 10 giây để nhận Vé Tập Thử 0₫ và Thẻ QR Check-in ngay lập tức.'
      );
      router.push(`/login?mode=register&redirect=${encodeURIComponent('/memberships#trial')}`);
      return;
    }
    setClaimingTrial(true);
    try {
      const res = await apiClient.post<ApiResponse<{ payment: { invoiceCode: string } }>>(
        '/payments/checkout',
        {
          planId: trialPlan.id,
          branchId: 'Q1-MAIN',
          method: 'CASH',
          idempotencyKey: `web-trial-${user.id}-${Date.now()}`,
        }
      );
      if (res.data.success) {
        setTrialActivated(true);
        toast.success(
          'Đã kích hoạt Vé Tập Thử 0₫ thành công!',
          'Thẻ QR động 60s đã sẵn sàng tại Member Portal — bạn cũng có thể bấm Đặt Học Thử ngay bên cạnh.'
        );
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể nhận Vé Tập Thử lúc này.';
      toast.error('Chưa thể nhận Vé Tập Thử', msg);
    } finally {
      setClaimingTrial(false);
    }
  };

  const handleBookTrialClass = async (session: TrialClassSession) => {
    if (!user) {
      toast.info(
        'Vui lòng đăng nhập để giữ chỗ học thử',
        `Tạo tài khoản miễn phí để đặt lớp ${session.name} cùng HLV ${session.trainerName}.`
      );
      router.push(`/login?mode=register&redirect=${encodeURIComponent('/memberships#trial')}`);
      return;
    }
    setBookingSessionId(session.id);
    try {
      const res = await apiClient.post<ApiResponse<{ status: string }>>(
        `/classes/sessions/${session.id}/book`
      );
      if (res.data.success) {
        setBookedSessionIds((prev) => (prev.includes(session.id) ? prev : [...prev, session.id]));
        setTrialSessions((prev) =>
          prev.map((s) =>
            s.id === session.id ? { ...s, bookedCount: Math.min(s.capacity, s.bookedCount + 1) } : s
          )
        );
        toast.success(
          res.data.data.status === 'WAITLISTED'
            ? `Đã vào hàng chờ lớp ${session.name}`
            : `Đã đặt lịch học thử ${session.name}!`,
          'Xem chi tiết lịch học và mã QR check-in tại Member Portal.'
        );
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể đặt lớp học thử lúc này.';
      toast.error('Đặt lớp học thử thất bại', msg);
    } finally {
      setBookingSessionId(null);
    }
  };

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
    <div className="min-h-[calc(100vh-65px)] bg-[#E8ECF2] text-[#0A0A0A]">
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
                Chọn gói PT 1:1 linh hoạt <strong>Theo Ngày (1 buổi) • Theo Tuần (3 buổi) • Theo Tháng (12 buổi)</strong> → Chọn HLV tại mục{' '}
                <Link href="/trainers" className="font-bold text-[#FF5500] underline">
                  Đội ngũ HLV
                </Link>{' '}
                → Đặt lịch cố định theo Ngày / Tuần / Tháng chỉ với 1 chạm (chỉ trừ buổi khi HLV hoàn thành ca dạy).
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Dedicated 0 VND Free Trial Pass & Live Trial Class Schedule */}
      {(trialPlan || trialSessions.length > 0) && (
        <section id="trial" className="border-b border-[#E4E4E7] bg-[#F5F5F7] px-6 py-10">
          <div className="mx-auto grid max-w-7xl gap-6 lg:grid-cols-12">
            {/* Left: Free 0 VND Trial Pass Card */}
            <div className="flex flex-col justify-between border border-[#0A0A0A] border-t-[3px] border-t-[#FF5500] bg-[#0A0A0A] p-7 text-white lg:col-span-5">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 bg-[#FF5500] px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase tracking-wider text-white">
                    <Sparkles className="h-3 w-3" /> ƯU ĐÃI TRẢI NGHIỆM 0₫
                  </span>
                  <span className="border border-[#262626] px-2 py-1 font-mono text-[10px] font-bold uppercase text-zinc-400">
                    GIỚI HẠN 01 LẦN / TÀI KHOẢN
                  </span>
                </div>

                <h2 className="mt-4 text-2xl font-extrabold uppercase leading-tight tracking-tight">
                  {trialPlan?.name ?? 'VÉ TẬP THỬ & LỚP HỌC THỬ 0₫ (3 NGÀY)'}
                </h2>
                <p className="mt-2 text-xs leading-relaxed text-zinc-400">
                  {trialPlan?.description ??
                    'Trải nghiệm miễn phí 1 buổi tập tự do khu máy Olympic hoặc tham gia 1 lớp học thử Studio cùng HLV FitCore trong 3 ngày.'}
                </p>

                <div className="mt-5 flex items-baseline gap-3 border-y border-[#262626] py-3">
                  <span className="text-3xl font-extrabold tabular-nums text-[#FF5500]">0 ₫</span>
                  <span className="text-sm font-bold text-zinc-500 line-through">180.000 ₫</span>
                  <span className="ml-auto font-mono text-[11px] font-bold uppercase text-[#16A34A]">
                    KÍCH HOẠT TỨC THÌ
                  </span>
                </div>

                <ul className="mt-5 space-y-2.5 text-xs text-zinc-200">
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FF5500]" />
                    <span>Cấp ngay Thẻ QR Động 60s tập tự do toàn khu tạ Olympic &amp; Cardio</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FF5500]" />
                    <span>Hoặc chọn giữ chỗ 01 ca Lớp Học Thử Yoga / Pilates / HIIT / Boxing</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FF5500]" />
                    <span>Tặng kèm quyền săn mã giảm 50% (TRIAL50) &amp; 300.000₫ (WELCOME300K)</span>
                  </li>
                </ul>
              </div>

              <div className="mt-6">
                {trialActivated ? (
                  <Link
                    href="/member"
                    className="flex w-full items-center justify-center gap-2 bg-[#16A34A] py-3.5 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-[#15803D]"
                  >
                    ĐÃ KÍCH HOẠT — MỞ THẺ QR TẬP NGAY <ArrowRight className="h-4 w-4" />
                  </Link>
                ) : (
                  <button
                    type="button"
                    disabled={claimingTrial || !trialPlan}
                    onClick={() => void handleClaimFreeTrial()}
                    className="flex w-full items-center justify-center gap-2 bg-[#FF5500] py-3.5 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-[#E04B00] disabled:opacity-50"
                  >
                    {claimingTrial ? 'ĐANG KÍCH HOẠT VÉ 0₫...' : 'NHẬN VÉ TẬP THỬ 0₫ NGAY'}{' '}
                    <ArrowRight className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Right: Live Upcoming Trial Class Schedule */}
            <div className="flex flex-col justify-between border border-[#E4E4E7] bg-white p-7 lg:col-span-7">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E4E7] pb-4">
                  <div>
                    <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#FF5500]">
                      LỊCH STUDIO QUẬN 1 • ĐĂNG KÝ HỌC THỬ TRỰC TIẾP
                    </p>
                    <h3 className="mt-1 text-lg font-extrabold uppercase tracking-tight">
                      LỚP HỌC THỬ SẮP DIỄN RA
                    </h3>
                  </div>
                  <Link
                    href="/member/classes"
                    className="inline-flex items-center gap-1 text-[11px] font-extrabold uppercase text-[#FF5500] hover:underline"
                  >
                    XEM TOÀN BỘ LỊCH <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>

                {trialSessions.length === 0 ? (
                  <p className="py-10 text-center text-xs text-zinc-500">
                    Lịch lớp học thử tuần mới đang được cập nhật. Bạn vẫn có thể nhận Vé Tập Thử 0₫ bên cạnh để tập tự do ngay!
                  </p>
                ) : (
                  <div className="mt-4 divide-y divide-[#E4E4E7]">
                    {trialSessions.map((s) => {
                      const spotsLeft = Math.max(0, s.capacity - s.bookedCount);
                      const isBooked = bookedSessionIds.includes(s.id);
                      const timeLabel = new Date(s.startsAt).toLocaleString('vi-VN', {
                        timeZone: 'Asia/Ho_Chi_Minh',
                        hour: '2-digit',
                        minute: '2-digit',
                        day: '2-digit',
                        month: '2-digit',
                      });
                      return (
                        <div
                          key={s.id}
                          className="flex flex-wrap items-center justify-between gap-4 py-3.5"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="bg-[#0A0A0A] px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase text-[#FF5500]">
                                {s.category}
                              </span>
                              <span className="text-xs font-extrabold uppercase text-[#0A0A0A]">
                                {s.name}
                              </span>
                            </div>
                            <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-zinc-500">
                              <span className="inline-flex items-center gap-1 font-mono font-semibold text-zinc-700">
                                <Clock className="h-3 w-3 text-[#FF5500]" /> {timeLabel}
                              </span>
                              <span className="inline-flex items-center gap-1">
                                <Calendar className="h-3 w-3" /> {s.room} • HLV {s.trainerName}
                              </span>
                              <span className="inline-flex items-center gap-1 font-bold text-[#16A34A]">
                                <Users className="h-3 w-3" /> Còn {spotsLeft}/{s.capacity} chỗ
                              </span>
                            </div>
                          </div>

                          {isBooked ? (
                            <Link
                              href="/member/classes"
                              className="shrink-0 border border-[#16A34A] bg-[#16A34A]/10 px-3.5 py-2 text-[10px] font-extrabold uppercase tracking-wider text-[#16A34A]"
                            >
                              ĐÃ ĐẶT CHỖ ✓
                            </Link>
                          ) : (
                            <button
                              type="button"
                              disabled={bookingSessionId === s.id}
                              onClick={() => void handleBookTrialClass(s)}
                              className="shrink-0 border border-[#0A0A0A] bg-white px-3.5 py-2 text-[10px] font-extrabold uppercase tracking-wider text-[#0A0A0A] transition hover:bg-[#0A0A0A] hover:text-white disabled:opacity-50"
                            >
                              {bookingSessionId === s.id
                                ? 'ĐANG GIỮ CHỖ...'
                                : spotsLeft > 0
                                  ? 'ĐẶT HỌC THỬ'
                                  : 'VÀO HÀNG CHỜ'}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="mt-4 border-t border-[#E4E4E7] pt-3 text-[11px] text-zinc-500">
                Mẹo: Nhận <strong>Vé Tập Thử 0₫</strong> bên trái rồi bấm <strong>ĐẶT HỌC THỬ</strong> — Lễ tân &amp; HLV sẽ thấy tên bạn ngay trên danh sách điểm danh Studio.
              </div>
            </div>
          </div>
        </section>
      )}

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
          <>
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {renderedPlans.map((plan, idx) => {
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
                  className={`cv-auto relative flex flex-col justify-between border p-7 ${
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
            {hasMorePlans && (
              <div ref={planSentinelRef} className="mt-8 text-center">
                <button
                  type="button"
                  onClick={loadMorePlans}
                  className="border border-[#0A0A0A] bg-white px-6 py-3 text-xs font-extrabold uppercase tracking-wider text-[#0A0A0A] transition hover:bg-[#0A0A0A] hover:text-white"
                >
                  XEM THÊM GÓI HỘI VIÊN ({renderedPlans.length}/{visiblePlans.length})
                </button>
              </div>
            )}
          </>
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
            <span className="text-[#FF5500]">TẬP THỬ 0₫ &amp; GIẢM ĐẾN 50% / 1.200.000₫</span> KHI ÁP MÃ TẠI CHECKOUT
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
