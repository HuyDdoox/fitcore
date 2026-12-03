'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  BadgeCheck,
  BookOpen,
  Clock,
  Flame,
  MessageSquarePlus,
  Star,
  UserCheck,
  X,
} from 'lucide-react';
import type { ApiResponse } from '@gympilot/shared';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { apiClient } from '@/lib/api';
import { toast } from '@/lib/toast';

type ReviewType = 'SERVICE' | 'TRAINER';
type PostCategory = 'WORKOUT_GUIDE' | 'NUTRITION' | 'BEGINNER' | 'MOTIVATION';

interface CommunityPostItem {
  id: string;
  title: string;
  summary: string;
  content: string;
  category: PostCategory;
  imageUrl: string | null;
  authorName: string;
  authorRole: string;
  readTimeMin: number;
  ctaLabel: string | null;
  ctaHref: string | null;
  isFeatured: boolean;
  createdAt: string;
}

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

const POST_CATEGORY_META: Record<PostCategory, { label: string; badgeCls: string }> = {
  WORKOUT_GUIDE: { label: 'HƯỚNG DẪN TẬP', badgeCls: 'bg-[#FF5500] text-white' },
  NUTRITION: { label: 'CHẾ ĐỘ ĂN', badgeCls: 'bg-[#16A34A] text-white' },
  BEGINNER: { label: 'NGƯỜI MỚI BẮT ĐẦU', badgeCls: 'bg-[#0A0A0A] text-white' },
  MOTIVATION: { label: 'TRUYỀN CẢM HỨNG', badgeCls: 'bg-[#D97706] text-white' },
};

