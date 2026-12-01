'use client';

import { useEffect, useState } from 'react';
import { Check, Copy, KeyRound, QrCode, ShieldCheck, UserCheck } from 'lucide-react';
import type { ApiResponse } from '@gympilot/shared';
import { apiClient } from '@/lib/api';
import { useAuthStore } from '@/lib/auth-store';
import { toast } from '@/lib/toast';

interface CheckInItem {
  id: string;
  method: string;
  branchName: string;
  note: string | null;
  createdAt: string;
}

interface ProfileResponse {
  user: {
    id: string;
    fullName: string;
    email: string;
    phone: string | null;
    role: string;
  };
  member: {
    id: string;
    qrToken: string;
    dateOfBirth: string | null;
    gender: string | null;
    notes: string | null;
    status: string;
    joinedAt: string;
    homeBranch: { id: string; code: string; name: string; address: string | null } | null;
  } | null;
  checkIns: CheckInItem[];
}

export default function MemberProfilePage() {
  const { bootstrap } = useAuthStore();
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<ProfileResponse | null>(null);

  // Profile form state
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [gender, setGender] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [notes, setNotes] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  // Password form state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [copiedQr, setCopiedQr] = useState(false);

  useEffect(() => {
    void apiClient
      .get<ApiResponse<ProfileResponse>>('/portal/profile')
      .then((res) => {
        if (res.data.success) {
          const data = res.data.data;
          setProfile(data);
          setFullName(data.user.fullName);
          setPhone(data.user.phone ?? '');
          setGender(data.member?.gender ?? '');
          setDateOfBirth(data.member?.dateOfBirth ?? '');
          setNotes(data.member?.notes ?? '');
        }
      })
      .catch(() => {
        toast.error('Không thể tải hồ sơ', 'Vui lòng thử tải lại trang.');
      })
      .finally(() => setLoading(false));
  }, []);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (fullName.trim().length < 2) {
      toast.error('Dữ liệu chưa hợp lệ', 'Họ và tên phải có ít nhất 2 ký tự.');
      return;
    }
    setSavingProfile(true);
    try {
      const res = await apiClient.patch<ApiResponse<Pick<ProfileResponse, 'user' | 'member'>>>(
        '/portal/profile',
        {
          fullName: fullName.trim(),
          phone: phone.trim(),
          gender: gender || '',
          dateOfBirth: dateOfBirth || null,
          notes: notes.trim() || null,
        }
      );
      if (res.data.success) {
        const updated = res.data.data;
        setProfile((prev) =>
          prev
            ? {
                ...prev,
                user: updated.user,
                member: updated.member ?? prev.member,
              }
            : prev
        );
        void bootstrap();
        toast.success('Đã cập nhật hồ sơ', 'Thông tin cá nhân của bạn đã được lưu.');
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
      });
      if (res.data.success) {
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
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

  const copyQrToken = () => {
    const token = profile?.member?.qrToken;
    if (!token || typeof navigator === 'undefined' || !navigator.clipboard) return;
    void navigator.clipboard.writeText(token);
    setCopiedQr(true);
    toast.info('Đã sao chép mã QR Check-in', token);
    window.setTimeout(() => setCopiedQr(false), 2000);
  };

  const qrToken = profile?.member?.qrToken ?? '';
  const qrImageUrl = qrToken
    ? `https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=8&data=${encodeURIComponent(qrToken)}`
    : '';

  return (
    <div className="flex flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E4E4E7] bg-white px-6 py-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            MEMBER PORTAL / HỒ SƠ &amp; THẺ QR
          </p>
          <h1 className="text-2xl font-extrabold uppercase tracking-tight">
            HỒ SƠ CÁ NHÂN &amp; CHECK-IN
          </h1>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="border border-[#0A0A0A] bg-[#0A0A0A] px-3 py-1.5 font-mono font-bold uppercase text-white">
            {profile?.member?.status ?? 'ACTIVE'}
          </span>
        </div>
      </header>

      <main className="space-y-6 p-6">
        {loading ? (
          <div className="border border-[#E4E4E7] bg-white p-8 text-xs font-bold uppercase tracking-widest text-zinc-400">
            ĐANG TẢI THÔNG TIN HỒ SƠ...
          </div>
        ) : (
          <>
            <div className="grid gap-6 lg:grid-cols-12">
              {/* Left: Scannable QR Check-in Card */}
              <section className="flex flex-col justify-between border border-[#0A0A0A] bg-[#0A0A0A] p-6 text-white lg:col-span-5">
                <div>
                  <div className="flex items-center justify-between border-b border-[#262626] pb-4">
                    <div className="flex items-center gap-2">
                      <QrCode className="h-4 w-4 text-[#FF5500]" />
                      <span className="text-xs font-extrabold uppercase tracking-widest text-[#FF5500]">
                        THẺ HỘI VIÊN ĐIỆN TỬ
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-zinc-400">
                      {profile?.member?.homeBranch?.code ?? 'FITCORE'}
                    </span>
                  </div>

                  <div className="my-6 flex flex-col items-center bg-white p-5">
                    {qrImageUrl ? (
                      <img
                        src={qrImageUrl}
                        alt={`QR Check-in ${qrToken}`}
                        className="h-52 w-52 object-contain"
                      />
                    ) : (
                      <div className="flex h-52 w-52 items-center justify-center bg-[#F5F5F7] text-xs font-bold text-zinc-400">
                        CHƯA CÓ MÃ QR
                      </div>
                    )}
                    <p className="mt-3 text-[11px] font-semibold text-zinc-500">
                      Đưa mã này tại quầy Lễ tân để check-in vào phòng tập
                    </p>
                  </div>

                  <div className="space-y-2 text-xs">
                    <div className="flex items-center justify-between border-b border-[#262626] py-2">
                      <span className="text-zinc-400">Hội viên</span>
                      <span className="font-bold uppercase">{profile?.user.fullName}</span>
                    </div>
                    <div className="flex items-center justify-between border-b border-[#262626] py-2">
                      <span className="text-zinc-400">Email</span>
                      <span className="font-mono">{profile?.user.email}</span>
                    </div>
                    <div className="flex items-center justify-between py-2">
                      <span className="text-zinc-400">Chi nhánh chính</span>
                      <span className="font-semibold">
                        {profile?.member?.homeBranch?.name ?? 'FitCore Studio'}
                      </span>
                    </div>
                  </div>
                </div>

                {qrToken && (
                  <button
                    type="button"
                    onClick={copyQrToken}
                    className="mt-5 flex w-full items-center justify-center gap-2 bg-[#FF5500] py-3 font-mono text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-[#E04B00]"
                  >
                    {copiedQr ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    <span>{copiedQr ? 'ĐÃ SAO CHÉP MÃ' : `MÃ QR: ${qrToken}`}</span>
                  </button>
                )}
              </section>

              {/* Right: Edit Profile & Change Password */}
              <div className="space-y-6 lg:col-span-7">
                <form
                  onSubmit={(e) => void handleSaveProfile(e)}
                  className="border border-[#E4E4E7] bg-white p-6"
                >
                  <div className="flex items-center gap-2 border-b border-[#E4E4E7] pb-3">
                    <UserCheck className="h-4 w-4 text-[#FF5500]" />
                    <h2 className="text-base font-extrabold uppercase tracking-tight">
                      THÔNG TIN CÁ NHÂN
                    </h2>
                  </div>

                  <div className="mt-5 grid gap-4 text-xs sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block font-bold uppercase text-zinc-600">
                        Họ và tên *
                      </label>
                      <input
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        required
                        className="w-full border border-[#E4E4E7] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#0A0A0A]"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block font-bold uppercase text-zinc-600">
                        Số điện thoại
                      </label>
                      <input
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="0901234567"
                        className="w-full border border-[#E4E4E7] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#0A0A0A]"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block font-bold uppercase text-zinc-600">
                        Giới tính
                      </label>
                      <select
                        value={gender}
                        onChange={(e) => setGender(e.target.value)}
                        className="w-full border border-[#E4E4E7] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#0A0A0A]"
                      >
                        <option value="">— Chưa chọn —</option>
                        <option value="MALE">Nam</option>
                        <option value="FEMALE">Nữ</option>
                        <option value="OTHER">Khác</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1.5 block font-bold uppercase text-zinc-600">
                        Ngày sinh
                      </label>
                      <input
                        type="date"
                        value={dateOfBirth}
                        onChange={(e) => setDateOfBirth(e.target.value)}
                        className="w-full border border-[#E4E4E7] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#0A0A0A]"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-1.5 block font-bold uppercase text-zinc-600">
                        Mục tiêu &amp; Ghi chú sức khỏe (cho HLV tham khảo)
                      </label>
                      <textarea
                        rows={3}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="VD: Mục tiêu tăng cơ, tiền sử đau khớp gối nhẹ..."
                        className="w-full border border-[#E4E4E7] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#0A0A0A]"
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

                <form
                  onSubmit={(e) => void handleChangePassword(e)}
                  className="border border-[#E4E4E7] bg-white p-6"
                >
                  <div className="flex items-center gap-2 border-b border-[#E4E4E7] pb-3">
                    <KeyRound className="h-4 w-4 text-[#FF5500]" />
                    <h2 className="text-base font-extrabold uppercase tracking-tight">
                      BẢO MẬT &amp; ĐỔI MẬT KHẨU
                    </h2>
                  </div>

                  <div className="mt-5 grid gap-4 text-xs sm:grid-cols-3">
                    <div>
                      <label className="mb-1.5 block font-bold uppercase text-zinc-600">
                        Mật khẩu hiện tại *
                      </label>
                      <input
                        type="password"
                        required
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full border border-[#E4E4E7] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#0A0A0A]"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block font-bold uppercase text-zinc-600">
                        Mật khẩu mới (≥ 8 ký tự) *
                      </label>
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full border border-[#E4E4E7] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#0A0A0A]"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block font-bold uppercase text-zinc-600">
                        Xác nhận mật khẩu mới *
                      </label>
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full border border-[#E4E4E7] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#0A0A0A]"
                      />
                    </div>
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
              </div>
            </div>

            {/* Bottom: Check-in History Table */}
            <section className="border border-[#E4E4E7] bg-white p-6">
              <div className="flex items-center justify-between border-b border-[#E4E4E7] pb-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-[#FF5500]" />
                  <h2 className="text-base font-extrabold uppercase tracking-tight">
                    LỊCH SỬ CHECK-IN PHÒNG TẬP ({profile?.checkIns.length ?? 0})
                  </h2>
                </div>
              </div>

              {(profile?.checkIns.length ?? 0) === 0 ? (
                <p className="py-6 text-xs text-zinc-500">
                  Bạn chưa có lượt check-in nào. Hãy quét mã QR phía trên tại quầy Lễ tân khi đến tập!
                </p>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E4E4E7] text-[11px] uppercase tracking-wider text-zinc-400">
                        <th className="py-2.5 pr-4">Thời gian</th>
                        <th className="py-2.5 pr-4">Chi nhánh</th>
                        <th className="py-2.5 pr-4">Phương thức</th>
                        <th className="py-2.5">Ghi chú</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E4E4E7]">
                      {profile!.checkIns.map((c) => (
                        <tr key={c.id}>
                          <td className="py-3 pr-4 font-mono font-semibold">
                            {new Date(c.createdAt).toLocaleString('vi-VN')}
                          </td>
                          <td className="py-3 pr-4 font-bold">{c.branchName}</td>
                          <td className="py-3 pr-4">
                            <span className="bg-[#0A0A0A] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-white">
                              {c.method}
                            </span>
                          </td>
                          <td className="py-3 text-zinc-500">{c.note || 'Check-in thành công'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
