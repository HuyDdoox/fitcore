'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Calendar,
  Check,
  Clock,
  Crown,
  Dumbbell,
  Gift,
  Maximize2,
  QrCode,
  Sparkles,
  Tag,
  Users,
  X,
} from 'lucide-react';
import type { ApiResponse } from '@gympilot/shared';
import {
  ClassSessionDetailModal,
  type ClassSyllabusStage,
} from '@/components/classes/ClassSessionDetailModal';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { FitTag } from '@/components/ui/FitTag';
import { ScrollRevealSection } from '@/components/ui/ScrollRevealSection';
import { apiClient } from '@/lib/api';
import { useAuthStore } from '@/lib/auth-store';
import { useRealtimeListener } from '@/lib/realtime-sync';
import { toast } from '@/lib/toast';
import { formatVnd } from '@/lib/utils';

type PlanGroupTab = 'GYM' | 'PT';
type VoucherPopupTab = 'PUBLIC' | 'MEMBER_ONLY';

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
  description?: string | null;
  imageUrl?: string | null;
  room: string;
  trainerName: string;
  trainerAvatar?: string | null;
  trainerSpecialty?: string | null;
  trainerBio?: string | null;
  startsAt: string;
  endsAt: string;
  durationMin?: number | null;
  capacity: number;
  bookedCount: number;
  level?: string | null;
  caloriesBurn?: string | null;
  equipmentNote?: string | null;
  focusSummary?: string | null;
  syllabus?: ClassSyllabusStage[] | null;
}

const PLAN_TYPE_LABELS: Record<string, string> = {
  DROP_IN: 'THEO NGÀY',
  WEEKLY: 'THEO TUẦN',
  MONTHLY: 'GÓI THÁNG',
  QUARTERLY: 'GÓI QUÝ',
  YEARLY: 'GÓI NĂM',
  SESSION_PACK: 'THEO BUỔI',
  PT_PACK: 'HLV PT 1:1',
};

const CORE_GYM_TYPES = new Set(['MONTHLY', 'QUARTERLY', 'YEARLY']);

function isAutomatedAuditCode(code: string, campaignName?: string | null): boolean {
  return (
    /^(AUD|E2E)\d+$/i.test(code.trim()) ||
    /^Chiến dịch Audit\b/i.test((campaignName ?? '').trim())
  );
}

