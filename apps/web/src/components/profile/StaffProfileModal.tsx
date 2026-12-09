'use client';

import { useEffect, useState } from 'react';
import { Camera, KeyRound, ShieldCheck, UserCheck, X } from 'lucide-react';
import type { ApiResponse, UserDto } from '@gympilot/shared';
import { ChangePasswordOtpField } from '@/components/profile/ChangePasswordOtpField';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { PasswordField } from '@/components/ui/PasswordField';
import { apiClient } from '@/lib/api';
import { useAuthStore } from '@/lib/auth-store';
import { toast } from '@/lib/toast';
import { uploadImageFile } from '@/lib/upload';

export function StaffProfileModal({
  open,
  initialTab = 'PROFILE',
  onClose,
}: {
  open: boolean;
  initialTab?: 'PROFILE' | 'SECURITY';
  onClose: () => void;
}) {
  const { user, bootstrap } = useAuthStore();
  const [tab, setTab] = useState<'PROFILE' | 'SECURITY'>(initialTab);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changePwOtp, setChangePwOtp] = useState('');
  const [savingPw, setSavingPw] = useState(false);

  useEffect(() => {
    if (!open || !user) return;
    setTab(initialTab);
    setFullName(user.fullName);
    setPhone(user.phone ?? '');
    setAvatarUrl(user.avatarUrl ?? null);
    setChangePwOtp('');
  }, [open, initialTab, user]);

  if (!open || !user) return null;

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const uploadedUrl = await uploadImageFile(file, 'avatars');
      setAvatarUrl(uploadedUrl);
      const res = await apiClient.patch<ApiResponse<UserDto>>('/auth/me/profile', {
        fullName: fullName.trim() || user.fullName,
        phone: phone.trim() || null,
        avatarUrl: uploadedUrl,
      });
      if (res.data.success) {
        await bootstrap();
        toast.success('Đã cập nhật ảnh đại diện!');
      }
    } catch (err) {
      toast.error('Tải ảnh thất bại', err instanceof Error ? err.message : 'Vui lòng thử lại.');
    } finally {
      setUploading(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (fullName.trim().length < 2) {
      toast.error('Họ tên quá ngắn', 'Họ và tên cần tối thiểu 2 ký tự.');
      return;
    }
    setSavingProfile(true);
    try {
      const res = await apiClient.patch<ApiResponse<UserDto>>('/auth/me/profile', {
        fullName: fullName.trim(),
        phone: phone.trim() || null,
        avatarUrl,
      });
      if (res.data.success) {
        await bootstrap();
        toast.success('Đã lưu hồ sơ cá nhân!', 'Thông tin tài khoản nhân sự đã được cập nhật.');
        onClose();
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể cập nhật hồ sơ lúc này.';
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
    setSavingPw(true);
    try {
      await apiClient.post('/auth/change-password', {
        currentPassword,
        newPassword,
        otp: changePwOtp.trim() || undefined,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setChangePwOtp('');
      toast.success('Đổi mật khẩu thành công!', 'Mật khẩu mới đã được áp dụng cho tài khoản.');
      onClose();
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Đổi mật khẩu thất bại. Kiểm tra lại mật khẩu hiện tại.';
      toast.error('Không thể đổi mật khẩu', msg);
    } finally {
      setSavingPw(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Quản lý hồ sơ và bảo mật cá nhân"
        className="w-full max-w-lg border-2 border-[#0A0A0A] bg-white text-[#0A0A0A] shadow-[6px_6px_0px_#FF5500]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between bg-[#0A0A0A] px-5 py-4 text-white">
          <div>
            <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#FF5500]">
              STAFF ACCOUNT • {user.role}
            </p>
            <h2 className="text-sm font-extrabold uppercase">QUẢN LÝ HỒ SƠ &amp; BẢO MẬT CÁ NHÂN</h2>
          </div>
          <button
            type="button"
            aria-label="Đóng"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center border border-[#262626] text-zinc-400 hover:border-white hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 border-b border-slate-200 bg-[#F1F5F9] p-2.5 text-xs font-extrabold uppercase">
          <button
            type="button"
            onClick={() => setTab('PROFILE')}
            className={`flex items-center justify-center gap-2 border border-slate-300 py-2.5 transition ${
              tab === 'PROFILE' ? 'bg-white text-[#0A0A0A] border-b-2 border-b-[#FF5500]' : 'bg-slate-100 text-slate-600'
            }`}
          >
            <UserCheck className="h-3.5 w-3.5 text-[#FF5500]" /> HỒ SƠ CÁ NHÂN
          </button>
          <button
            type="button"
            onClick={() => setTab('SECURITY')}
            className={`flex items-center justify-center gap-2 border border-slate-300 py-2.5 transition ${
              tab === 'SECURITY' ? 'bg-white text-[#0A0A0A] border-b-2 border-b-[#FF5500]' : 'bg-slate-100 text-slate-600'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5 text-[#2563EB]" /> ĐỔI MẬT KHẨU
          </button>
        </div>

        {tab === 'PROFILE' ? (
          <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-4 p-5 text-xs">
            <div className="flex items-center gap-4 border border-slate-200 bg-[#F8FAFC] p-3.5">
              <UserAvatar
                src={avatarUrl}
                name={fullName || 'FC'}
                alt={fullName || 'Avatar'}
                className="h-14 w-14 shrink-0 border-2 border-[#0A0A0A] object-cover"
                fallbackClassName="flex h-14 w-14 shrink-0 items-center justify-center bg-[#0A0A0A] text-base font-extrabold text-white"
              />
              <div>
                <p className="font-extrabold uppercase text-[#0A0A0A]">{user.email}</p>
                <p className="mt-0.5 text-[11px] text-slate-500">JPG / PNG / WEBP tối đa 2MB</p>
                <label className="mt-1.5 inline-flex cursor-pointer items-center gap-1.5 bg-[#0A0A0A] px-3 py-1 text-[10px] font-extrabold uppercase text-white transition hover:bg-[#FF5500]">
                  <Camera className="h-3 w-3" />
                  <span>{uploading ? 'ĐANG TẢI...' : 'ĐỔI ẢNH ĐẠI DIỆN'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={uploading}
                    onChange={(e) => void handleAvatarUpload(e)}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block font-bold uppercase text-slate-600">Họ và tên *</label>
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-[#0A0A0A]"
                />
              </div>
              <div>
                <label className="mb-1.5 block font-bold uppercase text-slate-600">Số điện thoại</label>
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0901000001"
                  className="w-full border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-[#0A0A0A]"
                />
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-slate-200 pt-3">
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase text-[#059669]">
                <ShieldCheck className="h-3.5 w-3.5" /> TÀI KHOẢN ĐANG HOẠT ĐỘNG
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="border border-slate-300 px-4 py-2 font-bold uppercase text-slate-600"
                >
                  HỦY
                </button>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="bg-[#FF5500] px-5 py-2 font-extrabold uppercase text-white transition hover:bg-[#E04B00] disabled:opacity-50"
                >
                  {savingProfile ? 'ĐANG LƯU...' : 'LƯU HỒ SƠ'}
                </button>
              </div>
            </div>
          </form>
        ) : (
          <form onSubmit={(e) => void handleChangePassword(e)} className="space-y-4 p-5 text-xs">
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
              email={user.email}
              otp={changePwOtp}
              onOtpChange={setChangePwOtp}
              disabled={savingPw}
            />

            <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
              <button
                type="button"
                onClick={onClose}
                className="border border-slate-300 px-4 py-2 font-bold uppercase text-slate-600"
              >
                HỦY
              </button>
              <button
                type="submit"
                disabled={savingPw}
                className="bg-[#FF5500] px-5 py-2 font-extrabold uppercase text-white transition hover:bg-[#E04B00] disabled:opacity-50"
              >
                {savingPw ? 'ĐANG LƯU...' : 'CẬP NHẬT MẬT KHẨU'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