export default function CommunityHubPage() {
  // Pillar 1: Official Gym Knowledge Articles
  const [postFilter, setPostFilter] = useState<'ALL' | PostCategory>('ALL');
  const [posts, setPosts] = useState<CommunityPostItem[]>([]);
  const [readingPost, setReadingPost] = useState<CommunityPostItem | null>(null);

  // Pillar 2: Multi-Member Verified Reviews
  const [reviewFilter, setReviewFilter] = useState<'ALL' | ReviewType>('ALL');
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [trainers, setTrainers] = useState<TrainerOption[]>([]);
  const [showForm, setShowForm] = useState(false);

  const [type, setType] = useState<ReviewType>('SERVICE');
  const [trainerId, setTrainerId] = useState('');
  const [rating, setRating] = useState(5);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadPosts = useCallback(async () => {
    try {
      const url = postFilter === 'ALL' ? '/posts' : `/posts?category=${postFilter}`;
      const res = await apiClient.get<ApiResponse<CommunityPostItem[]>>(url);
      if (res.data.success) setPosts(res.data.data);
    } catch {
      setPosts([]);
    }
  }, [postFilter]);

  const loadReviews = useCallback(async () => {
    try {
      const url = reviewFilter === 'ALL' ? '/reviews' : `/reviews?type=${reviewFilter}`;
      const res = await apiClient.get<ApiResponse<ReviewItem[]>>(url);
      if (res.data.success) setReviews(res.data.data);
    } catch {
      setReviews([]);
    }
  }, [reviewFilter]);

  useEffect(() => {
    void loadPosts();
  }, [loadPosts]);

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
          'Đã gửi đánh giá chờ kiểm duyệt!',
          'Bài viết của bạn đang ở trạng thái PENDING và sẽ hiển thị công khai ngay khi Quản lý FitCore duyệt.'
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

  const distinctMembersCount = new Set(reviews.map((r) => r.memberName)).size;

  return (
    <div className="min-h-[calc(100vh-65px)] bg-[#F5F5F7] text-[#0A0A0A]">
      {/* Dark Editorial Header */}
      <section className="border-b border-[#262626] bg-[#0A0A0A] px-6 py-14 text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-end justify-between gap-6">
          <div>
            <p className="font-mono text-xs font-bold uppercase tracking-widest text-[#FF5500]">
              CỘNG ĐỒNG FITCORE • BÀI VIẾT CHUYÊN MÔN &amp; ĐÁNH GIÁ XÁC THỰC
            </p>
            <h1 className="mt-2 text-3xl font-extrabold uppercase tracking-tight sm:text-4xl">
              KIẾN THỨC TẬP LUYỆN &amp; TRẢI NGHIỆM HỘI VIÊN
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-zinc-400">
              Cẩm nang hướng dẫn tập luyện, thực đơn dinh dưỡng Việt Nam, lộ trình cho người mới bắt
              đầu và câu chuyện truyền cảm hứng trực tiếp từ đội ngũ HLV FitCore — kết hợp đánh giá
              minh bạch từ hội viên thật.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="border border-[#262626] bg-[#161616] px-4 py-3 text-center">
              <p className="font-mono text-xl font-extrabold text-white">{posts.length}</p>
              <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-400">
                BÀI CẨM NANG
              </p>
            </div>
            <div className="border border-[#262626] bg-[#161616] px-4 py-3 text-center">
              <p className="font-mono text-xl font-extrabold text-[#FF5500]">{avgRating} / 5.0</p>
              <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-400">
                {reviews.length} ĐÁNH GIÁ • {distinctMembersCount} HỘI VIÊN
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowForm(true);
                document.getElementById('member-reviews')?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="inline-flex items-center gap-2 bg-[#FF5500] px-5 py-4 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-[#E04B00]"
            >
              <MessageSquarePlus className="h-4 w-4" /> VIẾT ĐÁNH GIÁ
            </button>
          </div>
        </div>
      </section>

      <main className="mx-auto max-w-7xl space-y-14 px-6 py-12">
        {/* ================================================================ */}
        {/* PILLAR 1: OFFICIAL GYM ARTICLES (WORKOUT / NUTRITION / BEGINNER / MOTIVATION) */}
        {/* ================================================================ */}
        <section id="gym-articles" className="space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#0A0A0A] pb-4">
            <div>
              <p className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-widest text-[#FF5500]">
                <BookOpen className="h-3.5 w-3.5" /> 01 / BÀI VIẾT CHÍNH THỨC TỪ PHÒNG GYM FITCORE
              </p>
              <h2 className="mt-1 text-2xl font-extrabold uppercase tracking-tight">
                CẨM NANG TẬP LUYỆN, DINH DƯỠNG &amp; ĐỘNG LỰC
              </h2>
            </div>

            <div className="inline-flex flex-wrap border border-[#0A0A0A] bg-white text-[11px] font-extrabold uppercase">
              {(
                [
                  ['ALL', 'TẤT CẢ BÀI VIẾT'],
                  ['WORKOUT_GUIDE', 'HƯỚNG DẪN TẬP'],
                  ['NUTRITION', 'CHẾ ĐỘ ĂN'],
                  ['BEGINNER', 'NGƯỜI MỚI BẮT ĐẦU'],
                  ['MOTIVATION', 'TRUYỀN CẢM HỨNG'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPostFilter(key)}
                  className={`px-3.5 py-2.5 tracking-wider transition ${
                    postFilter === key
                      ? 'bg-[#FF5500] text-white'
                      : 'text-zinc-700 hover:bg-[#F5F5F7]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {posts.length === 0 ? (
            <div className="border border-[#E4E4E7] bg-white p-10 text-center text-xs text-zinc-500">
              Chưa có bài viết nào trong chuyên mục này.
            </div>
          ) : (
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {posts.map((post) => {
                const catMeta = POST_CATEGORY_META[post.category];
                return (
                  <article
                    key={post.id}
                    onClick={() => setReadingPost(post)}
                    className="group flex cursor-pointer flex-col justify-between border border-[#E4E4E7] bg-white transition hover:border-[#0A0A0A]"
                  >
                    <div>
                      {/* Fixed 16:9 Editorial Cover Photo */}
                      <div className="relative h-48 w-full overflow-hidden bg-[#0A0A0A]">
                        {post.imageUrl ? (
                          <img
                            src={post.imageUrl}
                            alt={post.title}
                            className="h-full w-full object-cover opacity-90 transition duration-500 group-hover:scale-105"
                          />
                        ) : null}
                        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                        <span
                          className={`absolute left-3 top-3 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider ${catMeta.badgeCls}`}
                        >
                          {catMeta.label}
                        </span>
                        {post.isFeatured && (
                          <span className="absolute right-3 top-3 inline-flex items-center gap-1 bg-white/95 px-2 py-1 text-[9px] font-extrabold uppercase text-[#0A0A0A]">
                            <Flame className="h-3 w-3 text-[#FF5500]" /> NỔI BẬT
                          </span>
                        )}
                      </div>

                      {/* Pixel-Locked Body Slots */}
                      <div className="p-5">
                        <div className="flex h-5 items-center justify-between font-mono text-[11px] text-zinc-500">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5 text-[#FF5500]" />
                            {post.readTimeMin} phút đọc
                          </span>
                          <span>{new Date(post.createdAt).toLocaleDateString('vi-VN')}</span>
                        </div>

                        <h3 className="mt-2 h-14 line-clamp-2 text-base font-extrabold uppercase leading-7 tracking-tight text-[#0A0A0A] transition group-hover:text-[#FF5500]">
                          {post.title}
                        </h3>

                        <p className="mt-2 h-16 line-clamp-3 text-xs leading-5 text-zinc-600">
                          {post.summary}
                        </p>
                      </div>
                    </div>

                    {/* Locked Author & Read Footer */}
                    <div className="flex h-12 items-center justify-between border-t border-[#E4E4E7] bg-[#F5F5F7]/60 px-5 text-xs">
                      <span className="inline-flex items-center gap-1.5 truncate font-bold text-[#0A0A0A]">
                        <UserCheck className="h-3.5 w-3.5 shrink-0 text-[#FF5500]" />
                        <span className="truncate">{post.authorName}</span>
                      </span>
                      <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-extrabold uppercase text-[#FF5500]">
                        ĐỌC NGAY <ArrowRight className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* ================================================================ */}
        {/* PILLAR 2: VERIFIED MULTI-MEMBER REVIEWS */}
        {/* ================================================================ */}
        <section id="member-reviews" className="space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#0A0A0A] pb-4">
            <div>
              <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#FF5500]">
                02 / ĐÁNH GIÁ XÁC THỰC TỪ {distinctMembersCount} HỘI VIÊN KHÁC NHAU
              </p>
              <h2 className="mt-1 text-2xl font-extrabold uppercase tracking-tight">
                NHẬN XÉT THỰC TẾ VỀ DỊCH VỤ &amp; HUẤN LUYỆN VIÊN
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex border border-[#0A0A0A] bg-white text-xs font-extrabold uppercase">
                {(
                  [
                    ['ALL', 'TẤT CẢ'],
                    ['SERVICE', 'DỊCH VỤ'],
                    ['TRAINER', 'HUẤN LUYỆN VIÊN'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setReviewFilter(key)}
                    className={`px-4 py-2.5 tracking-wider transition ${
                      reviewFilter === key
                        ? 'bg-[#0A0A0A] text-white'
                        : 'text-zinc-600 hover:bg-[#F5F5F7]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setShowForm((v) => !v)}
                className="inline-flex items-center gap-2 bg-[#FF5500] px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-white hover:bg-[#E04B00]"
              >
                <MessageSquarePlus className="h-4 w-4" /> VIẾT ĐÁNH GIÁ
              </button>
            </div>
          </div>

          {/* Write Review Form */}
          {showForm && (
            <form onSubmit={handleSubmit} className="border border-[#0A0A0A] bg-white p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E4E7] pb-4">
                <h3 className="text-sm font-extrabold uppercase tracking-tight">
                  ĐĂNG BÀI ĐÁNH GIÁ (DÀNH CHO HỘI VIÊN ĐÃ MUA GÓI)
                </h3>
                <span className="bg-[#0A0A0A] px-2.5 py-1 text-[10px] font-bold uppercase text-white">
                  DÀNH CHO HỘI VIÊN FITCORE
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
                  <label className="block font-bold text-zinc-600">
                    Mức độ hài lòng ({rating} sao)
                  </label>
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
                  <label className="block font-bold text-zinc-600">
                    Nội dung chi tiết (tối thiểu 15 ký tự) *
                  </label>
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
                  {submitting ? 'ĐANG GỬI DUYỆT...' : 'GỬI ĐÁNH GIÁ CHỜ DUYỆT'}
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

          {/* Multi-Member Review Cards Grid — Pixel-Locked Alignment */}
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {reviews.map((rev) => (
              <article
                key={rev.id}
                className="flex flex-col justify-between border border-[#E4E4E7] border-t-[3px] border-t-[#FF5500] bg-white p-6"
              >
                <div>
                  <div className="flex h-7 items-center justify-between gap-2">
                    <div className="flex items-center gap-0.5">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Star
                          key={i}
                          className={`h-3.5 w-3.5 ${
                            i < rev.rating ? 'fill-[#FF5500] text-[#FF5500]' : 'text-zinc-200'
                          }`}
                        />
                      ))}
                    </div>
                    <span className="truncate bg-[#0A0A0A] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white">
                      {rev.type === 'TRAINER'
                        ? `PT • ${rev.trainerName ?? 'HLV'}`
                        : 'DỊCH VỤ & STUDIO'}
                    </span>
                  </div>

                  <h3 className="mt-3 h-12 line-clamp-2 text-sm font-extrabold uppercase leading-6 tracking-tight">
                    {rev.title}
                  </h3>
                  <p className="mt-2 h-20 line-clamp-4 text-xs leading-5 text-zinc-600">
                    {rev.content}
                  </p>
                </div>

                <div className="mt-4 flex h-9 items-center justify-between border-t border-[#E4E4E7] pt-3 text-xs">
                  <div className="flex min-w-0 items-center gap-1.5 font-bold text-[#0A0A0A]">
                    <span className="truncate">{rev.memberName}</span>
                    {rev.verifiedBuyer && (
                      <span className="inline-flex shrink-0 items-center gap-1 bg-[#16A34A]/10 px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-[#16A34A]">
                        <BadgeCheck className="h-3 w-3" /> ĐÃ MUA GÓI
                      </span>
                    )}
                  </div>
                  <span className="shrink-0 font-mono text-[10px] text-zinc-400">
                    {new Date(rev.createdAt).toLocaleDateString('vi-VN')}
                  </span>
                </div>
              </article>
            ))}
          </div>
        </section>
      </main>

      {/* Full Article Reader Modal (0px Swiss Editorial) */}
      {readingPost && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setReadingPost(null)}
        >
          <div
            className="my-auto w-full max-w-3xl border-2 border-[#0A0A0A] bg-white text-[#0A0A0A]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Cover Banner */}
            <div className="relative h-60 w-full bg-[#0A0A0A]">
              {readingPost.imageUrl && (
                <img
                  src={readingPost.imageUrl}
                  alt={readingPost.title}
                  className="h-full w-full object-cover opacity-80"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-[#0A0A0A] via-[#0A0A0A]/40 to-transparent" />
              <button
                type="button"
                onClick={() => setReadingPost(null)}
                aria-label="Đóng bài viết"
                className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center border border-white/30 bg-[#0A0A0A]/80 text-white hover:border-[#FF5500] hover:bg-[#FF5500]"
              >
                <X className="h-4 w-4" />
              </button>
              <div className="absolute inset-x-6 bottom-5 text-white">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider ${
                      POST_CATEGORY_META[readingPost.category].badgeCls
                    }`}
                  >
                    {POST_CATEGORY_META[readingPost.category].label}
                  </span>
                  <span className="font-mono text-[11px] text-zinc-300">
                    {readingPost.readTimeMin} phút đọc •{' '}
                    {new Date(readingPost.createdAt).toLocaleDateString('vi-VN')}
                  </span>
                </div>
                <h2 className="mt-2 text-xl font-extrabold uppercase leading-tight sm:text-2xl">
                  {readingPost.title}
                </h2>
              </div>
            </div>

            {/* Body */}
            <div className="max-h-[55vh] space-y-5 overflow-y-auto p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E4E7] pb-3 text-xs">
                <div>
                  <p className="font-extrabold uppercase text-[#0A0A0A]">
                    Tác giả: {readingPost.authorName}
                  </p>
                  <p className="text-[11px] text-zinc-500">{readingPost.authorRole}</p>
                </div>
                <span className="border border-[#0A0A0A] px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase">
                  FITCORE OFFICIAL GUIDE
                </span>
              </div>

              <p className="border-l-[3px] border-[#FF5500] bg-[#F5F5F7] p-4 text-sm font-semibold text-[#0A0A0A]">
                {readingPost.summary}
              </p>

              <div className="whitespace-pre-line text-sm leading-7 text-zinc-700">
                {readingPost.content}
              </div>
            </div>

            {/* Contextual Footer CTA */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E4E4E7] bg-[#F5F5F7] px-6 py-4">
              <button
                type="button"
                onClick={() => setReadingPost(null)}
                className="border border-[#0A0A0A] bg-white px-4 py-2.5 text-xs font-extrabold uppercase text-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-white"
              >
                ĐÓNG BÀI VIẾT
              </button>
              {readingPost.ctaHref && (
                <Link
                  href={readingPost.ctaHref}
                  onClick={() => setReadingPost(null)}
                  className="inline-flex items-center gap-2 bg-[#FF5500] px-5 py-2.5 text-xs font-extrabold uppercase tracking-wider text-white hover:bg-[#E04B00]"
                >
                  <span>{readingPost.ctaLabel ?? 'KHÁM PHÁ NGAY'}</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              )}
            </div>
          </div>
        </div>
      )}

      <PublicFooter />
    </div>
  );
}
