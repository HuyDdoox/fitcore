'use client';

import { useCallback, useEffect, useState } from 'react';
import { Eye, EyeOff, MessageSquareQuote, Star } from 'lucide-react';
import type { ApiResponse } from '@gympilot/shared';
import { apiClient } from '@/lib/api';
import { toast } from '@/lib/toast';

interface AdminReviewItem {
  id: string;
  memberId: string;
  memberName: string;
  type: 'SERVICE' | 'TRAINER';
  trainerName: string | null;
  rating: number;
  title: string;
  content: string;
  status: 'PUBLISHED' | 'HIDDEN';
  isFeatured: boolean;
  createdAt: string;
}

export default function AdminReviewsPage() {
  const [reviews, setReviews] = useState<AdminReviewItem[]>([]);
  const [filter, setFilter] = useState<'ALL' | 'PUBLISHED' | 'HIDDEN' | 'FEATURED'>('ALL');
  const [loading, setLoading] = useState(true);

  const loadReviews = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.get<ApiResponse<AdminReviewItem[]>>('/reviews/admin');
      if (res.data.success) setReviews(res.data.data);
    } catch {
      toast.error('Không thể tải đánh giá', 'Chỉ Quản lý chi nhánh hoặc Super Admin được phép kiểm duyệt.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReviews();
  }, [loadReviews]);

  const toggleStatus = async (r: AdminReviewItem) => {
    const nextStatus = r.status === 'PUBLISHED' ? 'HIDDEN' : 'PUBLISHED';
    try {
      const res = await apiClient.patch<ApiResponse<{ id: string; status: 'PUBLISHED' | 'HIDDEN' }>>(
        `/reviews/${r.id}`,
        { status: nextStatus }
      );
      if (res.data.success) {
        toast.success(
          nextStatus === 'HIDDEN' ? 'Đã ẩn bài đánh giá' : 'Đã hiển thị lại đánh giá',
          r.title
        );
        await loadReviews();
      }
    } catch {
      toast.error('Thao tác thất bại', 'Không thể cập nhật trạng thái đánh giá.');
    }
  };

  const toggleFeatured = async (r: AdminReviewItem) => {
    const nextFeatured = !r.isFeatured;
    try {
      const res = await apiClient.patch<ApiResponse<{ id: string; isFeatured: boolean }>>(
        `/reviews/${r.id}`,
        { isFeatured: nextFeatured }
      );
      if (res.data.success) {
        toast.success(
          nextFeatured ? 'Đã ghim lên Trang chủ' : 'Đã gỡ ghim Trang chủ',
          r.title
        );
        await loadReviews();
      }
    } catch {
      toast.error('Thao tác thất bại', 'Không thể thay đổi trạng thái nổi bật.');
    }
  };

  const visible = reviews.filter((r) => {
    if (filter === 'PUBLISHED') return r.status === 'PUBLISHED';
    if (filter === 'HIDDEN') return r.status === 'HIDDEN';
    if (filter === 'FEATURED') return r.isFeatured;
    return true;
  });

  return (
    <div className="flex flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E4E4E7] bg-white px-6 py-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-zinc-400">
            ADMIN PORTAL / KIỂM DUYỆT CỘNG ĐỒNG
          </p>
          <h1 className="text-xl font-extrabold uppercase tracking-tight">DUYỆT ĐÁNH GIÁ HỘI VIÊN</h1>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(['ALL', 'PUBLISHED', 'HIDDEN', 'FEATURED'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`px-3 py-2 text-[11px] font-extrabold uppercase transition ${
                filter === tab
                  ? 'bg-[#0A0A0A] text-white'
                  : 'border border-[#E4E4E7] bg-white text-zinc-600 hover:border-[#0A0A0A]'
              }`}
            >
              {tab === 'ALL'
                ? 'TẤT CẢ'
                : tab === 'PUBLISHED'
                ? 'ĐANG HIỆN'
                : tab === 'HIDDEN'
                ? 'ĐÃ ẨN'
                : 'NỔI BẬT'}
            </button>
          ))}
        </div>
      </header>

      <main className="space-y-4 p-6">
        {loading ? (
          <div className="border border-[#E4E4E7] bg-white p-8 text-center text-xs font-bold uppercase text-zinc-400">
            ĐANG TẢI DANH SÁCH ĐÁNH GIÁ...
          </div>
        ) : visible.length === 0 ? (
          <div className="border border-[#E4E4E7] bg-white p-8 text-center text-xs text-zinc-500">
            Không có bài đánh giá nào trong mục này.
          </div>
        ) : (
          <div className="space-y-4">
            {visible.map((r) => (
              <div
                key={r.id}
                className="flex flex-col justify-between gap-4 border border-[#E4E4E7] bg-white p-5 sm:flex-row sm:items-start"
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2 text-[10px] font-extrabold uppercase">
                    <span
                      className={`px-2 py-0.5 text-white ${
                        r.status === 'PUBLISHED' ? 'bg-[#16A34A]' : 'bg-zinc-500'
                      }`}
                    >
                      {r.status}
                    </span>
                    <span className="bg-[#0A0A0A] px-2 py-0.5 text-white">
                      {r.type === 'TRAINER' ? `HLV: ${r.trainerName ?? 'PT'}` : 'DỊCH VỤ PHÒNG TẬP'}
                    </span>
                    {r.isFeatured && (
                      <span className="bg-[#FF5500] px-2 py-0.5 text-white">NỔI BẬT TRANG CHỦ</span>
                    )}
                    <span className="inline-flex items-center gap-1 font-mono text-xs text-[#FF5500]">
                      <Star className="h-3.5 w-3.5 fill-[#FF5500]" /> {r.rating}/5
                    </span>
                  </div>

                  <h2 className="text-sm font-extrabold uppercase">{r.title}</h2>
                  <p className="text-xs leading-relaxed text-zinc-600">{r.content}</p>
                  <p className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-500">
                    <MessageSquareQuote className="h-3.5 w-3.5 text-[#FF5500]" />
                    <span>
                      {r.memberName} • {new Date(r.createdAt).toLocaleString('vi-VN')}
                    </span>
                  </p>
                </div>

                <div className="flex shrink-0 flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void toggleFeatured(r)}
                    className={`inline-flex items-center gap-1.5 border px-3 py-2 text-[11px] font-extrabold uppercase transition ${
                      r.isFeatured
                        ? 'border-[#FF5500] bg-[#FF5500] text-white hover:bg-[#E04B00]'
                        : 'border-[#0A0A0A] bg-white text-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-white'
                    }`}
                  >
                    <Star className="h-3.5 w-3.5" />
                    {r.isFeatured ? 'BỎ GHIM' : 'GHIM TRANG CHỦ'}
                  </button>

                  <button
                    type="button"
                    onClick={() => void toggleStatus(r)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 text-[11px] font-extrabold uppercase text-white transition ${
                      r.status === 'PUBLISHED'
                        ? 'bg-zinc-700 hover:bg-[#DC2626]'
                        : 'bg-[#16A34A] hover:bg-[#15803D]'
                    }`}
                  >
                    {r.status === 'PUBLISHED' ? (
                      <>
                        <EyeOff className="h-3.5 w-3.5" /> ẨN ĐÁNH GIÁ
                      </>
                    ) : (
                      <>
                        <Eye className="h-3.5 w-3.5" /> HIỆN LẠI
                      </>
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
