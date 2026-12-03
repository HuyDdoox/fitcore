'use client';

import { useEffect, useState } from 'react';
import { Award, KeyRound, Star, UserCheck } from 'lucide-react';
import type { ApiResponse } from '@gympilot/shared';
import { apiClient } from '@/lib/api';
import { useAuthStore } from '@/lib/auth-store';
import { toast } from '@/lib/toast';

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
    role: string;
  };
  trainer: {
    id: string;
    specialty: string | null;
    bio: string | null;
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
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    void apiClient
      .get<ApiResponse<TrainerProfileResponse>>('/trainer/profile')
      .then((res) => {
        if (res.data.success) {
          const d = res.data.data;
          setData(d);
          setFullName(d.user.fullName);
          setPhone(d.user.phone ?? '');
          setSpecialty(d.trainer.specialty ?? '');
          setBio(d.trainer.bio ?? '');
        }
      })
      .catch(() => {
        toast.error('Không thể tải hồ sơ HLV');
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
      const res = await apiClient.patch<
        ApiResponse<Pick<TrainerProfileResponse, 'user' | 'trainer'>>
      >('/trainer/profile', {
        fullName: fullName.trim(),
        phone: phone.trim(),
        specialty: specialty.trim() || null,
        bio: bio.trim() || null,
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
