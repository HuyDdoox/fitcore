'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarPlus,
  Camera,
  CheckCircle2,
  CreditCard,
  Printer,
  QrCode,
  Search,
  Ticket,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import type { ApiResponse } from '@gympilot/shared';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { LuxuryStageEntrance, ScrollRevealSection } from '@/components/ui/ScrollRevealSection';
import { apiClient } from '@/lib/api';
import { useRealtimeListener } from '@/lib/realtime-sync';
import { toast } from '@/lib/toast';
import { formatVnd } from '@/lib/utils';

interface BranchOption {
  id: string;
  code: string;
  name: string;
}

interface MemberOption {
  id: string;
  userId?: string;
  fullName?: string;
  email?: string;
  phone?: string | null;
  qrToken?: string;
  status: string;
  user?: { fullName: string; email: string; phone?: string | null };
}

interface PlanOption {
  id: string;
  name: string;
  type: string;
  price: number;
  durationDays: number | null;
  totalSessions: number | null;
}

interface ClassSessionOption {
  id: string;
  name: string;
  room: string;
  trainerName: string;
  startsAt: string;
  capacity: number;
  bookedCount: number;
}

interface CheckInItem {
  id: string;
  memberId: string;
  memberName?: string;
  memberPhone?: string | null;
  memberAvatarUrl?: string | null;
  planName?: string;
  daysLeft?: number | null;
  sessionsLeftAfter?: number | null;
  method: string;
  createdAt: string;
}

interface CheckInBanner {
  ok: boolean;
  title: string;
  detail: string;
  memberId?: string;
  memberName?: string;
  memberAvatarUrl?: string | null;
  upsellAlert?: string | null;
}

interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement): Promise<Array<{ rawValue?: string }>>;
}

interface MemberVoucherOption {
  id: string;
  status: string;
  voucher: {
    id: string;
    code: string;
    campaignName: string;
    discountType: 'PERCENT' | 'FIXED';
    discountValue: number;
    maxDiscountAmount: number | null;
    minOrderAmount: number;
    eligiblePlanIds: string[];
  };
}

interface PosReceipt {
  invoiceCode: string;
  subtotalAmount: number;
  discountAmount: number;
  finalAmount: number;
  method: string;
  status: string;
  memberName: string;
  planName: string;
  branchName: string;
  voucherCode?: string | null;
  createdAt: string;
}

function memberLabel(m: MemberOption): { name: string; email: string; phone: string } {
  return {
    name: m.user?.fullName ?? m.fullName ?? 'Hội viên',
    email: m.user?.email ?? m.email ?? '',
    phone: m.user?.phone ?? m.phone ?? '',
  };
}

