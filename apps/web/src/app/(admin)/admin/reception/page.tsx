'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarPlus,
  CheckCircle2,
  CreditCard,
  QrCode,
  Search,
  UserCheck,
  XCircle,
} from 'lucide-react';
import type { ApiResponse } from '@gympilot/shared';
import { apiClient } from '@/lib/api';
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
}

interface PosReceipt {
  invoiceCode: string;
  finalAmount: number;
  status: string;
  memberName: string;
  planName: string;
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

  // POS counter sale state
  const [posSearch, setPosSearch] = useState('');
  const [posMemberId, setPosMemberId] = useState('');
  const [posPlanId, setPosPlanId] = useState('');
  const [posMethod, setPosMethod] = useState<'CASH' | 'BANK_TRANSFER'>('CASH');
  const [autoConfirmCash, setAutoConfirmCash] = useState(true);
  const [posSubmitting, setPosSubmitting] = useState(false);
  const [posReceipt, setPosReceipt] = useState<PosReceipt | null>(null);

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

  const handleCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!branchId) return;
    setCheckingIn(true);
    setBanner(null);

    try {
      const res =
        checkInTab === 'QR'
          ? await apiClient.post<ApiResponse<CheckInItem>>('/checkins/qr', {
              qrToken: qrToken.trim(),
              branchId,
              note: checkInNote.trim() || undefined,
            })
          : await apiClient.post<ApiResponse<CheckInItem>>('/checkins/manual', {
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
        setBanner({
          ok: true,
          title: `CHECK-IN THÀNH CÔNG — ${rec.memberName ?? 'HỘI VIÊN'}`,
          detail: `${rec.planName ?? 'Gói hội viên'} • ${remainText} • Phương thức: ${rec.method}`,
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
        ApiResponse<{ payment: { invoiceCode: string; finalAmount: number; status: string } }>
      >('/payments/checkout', {
        memberId: posMemberId,
        planId: posPlanId,
        branchId,
        method: posMethod,
        autoConfirmCash: posMethod === 'CASH' ? autoConfirmCash : false,
        idempotencyKey,
        note: 'Bán trực tiếp tại quầy Lễ tân',
      });

      if (res.data.success) {
        const pay = res.data.data.payment;
        const mObj = members.find((m) => m.id === posMemberId);
        const pObj = plans.find((p) => p.id === posPlanId);
        const mName = mObj ? memberLabel(mObj).name : 'Hội viên';
        const pName = pObj?.name ?? 'Gói hội viên';
        setPosReceipt({
          invoiceCode: pay.invoiceCode,
          finalAmount: pay.finalAmount,
          status: pay.status,
          memberName: mName,
          planName: pName,
        });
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
        <div className="flex items-center gap-2 text-xs">
          <select
            aria-label="Chi nhánh tác nghiệp"
            value={branchId}
            onChange={(e) => setBranchId(e.target.value)}
            className="border border-[#0A0A0A] bg-[#0A0A0A] px-3 py-2 font-bold uppercase text-white outline-none"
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
        {/* Top Row: Quick Check-in Desk + Counter POS Sale */}
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Check-in Station (QR + Manual) */}
          <section className="border border-[#0A0A0A] bg-white p-6 lg:col-span-6">
            <div className="flex items-center justify-between border-b border-[#E4E4E7] pb-3">
              <div className="flex items-center gap-2 text-sm font-extrabold uppercase">
                <QrCode className="h-4 w-4 text-[#FF5500]" />
                <span>01. TRẠM CHECK-IN HỘI VIÊN</span>
              </div>
              <div className="grid grid-cols-2 border border-[#0A0A0A] text-[11px] font-extrabold uppercase">
                <button
                  type="button"
                  onClick={() => {
                    setCheckInTab('QR');
                    setBanner(null);
                  }}
                  className={`px-3 py-1.5 transition ${
                    checkInTab === 'QR' ? 'bg-[#0A0A0A] text-white' : 'bg-white text-zinc-600'
                  }`}
                >
                  MÃ QR
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCheckInTab('MANUAL');
                    setBanner(null);
                  }}
                  className={`px-3 py-1.5 transition ${
                    checkInTab === 'MANUAL' ? 'bg-[#FF5500] text-white' : 'bg-white text-zinc-600'
                  }`}
                >
                  THỦ CÔNG
                </button>
              </div>
            </div>

            {banner && (
              <div
                className={`mt-4 flex items-start gap-3 border-l-4 p-4 text-xs ${
                  banner.ok
                    ? 'border-[#16A34A] bg-emerald-50 text-[#15803D]'
                    : 'border-[#DC2626] bg-red-50 text-[#DC2626]'
                }`}
              >
                {banner.ok ? (
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
                ) : (
                  <XCircle className="mt-0.5 h-5 w-5 shrink-0" />
                )}
                <div>
                  <p className="font-extrabold uppercase">{banner.title}</p>
                  <p className="mt-0.5 font-medium">{banner.detail}</p>
                </div>
              </div>
            )}

            <form onSubmit={(e) => void handleCheckIn(e)} className="mt-4 space-y-4 text-xs">
              {checkInTab === 'QR' ? (
                <div>
                  <label className="mb-1.5 block font-bold uppercase text-zinc-600">
                    Quét hoặc dán mã QR Hội viên *
                  </label>
                  <input
                    required
                    value={qrToken}
                    onChange={(e) => setQrToken(e.target.value)}
                    placeholder="Dán mã QR từ thẻ hội viên..."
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
          <section className="border border-[#E4E4E7] bg-white p-6 lg:col-span-6">
            <div className="flex items-center gap-2 border-b border-[#E4E4E7] pb-3 text-sm font-extrabold uppercase">
              <CreditCard className="h-4 w-4 text-[#FF5500]" />
              <span>02. BÁN GÓI TẠI QUẦY (POS COUNTER SALE)</span>
            </div>

            {posReceipt && (
              <div className="mt-4 border border-[#16A34A] bg-emerald-50 p-4 text-xs text-[#15803D]">
                <p className="font-extrabold uppercase">
                  HÓA ĐƠN {posReceipt.invoiceCode} — {posReceipt.status}
                </p>
                <p className="mt-1">
                  Hội viên: <strong>{posReceipt.memberName}</strong> • Gói:{' '}
                  <strong>{posReceipt.planName}</strong> • Thành tiền:{' '}
                  <strong>{formatVnd(posReceipt.finalAmount)}</strong>
                </p>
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

              <div className="flex items-center justify-between border-t border-[#E4E4E7] pt-3">
                <span className="font-bold uppercase text-zinc-500">TỔNG THU TẠI QUẦY</span>
                <span className="text-xl font-extrabold tabular-nums text-[#FF5500]">
                  {formatVnd(selectedPosPlan?.price ?? 0)}
                </span>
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

        {/* Bottom Row: Book Class on Behalf + Recent Check-ins */}
        <div className="grid gap-6 lg:grid-cols-12">
          <section className="border border-[#E4E4E7] bg-white p-6 lg:col-span-5">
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

          <section className="border border-[#E4E4E7] bg-white p-6 lg:col-span-7">
            <h2 className="border-b border-[#E4E4E7] pb-3 text-sm font-extrabold uppercase">
              04. LỊCH SỬ CHECK-IN GẦN NHẤT ({checkIns.length})
            </h2>
            <div className="mt-4 max-h-64 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E4E4E7] bg-[#F5F5F7] font-bold uppercase text-zinc-600">
                  <tr>
                    <th className="px-4 py-2.5">HỘI VIÊN</th>
                    <th className="px-4 py-2.5">GÓI TẬP</th>
                    <th className="px-4 py-2.5">LOẠI</th>
                    <th className="px-4 py-2.5">THỜI GIAN</th>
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
                        <td className="px-4 py-2.5">
                          <p className="font-bold">{c.memberName ?? c.memberId.slice(0, 10)}</p>
                          {c.memberPhone && (
                            <p className="font-mono text-[11px] text-zinc-500">{c.memberPhone}</p>
                          )}
                        </td>
                        <td className="px-4 py-2.5 font-semibold text-zinc-700">
                          {c.planName ?? 'Gói hội viên'}
                        </td>
                        <td className="px-4 py-2.5">
                          <span className="bg-[#0A0A0A] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-white">
                            {c.method}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-zinc-600">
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
      </main>
    </div>
  );
}
