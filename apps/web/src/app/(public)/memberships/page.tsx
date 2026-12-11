'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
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
  Users,
} from 'lucide-react';
import type { ApiResponse } from '@gympilot/shared';
import {
  ClassSessionDetailModal,
  type ClassSyllabusStage,
} from '@/components/classes/ClassSessionDetailModal';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { FitCoreModal } from '@/components/ui/FitCoreModal';
import { FitCoreFixedScrollBox, FitCoreTabBar } from '@/components/ui/FitCoreTabShell';
import { FitCoreVoucherCard } from '@/components/ui/FitCoreVoucherCard';
import { FitTag } from '@/components/ui/FitTag';
import { FitCoreSectionDeck, type FitCoreDeckSection } from '@/components/ui/FitCoreSectionDeck';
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

function MembershipsPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuthStore();

  // Controlled Exclusive 1-Section Deck index (0: Plans, 1: Vouchers, 2: 0đ Trial)
  const [deckIndex, setDeckIndex] = useState(0);

  // Stage 1: Plans (Above-the-fold — Phương án A: 2 Tabs x 3 Core Plans)
  const [planTab, setPlanTab] = useState<PlanGroupTab>('GYM');
  const [plans, setPlans] = useState<ApiPlan[]>([]);
  const [plansLoading, setPlansLoading] = useState(true);

  // Stage 2: Vouchers (Lazy-fetched ONLY when user switches to Section 2)
  const [vouchers, setVouchers] = useState<PublicVoucherItem[]>([]);
  const [vouchersLoading, setVouchersLoading] = useState(false);
  const [voucherPopupOpen, setVoucherPopupOpen] = useState(false);
  const [voucherPopupTab, setVoucherPopupTab] = useState<VoucherPopupTab>('PUBLIC');
  const [claimingCode, setClaimingCode] = useState<string | null>(null);
  const vouchersLoadedRef = useRef(false);

  // Stage 3: Free 0đ Trial Pass & Trial Sessions (Lazy-fetched ONLY on Section 3 or #trial hash)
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

  // Load Plans once on mount
  useEffect(() => {
    void fetchPlans(false).finally(() => setPlansLoading(false));
  }, [fetchPlans]);

  // Deep-link resolver: jump straight to exact section & tab from ?section=trial|vouchers|plans & ?tab=pt|gym or #hash
  const sectionParam = searchParams.get('section');
  const tabParam = searchParams.get('tab');

  useEffect(() => {
    const applyDeepLink = () => {
      const hash =
        typeof window !== 'undefined' ? window.location.hash.replace('#', '').toLowerCase() : '';
      const sec = (sectionParam ?? hash).toLowerCase();
      const tab = (tabParam ?? '').toUpperCase();

      if (tab === 'PT') {
        setPlanTab('PT');
      } else if (tab === 'GYM') {
        setPlanTab('GYM');
      }

      if (sec === 'trial') {
        setDeckIndex(2);
        handleRevealTrial();
      } else if (sec === 'vouchers' || sec === 'voucher') {
        setDeckIndex(1);
        handleRevealVouchers();
      } else if (sec === 'plans' || tab === 'PT' || tab === 'GYM') {
        setDeckIndex(0);
      }
    };

    applyDeepLink();
    window.addEventListener('hashchange', applyDeepLink);
    return () => window.removeEventListener('hashchange', applyDeepLink);
  }, [sectionParam, tabParam, handleRevealTrial, handleRevealVouchers]);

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
      router.push(`/login?mode=register&redirect=${encodeURIComponent('/memberships?section=trial')}`);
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
      router.push(`/login?mode=register&redirect=${encodeURIComponent('/memberships?section=trial')}`);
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
      router.push(`/login?redirect=${encodeURIComponent('/memberships?section=vouchers')}`);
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

  const deckSections: FitCoreDeckSection[] = [
    {
      id: 'memberships-plans',
      label: 'BẢNG GIÁ GÓI TẬP',
      surface: 'light',
      bgClass: 'bg-[#E8ECF2] text-[#0A0A0A]',
      content: (
        <div data-testid="memberships-stage-1" className="flex flex-1 flex-col bg-[#E8ECF2]">
          <section className="bg-[#0A0A0A] px-6 py-2.5 text-white sm:pl-14 xl:px-6">
            <div className="mx-auto flex max-w-7xl flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
              <div className="text-left">
                <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#FF5500]">
                  BẢNG GIÁ TINH GỌN • HỘI VIÊN GYM &amp; STUDIO • HUẤN LUYỆN PT 1:1
                </p>
                <h1 className="mt-0.5 text-xl font-extrabold uppercase tracking-tight sm:text-2xl">
                  GÓI HỘI VIÊN &amp; ƯU ĐÃI FITCORE
                </h1>
              </div>

              {/* 2-Tab Primary Pricing Switcher */}
              <div className="inline-grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  data-testid="tab-plans-gym"
                  data-active={planTab === 'GYM' ? 'true' : undefined}
                  aria-pressed={planTab === 'GYM'}
                  onClick={() => setPlanTab('GYM')}
                  className={`inline-flex items-center justify-center gap-2 border-2 px-4 py-2 text-[11px] font-extrabold uppercase tracking-wider transition ${
                    planTab === 'GYM'
                      ? 'border-[#FF5500] bg-[#FF5500] text-[#0A0A0A]'
                      : 'border-[#262626] bg-[#161616] text-zinc-300 hover:bg-[#262626] hover:text-white'
                  }`}
                >
                  <QrCode className="h-3.5 w-3.5 shrink-0" />
                  <span>HỘI VIÊN GYM &amp; STUDIO ({gymPlans.length || 3})</span>
                </button>
                <button
                  type="button"
                  data-testid="tab-plans-pt"
                  data-active={planTab === 'PT' ? 'true' : undefined}
                  aria-pressed={planTab === 'PT'}
                  onClick={() => setPlanTab('PT')}
                  className={`inline-flex items-center justify-center gap-2 border-2 px-4 py-2 text-[11px] font-extrabold uppercase tracking-wider transition ${
                    planTab === 'PT'
                      ? 'border-[#FF5500] bg-[#FF5500] text-[#0A0A0A]'
                      : 'border-[#262626] bg-[#161616] text-zinc-300 hover:bg-[#262626] hover:text-white'
                  }`}
                >
                  <Dumbbell className="h-3.5 w-3.5 shrink-0" />
                  <span>HUẤN LUYỆN PT 1:1 ({ptPlans.length || 3})</span>
                </button>
              </div>
            </div>
          </section>

          {/* Compact Free-Gym vs PT 1:1 Clarity Strip */}
          <section className="border-b border-[#E4E4E7] bg-white px-6 py-1.5 sm:pl-14 xl:px-6">
            <div className="mx-auto grid max-w-7xl gap-2.5 text-xs sm:grid-cols-2">
              <div className="flex items-center gap-2.5 border-l-[3px] border-[#166534] bg-[#F5F5F7] px-3 py-1.5">
                <QrCode className="h-3.5 w-3.5 shrink-0 text-[#166534]" />
                <p className="truncate text-zinc-700">
                  <strong className="uppercase text-[#0A0A0A]">Tập tự do QR 60s:</strong> Mua gói xong
                  không đặt lớp vẫn tập tự do toàn khu tạ Olympic &amp; Cardio.
                </p>
              </div>
              <div className="flex items-center gap-2.5 border-l-[3px] border-[#B53800] bg-[#F5F5F7] px-3 py-1.5">
                <Dumbbell className="h-3.5 w-3.5 shrink-0 text-[#B53800]" />
                <p className="truncate text-zinc-700">
                  <strong className="uppercase text-[#0A0A0A]">PT 1:1 minh bạch:</strong> Chọn gói 1/3/12
                  buổi → chọn HLV tại{' '}
                  <Link href="/trainers" className="font-bold text-[#B53800] underline">
                    Đội ngũ HLV
                  </Link>{' '}
                  → chỉ trừ buổi khi dạy xong.
                </p>
              </div>
            </div>
          </section>

          {/* STAGE 1 CONTENT: Crisp 3-Column Pricing Grid (Good - Better - Best — fits 1366x600 in 1 view) */}
          <section className="mx-auto flex w-full max-w-7xl flex-1 items-center px-6 py-2.5 sm:pl-14 xl:px-6 [@media(min-height:760px)]:py-6">
            {plansLoading ? (
              <div className="grid w-full gap-5 md:grid-cols-3">
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    className="h-[324px] animate-pulse border border-[#E4E4E7] bg-white p-5 [@media(min-height:760px)]:h-[388px]"
                  />
                ))}
              </div>
            ) : activePlans.length === 0 ? (
              <div className="flex h-[324px] w-full items-center justify-center border border-[#E4E4E7] bg-white p-10 text-center text-sm text-zinc-600">
                Chưa có gói tập nào thuộc nhóm này.
              </div>
            ) : (
              <div
                data-testid="plans-grid"
                data-fc-stagger="1"
                className="grid w-full gap-5 md:grid-cols-3"
              >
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
                      className={`fc-card relative flex min-h-[324px] flex-col justify-between p-4 lg:h-[324px] [@media(min-height:760px)]:h-[388px] [@media(min-height:760px)]:p-6 ${
                        featured
                          ? '!border-[#0A0A0A] !bg-[#0A0A0A] text-white'
                          : 'bg-white text-[#0A0A0A]'
                      }`}
                    >
                      {badgeText && (
                        <div className="absolute left-0 right-0 top-0 flex justify-end border-t-[3px] border-[#FF5500]">
                          <span className="bg-[#FF5500] px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-[#0A0A0A]">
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
                        <h2 className="mt-1 h-7 truncate text-base font-extrabold uppercase leading-7 tracking-tight [@media(min-height:760px)]:text-lg">
                          {plan.name}
                        </h2>
                        <p
                          className={`mt-0.5 h-8 line-clamp-2 text-[11px] leading-4 ${
                            featured ? 'text-zinc-400' : 'text-zinc-600'
                          }`}
                        >
                          {plan.description ?? 'Gói hội viên tiêu chuẩn FitCore'}
                        </p>

                        <div className="mt-2 flex h-9 items-baseline gap-1.5 border-y border-current/10 py-1 [@media(min-height:760px)]:mt-3 [@media(min-height:760px)]:h-10">
                          <span className="text-xl font-extrabold tabular-nums [@media(min-height:760px)]:text-2xl">
                            {formatVnd(plan.price)}
                          </span>
                        </div>

                        <ul className="mt-2 h-[88px] space-y-1 overflow-hidden text-[11px] leading-[20px] [@media(min-height:760px)]:mt-3 [@media(min-height:760px)]:h-[116px] [@media(min-height:760px)]:space-y-2 [@media(min-height:760px)]:text-xs">
                          {features.map((feat) => (
                            <li key={feat} className="flex items-start gap-1.5">
                              <Check
                                className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                                  featured ? 'text-[#FF5500]' : 'text-[#B53800]'
                                }`}
                              />
                              <span className={`truncate ${featured ? 'text-zinc-200' : 'text-zinc-700'}`}>
                                {feat}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <Link
                        href={`/checkout?planId=${encodeURIComponent(plan.id)}`}
                        className={`mt-2.5 block w-full py-2.5 text-center text-xs font-extrabold uppercase tracking-wider transition [@media(min-height:760px)]:py-3 ${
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
      ),
    },
    {
      id: 'memberships-vouchers',
      label: 'KHO MÃ VOUCHER',
      surface: 'light',
      bgClass: 'bg-white text-[#0A0A0A]',
      onEnter: handleRevealVouchers,
      content: (
        <section
          data-testid="compact-voucher-box"
          className="flex flex-1 flex-col justify-center bg-white px-6 py-4 sm:pl-14 xl:px-6"
        >
          <div data-fc-stagger="1" className="mx-auto w-full max-w-7xl border-2 border-[#0A0A0A] bg-white">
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

            {/* Compact Fixed-Height Scroll Container (240px locked) */}
            <FitCoreFixedScrollBox
              heightPreset="xs"
              isLoading={vouchersLoading}
              isEmpty={vouchers.length === 0}
              className="divide-y divide-[#E4E4E7] bg-[#F5F5F7]"
              loadingContent={
                <p className="font-mono text-xs font-bold uppercase text-zinc-600">
                  ĐANG TẢI KHO VOUCHER ƯU ĐÃI...
                </p>
              }
              emptyContent={
                <p className="text-xs text-zinc-600">Hiện chưa có mã ưu đãi nào khả dụng.</p>
              }
            >
              {vouchers.map((v) => (
                <FitCoreVoucherCard
                  key={v.id}
                  voucher={v}
                  variant="compact"
                  isBusy={claimingCode === v.code}
                  onInspect={() => openVoucherPopup(v.audience)}
                  onAction={() => void handleClaimVoucher(v)}
                />
              ))}
            </FitCoreFixedScrollBox>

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
      ),
    },
    {
      id: 'memberships-trial',
      label: 'TẬP THỬ 0₫ & LỚP HỌC THỬ',
      surface: 'light',
      bgClass: 'bg-[#F5F5F7] text-[#0A0A0A]',
      onEnter: handleRevealTrial,
      content: (
        <section
          id="trial"
          data-testid="bottom-trial-section"
          className="flex flex-1 flex-col justify-center bg-[#F5F5F7] px-6 py-3 sm:pl-14 xl:px-6 [@media(min-height:760px)]:py-6"
        >
          <div className="mx-auto w-full max-w-7xl">
            <div
              data-fc-stagger="1"
              className="mb-2.5 flex flex-wrap items-end justify-between gap-2 border-b border-[#E4E4E7] pb-2"
            >
              <div>
                <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#B53800]">
                  CHƯA SẴN SÀNG CHỌN GÓI NGAY? TRẢI NGHIỆM THỰC TẾ TRƯỚC
                </p>
                <h2 className="mt-0.5 text-lg font-extrabold uppercase tracking-tight text-[#0A0A0A] sm:text-xl">
                  ƯU ĐÃI TẬP THỬ &amp; LỚP HỌC THỬ 0₫ (3 NGÀY)
                </h2>
              </div>
              <span className="border border-[#0A0A0A] bg-white px-2.5 py-0.5 font-mono text-[11px] font-extrabold uppercase text-[#0A0A0A]">
                GIỚI HẠN 01 LẦN / TÀI KHOẢN
              </span>
            </div>

            <div data-fc-stagger="2" className="grid gap-4 lg:grid-cols-12">
              {/* Left: Free 0 VND Trial Pass Card */}
              <div className="flex flex-col justify-between border border-[#0A0A0A] border-t-[3px] border-t-[#FF5500] bg-[#0A0A0A] p-4 text-white lg:col-span-5 [@media(min-height:760px)]:p-6">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 bg-[#FF5500] px-2 py-0.5 font-mono text-[11px] font-extrabold uppercase tracking-wider text-[#0A0A0A]">
                      <Sparkles className="h-3 w-3" /> ƯU ĐÃI TRẢI NGHIỆM 0₫
                    </span>
                    <span className="border border-[#262626] px-2 py-0.5 font-mono text-[11px] font-bold uppercase text-zinc-400">
                      KÍCH HOẠT TỨC THÌ
                    </span>
                  </div>

                  <h3 className="mt-2.5 text-lg font-extrabold uppercase leading-tight tracking-tight xl:text-xl">
                    {trialPlan?.name ?? 'VÉ TẬP THỬ & LỚP HỌC THỬ 0₫ (3 NGÀY)'}
                  </h3>
                  <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-zinc-400 xl:text-xs">
                    {trialPlan?.description ??
                      'Trải nghiệm miễn phí 1 buổi tập tự do khu máy Olympic hoặc tham gia 1 lớp học thử Studio cùng HLV FitCore trong 3 ngày.'}
                  </p>

                  <div className="mt-2.5 flex items-baseline gap-3 border-y border-[#262626] py-2">
                    <span className="text-2xl font-extrabold tabular-nums text-[#FF5500] xl:text-3xl">
                      0 ₫
                    </span>
                    <span className="text-xs font-bold text-zinc-400 line-through">180.000 ₫</span>
                    <span className="ml-auto font-mono text-[11px] font-bold uppercase text-emerald-400">
                      MIỄN PHÍ 100%
                    </span>
                  </div>

                  <ul className="mt-2.5 space-y-1.5 text-[11px] text-zinc-200 xl:text-xs">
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

                <div className="mt-3">
                  {trialActivated ? (
                    <Link
                      href="/member"
                      className="flex w-full items-center justify-center gap-2 bg-[#166534] py-2.5 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-[#14532D]"
                    >
                      ĐÃ KÍCH HOẠT — MỞ THẺ QR TẬP NGAY <ArrowRight className="h-4 w-4" />
                    </Link>
                  ) : (
                    <button
                      type="button"
                      disabled={claimingTrial || !trialPlan}
                      onClick={() => void handleClaimFreeTrial()}
                      className="flex w-full items-center justify-center gap-2 bg-[#FF5500] py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#0A0A0A] transition hover:bg-[#E04B00] disabled:opacity-50"
                    >
                      {claimingTrial ? 'ĐANG KÍCH HOẠT VÉ 0₫...' : 'NHẬN VÉ TẬP THỬ 0₫ NGAY'}{' '}
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Right: Live Upcoming Trial Class Schedule */}
              <div className="flex flex-col justify-between border border-[#E4E4E7] bg-white p-4 lg:col-span-7 [@media(min-height:760px)]:p-6">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E4E7] pb-2">
                    <div>
                      <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#B53800]">
                        LỊCH STUDIO QUẬN 1 • ĐĂNG KÝ HỌC THỬ TRỰC TIẾP
                      </p>
                      <h3 className="mt-0.5 text-base font-extrabold uppercase tracking-tight xl:text-lg">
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
                    <p className="py-8 text-center font-mono text-xs font-bold uppercase text-zinc-600">
                      ĐANG TẢI LỊCH LỚP HỌC THỬ...
                    </p>
                  ) : trialSessions.length === 0 ? (
                    <p className="py-8 text-center text-xs text-zinc-600">
                      Lịch lớp học thử tuần mới đang được cập nhật. Bạn vẫn có thể nhận Vé Tập Thử
                      0₫ bên cạnh để tập tự do ngay!
                    </p>
                  ) : (
                    <>
                      <div className="flex flex-wrap gap-1.5 pt-2">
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
                      <FitCoreFixedScrollBox
                        heightPreset="xs"
                        isEmpty={filteredTrialSessions.length === 0}
                        className="mt-2 !h-[160px] divide-y divide-[#E4E4E7] bg-white pr-1 [@media(min-height:760px)]:!h-[230px]"
                        emptyContent={
                          <p className="text-xs text-zinc-600">
                            Chưa có ca học thử nào cho bộ môn này.
                          </p>
                        }
                      >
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
                              className="flex flex-wrap items-center justify-between gap-3 py-2.5"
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
                                <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-zinc-600">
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

                              <div className="flex shrink-0 flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  data-testid="trial-session-detail-btn"
                                  onClick={() => setSelectedTrialSession(s)}
                                  className="inline-flex items-center gap-1 border border-zinc-400 bg-[#F5F5F7] px-2.5 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#0A0A0A] transition hover:border-[#0A0A0A] hover:bg-white"
                                >
                                  <BookOpen className="h-3 w-3" />
                                  XEM BÀI TẬP
                                </button>

                                {isBooked ? (
                                  <Link
                                    href="/member/classes"
                                    className="shrink-0 border border-[#166534] bg-[#16A34A]/10 px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#166534]"
                                  >
                                    ĐÃ ĐẶT CHỖ ✓
                                  </Link>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={bookingSessionId === s.id}
                                    onClick={() => void handleBookTrialClass(s)}
                                    className="shrink-0 border border-[#0A0A0A] bg-white px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#0A0A0A] transition hover:bg-[#0A0A0A] hover:text-white disabled:opacity-50"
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
                      </FitCoreFixedScrollBox>
                    </>
                  )}
                </div>

                <p
                  data-testid="trial-tip"
                  className="mt-2.5 border-t border-[#E4E4E7] pt-2 text-xs leading-relaxed text-zinc-600"
                >
                  Mẹo: Nhận <strong>Vé Tập Thử{'\u00A0'}0₫</strong> rồi bấm{' '}
                  <strong>ĐẶT HỌC{'\u00A0'}THỬ</strong> để lên danh sách điểm{'\u00A0'}danh{'\u00A0'}Studio.
                </p>
              </div>
            </div>
          </div>
        </section>
      ),
    },
    {
      id: 'memberships-footer',
      label: 'HỆ THỐNG CHI NHÁNH & LIÊN HỆ',
      surface: 'dark',
      bgClass: 'bg-[#0A0A0A] text-white',
      hasEmbeddedFooter: true,
      content: (
        <div className="flex flex-1 flex-col justify-center bg-[#0A0A0A]">
          <PublicFooter compact onScrollTop={() => setDeckIndex(0)} />
        </div>
      ),
    },
  ];

  return (
    <div className="w-full">
      <FitCoreSectionDeck
        surface="light"
        activeIndex={deckIndex}
        onActiveIndexChange={setDeckIndex}
        sections={deckSections}
      />

      {/* Full 2-Tab Fixed-Geometry Voucher Popup Modal (0px jump between Guest & Member tabs) */}
      <FitCoreModal
        open={voucherPopupOpen}
        onClose={() => setVoucherPopupOpen(false)}
        size="lg"
        testId="voucher-popup-modal"
        eyebrow="CHƯƠNG TRÌNH KHUYẾN MÃI 2 TẦNG • FITCORE"
        title="KHO MÃ VOUCHER & ĐẶC QUYỀN HỘI VIÊN"
        closeAriaLabel="Đóng kho voucher"
        subHeader={
          <div className="border-b-2 border-[#0A0A0A] bg-[#F5F5F7] p-3">
            <FitCoreTabBar
              columns={2}
              size="md"
              activeTab={voucherPopupTab}
              onTabChange={setVoucherPopupTab}
              tabs={[
                {
                  id: 'PUBLIC',
                  label: `VOUCHER CHO KHÁCH (${publicVouchers.length})`,
                  testId: 'popup-tab-public',
                  icon: (
                    <Gift
                      className={`h-4 w-4 ${voucherPopupTab === 'PUBLIC' ? 'text-[#FF5500]' : 'text-zinc-500'}`}
                    />
                  ),
                },
                {
                  id: 'MEMBER_ONLY',
                  label: `VOUCHER CHO HỘI VIÊN (${memberOnlyVouchers.length})`,
                  testId: 'popup-tab-member',
                  icon: (
                    <Crown
                      className={`h-4 w-4 ${voucherPopupTab === 'MEMBER_ONLY' ? 'text-[#FF5500]' : 'text-zinc-500'}`}
                    />
                  ),
                },
              ]}
            />
          </div>
        }
        bodyClassName="bg-[#F5F5F7] p-5"
      >
        {popupVouchers.length === 0 ? (
          <div className="flex h-full items-center justify-center">
            <div className="w-full border border-[#E4E4E7] bg-white p-8 text-center text-xs text-zinc-600">
              Hiện chưa có mã ưu đãi nào trong nhóm này.
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {popupVouchers.map((v) => (
              <FitCoreVoucherCard
                key={v.id}
                voucher={v}
                variant="card"
                isBusy={claimingCode === v.code}
                onAction={() => void handleClaimVoucher(v)}
              />
            ))}
          </div>
        )}
      </FitCoreModal>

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

export default function MembershipsPage() {
  return (
    <Suspense fallback={<div className="h-[calc(100vh-65px)] bg-[#E8ECF2]" />}>
      <MembershipsPageContent />
    </Suspense>
  );
}