export default function ReceptionDeskPage() {
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [branchId, setBranchId] = useState('');
  const [members, setMembers] = useState<MemberOption[]>([]);
  const [plans, setPlans] = useState<PlanOption[]>([]);
  const [sessions, setSessions] = useState<ClassSessionOption[]>([]);
  const [checkIns, setCheckIns] = useState<CheckInItem[]>([]);

  // Check-in desk state
  const [checkInTab, setCheckInTab] = useState<'QR' | 'MANUAL'>('QR');
  const [qrToken, setQrToken] = useState('');
  const [manualSearch, setManualSearch] = useState('');
  const [manualMemberId, setManualMemberId] = useState('');
  const [checkInNote, setCheckInNote] = useState('');
  const [checkingIn, setCheckingIn] = useState(false);
  const [banner, setBanner] = useState<CheckInBanner | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraStatus, setCameraStatus] = useState<string>('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);

  // POS counter sale state
  const [posSearch, setPosSearch] = useState('');
  const [posMemberId, setPosMemberId] = useState('');
  const [posPlanId, setPosPlanId] = useState('');
  const [posVouchers, setPosVouchers] = useState<MemberVoucherOption[]>([]);
  const [posMemberVoucherId, setPosMemberVoucherId] = useState('');
  const [posMethod, setPosMethod] = useState<'CASH' | 'BANK_TRANSFER'>('CASH');
  const [autoConfirmCash, setAutoConfirmCash] = useState(true);
  const [posSubmitting, setPosSubmitting] = useState(false);
  const [posReceipt, setPosReceipt] = useState<PosReceipt | null>(null);
  const [showK80Modal, setShowK80Modal] = useState(false);
  const posSectionRef = useRef<HTMLElement | null>(null);

  // Book class on behalf state
  const [bookMemberId, setBookMemberId] = useState('');
  const [bookSessionId, setBookSessionId] = useState('');
  const [bookingClass, setBookingClass] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [brRes, memRes, planRes, sessRes, chkRes] = await Promise.all([
        apiClient.get<ApiResponse<BranchOption[]>>('/branches'),
        apiClient.get<ApiResponse<{ members?: MemberOption[]; items?: MemberOption[] } | MemberOption[]>>(
          '/members?limit=100'
        ),
        apiClient.get<ApiResponse<PlanOption[]>>('/plans?isActive=true'),
        apiClient.get<ApiResponse<ClassSessionOption[]>>('/classes/sessions'),
        apiClient.get<ApiResponse<CheckInItem[]>>('/checkins'),
      ]);

      if (brRes.data.success && brRes.data.data.length > 0) {
        const firstBranchId = brRes.data.data[0].id;
        setBranches(brRes.data.data);
        setBranchId((prev) => prev || firstBranchId);
      }

      if (memRes.data.success) {
        const raw = memRes.data.data;
        const list = Array.isArray(raw) ? raw : raw.members ?? raw.items ?? [];
        setMembers(list);
        if (list.length > 0) {
          const firstMemberId = list[0].id;
          setManualMemberId((prev) => prev || firstMemberId);
          setPosMemberId((prev) => prev || firstMemberId);
          setBookMemberId((prev) => prev || firstMemberId);
        }
      }

      if (planRes.data.success && planRes.data.data.length > 0) {
        const firstPlanId = planRes.data.data[0].id;
        setPlans(planRes.data.data);
        setPosPlanId((prev) => prev || firstPlanId);
      }

      if (sessRes.data.success) {
        const sessionList = sessRes.data.data;
        setSessions(sessionList);
        if (sessionList.length > 0) {
          const firstSessionId = sessionList[0].id;
          setBookSessionId((prev) => prev || firstSessionId);
        }
      }

      if (chkRes.data.success) {
        setCheckIns(chkRes.data.data);
      }
    } catch {
      toast.error('Không thể tải dữ liệu quầy Lễ tân', 'Vui lòng kiểm tra phiên đăng nhập.');
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useRealtimeListener(['checkins', 'payments', 'members', 'classes'], () => {
    void loadAll();
  });

  useEffect(() => {
    if (!posMemberId) {
      setPosVouchers([]);
      setPosMemberVoucherId('');
      return;
    }
    let active = true;
    setPosMemberVoucherId('');
    apiClient
      .get<ApiResponse<MemberVoucherOption[]>>(`/vouchers/member/${posMemberId}`)
      .then((res) => {
        if (active && res.data.success) {
          setPosVouchers(res.data.data);
        }
      })
      .catch(() => {
        if (active) setPosVouchers([]);
      });
    return () => {
      active = false;
    };
  }, [posMemberId]);

  const filteredManualMembers = useMemo(() => {
    const q = manualSearch.trim().toLowerCase();
    if (!q) return members;
    return members.filter((m) => {
      const info = memberLabel(m);
      return (
        info.name.toLowerCase().includes(q) ||
        info.email.toLowerCase().includes(q) ||
        info.phone.toLowerCase().includes(q)
      );
    });
  }, [members, manualSearch]);

  const filteredPosMembers = useMemo(() => {
    const q = posSearch.trim().toLowerCase();
    if (!q) return members;
    return members.filter((m) => {
      const info = memberLabel(m);
      return (
        info.name.toLowerCase().includes(q) ||
        info.email.toLowerCase().includes(q) ||
        info.phone.toLowerCase().includes(q)
      );
    });
  }, [members, posSearch]);

  const stopCamera = useCallback(() => {
    if (scanTimerRef.current !== null) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
    setCameraStatus('');
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const submitQrCheckIn = useCallback(
    async (tokenValue: string) => {
      if (!branchId || !tokenValue.trim()) return;
      setCheckingIn(true);
      setBanner(null);
      try {
        const res = await apiClient.post<ApiResponse<CheckInItem>>('/checkins/qr', {
          qrToken: tokenValue.trim(),
          branchId,
          note: checkInNote.trim() || undefined,
        });
        if (res.data.success) {
          const rec = res.data.data;
          const remainText =
            rec.sessionsLeftAfter !== null && rec.sessionsLeftAfter !== undefined
              ? `Còn lại ${rec.sessionsLeftAfter} buổi tập`
              : rec.daysLeft !== null && rec.daysLeft !== undefined
                ? `Còn ${rec.daysLeft} ngày sử dụng`
                : 'Gói đang hoạt động';
          const upsellAlert =
            rec.sessionsLeftAfter !== null &&
            rec.sessionsLeftAfter !== undefined &&
            rec.sessionsLeftAfter <= 2
              ? `Cảnh báo sắp hết buổi: Hội viên chỉ còn ${rec.sessionsLeftAfter} buổi tập — mời gia hạn ngay!`
              : rec.daysLeft !== null && rec.daysLeft !== undefined && rec.daysLeft <= 5
                ? `Cảnh báo sắp hết hạn: Gói tập chỉ còn ${rec.daysLeft} ngày — mời gia hạn sớm giữ ưu đãi!`
                : null;
          setBanner({
            ok: true,
            title: `CHECK-IN THÀNH CÔNG — ${rec.memberName ?? 'HỘI VIÊN'}`,
            detail: `${rec.planName ?? 'Gói hội viên'} • ${remainText} • Phương thức: ${rec.method}`,
            memberId: rec.memberId,
            memberName: rec.memberName,
            memberAvatarUrl: rec.memberAvatarUrl ?? null,
            upsellAlert,
          });
          toast.success('Check-in thành công!', `${rec.memberName ?? 'Hội viên'} đã vào phòng tập.`);
          setQrToken('');
          setCheckInNote('');
          await loadAll();
        }
      } catch (err) {
        const msg =
          (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
          'Không thể check-in hội viên này.';
        setBanner({
          ok: false,
          title: 'TỪ CHỐI CHECK-IN',
          detail: msg,
        });
        toast.error('Từ chối check-in', msg);
      } finally {
        setCheckingIn(false);
      }
    },
    [branchId, checkInNote, loadAll]
  );

  const startCameraScanner = async () => {
    if (cameraOpen) {
      stopCamera();
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      toast.error('Trình duyệt không hỗ trợ Camera', 'Vui lòng dùng máy quét USB hoặc dán mã QR.');
      return;
    }
    setCameraOpen(true);
    setCameraStatus('Đang mở camera quét mã QR...');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      const win = window as unknown as {
        BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorLike;
      };
      if (!win.BarcodeDetector) {
        setCameraStatus(
          'Camera đã bật (trình duyệt này chưa bật BarcodeDetector — dùng Chrome/Edge hoặc máy quét QR USB để đọc tự động).'
        );
        return;
      }
      const detector = new win.BarcodeDetector({ formats: ['qr_code'] });
      setCameraStatus('Đưa mã QR động trên màn hình điện thoại hội viên vào khung camera...');
      scanTimerRef.current = window.setInterval(() => {
        const videoEl = videoRef.current;
        if (!videoEl || videoEl.readyState < 2) return;
        void detector
          .detect(videoEl)
          .then((codes) => {
            const raw = codes[0]?.rawValue?.trim();
            if (raw) {
              setQrToken(raw);
              stopCamera();
              void submitQrCheckIn(raw);
            }
          })
          .catch(() => {});
      }, 400);
    } catch {
      stopCamera();
      toast.error(
        'Không thể truy cập Camera',
        'Vui lòng cấp quyền Camera trên trình duyệt hoặc dùng máy quét mã vạch/QR USB.'
      );
    }
  };

  const handleCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!branchId) return;
    if (checkInTab === 'QR') {
      await submitQrCheckIn(qrToken);
      return;
    }
    setCheckingIn(true);
    setBanner(null);

    try {
      const res = await apiClient.post<ApiResponse<CheckInItem>>('/checkins/manual', {
        memberId: manualMemberId,
        branchId,
        note: checkInNote.trim() || undefined,
      });

      if (res.data.success) {
        const rec = res.data.data;
        const remainText =
          rec.sessionsLeftAfter !== null && rec.sessionsLeftAfter !== undefined
            ? `Còn lại ${rec.sessionsLeftAfter} buổi tập`
            : rec.daysLeft !== null && rec.daysLeft !== undefined
              ? `Còn ${rec.daysLeft} ngày sử dụng`
              : 'Gói đang hoạt động';
        const upsellAlert =
          rec.sessionsLeftAfter !== null &&
          rec.sessionsLeftAfter !== undefined &&
          rec.sessionsLeftAfter <= 2
            ? `Cảnh báo sắp hết buổi: Hội viên chỉ còn ${rec.sessionsLeftAfter} buổi tập — mời gia hạn ngay!`
            : rec.daysLeft !== null && rec.daysLeft !== undefined && rec.daysLeft <= 5
              ? `Cảnh báo sắp hết hạn: Gói tập chỉ còn ${rec.daysLeft} ngày — mời gia hạn sớm giữ ưu đãi!`
              : null;
        setBanner({
          ok: true,
          title: `CHECK-IN THÀNH CÔNG — ${rec.memberName ?? 'HỘI VIÊN'}`,
          detail: `${rec.planName ?? 'Gói hội viên'} • ${remainText} • Phương thức: ${rec.method}`,
          memberId: rec.memberId,
          memberName: rec.memberName,
          memberAvatarUrl: rec.memberAvatarUrl ?? null,
          upsellAlert,
        });
        toast.success('Check-in thành công!', `${rec.memberName ?? 'Hội viên'} đã vào phòng tập.`);
        setQrToken('');
        setCheckInNote('');
        await loadAll();
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể check-in hội viên này.';
      setBanner({
        ok: false,
        title: 'TỪ CHỐI CHECK-IN',
        detail: msg,
      });
      toast.error('Từ chối check-in', msg);
    } finally {
      setCheckingIn(false);
    }
  };

  const handlePosCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!posMemberId || !posPlanId || !branchId) return;
    setPosSubmitting(true);
    setPosReceipt(null);

    try {
      const idempotencyKey = `pos-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const res = await apiClient.post<
        ApiResponse<{
          payment: {
            invoiceCode: string;
            subtotalAmount?: number;
            discountAmount?: number;
            finalAmount: number;
            status: string;
          };
        }>
      >('/payments/checkout', {
        memberId: posMemberId,
        planId: posPlanId,
        branchId,
        method: posMethod,
        memberVoucherId: posMemberVoucherId || undefined,
        autoConfirmCash: posMethod === 'CASH' ? autoConfirmCash : false,
        idempotencyKey,
        note: 'Bán trực tiếp tại quầy Lễ tân',
      });

      if (res.data.success) {
        const pay = res.data.data.payment;
        const mObj = members.find((m) => m.id === posMemberId);
        const pObj = plans.find((p) => p.id === posPlanId);
        const bObj = branches.find((b) => b.id === branchId);
        const vObj = posVouchers.find((v) => v.id === posMemberVoucherId);
        const mName = mObj ? memberLabel(mObj).name : 'Hội viên';
        const pName = pObj?.name ?? 'Gói hội viên';
        setPosReceipt({
          invoiceCode: pay.invoiceCode,
          subtotalAmount: pay.subtotalAmount ?? pObj?.price ?? pay.finalAmount,
          discountAmount: pay.discountAmount ?? 0,
          finalAmount: pay.finalAmount,
          method: posMethod,
          status: pay.status,
          memberName: mName,
          planName: pName,
          branchName: bObj?.name ?? 'FitCore Club',
          voucherCode: vObj?.voucher.code ?? null,
          createdAt: new Date().toLocaleString('vi-VN'),
        });
        setPosMemberVoucherId('');
        toast.success(
          pay.status === 'PAID' ? 'Đã thu tiền & kích hoạt gói ACTIVE!' : 'Đã tạo hóa đơn chờ thanh toán',
          `${pay.invoiceCode} — ${mName} (${formatVnd(pay.finalAmount)})`
        );
        await loadAll();
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể tạo đơn bán gói tại quầy.';
      toast.error('Tạo đơn thất bại', msg);
    } finally {
      setPosSubmitting(false);
    }
  };

  const handleBookOnBehalf = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookMemberId || !bookSessionId) return;
    setBookingClass(true);
    try {
      const res = await apiClient.post<ApiResponse<{ status: string }>>(
        `/classes/sessions/${bookSessionId}/book`,
        { memberId: bookMemberId }
      );
      if (res.data.success) {
        const st = res.data.data.status;
        toast.success(
          st === 'WAITLISTED' ? 'Đã xếp khách vào hàng chờ (WAITLIST)' : 'Đã đặt lớp hộ hội viên!',
          'Lịch học đã đồng bộ ngay sang tài khoản của khách.'
        );
        await loadAll();
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể đặt lớp hộ hội viên.';
      toast.error('Đặt lớp thất bại', msg);
    } finally {
      setBookingClass(false);
    }
  };

  const selectedPosPlan = plans.find((p) => p.id === posPlanId);
  const selectedPosVoucher = posVouchers.find((v) => v.id === posMemberVoucherId);
  const posSubtotal = selectedPosPlan?.price ?? 0;
  const posEstimatedDiscount = useMemo(() => {
    if (!selectedPosPlan || !selectedPosVoucher) return 0;
    const v = selectedPosVoucher.voucher;
    if (posSubtotal < v.minOrderAmount) return 0;
    if (v.eligiblePlanIds.length > 0 && !v.eligiblePlanIds.includes(selectedPosPlan.id)) return 0;
    let raw =
      v.discountType === 'PERCENT'
        ? Math.floor((posSubtotal * v.discountValue) / 100)
        : v.discountValue;
    if (v.maxDiscountAmount !== null && raw > v.maxDiscountAmount) {
      raw = v.maxDiscountAmount;
    }
    return Math.min(raw, posSubtotal);
  }, [selectedPosPlan, selectedPosVoucher, posSubtotal]);
  const posEstimatedTotal = Math.max(0, posSubtotal - posEstimatedDiscount);

  return (
    <div className="flex flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E4E4E7] bg-white px-6 py-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-zinc-400">
            FRONT DESK / TRẠM LỄ TÂN ALL-IN-ONE
          </p>
          <h1 className="text-2xl font-extrabold uppercase tracking-tight">
            QUẦY LỄ TÂN — CHECK-IN &amp; BÁN GÓI POS
          </h1>
        </div>
        <div className="flex w-full items-center gap-2 text-xs sm:w-auto">
          <select
            aria-label="Chi nhánh tác nghiệp"
            value={branchId}
            onChange={(e) => setBranchId(e.target.value)}
            className="w-full max-w-full border border-[#0A0A0A] bg-[#0A0A0A] px-3 py-2 font-bold uppercase text-white outline-none sm:w-auto"
          >
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} ({b.code})
              </option>
            ))}
          </select>
        </div>
      </header>

      <main className="space-y-6 p-6">
        <LuxuryStageEntrance>
        {/* Top Row: Quick Check-in Desk + Counter POS Sale */}
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Check-in Station (QR + Manual) */}
          <section className="min-w-0 border border-[#0A0A0A] bg-white p-6 lg:col-span-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E4E7] pb-3">
              <div className="flex items-center gap-2 text-sm font-extrabold uppercase">
                <QrCode className="h-4 w-4 text-[#FF5500]" />
                <span>01. TRẠM CHECK-IN HỘI VIÊN</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5 text-[11px] font-extrabold uppercase">
                <button
                  type="button"
                  data-active={checkInTab === 'QR' ? 'true' : undefined}
                  aria-pressed={checkInTab === 'QR'}
                  onClick={() => {
                    setCheckInTab('QR');
                    setBanner(null);
                  }}
                  className={`border border-[#0A0A0A] px-3 py-1.5 transition ${
                    checkInTab === 'QR' ? 'bg-[#0A0A0A] text-white' : 'bg-white text-zinc-600'
                  }`}
                >
                  MÃ QR
                </button>
                <button
                  type="button"
                  data-active={checkInTab === 'MANUAL' ? 'true' : undefined}
                  aria-pressed={checkInTab === 'MANUAL'}
                  onClick={() => {
                    setCheckInTab('MANUAL');
                    setBanner(null);
                  }}
                  className={`border border-[#0A0A0A] px-3 py-1.5 transition ${
                    checkInTab === 'MANUAL' ? 'bg-[#FF5500] text-white' : 'bg-white text-zinc-600'
                  }`}
                >
                  THỦ CÔNG
                </button>
              </div>
            </div>

            {banner && (
              <div
                className={`mt-4 flex items-center gap-4 border-l-4 p-4 text-xs ${
                  banner.ok
                    ? 'border-[#16A34A] bg-emerald-50 text-[#15803D]'
                    : 'border-[#DC2626] bg-red-50 text-[#DC2626]'
                }`}
              >
                {banner.ok ? (
                  <UserAvatar
                    src={banner.memberAvatarUrl}
                    name={banner.memberName ?? 'HV'}
                    alt={banner.memberName ?? 'Ảnh hội viên'}
                    className="h-16 w-16 shrink-0 border-2 border-[#16A34A] object-cover"
                    fallbackClassName="flex h-16 w-16 shrink-0 items-center justify-center border-2 border-[#16A34A] bg-[#0A0A0A] text-base font-extrabold text-white"
                  />
                ) : (
                  <XCircle className="h-6 w-6 shrink-0" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    {banner.ok && <CheckCircle2 className="h-4 w-4 shrink-0" />}
                    <p className="font-extrabold uppercase">{banner.title}</p>
                  </div>
                  <p className="mt-0.5 font-medium">{banner.detail}</p>
                  {banner.ok && (
                    <p className="mt-1 text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                      ĐỐI CHIẾU KHUÔN MẶT HỘI VIÊN TRƯỚC KHI MỞ CỔNG
                    </p>
                  )}
                  {banner.ok && banner.upsellAlert && (
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border border-[#FF5500] bg-orange-50 px-3 py-2 text-[11px] font-bold text-[#C2410C]">
                      <span className="inline-flex items-center gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#FF5500]" />
                        {banner.upsellAlert}
                      </span>
                      {banner.memberId && (
                        <button
                          type="button"
                          onClick={() => {
                            if (banner.memberId) {
                              setPosMemberId(banner.memberId);
                              setPosSearch('');
                            }
                            posSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                          }}
                          className="bg-[#FF5500] px-2.5 py-1 text-[10px] font-extrabold uppercase text-white hover:bg-[#E04B00]"
                        >
                          GIA HẠN NGAY TẠI POS →
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            <form onSubmit={(e) => void handleCheckIn(e)} className="mt-4 space-y-4 text-xs">
              {checkInTab === 'QR' ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block font-bold uppercase text-zinc-600">
                      Quét Camera hoặc dán mã QR động (60s) *
                    </label>
                    <button
                      type="button"
                      onClick={() => void startCameraScanner()}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-extrabold uppercase transition ${
                        cameraOpen
                          ? 'bg-[#DC2626] text-white'
                          : 'border border-[#0A0A0A] bg-[#0A0A0A] text-white hover:bg-[#FF5500] hover:border-[#FF5500]'
                      }`}
                    >
                      {cameraOpen ? <X className="h-3.5 w-3.5" /> : <Camera className="h-3.5 w-3.5" />}
                      <span>{cameraOpen ? 'TẮT CAMERA' : 'QUÉT CAMERA'}</span>
                    </button>
                  </div>

                  {cameraOpen && (
                    <div className="border-2 border-[#FF5500] bg-[#0A0A0A] p-3 text-white">
                      <video
                        ref={videoRef}
                        autoPlay
                        playsInline
                        muted
                        className="h-48 w-full bg-black object-cover"
                      />
                      <p className="mt-2 font-mono text-[10px] text-zinc-300">{cameraStatus}</p>
                    </div>
                  )}

                  <input
                    required
                    value={qrToken}
                    onChange={(e) => setQrToken(e.target.value)}
                    placeholder="FCDYN.... hoặc dán mã QR từ thẻ hội viên..."
                    className="w-full border border-[#E4E4E7] px-3.5 py-2.5 font-mono text-sm outline-none focus:border-[#0A0A0A]"
                  />
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
                    <input
                      value={manualSearch}
                      onChange={(e) => setManualSearch(e.target.value)}
                      placeholder="Tìm nhanh hội viên theo tên, SĐT, email..."
                      className="w-full border border-[#E4E4E7] bg-[#F5F5F7] py-2 pl-9 pr-3 text-xs outline-none focus:border-[#0A0A0A]"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block font-bold uppercase text-zinc-600">
                      Chọn hội viên check-in thủ công *
                    </label>
                    <select
                      aria-label="Chọn hội viên check-in thủ công"
                      required
                      value={manualMemberId}
                      onChange={(e) => setManualMemberId(e.target.value)}
                      className="w-full border border-[#E4E4E7] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#0A0A0A]"
                    >
                      {filteredManualMembers.map((m) => {
                        const info = memberLabel(m);
                        return (
                          <option key={m.id} value={m.id}>
                            {info.name} {info.phone ? `— ${info.phone}` : `(${info.email})`}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1.5 block font-bold uppercase text-zinc-600">
                  Ghi chú tại quầy (không bắt buộc)
                </label>
                <input
                  value={checkInNote}
                  onChange={(e) => setCheckInNote(e.target.value)}
                  placeholder="VD: Khách quên điện thoại, đã đối chiếu CCCD..."
                  className="w-full border border-[#E4E4E7] px-3.5 py-2 text-xs outline-none focus:border-[#0A0A0A]"
                />
              </div>

              <button
                type="submit"
                disabled={checkingIn}
                className="inline-flex w-full items-center justify-center gap-2 bg-[#FF5500] py-3 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-[#E04B00] disabled:opacity-50"
              >
                <UserCheck className="h-4 w-4" />
                <span>
                  {checkingIn
                    ? 'ĐANG KIỂM TRA...'
                    : checkInTab === 'QR'
                      ? 'XÁC NHẬN CHECK-IN QR'
                      : 'XÁC NHẬN CHECK-IN THỦ CÔNG'}
                </span>
              </button>
            </form>
          </section>

          {/* Counter POS Sale */}
          <section
            ref={posSectionRef}
            className="min-w-0 border border-[#E4E4E7] bg-white p-6 lg:col-span-6"
          >
            <div className="flex items-center gap-2 border-b border-[#E4E4E7] pb-3 text-sm font-extrabold uppercase">
              <CreditCard className="h-4 w-4 text-[#FF5500]" />
              <span>02. BÁN GÓI TẠI QUẦY (POS COUNTER SALE)</span>
            </div>

            {posReceipt && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border border-[#16A34A] bg-emerald-50 p-4 text-xs text-[#15803D]">
                <div>
                  <p className="font-extrabold uppercase">
                    HÓA ĐƠN {posReceipt.invoiceCode} — {posReceipt.status}
                  </p>
                  <p className="mt-1">
                    Hội viên: <strong>{posReceipt.memberName}</strong> • Gói:{' '}
                    <strong>{posReceipt.planName}</strong> • Thành tiền:{' '}
                    <strong>{formatVnd(posReceipt.finalAmount)}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowK80Modal(true)}
                  className="inline-flex items-center gap-1.5 bg-[#0A0A0A] px-3 py-2 text-[11px] font-extrabold uppercase text-white transition hover:bg-[#FF5500]"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>IN PHIẾU THU K80</span>
                </button>
              </div>
            )}

            <form onSubmit={(e) => void handlePosCheckout(e)} className="mt-4 space-y-3.5 text-xs">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
                <input
                  value={posSearch}
                  onChange={(e) => setPosSearch(e.target.value)}
                  placeholder="Lọc nhanh hội viên mua gói..."
                  className="w-full border border-[#E4E4E7] bg-[#F5F5F7] py-2 pl-9 pr-3 outline-none focus:border-[#0A0A0A]"
                />
              </div>

              <div>
                <label className="mb-1 block font-bold uppercase text-zinc-600">Hội viên *</label>
                <select
                  aria-label="Chọn hội viên bán gói"
                  required
                  value={posMemberId}
                  onChange={(e) => setPosMemberId(e.target.value)}
                  className="w-full border border-[#E4E4E7] bg-white px-3 py-2 text-sm outline-none focus:border-[#0A0A0A]"
                >
                  {filteredPosMembers.map((m) => {
                    const info = memberLabel(m);
                    return (
                      <option key={m.id} value={m.id}>
                        {info.name} ({info.email})
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">Gói tập *</label>
                  <select
                    aria-label="Chọn gói tập POS"
                    required
                    value={posPlanId}
                    onChange={(e) => setPosPlanId(e.target.value)}
                    className="w-full border border-[#E4E4E7] bg-white px-3 py-2 text-sm outline-none focus:border-[#0A0A0A]"
                  >
                    {plans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} — {formatVnd(p.price)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">Thanh toán</label>
                  <select
                    aria-label="Phương thức thanh toán POS"
                    value={posMethod}
                    onChange={(e) => setPosMethod(e.target.value as 'CASH' | 'BANK_TRANSFER')}
                    className="w-full border border-[#E4E4E7] bg-white px-3 py-2 text-sm outline-none focus:border-[#0A0A0A]"
                  >
                    <option value="CASH">Tiền mặt tại quầy</option>
                    <option value="BANK_TRANSFER">Chuyển khoản VietQR</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 flex items-center gap-1.5 font-bold uppercase text-zinc-600">
                  <Ticket className="h-3.5 w-3.5 text-[#FF5500]" />
                  <span>Áp dụng Voucher trong ví khách ({posVouchers.length} mã khả dụng)</span>
                </label>
                <select
                  aria-label="Chọn voucher của hội viên"
                  value={posMemberVoucherId}
                  onChange={(e) => setPosMemberVoucherId(e.target.value)}
                  className="w-full border border-[#E4E4E7] bg-white px-3 py-2 text-xs outline-none focus:border-[#0A0A0A]"
                >
                  <option value="">— Không áp dụng voucher —</option>
                  {posVouchers.map((mv) => (
                    <option key={mv.id} value={mv.id}>
                      {mv.voucher.code} — {mv.voucher.campaignName} (
                      {mv.voucher.discountType === 'PERCENT'
                        ? `-${mv.voucher.discountValue}%`
                        : `-${formatVnd(mv.voucher.discountValue)}`}
                      )
                    </option>
                  ))}
                </select>
              </div>

              {posMethod === 'CASH' && (
                <label className="flex cursor-pointer items-center gap-2 border border-[#E4E4E7] bg-[#F5F5F7] px-3 py-2.5 font-semibold text-zinc-700">
                  <input
                    type="checkbox"
                    checked={autoConfirmCash}
                    onChange={(e) => setAutoConfirmCash(e.target.checked)}
                    className="h-4 w-4 accent-[#FF5500]"
                  />
                  <span>Đã nhận đủ tiền mặt — duyệt PAID &amp; kích hoạt ACTIVE ngay lập tức</span>
                </label>
              )}

              <div className="space-y-1 border-t border-[#E4E4E7] pt-3">
                {posEstimatedDiscount > 0 && (
                  <div className="flex items-center justify-between text-xs text-zinc-500">
                    <span>Giá gốc: {formatVnd(posSubtotal)}</span>
                    <span className="font-bold text-[#16A34A]">
                      Giảm Voucher: -{formatVnd(posEstimatedDiscount)}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <span className="font-bold uppercase text-zinc-500">TỔNG THU TẠI QUẦY</span>
                  <span className="text-xl font-extrabold tabular-nums text-[#FF5500]">
                    {formatVnd(posEstimatedTotal)}
                  </span>
                </div>
              </div>

              <button
                type="submit"
                disabled={posSubmitting}
                className="w-full bg-[#0A0A0A] py-3 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-[#FF5500] disabled:opacity-50"
              >
                {posSubmitting
                  ? 'ĐANG XỬ LÝ...'
                  : posMethod === 'CASH' && autoConfirmCash
                    ? 'TẠO ĐƠN & KÍCH HOẠT NGAY'
                    : 'TẠO HÓA ĐƠN CHỜ THANH TOÁN'}
              </button>
            </form>
          </section>
        </div>
        </LuxuryStageEntrance>

        {/* Stage 2 (Scroll-to-Load): Book Class on Behalf + Recent Check-ins */}
        <ScrollRevealSection
          surface="light"
          gateLabel="CUỘN XUỐNG ĐỂ MỞ ĐẶT LỚP HỘ KHÁCH & NHẬT KÝ CHECK-IN GẦN NHẤT"
        >
        {/* Bottom Row: Book Class on Behalf + Recent Check-ins */}
        <div className="grid gap-6 lg:grid-cols-12">
          <section className="min-w-0 border border-[#E4E4E7] bg-white p-6 lg:col-span-5">
            <div className="flex items-center gap-2 border-b border-[#E4E4E7] pb-3 text-sm font-extrabold uppercase">
              <CalendarPlus className="h-4 w-4 text-[#FF5500]" />
              <span>03. ĐẶT LỚP HỘ HỘI VIÊN</span>
            </div>

            <form onSubmit={(e) => void handleBookOnBehalf(e)} className="mt-4 space-y-3.5 text-xs">
              <div>
                <label className="mb-1 block font-bold uppercase text-zinc-600">Hội viên *</label>
                <select
                  aria-label="Chọn hội viên đặt lớp hộ"
                  value={bookMemberId}
                  onChange={(e) => setBookMemberId(e.target.value)}
                  className="w-full border border-[#E4E4E7] bg-white px-3 py-2 text-sm outline-none focus:border-[#0A0A0A]"
                >
                  {members.map((m) => {
                    const info = memberLabel(m);
                    return (
                      <option key={m.id} value={m.id}>
                        {info.name} ({info.email})
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label className="mb-1 block font-bold uppercase text-zinc-600">
                  Buổi lớp nhóm *
                </label>
                <select
                  aria-label="Chọn buổi lớp nhóm"
                  value={bookSessionId}
                  onChange={(e) => setBookSessionId(e.target.value)}
                  className="w-full border border-[#E4E4E7] bg-white px-3 py-2 text-sm outline-none focus:border-[#0A0A0A]"
                >
                  {sessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} • {s.room} ({s.bookedCount}/{s.capacity}) —{' '}
                      {new Date(s.startsAt).toLocaleString('vi-VN')}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="submit"
                disabled={bookingClass || sessions.length === 0}
                className="w-full border border-[#0A0A0A] bg-white py-3 text-xs font-extrabold uppercase tracking-wider text-[#0A0A0A] transition hover:bg-[#0A0A0A] hover:text-white disabled:opacity-50"
              >
                {bookingClass ? 'ĐANG GIỮ CHỖ...' : 'ĐẶT LỚP HỘ HỘI VIÊN'}
              </button>
            </form>
          </section>

          <section className="min-w-0 border border-[#E4E4E7] bg-white p-6 lg:col-span-7">
            <h2 className="border-b border-[#E4E4E7] pb-3 text-sm font-extrabold uppercase">
              04. LỊCH SỬ CHECK-IN GẦN NHẤT ({checkIns.length})
            </h2>
            <div className="mt-4 max-h-64 overflow-x-auto overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E4E4E7] bg-[#F5F5F7] font-bold uppercase text-zinc-600">
                  <tr>
                    <th className="whitespace-nowrap px-4 py-2.5">HỘI VIÊN</th>
                    <th className="whitespace-nowrap px-4 py-2.5">GÓI TẬP</th>
                    <th className="whitespace-nowrap px-4 py-2.5">LOẠI</th>
                    <th className="whitespace-nowrap px-4 py-2.5">THỜI GIAN</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E4E7]">
                  {checkIns.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-6 text-center text-zinc-500">
                        Chưa có lượt check-in nào.
                      </td>
                    </tr>
                  ) : (
                    checkIns.slice(0, 12).map((c) => (
                      <tr key={c.id}>
                        <td className="whitespace-nowrap px-4 py-2.5">
                          <div className="flex items-center gap-2.5">
                            <UserAvatar
                              src={c.memberAvatarUrl}
                              name={c.memberName ?? 'HV'}
                              alt={c.memberName ?? 'Avatar'}
                              className="h-8 w-8 shrink-0 border border-[#0A0A0A] object-cover"
                              fallbackClassName="flex h-8 w-8 shrink-0 items-center justify-center bg-[#0A0A0A] text-[10px] font-extrabold text-white"
                            />
                            <div>
                              <p className="font-bold">{c.memberName ?? c.memberId.slice(0, 10)}</p>
                              {c.memberPhone && (
                                <p className="font-mono text-[11px] text-zinc-500">{c.memberPhone}</p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-2.5 font-semibold text-zinc-700">
                          {c.planName ?? 'Gói hội viên'}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5">
                          <span className="inline-block whitespace-nowrap bg-[#0A0A0A] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-white">
                            {c.method}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 font-mono text-zinc-600">
                          {new Date(c.createdAt).toLocaleString('vi-VN')}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
        </ScrollRevealSection>
      </main>

      {/* K80 80mm Thermal POS Receipt Modal */}
      {showK80Modal && posReceipt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 print:static print:bg-white print:p-0">
          <div className="w-full max-w-[340px] border border-[#0A0A0A] bg-white print:border-0">
            <div className="flex items-center justify-between bg-[#0A0A0A] px-4 py-3 text-white print:hidden">
              <span className="text-[11px] font-extrabold uppercase tracking-wider">
                PHIẾU THU NHIỆT K80 (80MM)
              </span>
              <button
                type="button"
                aria-label="Đóng phiếu thu"
                onClick={() => setShowK80Modal(false)}
                className="text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 font-mono text-xs text-[#0A0A0A]">
              <div className="border-b border-dashed border-[#0A0A0A] pb-3 text-center">
                <p className="text-base font-black tracking-tight">FITCORE FITNESS</p>
                <p className="mt-0.5 text-[11px] uppercase">{posReceipt.branchName}</p>
                <p className="mt-1 text-[10px] font-bold uppercase tracking-widest">
                  PHIẾU THU DỊCH VỤ HỘI VIÊN
                </p>
              </div>

              <div className="space-y-1.5 border-b border-dashed border-[#0A0A0A] py-3 text-[11px]">
                <div className="flex justify-between">
                  <span>Mã HĐ:</span>
                  <span className="font-bold">{posReceipt.invoiceCode}</span>
                </div>
                <div className="flex justify-between">
                  <span>Ngày giờ:</span>
                  <span>{posReceipt.createdAt}</span>
                </div>
                <div className="flex justify-between">
                  <span>Hội viên:</span>
                  <span className="font-bold">{posReceipt.memberName}</span>
                </div>
                <div className="flex justify-between">
                  <span>Gói dịch vụ:</span>
                  <span className="text-right font-bold">{posReceipt.planName}</span>
                </div>
                <div className="flex justify-between">
                  <span>Thanh toán:</span>
                  <span>{posReceipt.method}</span>
                </div>
                <div className="flex justify-between">
                  <span>Trạng thái:</span>
                  <span className="font-bold">{posReceipt.status}</span>
                </div>
              </div>

              <div className="space-y-1.5 py-3 text-[11px]">
                <div className="flex justify-between">
                  <span>Tạm tính:</span>
                  <span>{formatVnd(posReceipt.subtotalAmount)}</span>
                </div>
                {posReceipt.discountAmount > 0 && (
                  <div className="flex justify-between">
                    <span>Giảm giá{posReceipt.voucherCode ? ` (${posReceipt.voucherCode})` : ''}:</span>
                    <span>-{formatVnd(posReceipt.discountAmount)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-[#0A0A0A] pt-2 text-sm font-black">
                  <span>THỰC THU:</span>
                  <span>{formatVnd(posReceipt.finalAmount)}</span>
                </div>
              </div>

              <p className="border-t border-dashed border-[#0A0A0A] pt-3 text-center text-[10px] text-zinc-600">
                Cảm ơn quý khách đã tập luyện cùng FitCore!
                <br />
                Vui lòng kiểm tra thông tin trước khi rời quầy.
              </p>

              <div className="mt-4 flex gap-2 print:hidden">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 bg-[#FF5500] py-2.5 text-[11px] font-extrabold uppercase text-white hover:bg-[#E04B00]"
                >
                  <Printer className="h-3.5 w-3.5" /> IN PHIẾU K80
                </button>
                <button
                  type="button"
                  onClick={() => setShowK80Modal(false)}
                  className="border border-[#0A0A0A] px-3 py-2.5 text-[11px] font-extrabold uppercase"
                >
                  ĐÓNG
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
