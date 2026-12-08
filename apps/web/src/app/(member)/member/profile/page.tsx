'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  Download,
  KeyRound,
  Maximize2,
  Package,
  PhoneCall,
  PlayCircle,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  Snowflake,
  Target,
  UserCheck,
  X,
} from 'lucide-react';
import type { ApiResponse } from '@gympilot/shared';
import { NotificationBell } from '@/components/notifications/NotificationBell';
import { ChangePasswordOtpField } from '@/components/profile/ChangePasswordOtpField';
import { PasswordField } from '@/components/ui/PasswordField';
import { apiClient } from '@/lib/api';
import { useAuthStore } from '@/lib/auth-store';
import { computeBmiInfo, FITNESS_GOAL_OPTIONS } from '@/lib/personal-utils';
import { useRealtimeListener } from '@/lib/realtime-sync';
import { toast } from '@/lib/toast';
import { uploadImageFile } from '@/lib/upload';

interface CheckInItem {
  id: string;
  method: string;
  branchName: string;
  note: string | null;
  createdAt: string;
}

interface MemberSubscriptionItem {
  id: string;
  planName: string;
  planType: string;
  status: string;
  startDate: string;
  endDate: string | null;
  daysLeft: number | null;
  sessionsLeft: number | null;
  totalSessions: number | null;
  durationDays: number | null;
  canFreeze: boolean;
  canUnfreeze: boolean;
}

interface MemberPreferences {
  goals: string[];
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  weeklyGoalSessions: number;
}

interface ProfileResponse {
  user: {
    id: string;
    fullName: string;
    email: string;
    phone: string | null;
    avatarUrl?: string | null;
    role: string;
  };
  member: {
    id: string;
    qrToken: string;
    dynamicQrToken?: string;
    qrExpiresAt?: string | null;
    dateOfBirth: string | null;
    gender: string | null;
    heightCm?: number | null;
    notes: string | null;
    status: string;
    joinedAt: string;
    homeBranch: { id: string; code: string; name: string; address: string | null } | null;
  } | null;
  preferences?: MemberPreferences;
  latestWeightKg?: number | null;
  memberships?: MemberSubscriptionItem[];
  checkIns: CheckInItem[];
}

type ProfileTab = 'PROFILE' | 'MEMBERSHIPS' | 'SECURITY' | 'CHECKINS';

