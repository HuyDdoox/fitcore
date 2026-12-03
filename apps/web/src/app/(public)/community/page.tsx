'use client';

import { useCallback, useEffect, useState } from 'react';
import { BadgeCheck, MessageSquarePlus, Star } from 'lucide-react';
import type { ApiResponse } from '@gympilot/shared';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { apiClient } from '@/lib/api';
import { toast } from '@/lib/toast';

type ReviewType = 'SERVICE' | 'TRAINER';

interface ReviewItem {
  id: string;
  memberName: string;
  verifiedBuyer: boolean;
  type: ReviewType;
  trainerId: string | null;
  trainerName: string | null;
  rating: number;
  title: string;
  content: string;
  isFeatured: boolean;
  createdAt: string;
}

interface TrainerOption {
  id: string;
  name: string;
  spec: string;
}

export default function CommunityReviewsPage() {
  const [filter, setFilter] = useState<'ALL' | ReviewType>('ALL');
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [trainers, setTrainers] = useState<TrainerOption[]>([]);
  const [showForm, setShowForm] = useState(false);

  const [type, setType] = useState<ReviewType>('SERVICE');
  const [trainerId, setTrainerId] = useState('');
  const [rating, setRating] = useState(5);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadReviews = useCallback(async () => {
    try {
      const url = filter === 'ALL' ? '/reviews' : `/reviews?type=${filter}`;
      const res = await apiClient.get<ApiResponse<ReviewItem[]>>(url);
      if (res.data.success) setReviews(res.data.data);
    } catch {
      setReviews([]);
    }
  }, [filter]);

  useEffect(() => {
    void loadReviews();
  }, [loadReviews]);

  useEffect(() => {
    void apiClient
      .get<ApiResponse<TrainerOption[]>>('/portal/trainers')
      .then((res) => {
        if (res.data.success && res.data.data.length > 0) {
          setTrainers(res.data.data);
          setTrainerId(res.data.data[0].id);
        }
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiClient.post<ApiResponse<ReviewItem>>('/reviews', {
        type,
        trainerId: type === 'TRAINER' ? trainerId : undefined,
        rating,
        title: title.trim(),
        content: content.trim(),
      });
      if (res.data.success) {
        toast.success(
          'Đăng đánh giá thành công',
          rating >= 4
            ? 'Cảm ơn bạn! Đánh giá tốt sẽ tự động xuất hiện trên dải đánh giá Trang chủ.'
            : 'Cảm ơn đóng góp của bạn, FitCore đã ghi nhận.'
        );
        setTitle('');
        setContent('');
        setRating(5);
        setShowForm(false);
        await loadReviews();
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Vui lòng đăng nhập bằng tài khoản hội viên đã mua gói tập để đăng đánh giá.';
      toast.error('Không thể đăng bài', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const avgRating =
    reviews.length > 0
      ? (reviews.reduce((s, r) => s + r.rating, 0) / reviews.length).toFixed(1)
      : '5.0';

  return (
    <div className="min-h-[calc(100vh-65px)] bg-[#F5F5F7] text-[#0A0A0A]">
      {/* Dark Editorial Header */}
      <section className="border-b border-[#262626] bg-[#0A0A0A] px-6 py-14 text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-end justify-between gap-6">
          <div>
            <p className="font-mono text-xs font-bold uppercase tracking-widest text-[#FF5500]">
              CỘNG ĐỒNG FITCORE • ĐÁNH GIÁ XÁC THỰC
            </p>
            <h1 className="mt-2 text-3xl font-extrabold uppercase tracking-tight sm:text-4xl">
              TRẢI NGHIỆM THẬT TỪ HỘI VIÊN
            </h1>
            <p className="mt-2 max-w-xl text-sm text-zinc-400">
              100% bài viết đều đến từ hội viên đã mua và kích hoạt gói tập tại FitCore. Chia sẻ
              cảm nhận về Dịch vụ cơ sở vật chất hoặc Huấn luyện viên cá nhân (PT).
            </p>
          </div>

          <div className="flex items-center gap-4">
            <div className="border border-[#262626] bg-[#161616] px-5 py-3 text-center">
              <p className="font-mono text-2xl font-extrabold text-[#FF5500]">{avgRating} / 5.0</p>
              <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-400">
                {reviews.length} ĐÁNH GIÁ
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowForm((v) => !v)}
              className="inline-flex items-center gap-2 bg-[#FF5500] px-5 py-4 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-[#E04B00]"
            >
              <MessageSquarePlus className="h-4 w-4" /> VIẾT ĐÁNH GIÁ
            </button>
          </div>
        </div>
      </section>

      <main className="mx-auto max-w-6xl space-y-6 px-6 py-10">
        {/* Write Review Form */}
        {showForm && (
          <form onSubmit={handleSubmit} className="border border-[#0A0A0A] bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E4E7] pb-4">
              <h2 className="text-sm font-extrabold uppercase tracking-tight">
                ĐĂNG BÀI ĐÁNH GIÁ (DÀNH CHO HỘI VIÊN ĐÃ MUA GÓI)
              </h2>
              <span className="bg-[#0A0A0A] px-2.5 py-1 text-[10px] font-bold uppercase text-white">
                ĐÁNH GIÁ ≥ 4 SAO TỰ HIỂN THỊ TRANG CHỦ
              </span>
            </div>

            <div className="mt-5 grid gap-4 text-xs sm:grid-cols-3">
              <div>
                <label className="block font-bold text-zinc-600">Loại đánh giá</label>
                <div className="mt-1 grid grid-cols-2 border border-[#E4E4E7]">
                  <button
                    type="button"
                    onClick={() => setType('SERVICE')}
                    className={`py-2.5 font-extrabold uppercase ${
                      type === 'SERVICE' ? 'bg-[#0A0A0A] text-white' : 'bg-[#F5F5F7] text-zinc-600'
                    }`}
                  >
                    DỊCH VỤ
                  </button>
                  <button
                    type="button"
                    onClick={() => setType('TRAINER')}
                    className={`py-2.5 font-extrabold uppercase ${
                      type === 'TRAINER' ? 'bg-[#0A0A0A] text-white' : 'bg-[#F5F5F7] text-zinc-600'
                    }`}
                  >
                    HUẤN LUYỆN VIÊN
                  </button>
                </div>
              </div>

              {type === 'TRAINER' && (
                <div>
                  <label className="block font-bold text-zinc-600">Chọn PT cần đánh giá</label>
                  <select
                    value={trainerId}
                    onChange={(e) => setTrainerId(e.target.value)}
                    className="mt-1 w-full border border-[#E4E4E7] bg-white px-3 py-2.5"
                  >
                    {trainers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block font-bold text-zinc-600">Mức độ hài lòng ({rating} sao)</label>
                <div className="mt-1.5 flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setRating(star)}
                      className="p-1"
                      aria-label={`${star} sao`}
                    >
                      <Star
                        className={`h-6 w-6 ${
                          star <= rating ? 'fill-[#FF5500] text-[#FF5500]' : 'text-zinc-300'
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>

              <div className="sm:col-span-3">
                <label className="block font-bold text-zinc-600">Tiêu đề bài đánh giá *</label>
                <input
                  required
                  minLength={5}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="VD: Không gian rất sạch, HLV hướng dẫn cực kỳ tận tâm"
                  className="mt-1 w-full border border-[#E4E4E7] px-3.5 py-2.5 text-sm outline-none focus:border-[#0A0A0A]"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="block font-bold text-zinc-600">Nội dung chi tiết (tối thiểu 15 ký tự) *</label>
                <textarea
                  required
                  minLength={15}
                  rows={3}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Chia sẻ trải nghiệm thực tế của bạn sau khi tập luyện tại FitCore..."
                  className="mt-1 w-full border border-[#E4E4E7] px-3.5 py-2.5 text-sm outline-none focus:border-[#0A0A0A]"
                />
              </div>
            </div>

            <div className="mt-5 flex items-center gap-3">
              <button
                type="submit"
                disabled={submitting}
                className="bg-[#FF5500] px-6 py-3 text-xs font-extrabold uppercase tracking-wider text-white hover:bg-[#E04B00] disabled:opacity-50"
              >
                {submitting ? 'ĐANG ĐĂNG BÀI...' : 'ĐĂNG BÀI ĐÁNH GIÁ'}
              </button>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="border border-[#E4E4E7] px-5 py-3 text-xs font-bold uppercase text-zinc-600"
              >
                HỦY
              </button>
            </div>
          </form>
        )}

        {/* Filter Tabs */}
        <div className="inline-flex border border-[#0A0A0A] bg-white text-xs font-extrabold uppercase">
          {(
            [
              ['ALL', 'TẤT CẢ BÀI VIẾT'],
              ['SERVICE', 'ĐÁNH GIÁ DỊCH VỤ'],
              ['TRAINER', 'ĐÁNH GIÁ PT'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`px-5 py-3 tracking-wider transition ${
                filter === key ? 'bg-[#0A0A0A] text-white' : 'text-zinc-600 hover:bg-[#F5F5F7]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Review Cards Grid */}
        <div className="grid gap-5 md:grid-cols-2">
          {reviews.map((rev) => (
            <article
              key={rev.id}
              className="flex flex-col justify-between border border-[#E4E4E7] border-t-[3px] border-t-[#FF5500] bg-white p-6"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Star
                        key={i}
                        className={`h-4 w-4 ${
                          i < rev.rating ? 'fill-[#FF5500] text-[#FF5500]' : 'text-zinc-200'
                        }`}
                      />
                    ))}
                  </div>
                  <span className="bg-[#0A0A0A] px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-white">
                    {rev.type === 'TRAINER'
                      ? `PT • ${rev.trainerName ?? 'HLV FITCORE'}`
                      : 'DỊCH VỤ & STUDIO'}
                  </span>
                </div>

                <h3 className="mt-4 text-base font-extrabold uppercase tracking-tight">
                  {rev.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-zinc-600">{rev.content}</p>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-[#E4E4E7] pt-4 text-xs">
                <div className="flex items-center gap-1.5 font-bold text-[#0A0A0A]">
                  <span>{rev.memberName}</span>
                  {rev.verifiedBuyer && (
                    <span className="inline-flex items-center gap-1 bg-[#16A34A]/10 px-2 py-0.5 text-[10px] font-extrabold uppercase text-[#16A34A]">
                      <BadgeCheck className="h-3.5 w-3.5" /> ĐÃ MUA GÓI
                    </span>
                  )}
                </div>
                <span className="font-mono text-[11px] text-zinc-400">
                  {new Date(rev.createdAt).toLocaleDateString('vi-VN')}
                </span>
              </div>
            </article>
          ))}
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}
