'use client';

import { useEffect, useState } from 'react';
import { Award, Camera, KeyRound, Star, UserCheck } from 'lucide-react';
import type { ApiResponse } from '@gympilot/shared';
import { apiClient } from '@/lib/api';
import { useAuthStore } from '@/lib/auth-store';
import { toast } from '@/lib/toast';
import { uploadImageFile } from '@/lib/upload';

interface TrainerReview {
  id: string;
  rating: number;
  title: string;
  content: string;
  authorName: string;
  createdAt: string;
}

interface TrainerProfileResponse {
  user: {
    id: string;
    fullName: string;
    email: string;
    phone: string | null;
    avatarUrl?: string | null;
    role: string;
  };
  trainer: {
    id: string;
    specialty: string | null;
    bio: string | null;
    workStartHour?: number;
    workEndHour?: number;
    offDays?: number[];
    isActive: boolean;
    branch: { id: string; code: string; name: string };
  };
  stats: {
    avgRating: number | null;
    reviewCount: number;
  };
  reviews: TrainerReview[];
}

export default function TrainerProfilePage() {
  const { bootstrap } = useAuthStore();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<TrainerProfileResponse | null>(null);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [bio, setBio] = useState('');
  const [workStartHour, setWorkStartHour] = useState(5);
  const [workEndHour, setWorkEndHour] = useState(22);
  const [offDays, setOffDays] = useState<number[]>([]);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const DAY_OPTIONS = [
    { day: 0, label: 'CN' },
    { day: 1, label: 'T2' },
    { day: 2, label: 'T3' },
    { day: 3, label: 'T4' },
    { day: 4, label: 'T5' },
    { day: 5, label: 'T6' },
    { day: 6, label: 'T7' },
  ];

  const toggleOffDay = (day: number) => {
    setOffDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort((a, b) => a - b)
    );
  };

  useEffect(() => {
    void apiClient
      .get<ApiResponse<TrainerProfileResponse>>('/trainer/profile')
      .then((res) => {
        if (res.data.success) {
          const d = res.data.data;
          setData(d);
          setFullName(d.user.fullName);
          setPhone(d.user.phone ?? '');
          setAvatarUrl(d.user.avatarUrl ?? null);
          setSpecialty(d.trainer.specialty ?? '');
          setBio(d.trainer.bio ?? '');
          setWorkStartHour(d.trainer.workStartHour ?? 5);
          setWorkEndHour(d.trainer.workEndHour ?? 22);
          setOffDays(d.trainer.offDays ?? []);
        }
      })
      .catch(() => {
        toast.error('Không thể tải hồ sơ HLV');
      })
      .finally(() => setLoading(false));
  }, []);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingAvatar(true);
    try {
      const uploadedUrl = await uploadImageFile(file, 'avatars');
      setAvatarUrl(uploadedUrl);
      const res = await apiClient.patch<
        ApiResponse<Pick<TrainerProfileResponse, 'user' | 'trainer'>>
      >('/trainer/profile', {
        fullName: fullName.trim() || data?.user.fullName || 'HLV FitCore',
        phone: phone.trim(),
        specialty: specialty.trim() || null,
        bio: bio.trim() || null,
        avatarUrl: uploadedUrl,
      });
      if (res.data.success) {
        const updated = res.data.data;
        setData((prev) =>
          prev ? { ...prev, user: updated.user, trainer: updated.trainer } : prev
        );
        void bootstrap();
        toast.success('Đã cập nhật ảnh chân dung HLV!', 'Ảnh mới sẽ hiển thị trên danh bạ HLV.');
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
    if (workEndHour <= workStartHour) {
      toast.error('Khung giờ không hợp lệ', 'Giờ kết thúc ca làm phải lớn hơn giờ bắt đầu.');
      return;
    }
    setSavingProfile(true);
    try {
      const res = await apiClient.patch<
        ApiResponse<Pick<TrainerProfileResponse, 'user' | 'trainer'>>
      >('/trainer/profile', {
        fullName: fullName.trim(),
        phone: phone.trim(),
        specialty: specialty.trim() || null,
        bio: bio.trim() || null,
        workStartHour,
        workEndHour,
        offDays,
      });
      if (res.data.success) {
        const updated = res.data.data;
        setData((prev) =>
          prev ? { ...prev, user: updated.user, trainer: updated.trainer } : prev
        );
        void bootstrap();
        toast.success('Đã cập nhật hồ sơ HLV!', 'Thông tin hiển thị công khai đã được đồng bộ.');
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể cập nhật hồ sơ HLV.';
      toast.error('Lưu thất bại', msg);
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
      await apiClient.post('/auth/change-password', { currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      toast.success('Đổi mật khẩu thành công!');
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Đổi mật khẩu thất bại.';
      toast.error('Không thể đổi mật khẩu', msg);
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E4E4E7] bg-white px-6 py-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            TRAINER PORTAL / HỒ SƠ CHUYÊN MÔN &amp; ĐÁNH GIÁ
          </p>
          <h1 className="text-2xl font-extrabold uppercase tracking-tight">
            HỒ SƠ HUẤN LUYỆN VIÊN
          </h1>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1 bg-[#0A0A0A] px-3 py-1.5 font-bold text-white">
            <Star className="h-3.5 w-3.5 fill-[#FF5500] text-[#FF5500]" />
            {data?.stats.avgRating !== null && data?.stats.avgRating !== undefined
              ? `${data.stats.avgRating} (${data.stats.reviewCount} đánh giá)`
              : 'Chưa có đánh giá'}
          </span>
        </div>
      </header>

      <main className="space-y-6 p-6">
        {loading ? (
          <div className="border border-[#E4E4E7] bg-white p-8 text-xs font-bold uppercase tracking-widest text-zinc-400">
            ĐANG TẢI HỒ SƠ HUẤN LUYỆN VIÊN...
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Left: Profile & Password Forms */}
            <div className="space-y-6 lg:col-span-7">
              <form
                onSubmit={(e) => void handleSaveProfile(e)}
                className="border border-[#E4E4E7] bg-white p-6"
              >
                <div className="flex items-center gap-2 border-b border-[#E4E4E7] pb-3">
                  <UserCheck className="h-4 w-4 text-[#FF5500]" />
                  <h2 className="text-base font-extrabold uppercase tracking-tight">
                    THÔNG TIN HIỂN THỊ CHO HỘI VIÊN
                  </h2>
                </div>

                <div className="mt-5 flex items-center gap-4 border border-[#E4E4E7] bg-[#F5F5F7] p-4">
                  {avatarUrl ? (
                    <img
                      src={avatarUrl}
                      alt={fullName || 'HLV Avatar'}
                      className="h-16 w-16 shrink-0 border border-[#0A0A0A] object-cover"
                    />
                  ) : (
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center bg-[#0A0A0A] text-lg font-extrabold text-white">
                      {(fullName || 'PT').slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="text-xs">
                    <p className="font-extrabold uppercase text-[#0A0A0A]">ẢNH CHÂN DUNG HLV</p>
                    <p className="mt-0.5 text-[11px] text-zinc-500">
                      Hỗ trợ JPG, PNG, WEBP tối đa 2MB — hiển thị trực tiếp cho hội viên đặt lịch
                    </p>
                    <label className="mt-2 inline-flex cursor-pointer items-center gap-1.5 bg-[#FF5500] px-3 py-1.5 text-[10px] font-extrabold uppercase text-white transition hover:bg-[#E04B00]">
                      <Camera className="h-3.5 w-3.5" />
                      <span>{uploadingAvatar ? 'ĐANG TẢI...' : 'TẢI ẢNH CHÂN DUNG'}</span>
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

                <div className="mt-5 grid gap-4 text-xs sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block font-bold uppercase text-zinc-600">
                      Họ và tên *
                    </label>
                    <input
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      required
                      className="w-full border border-[#E4E4E7] px-3.5 py-2.5 text-sm outline-none focus:border-[#0A0A0A]"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block font-bold uppercase text-zinc-600">
                      Số điện thoại
                    </label>
                    <input
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="0901000005"
                      className="w-full border border-[#E4E4E7] px-3.5 py-2.5 text-sm outline-none focus:border-[#0A0A0A]"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1.5 block font-bold uppercase text-zinc-600">
                      Chuyên môn &amp; Chứng chỉ (Specialty)
                    </label>
                    <input
                      value={specialty}
                      onChange={(e) => setSpecialty(e.target.value)}
                      placeholder="VD: Strength & Hypertrophy • 8 năm KN • CSCS"
                      className="w-full border border-[#E4E4E7] px-3.5 py-2.5 text-sm outline-none focus:border-[#0A0A0A]"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1.5 block font-bold uppercase text-zinc-600">
                      Giới thiệu bản thân (Bio)
                    </label>
                    <textarea
                      rows={3}
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      placeholder="Mô tả phong cách huấn luyện, thế mạnh và thành tích..."
                      className="w-full border border-[#E4E4E7] px-3.5 py-2.5 text-sm outline-none focus:border-[#0A0A0A]"
                    />
                  </div>
                  <div className="border border-[#E4E4E7] bg-[#F5F5F7] p-4 sm:col-span-2">
                    <p className="font-extrabold uppercase text-[#0A0A0A]">
                      KHUNG GIỜ NHẬN LỊCH PT &amp; NGÀY NGHỈ (CHỐNG ĐẶT NGOÀI GIỜ)
                    </p>
                    <p className="mt-0.5 text-[11px] text-zinc-500">
                      Hệ thống tự động chặn hội viên đặt lịch PT ngoài khung giờ này hoặc vào ngày nghỉ của bạn.
                    </p>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block font-bold uppercase text-zinc-600">
                          Giờ bắt đầu nhận khách (0h - 23h)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={23}
                          value={workStartHour}
                          onChange={(e) => setWorkStartHour(Number(e.target.value))}
                          className="w-full border border-[#E4E4E7] bg-white px-3 py-2 font-mono text-sm outline-none focus:border-[#0A0A0A]"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-bold uppercase text-zinc-600">
                          Giờ kết thúc ca làm (1h - 24h)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={24}
                          value={workEndHour}
                          onChange={(e) => setWorkEndHour(Number(e.target.value))}
                          className="w-full border border-[#E4E4E7] bg-white px-3 py-2 font-mono text-sm outline-none focus:border-[#0A0A0A]"
                        />
                      </div>
                    </div>
                    <div className="mt-3">
                      <label className="mb-1.5 block font-bold uppercase text-zinc-600">
                        Ngày nghỉ trong tuần (chọn tối đa 6 ngày)
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {DAY_OPTIONS.map((opt) => {
                          const isOff = offDays.includes(opt.day);
                          return (
                            <button
                              key={opt.day}
                              type="button"
                              onClick={() => toggleOffDay(opt.day)}
                              className={`border px-3 py-1.5 font-mono text-xs font-extrabold uppercase transition ${
                                isOff
                                  ? 'border-[#DC2626] bg-[#DC2626] text-white'
                                  : 'border-[#E4E4E7] bg-white text-zinc-700 hover:border-[#0A0A0A]'
                              }`}
                            >
                              {opt.label} {isOff ? '(NGHỈ)' : ''}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-5 flex justify-end">
                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="bg-[#0A0A0A] px-6 py-3 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-[#FF5500] disabled:opacity-50"
                  >
                    {savingProfile ? 'ĐANG LƯU...' : 'LƯU HỒ SƠ HLV'}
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
                    ĐỔI MẬT KHẨU TÀI KHOẢN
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
                      className="w-full border border-[#E4E4E7] px-3 py-2.5 text-sm outline-none focus:border-[#0A0A0A]"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block font-bold uppercase text-zinc-600">
                      Mật khẩu mới *
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full border border-[#E4E4E7] px-3 py-2.5 text-sm outline-none focus:border-[#0A0A0A]"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block font-bold uppercase text-zinc-600">
                      Xác nhận *
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="w-full border border-[#E4E4E7] px-3 py-2.5 text-sm outline-none focus:border-[#0A0A0A]"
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

            {/* Right: Verified Member Reviews */}
            <section className="border border-[#E4E4E7] bg-white p-6 lg:col-span-5">
              <div className="flex items-center justify-between border-b border-[#E4E4E7] pb-3">
                <div className="flex items-center gap-2">
                  <Award className="h-4 w-4 text-[#FF5500]" />
                  <h2 className="text-base font-extrabold uppercase tracking-tight">
                    ĐÁNH GIÁ TỪ HỌC VIÊN ({data?.reviews.length ?? 0})
                  </h2>
                </div>
              </div>

              {(data?.reviews.length ?? 0) === 0 ? (
                <p className="py-8 text-xs text-zinc-500">
                  Chưa có đánh giá nào từ học viên dành cho bạn.
                </p>
              ) : (
                <div className="mt-4 divide-y divide-[#E4E4E7]">
                  {data!.reviews.map((r) => (
                    <div key={r.id} className="py-4">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-extrabold uppercase">{r.authorName}</p>
                        <span className="inline-flex items-center gap-1 bg-[#0A0A0A] px-2 py-0.5 text-[11px] font-bold text-white">
                          <Star className="h-3 w-3 fill-[#FF5500] text-[#FF5500]" />
                          {r.rating}.0
                        </span>
                      </div>
                      <p className="mt-1.5 text-sm font-bold">{r.title}</p>
                      <p className="mt-1 text-xs leading-relaxed text-zinc-600">{r.content}</p>
                      <p className="mt-2 font-mono text-[10px] text-zinc-400">
                        {new Date(r.createdAt).toLocaleDateString('vi-VN')}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