export default function MemberProfilePage() {
  const { bootstrap } = useAuthStore();
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<ProfileResponse | null>(null);
  const [activeTab, setActiveTab] = useState<ProfileTab>('PROFILE');

  // Profile form state
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [gender, setGender] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [heightCm, setHeightCm] = useState('');
  const [notes, setNotes] = useState('');
  const [goals, setGoals] = useState<string[]>([]);
  const [emergencyContactName, setEmergencyContactName] = useState('');
  const [emergencyContactPhone, setEmergencyContactPhone] = useState('');
  const [weeklyGoalSessions, setWeeklyGoalSessions] = useState(4);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  // Dynamic 60s anti-fraud QR state + Fullscreen Gate Pass Mode
  const [dynamicQrToken, setDynamicQrToken] = useState('');
  const [qrExpiresAt, setQrExpiresAt] = useState<string | null>(null);
  const [qrCountdown, setQrCountdown] = useState<number>(60);
  const [refreshingQr, setRefreshingQr] = useState(false);
  const [fullscreenQr, setFullscreenQr] = useState(false);

  // Self-service Freeze / Unfreeze state
  const [freezeTargetId, setFreezeTargetId] = useState<string | null>(null);
  const [freezeReason, setFreezeReason] = useState('');
  const [busySubId, setBusySubId] = useState<string | null>(null);

  // Password form state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changePwOtp, setChangePwOtp] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [copiedQr, setCopiedQr] = useState(false);

  // Check-in filter state
  const [checkInSearch, setCheckInSearch] = useState('');

  const loadProfile = useCallback(async () => {
    try {
      const res = await apiClient.get<ApiResponse<ProfileResponse>>('/portal/profile');
      if (res.data.success) {
        const data = res.data.data;
        setProfile(data);
        setFullName(data.user.fullName);
        setPhone(data.user.phone ?? '');
        setAvatarUrl(data.user.avatarUrl ?? null);
        setGender(data.member?.gender ?? '');
        setDateOfBirth(data.member?.dateOfBirth ?? '');
        setHeightCm(
          data.member?.heightCm !== null && data.member?.heightCm !== undefined
            ? String(data.member.heightCm)
            : ''
        );
        setNotes(data.member?.notes ?? '');
        setGoals(data.preferences?.goals ?? []);
        setEmergencyContactName(data.preferences?.emergencyContactName ?? '');
        setEmergencyContactPhone(data.preferences?.emergencyContactPhone ?? '');
        setWeeklyGoalSessions(data.preferences?.weeklyGoalSessions ?? 4);
        if (data.member?.dynamicQrToken) {
          setDynamicQrToken(data.member.dynamicQrToken);
          setQrExpiresAt(data.member.qrExpiresAt ?? null);
        } else if (data.member?.qrToken) {
          setDynamicQrToken(data.member.qrToken);
        }
      }
    } catch {
      toast.error('Không thể tải hồ sơ', 'Vui lòng thử tải lại trang.');
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshDynamicQr = useCallback(async () => {
    setRefreshingQr(true);
    try {
      const res = await apiClient.get<
        ApiResponse<{ qrToken: string; dynamicQrToken: string; qrExpiresAt: string; ttlSeconds: number }>
      >('/portal/qr-token');
      if (res.data.success) {
        setDynamicQrToken(res.data.data.dynamicQrToken);
        setQrExpiresAt(res.data.data.qrExpiresAt);
        setQrCountdown(res.data.data.ttlSeconds);
      }
    } catch {
      // Keep current QR token if transient error
    } finally {
      setRefreshingQr(false);
    }
  }, []);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  useRealtimeListener(['profile', 'checkins', 'payments'], () => {
    void apiClient
      .get<ApiResponse<ProfileResponse>>('/portal/profile', {
        headers: { 'x-bypass-cache': '1' },
      })
      .then((res) => {
        if (res.data.success) {
          setProfile(res.data.data);
        }
      })
      .catch(() => {});
  });

  useEffect(() => {
    if (!qrExpiresAt) return;
    const timer = window.setInterval(() => {
      const remain = Math.max(0, Math.ceil((new Date(qrExpiresAt).getTime() - Date.now()) / 1000));
      setQrCountdown(remain);
      if (remain <= 2) {
        void refreshDynamicQr();
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [qrExpiresAt, refreshDynamicQr]);

  const toggleGoal = (goal: string) => {
    setGoals((prev) =>
      prev.includes(goal) ? prev.filter((g) => g !== goal) : prev.length < 6 ? [...prev, goal] : prev
    );
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingAvatar(true);
    try {
      const uploadedUrl = await uploadImageFile(file, 'avatars');
      setAvatarUrl(uploadedUrl);
      const res = await apiClient.patch<ApiResponse<Pick<ProfileResponse, 'user' | 'member'>>>(
        '/portal/profile',
        {
          fullName: fullName.trim() || profile?.user.fullName || 'Hội viên FitCore',
          phone: phone.trim(),
          gender: gender || '',
          dateOfBirth: dateOfBirth || null,
          heightCm: heightCm.trim() ? Number(heightCm) : null,
          notes: notes.trim() || null,
          avatarUrl: uploadedUrl,
          goals,
          emergencyContactName: emergencyContactName.trim() || null,
          emergencyContactPhone: emergencyContactPhone.trim() || null,
          weeklyGoalSessions,
        }
      );
      if (res.data.success) {
        const updated = res.data.data;
        setProfile((prev) =>
          prev ? { ...prev, user: updated.user, member: updated.member ?? prev.member } : prev
        );
        void bootstrap();
        toast.success('Đã cập nhật ảnh đại diện!', 'Lễ tân sẽ thấy ảnh của bạn khi đối chiếu check-in.');
      }
    } catch (err) {
      toast.error('Tải ảnh thất bại', err instanceof Error ? err.message : 'Vui lòng thử lại.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (fullName.trim().length < 2) {
      toast.error('Dữ liệu chưa hợp lệ', 'Họ và tên phải có ít nhất 2 ký tự.');
      return;
    }
    setSavingProfile(true);
    try {
      const res = await apiClient.patch<
        ApiResponse<Pick<ProfileResponse, 'user' | 'member' | 'preferences'>>
      >('/portal/profile', {
        fullName: fullName.trim(),
        phone: phone.trim(),
        gender: gender || '',
        dateOfBirth: dateOfBirth || null,
        heightCm: heightCm.trim() ? Number(heightCm) : null,
        notes: notes.trim() || null,
        goals,
        emergencyContactName: emergencyContactName.trim() || null,
        emergencyContactPhone: emergencyContactPhone.trim() || null,
        weeklyGoalSessions,
      });
      if (res.data.success) {
        const updated = res.data.data;
        setProfile((prev) =>
          prev
            ? {
                ...prev,
                user: updated.user,
                member: updated.member ?? prev.member,
                preferences: updated.preferences ?? prev.preferences,
              }
            : prev
        );
        void bootstrap();
        toast.success('Đã cập nhật hồ sơ', 'Thông tin cá nhân, mục tiêu và liên hệ khẩn cấp đã được lưu.');
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể cập nhật hồ sơ.';
      toast.error('Lưu hồ sơ thất bại', msg);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSelfFreeze = async (subId: string) => {
    const cleanReason = freezeReason.trim() || 'Đi công tác / nghỉ phép tạm thời';
    if (cleanReason.length < 5) {
      toast.error('Lý do quá ngắn', 'Vui lòng nhập lý do bảo lưu tối thiểu 5 ký tự.');
      return;
    }
    const previous = profile;
    setBusySubId(subId);
    setFreezeTargetId(null);
    setFreezeReason('');
    setProfile((prev) =>
      prev
        ? {
            ...prev,
            memberships: (prev.memberships ?? []).map((m) =>
              m.id === subId
                ? { ...m, status: 'FROZEN', canFreeze: false, canUnfreeze: true }
                : m
            ),
          }
        : prev
    );
    try {
      await apiClient.post(`/portal/memberships/${subId}/freeze`, { reason: cleanReason });
      toast.success(
        'Đã tạm bảo lưu gói tập!',
        'Ngày sử dụng đã được đóng băng. Khi quay lại tập hãy bấm "Mở lại gói" để cộng bù ngày.'
      );
      void loadProfile();
    } catch (err) {
      if (previous) setProfile(previous);
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể tạm bảo lưu gói này.';
      toast.error('Bảo lưu thất bại', msg);
    } finally {
      setBusySubId(null);
    }
  };

  const handleSelfUnfreeze = async (subId: string) => {
    const previous = profile;
    setBusySubId(subId);
    setProfile((prev) =>
      prev
        ? {
            ...prev,
            memberships: (prev.memberships ?? []).map((m) =>
              m.id === subId
                ? { ...m, status: 'ACTIVE', canFreeze: true, canUnfreeze: false }
                : m
            ),
          }
        : prev
    );
    try {
      await apiClient.post(`/portal/memberships/${subId}/unfreeze`, {
        reason: 'Hội viên quay lại tập luyện',
      });
      toast.success(
        'Đã mở lại gói tập thành công!',
        'Hệ thống đã tự động cộng bù toàn bộ thời gian bảo lưu vào ngày hết hạn.'
      );
      void loadProfile();
    } catch (err) {
      if (previous) setProfile(previous);
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể mở lại gói tập.';
      toast.error('Mở lại gói thất bại', msg);
    } finally {
      setBusySubId(null);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.error('Mật khẩu chưa đạt yêu cầu', 'Mật khẩu mới phải có ít nhất 8 ký tự.');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error('Xác nhận chưa khớp', 'Mật khẩu xác nhận không khớp với mật khẩu mới.');
      return;
    }
    setSavingPassword(true);
    try {
      const res = await apiClient.post<ApiResponse<{ message: string }>>('/auth/change-password', {
        currentPassword,
        newPassword,
        otp: changePwOtp.trim() || undefined,
      });
      if (res.data.success) {
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setChangePwOtp('');
        toast.success('Đổi mật khẩu thành công', 'Mật khẩu mới đã được áp dụng cho tài khoản.');
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Đổi mật khẩu thất bại.';
      toast.error('Không thể đổi mật khẩu', msg);
    } finally {
      setSavingPassword(false);
    }
  };

  const exportCheckInsCsv = () => {
    const list = profile?.checkIns ?? [];
    if (list.length === 0) {
      toast.info('Chưa có dữ liệu', 'Bạn chưa có lượt check-in nào để xuất file.');
      return;
    }
    const header = ['Thoi gian', 'Chi nhanh', 'Phuong thuc', 'Ghi chu'];
    const rows = list.map((c) => [
      new Date(c.createdAt).toLocaleString('vi-VN'),
      c.branchName,
      c.method,
      (c.note || 'Check-in thành công').replace(/,/g, ';'),
    ]);
    const csv = '\uFEFF' + [header, ...rows].map((r) => r.map((v) => `"${v}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `fitcore-checkins-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    toast.success('Đã xuất file CSV nhật ký check-in!');
  };

  const copyQrToken = () => {
    const token = dynamicQrToken || profile?.member?.qrToken;
    if (!token || typeof navigator === 'undefined' || !navigator.clipboard) return;
    void navigator.clipboard.writeText(token);
    setCopiedQr(true);
    toast.info('Đã sao chép mã QR động (hiệu lực 60s)', token);
    window.setTimeout(() => setCopiedQr(false), 2000);
  };

  const activeQrValue = dynamicQrToken || profile?.member?.qrToken || '';
  const qrImageUrl = activeQrValue
    ? `https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=8&data=${encodeURIComponent(activeQrValue)}`
    : '';
  const qrProgressPct = Math.min(100, Math.max(0, Math.round((qrCountdown / 60) * 100)));
  const bmiInfo = computeBmiInfo(heightCm ? Number(heightCm) : null, profile?.latestWeightKg ?? null);
  const memberships = profile?.memberships ?? [];
  const checkIns = profile?.checkIns ?? [];

  const filteredCheckIns = useMemo(() => {
    const q = checkInSearch.trim().toLowerCase();
    if (!q) return checkIns;
    return checkIns.filter(
      (c) =>
        c.branchName.toLowerCase().includes(q) ||
        c.method.toLowerCase().includes(q) ||
        (c.note ?? '').toLowerCase().includes(q)
    );
  }, [checkIns, checkInSearch]);

  const thisMonthCheckIns = useMemo(() => {
    const now = new Date();
    return checkIns.filter((c) => {
      const d = new Date(c.createdAt);
      return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
    }).length;
  }, [checkIns]);

  return (
    <div className="flex flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b-2 border-[#0A0A0A] bg-white px-6 py-4">
        <div>
          <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#FF5500]">
            MEMBER PORTAL / TRUNG TÂM QUẢN LÝ CÁ NHÂN 360°
          </p>
          <h1 className="text-2xl font-extrabold uppercase tracking-tight text-[#0A0A0A]">
            HỒ SƠ CÁ NHÂN &amp; CHECK-IN
          </h1>
        </div>
        <div className="flex items-center gap-2.5 text-xs">
          <span className="border-2 border-[#0A0A0A] bg-[#059669] px-3 py-1.5 font-mono font-extrabold uppercase text-white">
            {profile?.member?.status ?? 'ACTIVE'}
          </span>
          <NotificationBell variant="light" viewport="desktop-only" />
        </div>
      </header>

      <main className="space-y-6 p-6">
        {loading ? (
          <div className="border border-slate-300 bg-white p-8 text-xs font-bold uppercase tracking-widest text-slate-500">
            ĐANG TẢI THÔNG TIN HỒ SƠ...
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
            {/* LEFT STICKY COLUMN: Electronic Member Pass, Dynamic 60s QR & Quick Fitness Badges */}
            <section className="flex flex-col justify-between border-2 border-[#0A0A0A] bg-[#0A0A0A] p-6 text-white shadow-[5px_5px_0px_#FF5500] lg:sticky lg:top-6 lg:col-span-5">
              <div>
                <div className="flex items-center justify-between border-b border-[#262626] pb-4">
                  <div className="flex items-center gap-2">
                    <QrCode className="h-4 w-4 text-[#FF5500]" />
                    <span className="text-xs font-extrabold uppercase tracking-widest text-[#FF5500]">
                      THẺ HỘI VIÊN ĐIỆN TỬ
                    </span>
                  </div>
                  <span className="font-mono text-[11px] font-bold text-zinc-400">
                    {profile?.member?.homeBranch?.code ?? 'FITCORE'}
                  </span>
                </div>

                <div className="my-5 flex flex-col items-center bg-white p-5">
                  {qrImageUrl ? (
                    <img
                      src={qrImageUrl}
                      alt={`QR Check-in ${activeQrValue}`}
                      className="h-52 w-52 object-contain"
                    />
                  ) : (
                    <div className="flex h-52 w-52 items-center justify-center bg-[#F5F5F7] text-xs font-bold text-zinc-400">
                      CHƯA CÓ MÃ QR
                    </div>
                  )}
                  <div className="mt-3 w-full">
                    <div className="flex items-center justify-between text-[10px] font-extrabold uppercase text-[#0A0A0A]">
                      <span>MÃ QR ĐỘNG CHỐNG CHỤP MÀN HÌNH</span>
                      <span className="font-mono text-[#FF5500]">{qrCountdown}s</span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full bg-slate-200">
                      <div
                        className="h-full bg-[#FF5500] transition-all duration-1000"
                        style={{ width: `${qrProgressPct}%` }}
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFullscreenQr(true)}
                    className="mt-3 inline-flex w-full items-center justify-center gap-1.5 border border-[#0A0A0A] bg-[#0A0A0A] py-2 text-[10px] font-extrabold uppercase tracking-wider text-white transition hover:bg-[#2563EB] hover:border-[#2563EB]"
                  >
                    <Maximize2 className="h-3.5 w-3.5" /> PHÓNG TO QUÉT TẠI CỔNG (GATE MODE)
                  </button>
                </div>

                {/* Member Face-Match Avatar Upload */}
                <div className="mb-4 flex items-center gap-3.5 border border-[#262626] bg-[#161616] p-3">
                  {avatarUrl ? (
                    <img
                      src={avatarUrl}
                      alt={profile?.user.fullName ?? 'Avatar'}
                      loading="lazy"
                      decoding="async"
                      className="h-14 w-14 shrink-0 border-2 border-[#FF5500] object-cover"
                    />
                  ) : (
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center bg-[#FF5500] text-lg font-extrabold text-white">
                      {(profile?.user.fullName ?? 'FC').slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-bold uppercase text-white">
                      ẢNH ĐỐI CHIẾU KHUÔN MẶT
                    </p>
                    <p className="text-[10px] text-zinc-400">JPG / PNG / WEBP tối đa 2MB</p>
                    <label className="mt-1.5 inline-flex cursor-pointer items-center gap-1.5 border border-[#FF5500] px-2.5 py-1 text-[10px] font-extrabold uppercase text-[#FF5500] transition hover:bg-[#FF5500] hover:text-white">
                      <Camera className="h-3 w-3" />
                      <span>{uploadingAvatar ? 'ĐANG TẢI...' : 'TẢI ẢNH ĐẠI DIỆN'}</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        disabled={uploadingAvatar}
                        onChange={(e) => void handleAvatarUpload(e)}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                {/* Quick Profile Metadata + BMI & Goal Chips */}
                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between border-b border-[#262626] py-2">
                    <span className="text-zinc-400">Hội viên</span>
                    <span className="font-bold uppercase">{profile?.user.fullName}</span>
                  </div>
                  <div className="flex items-center justify-between border-b border-[#262626] py-2">
                    <span className="text-zinc-400">Email</span>
                    <span className="font-mono">{profile?.user.email}</span>
                  </div>
                  <div className="flex items-center justify-between border-b border-[#262626] py-2">
                    <span className="text-zinc-400">Chi nhánh chính</span>
                    <span className="font-semibold">
                      {profile?.member?.homeBranch?.name ?? 'FitCore Studio'}
                    </span>
                  </div>
                  {bmiInfo && (
                    <div className="flex items-center justify-between border-b border-[#262626] py-2">
                      <span className="text-zinc-400">Chỉ số BMI hiện tại</span>
                      <span className="font-mono font-extrabold text-[#10B981]">
                        {bmiInfo.bmi} • {bmiInfo.label}
                      </span>
                    </div>
                  )}
                </div>

                {goals.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {goals.map((g) => (
                      <span
                        key={g}
                        className="border border-[#FF5500]/50 bg-[#161616] px-2 py-0.5 text-[10px] font-extrabold uppercase text-[#FF5500]"
                      >
                        #{g}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {activeQrValue && (
                <div className="mt-5 grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={copyQrToken}
                    className="col-span-2 flex items-center justify-center gap-2 bg-[#FF5500] py-3 font-mono text-[11px] font-extrabold uppercase tracking-wider text-white transition hover:bg-[#E04B00]"
                  >
                    {copiedQr ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    <span className="truncate">
                      {copiedQr ? 'ĐÃ SAO CHÉP MÃ' : 'SAO CHÉP QR ĐỘNG'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={refreshingQr}
                    onClick={() => void refreshDynamicQr()}
                    className="flex items-center justify-center gap-1.5 border border-[#262626] bg-[#161616] py-3 text-[11px] font-extrabold uppercase text-white transition hover:border-[#FF5500] disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${refreshingQr ? 'animate-spin' : ''}`} />
                    <span>ĐỔI MÃ</span>
                  </button>
                </div>
              )}
            </section>

            {/* RIGHT COLUMN: 4-Tab Personal Management Workspace */}
            <div className="space-y-5 lg:col-span-7">
              {/* 4 Sharp 0px Tabs */}
              <div className="grid grid-cols-2 border-2 border-[#0A0A0A] bg-white text-[11px] font-extrabold uppercase sm:grid-cols-4">
                {(
                  [
                    { id: 'PROFILE', label: 'HỒ SƠ & THỂ CHẤT', icon: UserCheck },
                    { id: 'MEMBERSHIPS', label: `GÓI & BẢO LƯU (${memberships.length})`, icon: Package },
                    { id: 'SECURITY', label: 'BẢO MẬT', icon: KeyRound },
                    { id: 'CHECKINS', label: `CHECK-IN (${checkIns.length})`, icon: ShieldCheck },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    className={`flex items-center justify-center gap-1.5 border-b border-r border-slate-200 px-2.5 py-3.5 text-center transition last:border-r-0 sm:border-b-0 ${
                      activeTab === t.id
                        ? 'bg-[#0A0A0A] text-white'
                        : 'text-slate-700 hover:bg-[#F1F5F9]'
                    }`}
                  >
                    <t.icon
                      className={`h-3.5 w-3.5 shrink-0 ${
                        activeTab === t.id ? 'text-[#FF5500]' : 'text-slate-500'
                      }`}
                    />
                    <span className="truncate">{t.label}</span>
                  </button>
                ))}
              </div>

              {/* TAB 1: PERSONAL PROFILE, GOALS & EMERGENCY CONTACT */}
              {activeTab === 'PROFILE' && (
                <form
                  onSubmit={(e) => void handleSaveProfile(e)}
                  className="fc-card border-t-[4px] border-t-[#FF5500] p-6"
                >
                  <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                    <div className="flex items-center gap-2">
                      <UserCheck className="h-4 w-4 text-[#FF5500]" />
                      <h2 className="text-base font-extrabold uppercase tracking-tight">
                        THÔNG TIN CÁ NHÂN &amp; MỤC TIÊU TẬP LUYỆN
                      </h2>
                    </div>
                    {bmiInfo && (
                      <span className={`px-2 py-0.5 font-mono text-[10px] font-extrabold ${bmiInfo.badgeCls}`}>
                        BMI {bmiInfo.bmi} ({bmiInfo.label})
                      </span>
                    )}
                  </div>

                  <div className="mt-5 grid gap-4 text-xs sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block font-bold uppercase text-slate-600">
                        Họ và tên *
                      </label>
                      <input
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        required
                        className="w-full border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#0A0A0A]"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block font-bold uppercase text-slate-600">
                        Số điện thoại
                      </label>
                      <input
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="0901234567"
                        className="w-full border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#0A0A0A]"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block font-bold uppercase text-slate-600">
                        Giới tính
                      </label>
                      <select
                        value={gender}
                        onChange={(e) => setGender(e.target.value)}
                        className="w-full border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#0A0A0A]"
                      >
                        <option value="">— Chưa chọn —</option>
                        <option value="MALE">Nam</option>
                        <option value="FEMALE">Nữ</option>
                        <option value="OTHER">Khác</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1.5 block font-bold uppercase text-slate-600">
                        Ngày sinh
                      </label>
                      <input
                        type="date"
                        value={dateOfBirth}
                        onChange={(e) => setDateOfBirth(e.target.value)}
                        className="w-full border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#0A0A0A]"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block font-bold uppercase text-slate-600">
                        Chiều cao (cm — tính chuẩn BMI)
                      </label>
                      <input
                        type="number"
                        min={100}
                        max={250}
                        step={0.5}
                        value={heightCm}
                        onChange={(e) => setHeightCm(e.target.value)}
                        placeholder="VD: 175"
                        className="w-full border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm outline-none focus:border-[#0A0A0A]"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block font-bold uppercase text-slate-600">
                        Mục tiêu số buổi tập / tuần
                      </label>
                      <select
                        value={weeklyGoalSessions}
                        onChange={(e) => setWeeklyGoalSessions(Number(e.target.value))}
                        className="w-full border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-bold outline-none focus:border-[#0A0A0A]"
                      >
                        {[2, 3, 4, 5, 6, 7].map((n) => (
                          <option key={n} value={n}>
                            {n} buổi / tuần
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Fitness Goal Chips */}
                    <div className="sm:col-span-2">
                      <label className="mb-2 flex items-center gap-1.5 font-bold uppercase text-slate-600">
                        <Target className="h-3.5 w-3.5 text-[#FF5500]" />
                        Mục tiêu tập luyện cá nhân (chọn nhanh)
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {FITNESS_GOAL_OPTIONS.map((goal) => {
                          const selected = goals.includes(goal);
                          return (
                            <button
                              key={goal}
                              type="button"
                              onClick={() => toggleGoal(goal)}
                              className={`border px-3 py-1.5 text-[11px] font-extrabold uppercase transition ${
                                selected
                                  ? 'border-[#FF5500] bg-[#FF5500] text-white'
                                  : 'border-slate-300 bg-[#F8FAFC] text-slate-700 hover:border-[#0A0A0A]'
                              }`}
                            >
                              {selected ? '✓ ' : '+ '}
                              {goal}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Emergency Contact Box */}
                    <div className="border border-slate-200 bg-[#F8FAFC] p-4 sm:col-span-2">
                      <p className="mb-3 flex items-center gap-1.5 text-[11px] font-extrabold uppercase text-[#2563EB]">
                        <PhoneCall className="h-3.5 w-3.5" /> Liên hệ khẩn cấp (dùng khi tập nặng / sự cố sức khỏe)
                      </p>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <input
                          value={emergencyContactName}
                          onChange={(e) => setEmergencyContactName(e.target.value)}
                          placeholder="Họ tên người thân (VD: Nguyễn Văn A)"
                          className="w-full border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-[#0A0A0A]"
                        />
                        <input
                          value={emergencyContactPhone}
                          onChange={(e) => setEmergencyContactPhone(e.target.value)}
                          placeholder="Số điện thoại khẩn cấp (VD: 0909123456)"
                          className="w-full border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-[#0A0A0A]"
                        />
                      </div>
                    </div>

                    <div className="sm:col-span-2">
                      <label className="mb-1.5 block font-bold uppercase text-slate-600">
                        Mục tiêu &amp; Ghi chú sức khỏe (cho HLV tham khảo)
                      </label>
                      <textarea
                        rows={3}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="VD: Mục tiêu tăng cơ, tiền sử đau khớp gối nhẹ..."
                        className="w-full border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#0A0A0A]"
                      />
                    </div>
                  </div>

                  <div className="mt-5 flex justify-end">
                    <button
                      type="submit"
                      disabled={savingProfile}
                      className="bg-[#0A0A0A] px-6 py-3 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-[#FF5500] disabled:opacity-50"
                    >
                      {savingProfile ? 'ĐANG LƯU...' : 'LƯU THAY ĐỔI'}
                    </button>
                  </div>
                </form>
              )}

              {/* TAB 2: SELF-SERVICE MEMBERSHIPS & FREEZE / UNFREEZE */}
              {activeTab === 'MEMBERSHIPS' && (
                <section className="fc-card border-t-[4px] border-t-[#2563EB] p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                    <div className="flex items-center gap-2">
                      <Package className="h-4 w-4 text-[#2563EB]" />
                      <h2 className="text-base font-extrabold uppercase tracking-tight">
                        GÓI TẬP CỦA TÔI &amp; TỰ BẢO LƯU ({memberships.length})
                      </h2>
                    </div>
                    <Link
                      href="/memberships"
                      className="bg-[#FF5500] px-3 py-1.5 text-[10px] font-extrabold uppercase text-white hover:bg-[#E04B00]"
                    >
                      + MUA / GIA HẠN GÓI
                    </Link>
                  </div>

                  <p className="mt-3 border-l-[3px] border-[#2563EB] bg-[#EFF6FF] p-3 text-xs text-slate-700">
                    Các gói từ <strong>30 ngày trở lên</strong> (Tháng / Quý / Năm / PT 12 buổi) được
                    hỗ trợ <strong>Tự Tạm Bảo Lưu (Freeze)</strong> khi bận công tác và{' '}
                    <strong>tự động cộng bù ngày</strong> ngay khi bạn mở lại gói.
                  </p>

                  {memberships.length === 0 ? (
                    <div className="mt-4 border border-dashed border-slate-300 bg-[#F8FAFC] p-8 text-center text-xs text-slate-600">
                      Bạn chưa đăng ký gói tập nào.
                    </div>
                  ) : (
                    <div className="mt-4 space-y-3.5">
                      {memberships.map((m) => (
                        <div
                          key={m.id}
                          className={`border p-4 text-xs ${
                            m.status === 'ACTIVE'
                              ? 'border-[#0A0A0A] bg-white'
                              : m.status === 'FROZEN'
                                ? 'border-[#2563EB] bg-[#EFF6FF]/60'
                                : 'border-slate-200 bg-slate-50 opacity-80'
                          }`}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`px-2 py-0.5 text-[10px] font-extrabold uppercase text-white ${
                                    m.status === 'ACTIVE'
                                      ? 'bg-[#059669]'
                                      : m.status === 'FROZEN'
                                        ? 'bg-[#2563EB]'
                                        : 'bg-slate-500'
                                  }`}
                                >
                                  {m.status === 'ACTIVE'
                                    ? 'ĐANG HOẠT ĐỘNG'
                                    : m.status === 'FROZEN'
                                      ? 'ĐANG BẢO LƯU'
                                      : m.status}
                                </span>
                                <span className="bg-[#0A0A0A] px-2 py-0.5 font-mono text-[10px] font-bold text-[#FF5500]">
                                  {m.planType}
                                </span>
                              </div>
                              <h3 className="mt-2 text-sm font-extrabold uppercase text-[#0A0A0A]">
                                {m.planName}
                              </h3>
                              <p className="mt-1 font-mono text-[11px] text-slate-600">
                                {new Date(m.startDate).toLocaleDateString('vi-VN')} →{' '}
                                {m.endDate ? new Date(m.endDate).toLocaleDateString('vi-VN') : 'Không giới hạn'}
                                {m.daysLeft !== null && ` • Còn ${m.daysLeft} ngày`}
                                {m.sessionsLeft !== null && ` • Còn ${m.sessionsLeft} buổi`}
                              </p>
                            </div>

                            <div className="flex flex-wrap gap-2">
                              {m.canFreeze && (
                                <button
                                  type="button"
                                  disabled={busySubId === m.id}
                                  onClick={() =>
                                    setFreezeTargetId((cur) => (cur === m.id ? null : m.id))
                                  }
                                  className="inline-flex items-center gap-1.5 border border-[#2563EB] bg-white px-3 py-2 text-[10px] font-extrabold uppercase text-[#2563EB] transition hover:bg-[#2563EB] hover:text-white"
                                >
                                  <Snowflake className="h-3.5 w-3.5" /> TẠM BẢO LƯU
                                </button>
                              )}
                              {m.canUnfreeze && (
                                <button
                                  type="button"
                                  disabled={busySubId === m.id}
                                  onClick={() => void handleSelfUnfreeze(m.id)}
                                  className="inline-flex items-center gap-1.5 bg-[#059669] px-3.5 py-2 text-[10px] font-extrabold uppercase text-white transition hover:bg-[#047857] disabled:opacity-50"
                                >
                                  <PlayCircle className="h-3.5 w-3.5" />
                                  {busySubId === m.id ? 'ĐANG MỞ LẠI...' : 'MỞ LẠI GÓI (+CỘNG BÙ NGÀY)'}
                                </button>
                              )}
                            </div>
                          </div>

                          {freezeTargetId === m.id && (
                            <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-200 pt-3">
                              <input
                                value={freezeReason}
                                onChange={(e) => setFreezeReason(e.target.value)}
                                placeholder="Nhập lý do bảo lưu (VD: Đi công tác 2 tuần)..."
                                className="min-w-[220px] flex-1 border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-[#0A0A0A]"
                              />
                              <button
                                type="button"
                                disabled={busySubId === m.id}
                                onClick={() => void handleSelfFreeze(m.id)}
                                className="bg-[#2563EB] px-4 py-2 text-[11px] font-extrabold uppercase text-white hover:bg-[#1D4ED8] disabled:opacity-50"
                              >
                                {busySubId === m.id ? 'ĐANG XỬ LÝ...' : 'XÁC NHẬN BẢO LƯU'}
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* TAB 3: ACCOUNT SECURITY & PASSWORD STRENGTH */}
              {activeTab === 'SECURITY' && (
                <form
                  onSubmit={(e) => void handleChangePassword(e)}
                  className="fc-card border-t-[4px] border-t-[#D97706] p-6"
                >
                  <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
                    <KeyRound className="h-4 w-4 text-[#D97706]" />
                    <h2 className="text-base font-extrabold uppercase tracking-tight">
                      BẢO MẬT &amp; ĐỔI MẬT KHẨU TÀI KHOẢN
                    </h2>
                  </div>

                  <div className="mt-4 border-l-[3px] border-[#059669] bg-[#ECFDF5] p-3 text-xs text-slate-700">
                    Tài khoản đang sử dụng <strong>QR Động đổi mã mỗi 60 giây</strong> và xác thực
                    JWT đa lớp. Khuyến nghị dùng mật khẩu có chữ hoa, chữ thường, số và ký tự đặc biệt.
                  </div>

                  <div className="mt-5 space-y-4">
                    <PasswordField
                      label="Mật khẩu hiện tại *"
                      value={currentPassword}
                      onChange={setCurrentPassword}
                    />
                    <PasswordField
                      label="Mật khẩu mới (≥ 8 ký tự) *"
                      value={newPassword}
                      onChange={setNewPassword}
                      minLength={8}
                      showStrengthMeter
                    />
                    <PasswordField
                      label="Xác nhận mật khẩu mới *"
                      value={confirmPassword}
                      onChange={setConfirmPassword}
                      minLength={8}
                    />
                    <ChangePasswordOtpField
                      email={profile?.user.email}
                      otp={changePwOtp}
                      onOtpChange={setChangePwOtp}
                      disabled={savingPassword}
                    />
                  </div>

                  <div className="mt-5 flex justify-end">
                    <button
                      type="submit"
                      disabled={savingPassword}
                      className="bg-[#FF5500] px-6 py-3 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-[#E04B00] disabled:opacity-50"
                    >
                      {savingPassword ? 'ĐANG CẬP NHẬT...' : 'CẬP NHẬT MẬT KHẨU'}
                    </button>
                  </div>
                </form>
              )}

              {/* TAB 4: CHECK-IN LOGBOOK + SEARCH + PERSONAL CSV EXPORT */}
              {activeTab === 'CHECKINS' && (
                <section className="fc-card border-t-[4px] border-t-[#059669] p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="h-4 w-4 text-[#059669]" />
                      <h2 className="text-base font-extrabold uppercase tracking-tight">
                        LỊCH SỬ CHECK-IN ({checkIns.length})
                      </h2>
                      <span className="bg-[#059669]/12 px-2 py-0.5 font-mono text-[10px] font-extrabold text-[#059669]">
                        THÁNG NÀY: {thisMonthCheckIns} BUỔI
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={exportCheckInsCsv}
                      className="inline-flex items-center gap-1.5 border border-[#0A0A0A] bg-white px-3 py-1.5 text-[10px] font-extrabold uppercase text-[#0A0A0A] transition hover:bg-[#0A0A0A] hover:text-white"
                    >
                      <Download className="h-3.5 w-3.5" /> XUẤT CSV CÁ NHÂN
                    </button>
                  </div>

                  <div className="relative mt-4">
                    <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <input
                      value={checkInSearch}
                      onChange={(e) => setCheckInSearch(e.target.value)}
                      placeholder="Lọc theo chi nhánh, phương thức QR hoặc ghi chú..."
                      className="w-full border border-slate-300 bg-[#F8FAFC] py-2 pl-9 pr-3 text-xs outline-none focus:border-[#0A0A0A]"
                    />
                  </div>

                  {filteredCheckIns.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-500">
                      Chưa có lượt check-in nào phù hợp. Hãy quét mã QR bên trái tại quầy Lễ tân khi đến tập!
                    </p>
                  ) : (
                    <div className="mt-4 overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                            <th className="py-2.5 pr-4">Thời gian</th>
                            <th className="py-2.5 pr-4">Chi nhánh</th>
                            <th className="py-2.5 pr-4">Phương thức</th>
                            <th className="py-2.5">Ghi chú</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {filteredCheckIns.map((c) => (
                            <tr key={c.id} className="hover:bg-slate-50">
                              <td className="py-3 pr-4 font-mono font-semibold text-[#0A0A0A]">
                                {new Date(c.createdAt).toLocaleString('vi-VN')}
                              </td>
                              <td className="py-3 pr-4 font-bold">{c.branchName}</td>
                              <td className="py-3 pr-4">
                                <span className="bg-[#059669] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-white">
                                  {c.method}
                                </span>
                              </td>
                              <td className="py-3 text-slate-600">{c.note || 'Check-in thành công'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Fullscreen High-Contrast Gate Pass Modal */}
      {fullscreenQr && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0A0A0A]/95 p-6 text-white"
          onClick={() => setFullscreenQr(false)}
        >
          <div
            className="w-full max-w-sm border-2 border-[#FF5500] bg-white p-6 text-center text-[#0A0A0A]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <span className="font-mono text-xs font-extrabold uppercase text-[#FF5500]">
                FITCORE GATE PASS • {qrCountdown}s
              </span>
              <button
                type="button"
                aria-label="Đóng chế độ toàn màn hình"
                onClick={() => setFullscreenQr(false)}
                className="flex h-8 w-8 items-center justify-center bg-[#0A0A0A] text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="my-5 flex justify-center">
              {qrImageUrl && (
                <img
                  src={qrImageUrl}
                  alt={`QR Gate Pass ${activeQrValue}`}
                  className="h-72 w-72 object-contain"
                />
              )}
            </div>
            <p className="text-base font-extrabold uppercase">{profile?.user.fullName}</p>
            <p className="mt-1 font-mono text-xs text-slate-500">
              {profile?.member?.homeBranch?.name ?? 'FitCore Studio'}
            </p>
            <div className="mt-4 h-2 w-full bg-slate-200">
              <div
                className="h-full bg-[#FF5500] transition-all duration-1000"
                style={{ width: `${qrProgressPct}%` }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