export default function MembershipsPage() {
  const router = useRouter();
  const { user } = useAuthStore();

  // Stage 1: Plans (Above-the-fold — Phương án A: 2 Tabs x 3 Core Plans)
  const [planTab, setPlanTab] = useState<PlanGroupTab>('GYM');
  const [plans, setPlans] = useState<ApiPlan[]>([]);
  const [plansLoading, setPlansLoading] = useState(true);

  // Stage 2: Vouchers (Lazy-fetched ONLY when user scrolls past Stage 1)
  const [vouchersRevealed, setVouchersRevealed] = useState(false);
  const [vouchers, setVouchers] = useState<PublicVoucherItem[]>([]);
  const [vouchersLoading, setVouchersLoading] = useState(false);
  const [voucherPopupOpen, setVoucherPopupOpen] = useState(false);
  const [voucherPopupTab, setVoucherPopupTab] = useState<VoucherPopupTab>('PUBLIC');
  const [claimingCode, setClaimingCode] = useState<string | null>(null);
  const vouchersLoadedRef = useRef(false);

  // Stage 3: Free 0đ Trial Pass & Trial Sessions (Lazy-fetched ONLY at bottom of page or #trial hash)
  const [hashIsTrial, setHashIsTrial] = useState(false);
  const [trialSessions, setTrialSessions] = useState<TrialClassSession[]>([]);
  const [trialCatFilter, setTrialCatFilter] = useState<string>('ALL');
  const [trialLoading, setTrialLoading] = useState(false);
  const [bookedSessionIds, setBookedSessionIds] = useState<string[]>([]);
  const [claimingTrial, setClaimingTrial] = useState(false);
  const [trialActivated, setTrialActivated] = useState(false);
  const [bookingSessionId, setBookingSessionId] = useState<string | null>(null);
  const [selectedTrialSession, setSelectedTrialSession] = useState<TrialClassSession | null>(null);
  const trialLoadedRef = useRef(false);

  const fetchPlans = useCallback((bypassCache = false) => {
    const cfg = bypassCache ? { headers: { 'x-bypass-cache': '1' } } : undefined;
    return apiClient
      .get<ApiResponse<ApiPlan[]>>('/plans?isActive=true', cfg)
      .then((res) => {
        if (res.data.success) {
          setPlans(res.data.data);
        }
      })
      .catch(() => {
        if (!bypassCache) setPlans([]);
      });
  }, []);

  const fetchVouchers = useCallback((bypassCache = false) => {
    const cfg = bypassCache ? { headers: { 'x-bypass-cache': '1' } } : undefined;
    if (!bypassCache) setVouchersLoading(true);
    return apiClient
      .get<ApiResponse<PublicVoucherItem[]>>('/vouchers/public', cfg)
      .then((res) => {
        if (res.data.success) {
          const clean = res.data.data.filter(
            (v) => !isAutomatedAuditCode(v.code, v.campaignName)
          );
          setVouchers(clean);
        }
      })
      .catch(() => {
        if (!bypassCache) setVouchers([]);
      })
      .finally(() => {
        if (!bypassCache) setVouchersLoading(false);
      });
  }, []);

  const fetchTrialSessions = useCallback((bypassCache = false) => {
    const cfg = bypassCache ? { headers: { 'x-bypass-cache': '1' } } : undefined;
    if (!bypassCache) setTrialLoading(true);
    return apiClient
      .get<ApiResponse<TrialClassSession[]>>('/classes/sessions', cfg)
      .then((res) => {
        if (res.data.success) {
          const nowMs = Date.now();
          const upcoming = res.data.data
            .filter((s) => new Date(s.startsAt).getTime() > nowMs)
            .slice(0, 24);
          setTrialSessions(upcoming);
        }
      })
      .catch(() => {
        if (!bypassCache) setTrialSessions([]);
      })
      .finally(() => {
        if (!bypassCache) setTrialLoading(false);
      });
  }, []);

  // Only load Plans on initial mount (vouchers & trial sessions wait until user scrolls!)
  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.hash === '#trial') {
      setHashIsTrial(true);
    }
    void fetchPlans(false).finally(() => setPlansLoading(false));
  }, [fetchPlans]);

  const handleRevealVouchers = useCallback(() => {
    if (vouchersLoadedRef.current) return;
    vouchersLoadedRef.current = true;
    void fetchVouchers(false);
  }, [fetchVouchers]);

  const handleRevealTrial = useCallback(() => {
    if (trialLoadedRef.current) return;
    trialLoadedRef.current = true;
    void fetchTrialSessions(false);
  }, [fetchTrialSessions]);

  // Only sync sections that have already entered the viewport
  useRealtimeListener(['plans', 'vouchers', 'classes'], () => {
    void fetchPlans(true);
    if (vouchersLoadedRef.current) void fetchVouchers(true);
    if (trialLoadedRef.current) void fetchTrialSessions(true);
  });

  useEffect(() => {
    if (!user || !trialLoadedRef.current) {
      if (!user) setBookedSessionIds([]);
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
  }, [user, trialSessions.length]);

  useEffect(() => {
    if (!voucherPopupOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setVoucherPopupOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [voucherPopupOpen]);

  const trialPlan = plans.find((p) => p.price === 0) ?? null;
  const paidPlans = plans.filter((p) => p.price > 0);

  // Phương án A: 6 Core Paid Plans split into 2 clean 3-card tabs
  const gymPlans = paidPlans
    .filter((p) => CORE_GYM_TYPES.has(p.type))
    .sort((a, b) => a.price - b.price)
    .slice(0, 3);
  const ptPlans = paidPlans
    .filter((p) => p.type === 'PT_PACK')
    .sort((a, b) => a.price - b.price)
    .slice(0, 3);
  const activePlans = planTab === 'GYM' ? gymPlans : ptPlans;

  const publicVouchers = vouchers.filter((v) => v.audience === 'PUBLIC');
  const memberOnlyVouchers = vouchers.filter((v) => v.audience === 'MEMBER_ONLY');
  const popupVouchers = voucherPopupTab === 'PUBLIC' ? publicVouchers : memberOnlyVouchers;
  const trialCategories = [
    'ALL',
    ...Array.from(new Set(trialSessions.map((s) => s.category.toUpperCase()))),
  ];
  const filteredTrialSessions =
    trialCatFilter === 'ALL'
      ? trialSessions
      : trialSessions.filter((s) => s.category.toUpperCase() === trialCatFilter);

  const openVoucherPopup = (initialTab: VoucherPopupTab = 'PUBLIC') => {
    setVoucherPopupTab(initialTab);
    setVoucherPopupOpen(true);
  };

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
      {/* STAGE 1: Above-the-fold Dark Header + 2-Tab Core Plan Switcher + 3 Plan Cards */}
      <div data-testid="memberships-stage-1" className="min-h-[calc(100vh-65px)]">
      <section className="bg-[#0A0A0A] px-6 py-12 text-center text-white">
        <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#FF5500]">
          BẢNG GIÁ TINH GỌN • HỘI VIÊN GYM &amp; STUDIO • HUẤN LUYỆN PT 1:1
        </p>
        <h1 className="mt-2 text-3xl font-extrabold uppercase tracking-tight sm:text-4xl">
          GÓI HỘI VIÊN &amp; ƯU ĐÃI FITCORE
        </h1>
        <p className="mx-auto mt-2 max-w-2xl text-sm text-zinc-400">
          Chọn đúng lộ trình tập luyện theo nhu cầu: 3 mức Hội viên Gym &amp; Lớp nhóm Studio hoặc 3
          gói Huấn luyện kèm riêng PT 1:1 chuẩn cá nhân hóa.
        </p>

        {/* 2-Tab Primary Pricing Switcher */}
        <div className="mx-auto mt-7 inline-grid max-w-2xl grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            data-testid="tab-plans-gym"
            data-active={planTab === 'GYM' ? 'true' : undefined}
            aria-pressed={planTab === 'GYM'}
            onClick={() => setPlanTab('GYM')}
            className={`inline-flex items-center justify-center gap-2 border-2 px-6 py-3.5 text-xs font-extrabold uppercase tracking-wider transition ${
              planTab === 'GYM'
                ? 'border-[#FF5500] bg-[#FF5500] text-[#0A0A0A]'
                : 'border-[#262626] bg-[#161616] text-zinc-300 hover:bg-[#262626] hover:text-white'
            }`}
          >
            <QrCode className="h-4 w-4 shrink-0" />
            <span>HỘI VIÊN GYM &amp; STUDIO ({gymPlans.length || 3})</span>
          </button>
          <button
            type="button"
            data-testid="tab-plans-pt"
            data-active={planTab === 'PT' ? 'true' : undefined}
            aria-pressed={planTab === 'PT'}
            onClick={() => setPlanTab('PT')}
            className={`inline-flex items-center justify-center gap-2 border-2 px-6 py-3.5 text-xs font-extrabold uppercase tracking-wider transition ${
              planTab === 'PT'
                ? 'border-[#FF5500] bg-[#FF5500] text-[#0A0A0A]'
                : 'border-[#262626] bg-[#161616] text-zinc-300 hover:bg-[#262626] hover:text-white'
            }`}
          >
            <Dumbbell className="h-4 w-4 shrink-0" />
            <span>HUẤN LUYỆN PT 1:1 ({ptPlans.length || 3})</span>
          </button>
        </div>
      </section>

      {/* Free-Gym vs PT 1:1 Clarity Strip */}
      <section className="border-b border-[#E4E4E7] bg-white px-6 py-4">
        <div className="mx-auto grid max-w-7xl gap-4 text-xs sm:grid-cols-2">
          <div className="flex items-start gap-3 border-l-[3px] border-[#166534] bg-[#F5F5F7] p-3.5">
            <QrCode className="mt-0.5 h-4 w-4 shrink-0 text-[#166534]" />
            <div>
              <p className="font-extrabold uppercase text-[#0A0A0A]">
                MUA GÓI XONG KHÔNG ĐĂNG KÝ LỚP VẪN TẬP TỰ DO BÌNH THƯỜNG
              </p>
              <p className="mt-0.5 text-zinc-600">
                Mọi gói Tháng / Quý / Năm đều cấp Thẻ QR Động 60s tập tự do toàn khu tạ Olympic &amp;
                máy Cardio, tặng kèm quyền đặt các lớp nhóm Studio.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3 border-l-[3px] border-[#B53800] bg-[#F5F5F7] p-3.5">
            <Dumbbell className="mt-0.5 h-4 w-4 shrink-0 text-[#B53800]" />
            <div>
              <p className="font-extrabold uppercase text-[#0A0A0A]">
                QUY TRÌNH HUẤN LUYỆN CÁ NHÂN PT 1:1 MINH BẠCH
              </p>
              <p className="mt-0.5 text-zinc-600">
                Chọn gói PT 1:1 linh hoạt <strong>1 Buổi • 3 Buổi • 12 Buổi</strong> → Chọn HLV tại{' '}
                <Link href="/trainers" className="font-bold text-[#B53800] underline">
                  Đội ngũ HLV
                </Link>{' '}
                → Chỉ trừ buổi khi HLV hoàn thành ca dạy &amp; cập nhật giáo án.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* STAGE 1 CONTENT: Crisp 3-Column Pricing Grid (Good - Better - Best) */}
      <section className="mx-auto max-w-7xl px-6 py-12">
        {plansLoading ? (
          <div className="grid gap-6 md:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-[460px] animate-pulse border border-[#E4E4E7] bg-white p-7"
              />
            ))}
          </div>
        ) : activePlans.length === 0 ? (
          <div className="border border-[#E4E4E7] bg-white p-10 text-center text-sm text-zinc-600">
            Chưa có gói tập nào thuộc nhóm này.
          </div>
        ) : (
          <div data-testid="plans-grid" className="grid gap-6 md:grid-cols-3">
            {activePlans.map((plan, idx) => {
              const isPtPack = plan.type === 'PT_PACK';
              const featured =
                plan.type === 'QUARTERLY' ||
                (isPtPack && idx === 1) ||
                (isPtPack && (plan.totalSessions ?? 0) >= 12);
              const badgeText =
                plan.type === 'YEARLY'
                  ? 'TIẾT KIỆM NHẤT 22%'
                  : plan.type === 'QUARTERLY'
                    ? 'PHỔ BIẾN NHẤT'
                    : isPtPack && (plan.totalSessions ?? 0) >= 12
                      ? 'CAM KẾT HÌNH THỂ'
                      : isPtPack && idx === 1
                        ? 'ĐƯỢC CHỌN NHIỀU'
                        : null;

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
                    'Bao gồm quyền đặt lớp Yoga, Pilates, HIIT, Boxing',
                    'Áp dụng mã giảm giá từ Ví Voucher trực tiếp',
                  ];

              return (
                <article
                  key={plan.id}
                  data-testid="plan-card"
                  className={`fc-card relative flex flex-col justify-between p-7 ${
                    featured
                      ? '!border-[#0A0A0A] !bg-[#0A0A0A] text-white'
                      : 'bg-white text-[#0A0A0A]'
                  }`}
                >
                  {badgeText && (
                    <div className="absolute left-0 right-0 top-0 flex justify-end border-t-[3px] border-[#FF5500]">
                      <span className="bg-[#FF5500] px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-[#0A0A0A]">
                        {badgeText}
                      </span>
                    </div>
                  )}

                  <div>
                    <p
                      className={`h-4 font-mono text-[11px] font-bold uppercase tracking-widest ${
                        featured ? 'text-[#FF5500]' : 'text-[#B53800]'
                      }`}
                    >
                      0{idx + 1} / {PLAN_TYPE_LABELS[plan.type] ?? plan.type}
                    </p>
                    <h2 className="mt-2 h-14 line-clamp-2 text-lg font-extrabold uppercase leading-7 tracking-tight">
                      {plan.name}
                    </h2>
                    <p
                      className={`mt-1 h-10 line-clamp-2 text-xs leading-5 ${
                        featured ? 'text-zinc-400' : 'text-zinc-600'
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
                          <Check
                            className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                              featured ? 'text-[#FF5500]' : 'text-[#B53800]'
                            }`}
                          />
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
                        ? 'bg-[#FF5500] text-[#0A0A0A] hover:bg-[#E04B00]'
                        : 'border-2 border-[#0A0A0A] bg-white text-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-white'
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
      </div>

      {/* STAGE 2 (Lazy-Loaded on Scroll past Stage 1): Compact Scrollable Voucher Box + 2-Tab Full Popup */}
      <ScrollRevealSection
        enabled={true}
        forceReveal={hashIsTrial}
        gateLabel="CUỘN XUỐNG ĐỂ TẢI KHO MÃ VOUCHER FITCORE"
        onReveal={() => {
          setVouchersRevealed(true);
          handleRevealVouchers();
        }}
        className="border-t border-[#E4E4E7] bg-white text-[#0A0A0A]"
      >
        <section
          data-testid="compact-voucher-box"
          className="mx-auto max-w-7xl px-6 py-12"
        >
          <div className="border-2 border-[#0A0A0A] bg-white">
            {/* Compact Header Bar */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E4E4E7] bg-[#0A0A0A] px-6 py-4 text-white">
              <div>
                <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#FF5500]">
                  ƯU ĐÃI GIẢM GIÁ TRỰC TIẾP TẠI CHECKOUT
                </p>
                <h2 className="mt-0.5 flex items-center gap-2 text-lg font-extrabold uppercase tracking-tight">
                  <Gift className="h-4 w-4 text-[#FF5500]" />
                  <span>KHO MÃ VOUCHER FITCORE ({vouchers.length})</span>
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  data-testid="open-voucher-popup-btn"
                  onClick={() => openVoucherPopup('PUBLIC')}
                  className="inline-flex items-center gap-1.5 bg-[#FF5500] px-4 py-2.5 text-[11px] font-extrabold uppercase tracking-wider text-[#0A0A0A] hover:bg-[#E04B00]"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                  <span>XEM FULL VOUCHER (2 TAB)</span>
                </button>
                <Link
                  href="/member/vouchers"
                  className="inline-flex items-center gap-1.5 border border-[#262626] bg-[#161616] px-4 py-2.5 text-[11px] font-extrabold uppercase tracking-wider text-zinc-200 hover:border-[#FF5500] hover:text-white"
                >
                  VÍ CỦA TÔI <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>

            {/* Compact Inner Scroll Container */}
            <div className="max-h-[240px] divide-y divide-[#E4E4E7] overflow-y-auto fitcore-scroll bg-[#F5F5F7]">
              {vouchersLoading ? (
                <div className="p-8 text-center font-mono text-xs font-bold uppercase text-zinc-600">
                  ĐANG TẢI KHO VOUCHER ƯU ĐÃI...
                </div>
              ) : vouchers.length === 0 ? (
                <div className="p-8 text-center text-xs text-zinc-600">
                  Hiện chưa có mã ưu đãi nào khả dụng.
                </div>
              ) : (
                vouchers.map((v) => {
                  const isMemberOnly = v.audience === 'MEMBER_ONLY';
                  return (
                    <div
                      key={v.id}
                      className="flex flex-wrap items-center justify-between gap-3 bg-white px-5 py-3.5 transition hover:bg-[#F5F5F7]"
                    >
                      <button
                        type="button"
                        onClick={() => openVoucherPopup(v.audience)}
                        className="fc-no-brutal min-w-0 flex-1 text-left"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="bg-[#FF5500] px-2 py-0.5 font-mono text-[11px] font-extrabold text-[#0A0A0A]">
                            {v.discountType === 'PERCENT'
                              ? `GIẢM ${v.discountValue}%`
                              : `GIẢM ${formatVnd(v.discountValue)}`}
                          </span>
                          <span className="border border-[#0A0A0A] bg-[#F5F5F7] px-2 py-0.5 font-mono text-[11px] font-extrabold text-[#0A0A0A]">
                            {v.code}
                          </span>
                          <span
                            className={`px-2 py-0.5 text-[11px] font-extrabold uppercase ${
                              isMemberOnly
                                ? 'bg-[#0A0A0A] text-[#FF5500]'
                                : 'bg-emerald-50 text-[#166534]'
                            }`}
                          >
                            {isMemberOnly ? 'CHO HỘI VIÊN' : 'CHO KHÁCH'}
                          </span>
                          <span className="truncate text-xs font-bold text-[#0A0A0A]">
                            {v.campaignName}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-xs text-zinc-600">
                          {v.description ??
                            `Đơn tối thiểu ${formatVnd(v.minOrderAmount)} • HSD: ${new Date(v.validTo).toLocaleDateString('vi-VN')}`}
                        </p>
                      </button>

                      <button
                        type="button"
                        disabled={claimingCode === v.code}
                        onClick={() => void handleClaimVoucher(v)}
                        className={`shrink-0 px-3.5 py-2 text-[11px] font-extrabold uppercase tracking-wider disabled:opacity-50 ${
                          isMemberOnly
                            ? 'bg-[#FF5500] text-[#0A0A0A] hover:bg-[#E04B00]'
                            : 'bg-[#0A0A0A] text-white hover:bg-[#FF5500] hover:text-[#0A0A0A]'
                        }`}
                      >
                        {claimingCode === v.code
                          ? 'ĐANG LƯU...'
                          : isMemberOnly
                            ? 'NHẬN ĐẶC QUYỀN'
                            : 'LƯU VÀO VÍ'}
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E4E4E7] bg-[#F5F5F7] px-5 py-2.5 text-xs text-zinc-600">
              <span>
                Cuộn lên/xuống ngay trong khung này để lướt nhanh tất cả <strong>{vouchers.length}</strong> mã ưu đãi.
              </span>
              <button
                type="button"
                onClick={() => openVoucherPopup('PUBLIC')}
                className="font-mono text-xs font-extrabold uppercase text-[#B53800] hover:underline fc-no-brutal"
              >
                Mở cửa sổ xem đầy đủ (Khách / Hội viên) →
              </button>
            </div>
          </div>
        </section>
      </ScrollRevealSection>

      {/* STAGE 3 (Chained strictly after Stage 2 — or #trial hash): Free 0đ Trial Pass */}
      <ScrollRevealSection
        id="trial"
        enabled={vouchersRevealed || hashIsTrial}
        forceReveal={hashIsTrial}
        gateLabel="CUỘN TIẾP ĐỂ TẢI ƯU ĐÃI TẬP THỬ & LỚP HỌC THỬ 0₫"
        onReveal={handleRevealTrial}
        className="border-t border-[#E4E4E7] bg-[#F5F5F7] text-[#0A0A0A]"
      >
        <section data-testid="bottom-trial-section" className="px-6 py-12">
          <div className="mx-auto max-w-7xl">
            <div className="mb-6 flex flex-wrap items-end justify-between gap-3 border-b border-[#E4E4E7] pb-4">
              <div>
                <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#B53800]">
                  CHƯA SẴN SÀNG CHỌN GÓI NGAY? TRẢI NGHIỆM THỰC TẾ TRƯỚC
                </p>
                <h2 className="mt-1 text-2xl font-extrabold uppercase tracking-tight text-[#0A0A0A]">
                  ƯU ĐÃI TẬP THỬ &amp; LỚP HỌC THỬ 0₫ (3 NGÀY)
                </h2>
              </div>
              <span className="border border-[#0A0A0A] bg-white px-3 py-1 font-mono text-[11px] font-extrabold uppercase text-[#0A0A0A]">
                GIỚI HẠN 01 LẦN / TÀI KHOẢN
              </span>
            </div>

            <div className="grid gap-6 lg:grid-cols-12">
              {/* Left: Free 0 VND Trial Pass Card */}
              <div className="flex flex-col justify-between border border-[#0A0A0A] border-t-[3px] border-t-[#FF5500] bg-[#0A0A0A] p-7 text-white lg:col-span-5">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 bg-[#FF5500] px-2.5 py-1 font-mono text-[11px] font-extrabold uppercase tracking-wider text-[#0A0A0A]">
                      <Sparkles className="h-3 w-3" /> ƯU ĐÃI TRẢI NGHIỆM 0₫
                    </span>
                    <span className="border border-[#262626] px-2 py-1 font-mono text-[11px] font-bold uppercase text-zinc-400">
                      KÍCH HOẠT TỨC THÌ
                    </span>
                  </div>

                  <h3 className="mt-4 text-2xl font-extrabold uppercase leading-tight tracking-tight">
                    {trialPlan?.name ?? 'VÉ TẬP THỬ & LỚP HỌC THỬ 0₫ (3 NGÀY)'}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-zinc-400">
                    {trialPlan?.description ??
                      'Trải nghiệm miễn phí 1 buổi tập tự do khu máy Olympic hoặc tham gia 1 lớp học thử Studio cùng HLV FitCore trong 3 ngày.'}
                  </p>

                  <div className="mt-5 flex items-baseline gap-3 border-y border-[#262626] py-3">
                    <span className="text-3xl font-extrabold tabular-nums text-[#FF5500]">0 ₫</span>
                    <span className="text-sm font-bold text-zinc-400 line-through">180.000 ₫</span>
                    <span className="ml-auto font-mono text-[11px] font-bold uppercase text-emerald-400">
                      MIỄN PHÍ 100%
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
                      className="flex w-full items-center justify-center gap-2 bg-[#166534] py-3.5 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-[#14532D]"
                    >
                      ĐÃ KÍCH HOẠT — MỞ THẺ QR TẬP NGAY <ArrowRight className="h-4 w-4" />
                    </Link>
                  ) : (
                    <button
                      type="button"
                      disabled={claimingTrial || !trialPlan}
                      onClick={() => void handleClaimFreeTrial()}
                      className="flex w-full items-center justify-center gap-2 bg-[#FF5500] py-3.5 text-xs font-extrabold uppercase tracking-wider text-[#0A0A0A] transition hover:bg-[#E04B00] disabled:opacity-50"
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
                      <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#B53800]">
                        LỊCH STUDIO QUẬN 1 • ĐĂNG KÝ HỌC THỬ TRỰC TIẾP
                      </p>
                      <h3 className="mt-1 text-lg font-extrabold uppercase tracking-tight">
                        LỚP HỌC THỬ SẮP DIỄN RA
                      </h3>
                    </div>
                    <Link
                      href="/member/classes"
                      className="inline-flex items-center gap-1 text-[11px] font-extrabold uppercase text-[#B53800] hover:underline"
                    >
                      XEM TOÀN BỘ LỊCH <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>

                  {trialLoading ? (
                    <p className="py-10 text-center font-mono text-xs font-bold uppercase text-zinc-600">
                      ĐANG TẢI LỊCH LỚP HỌC THỬ...
                    </p>
                  ) : trialSessions.length === 0 ? (
                    <p className="py-10 text-center text-xs text-zinc-600">
                      Lịch lớp học thử tuần mới đang được cập nhật. Bạn vẫn có thể nhận Vé Tập Thử
                      0₫ bên cạnh để tập tự do ngay!
                    </p>
                  ) : (
                    <>
                      <div className="flex flex-wrap gap-1.5 pt-3">
                        {trialCategories.map((catKey) => (
                          <button
                            key={catKey}
                            type="button"
                            data-active={trialCatFilter === catKey ? 'true' : undefined}
                            aria-pressed={trialCatFilter === catKey}
                            onClick={() => setTrialCatFilter(catKey)}
                            className={`border px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wider transition ${
                              trialCatFilter === catKey
                                ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white'
                                : 'border-[#E4E4E7] bg-[#F5F5F7] text-zinc-700 hover:border-[#0A0A0A]'
                            }`}
                          >
                            {catKey === 'ALL' ? `TẤT CẢ (${trialSessions.length})` : catKey}
                          </button>
                        ))}
                      </div>
                      <div className="mt-3 max-h-[340px] divide-y divide-[#E4E4E7] overflow-y-auto fitcore-scroll pr-1">
                        {filteredTrialSessions.map((s) => {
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
                                <FitTag label={s.category} surface="light" />
                                <button
                                  type="button"
                                  onClick={() => setSelectedTrialSession(s)}
                                  className="text-left text-xs font-extrabold uppercase text-[#0A0A0A] hover:text-[#B53800]"
                                >
                                  {s.name}
                                </button>
                              </div>
                              <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-zinc-600">
                                <span className="inline-flex items-center gap-1 font-mono font-semibold text-zinc-700">
                                  <Clock className="h-3 w-3 text-[#B53800]" /> {timeLabel}
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <Calendar className="h-3 w-3" /> {s.room} • HLV {s.trainerName}
                                </span>
                                <span className="inline-flex items-center gap-1 font-bold text-[#166534]">
                                  <Users className="h-3 w-3" /> Còn {spotsLeft}/{s.capacity} chỗ
                                </span>
                              </div>
                            </div>

                            <div className="flex shrink-0 flex-wrap items-center gap-2.5">
                              <button
                                type="button"
                                data-testid="trial-session-detail-btn"
                                onClick={() => setSelectedTrialSession(s)}
                                className="inline-flex items-center gap-1 border border-zinc-400 bg-[#F5F5F7] px-3 py-2 text-[11px] font-extrabold uppercase tracking-wider text-[#0A0A0A] transition hover:border-[#0A0A0A] hover:bg-white"
                              >
                                <BookOpen className="h-3 w-3" />
                                XEM BÀI TẬP
                              </button>

                              {isBooked ? (
                                <Link
                                  href="/member/classes"
                                  className="shrink-0 border border-[#166534] bg-[#16A34A]/10 px-3.5 py-2 text-[11px] font-extrabold uppercase tracking-wider text-[#166534]"
                                >
                                  ĐÃ ĐẶT CHỖ ✓
                                </Link>
                              ) : (
                                <button
                                  type="button"
                                  disabled={bookingSessionId === s.id}
                                  onClick={() => void handleBookTrialClass(s)}
                                  className="shrink-0 border border-[#0A0A0A] bg-white px-3.5 py-2 text-[11px] font-extrabold uppercase tracking-wider text-[#0A0A0A] transition hover:bg-[#0A0A0A] hover:text-white disabled:opacity-50"
                                >
                                  {bookingSessionId === s.id
                                    ? 'ĐANG GIỮ CHỖ...'
                                    : spotsLeft > 0
                                      ? 'ĐẶT HỌC THỬ'
                                      : 'VÀO HÀNG CHỜ'}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                      </div>
                    </>
                  )}
                </div>

                <p
                  data-testid="trial-tip"
                  className="mt-4 border-t border-[#E4E4E7] pt-3 text-xs leading-relaxed text-zinc-600"
                >
                  Mẹo: Nhận <strong>Vé Tập Thử{'\u00A0'}0₫</strong> rồi bấm{' '}
                  <strong>ĐẶT HỌC{'\u00A0'}THỬ</strong> để lên danh sách điểm{'\u00A0'}danh{'\u00A0'}Studio.
                </p>
              </div>
            </div>
          </div>
        </section>
      </ScrollRevealSection>

      {/* Always-mounted Footer for SEO & E2E visibility */}
      <PublicFooter />

      {/* Full 2-Tab Voucher Popup Modal (Tab 1: Khách / PUBLIC • Tab 2: Hội viên / MEMBER_ONLY) */}
      {voucherPopupOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setVoucherPopupOpen(false)}
        >
          <div
            data-testid="voucher-popup-modal"
            className="flex max-h-[88vh] w-full max-w-2xl flex-col border-2 border-[#0A0A0A] bg-white shadow-[6px_6px_0px_#FF5500]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#262626] bg-[#0A0A0A] px-5 py-4 text-white">
              <div>
                <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#FF5500]">
                  CHƯƠNG TRÌNH KHUYẾN MÃI 2 TẦNG • FITCORE
                </p>
                <h3 className="mt-0.5 text-base font-extrabold uppercase">
                  KHO MÃ VOUCHER &amp; ĐẶC QUYỀN HỘI VIÊN
                </h3>
              </div>
              <button
                type="button"
                aria-label="Đóng kho voucher"
                onClick={() => setVoucherPopupOpen(false)}
                className="flex h-9 w-9 items-center justify-center border border-[#262626] bg-[#161616] text-zinc-300 hover:border-[#FF5500] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* 2-Tab Switcher inside Popup */}
            <div className="grid grid-cols-2 gap-3 border-b-2 border-[#0A0A0A] bg-[#F5F5F7] p-3">
              <button
                type="button"
                data-testid="popup-tab-public"
                data-active={voucherPopupTab === 'PUBLIC' ? 'true' : undefined}
                aria-pressed={voucherPopupTab === 'PUBLIC'}
                onClick={() => setVoucherPopupTab('PUBLIC')}
                className={`inline-flex items-center justify-center gap-2 border border-[#0A0A0A] px-4 py-3 text-xs font-extrabold uppercase tracking-wider transition ${
                  voucherPopupTab === 'PUBLIC'
                    ? 'bg-[#0A0A0A] text-white'
                    : 'bg-white text-zinc-600 hover:text-[#0A0A0A]'
                }`}
              >
                <Gift
                  className={`h-4 w-4 ${voucherPopupTab === 'PUBLIC' ? 'text-[#FF5500]' : 'text-zinc-500'}`}
                />
                <span>VOUCHER CHO KHÁCH ({publicVouchers.length})</span>
              </button>
              <button
                type="button"
                data-testid="popup-tab-member"
                data-active={voucherPopupTab === 'MEMBER_ONLY' ? 'true' : undefined}
                aria-pressed={voucherPopupTab === 'MEMBER_ONLY'}
                onClick={() => setVoucherPopupTab('MEMBER_ONLY')}
                className={`inline-flex items-center justify-center gap-2 border border-[#0A0A0A] px-4 py-3 text-xs font-extrabold uppercase tracking-wider transition ${
                  voucherPopupTab === 'MEMBER_ONLY'
                    ? 'bg-[#0A0A0A] text-white'
                    : 'bg-white text-zinc-600 hover:text-[#0A0A0A]'
                }`}
              >
                <Crown
                  className={`h-4 w-4 ${voucherPopupTab === 'MEMBER_ONLY' ? 'text-[#FF5500]' : 'text-zinc-500'}`}
                />
                <span>VOUCHER CHO HỘI VIÊN ({memberOnlyVouchers.length})</span>
              </button>
            </div>

            {/* Scrollable Tab Body */}
            <div className="flex-1 space-y-3 overflow-y-auto fitcore-scroll bg-[#F5F5F7] p-5">
              {popupVouchers.length === 0 ? (
                <div className="border border-[#E4E4E7] bg-white p-8 text-center text-xs text-zinc-600">
                  Hiện chưa có mã ưu đãi nào trong nhóm này.
                </div>
              ) : (
                popupVouchers.map((v) => {
                  const isMemberOnly = v.audience === 'MEMBER_ONLY';
                  return (
                    <div
                      key={v.id}
                      className={`flex flex-wrap items-center justify-between gap-4 border p-4 ${
                        isMemberOnly
                          ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white'
                          : 'border-[#E4E4E7] bg-white text-[#0A0A0A]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="bg-[#FF5500] px-2 py-0.5 font-mono text-[11px] font-extrabold text-[#0A0A0A]">
                            {v.discountType === 'PERCENT'
                              ? `GIẢM ${v.discountValue}%`
                              : `GIẢM ${formatVnd(v.discountValue)}`}
                          </span>
                          <span
                            className={`border px-2 py-0.5 font-mono text-[11px] font-extrabold ${
                              isMemberOnly
                                ? 'border-[#262626] bg-[#161616] text-white'
                                : 'border-[#E4E4E7] bg-[#F5F5F7] text-[#0A0A0A]'
                            }`}
                          >
                            {v.code}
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
                        <p className="mt-1.5 text-xs font-bold">{v.campaignName}</p>
                        <p
                          className={`mt-0.5 text-xs ${
                            isMemberOnly ? 'text-zinc-400' : 'text-zinc-600'
                          }`}
                        >
                          {v.description ??
                            `Đơn tối thiểu ${formatVnd(v.minOrderAmount)} • HSD: ${new Date(v.validTo).toLocaleDateString('vi-VN')}`}
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={claimingCode === v.code}
                        onClick={() => void handleClaimVoucher(v)}
                        className={`shrink-0 px-4 py-2.5 text-[11px] font-extrabold uppercase tracking-wider disabled:opacity-50 ${
                          isMemberOnly
                            ? 'bg-[#FF5500] text-[#0A0A0A] hover:bg-[#E04B00]'
                            : 'bg-[#0A0A0A] text-white hover:bg-[#FF5500] hover:text-[#0A0A0A]'
                        }`}
                      >
                        {claimingCode === v.code
                          ? 'ĐANG LƯU...'
                          : isMemberOnly
                            ? 'NHẬN ĐẶC QUYỀN'
                            : 'LƯU VÀO VÍ'}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Shared Class Session Detail Modal for Trial Sessions */}
      <ClassSessionDetailModal
        session={selectedTrialSession}
        onClose={() => setSelectedTrialSession(null)}
        mode="TRIAL"
        isTrialBooked={
          selectedTrialSession ? bookedSessionIds.includes(selectedTrialSession.id) : false
        }
        isBusy={
          selectedTrialSession ? bookingSessionId === selectedTrialSession.id : false
        }
        onPrimaryAction={() => {
          if (selectedTrialSession) void handleBookTrialClass(selectedTrialSession);
        }}
      />
    </div>
  );
}
