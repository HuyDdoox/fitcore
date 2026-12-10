'use client';

import { useEffect, useState } from 'react';
import { Camera, KeyRound, ShieldCheck, UserCheck } from 'lucide-react';
import type { ApiResponse, UserDto } from '@gympilot/shared';
import { ChangePasswordOtpField } from '@/components/profile/ChangePasswordOtpField';
import { FitCoreModal } from '@/components/ui/FitCoreModal';
import { FitCoreTabBar } from '@/components/ui/FitCoreTabShell';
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
    <FitCoreModal
      open={open}
      onClose={onClose}
      size="md"
      ariaLabel="Quản lý hồ sơ và bảo mật cá nhân"
      eyebrow={`STAFF ACCOUNT • ${user.role}`}
      title="QUẢN LÝ HỒ SƠ & BẢO MẬT CÁ NHÂN"
      closeAriaLabel="Đóng"
      subHeader={
        <div className="border-b border-slate-200 bg-[#F1F5F9] p-2.5">
          <FitCoreTabBar
            columns={2}
            size="sm"
            activeTab={tab}
            onTabChange={setTab}
            tabs={[
              {
                id: 'PROFILE',
                label: 'HỒ SƠ CÁ NHÂN',
                icon: <UserCheck className="h-3.5 w-3.5 text-[#FF5500]" />,
              },
              {
                id: 'SECURITY',
                label: 'ĐỔI MẬT KHẨU',
                icon: <KeyRound className="h-3.5 w-3.5 text-[#2563EB]" />,
              },
            ]}
          />
        </div>
      }
      bodyClassName="bg-white p-5"
    >
      {tab === 'PROFILE' ? (
        <form
          onSubmit={(e) => void handleSaveProfile(e)}
          className="flex min-h-full flex-col justify-between gap-4 text-xs"
        >
          <div className="space-y-4">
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
                <p className="mt-0.5 text-[11px] text-slate-600">JPG / PNG / WEBP tối đa 2MB</p>
                <label className="mt-1.5 inline-flex cursor-pointer items-center gap-1.5 bg-[#0A0A0A] px-3 py-1.5 text-[11px] font-extrabold uppercase text-white transition hover:bg-[#FF5500] hover:text-[#0A0A0A]">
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
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3">
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase text-[#166534]">
              <ShieldCheck className="h-3.5 w-3.5" /> TÀI KHOẢN ĐANG HOẠT ĐỘNG
            </span>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="border border-slate-300 px-4 py-2 font-bold uppercase text-slate-700"
              >
                HỦY
              </button>
              <button
                type="submit"
                disabled={savingProfile}
                className="bg-[#FF5500] px-5 py-2 font-extrabold uppercase text-[#0A0A0A] transition hover:bg-[#E04B00] disabled:opacity-50"
              >
                {savingProfile ? 'ĐANG LƯU...' : 'LƯU HỒ SƠ'}
              </button>
            </div>
          </div>
        </form>
      ) : (
        <form
          onSubmit={(e) => void handleChangePassword(e)}
          className="flex min-h-full flex-col justify-between gap-4 text-xs"
        >
          <div className="space-y-4">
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
          </div>

          <div className="flex justify-end gap-2.5 border-t border-slate-200 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="border border-slate-300 px-4 py-2 font-bold uppercase text-slate-700"
            >
              HỦY
            </button>
            <button
              type="submit"
              disabled={savingPw}
              className="bg-[#FF5500] px-5 py-2 font-extrabold uppercase text-[#0A0A0A] transition hover:bg-[#E04B00] disabled:opacity-50"
            >
              {savingPw ? 'ĐANG LƯU...' : 'CẬP NHẬT MẬT KHẨU'}
            </button>
          </div>
        </form>
      )}
    </FitCoreModal>
  );
}
