'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  MessageSquareQuote,
  Plus,
  Star,
  X,
} from 'lucide-react';
import type { ApiResponse } from '@gympilot/shared';
import { apiClient } from '@/lib/api';
import { LuxuryStageEntrance } from '@/components/ui/ScrollRevealSection';
import { useRealtimeListener } from '@/lib/realtime-sync';
import { toast } from '@/lib/toast';
import { useLazySlice } from '@/lib/use-lazy-slice';
import { ExpandableText } from '@/components/ui/ExpandableText';
import { SoftDeleteModal } from '@/components/ui/SoftDeleteModal';

type PostCategory = 'WORKOUT_GUIDE' | 'NUTRITION' | 'BEGINNER' | 'MOTIVATION';

interface AdminReviewItem {
  id: string;
  memberId: string;
  memberName: string;
  type: 'SERVICE' | 'TRAINER';
  trainerName: string | null;
  rating: number;
  title: string;
  content: string;
  status: 'PENDING' | 'PUBLISHED' | 'HIDDEN';
  isFeatured: boolean;
  createdAt: string;
}

interface AdminPostItem {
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
  isPublished: boolean;
  createdAt: string;
}

const CATEGORY_LABELS: Record<PostCategory, string> = {
  WORKOUT_GUIDE: 'HƯỚNG DẪN TẬP',
  NUTRITION: 'CHẾ ĐỘ ĂN',
  BEGINNER: 'NGƯỜI MỚI BẮT ĐẦU',
  MOTIVATION: 'TRUYỀN CẢM HỨNG',
};

const COVER_PRESETS: Record<PostCategory, string> = {
  WORKOUT_GUIDE: '/images/posts/workout-guide.jpg',
  NUTRITION: '/images/posts/nutrition.jpg',
  BEGINNER: '/images/posts/beginner.jpg',
  MOTIVATION: '/images/posts/motivation.jpg',
};

export default function AdminCommunityPage() {
  const [section, setSection] = useState<'REVIEWS' | 'POSTS'>('REVIEWS');

  // Reviews State
  const [reviews, setReviews] = useState<AdminReviewItem[]>([]);
  const [filter, setFilter] = useState<'ALL' | 'PENDING' | 'PUBLISHED' | 'HIDDEN' | 'FEATURED'>('ALL');
  const [loadingReviews, setLoadingReviews] = useState(true);

  // Official Gym Posts State
  const [posts, setPosts] = useState<AdminPostItem[]>([]);
  const [loadingPosts, setLoadingPosts] = useState(true);
  const [showPostModal, setShowPostModal] = useState(false);
  const [savingPost, setSavingPost] = useState(false);

  // New Post Form State
  const [postTitle, setPostTitle] = useState('');
  const [postCategory, setPostCategory] = useState<PostCategory>('WORKOUT_GUIDE');
  const [postAuthorName, setPostAuthorName] = useState('Ban Huấn Luyện FitCore');
  const [postAuthorRole, setPostAuthorRole] = useState('FitCore Coaching Team');
  const [postReadTime, setPostReadTime] = useState(5);
  const [postImageUrl, setPostImageUrl] = useState(COVER_PRESETS.WORKOUT_GUIDE);
  const [postSummary, setPostSummary] = useState('');
  const [postContent, setPostContent] = useState('');
  const [postCtaLabel, setPostCtaLabel] = useState('Đặt lịch PT hướng dẫn 1:1');
  const [postCtaHref, setPostCtaHref] = useState('/trainers');
  const [postFeatured, setPostFeatured] = useState(false);

  const loadReviews = useCallback(async () => {
    setLoadingReviews(true);
    try {
      const res = await apiClient.get<ApiResponse<AdminReviewItem[]>>('/reviews/admin');
      if (res.data.success) setReviews(res.data.data);
    } catch {
      toast.error('Không thể tải đánh giá', 'Chỉ Quản lý chi nhánh hoặc Super Admin được phép kiểm duyệt.');
    } finally {
      setLoadingReviews(false);
    }
  }, []);

  const loadPosts = useCallback(async () => {
    setLoadingPosts(true);
    try {
      const res = await apiClient.get<ApiResponse<AdminPostItem[]>>('/posts/admin');
      if (res.data.success) setPosts(res.data.data);
    } catch {
      toast.error('Không thể tải bài viết', 'Kiểm tra quyền tài khoản quản trị.');
    } finally {
      setLoadingPosts(false);
    }
  }, []);

  useEffect(() => {
    void Promise.all([loadReviews(), loadPosts()]);
  }, [loadReviews, loadPosts]);

  useRealtimeListener(['reviews', 'posts', 'community'], () => {
    void apiClient
      .get<ApiResponse<AdminReviewItem[]>>('/reviews/admin', { headers: { 'x-bypass-cache': '1' } })
      .then((res) => {
        if (res.data.success) setReviews(res.data.data);
      })
      .catch(() => {});
    void apiClient
      .get<ApiResponse<AdminPostItem[]>>('/posts/admin', { headers: { 'x-bypass-cache': '1' } })
      .then((res) => {
        if (res.data.success) setPosts(res.data.data);
      })
      .catch(() => {});
  });

  const [hideReviewTarget, setHideReviewTarget] = useState<AdminReviewItem | null>(null);
  const [deletePostTarget, setDeletePostTarget] = useState<AdminPostItem | null>(null);
  const [modalBusy, setModalBusy] = useState(false);

  // Review Moderation Actions (0ms Optimistic UI + Rollback)
  const setReviewStatus = async (r: AdminReviewItem, nextStatus: 'PUBLISHED' | 'HIDDEN') => {
    if (nextStatus === 'HIDDEN') {
      setHideReviewTarget(r);
      return;
    }
    const previous = reviews;
    setReviews((prev) =>
      prev.map((item) => (item.id === r.id ? { ...item, status: nextStatus } : item))
    );
    try {
      const res = await apiClient.patch<ApiResponse<{ id: string; status: string }>>(
        `/reviews/${r.id}`,
        { status: nextStatus }
      );
      if (res.data.success) {
        toast.success('Đã duyệt hiển thị công khai!', r.title);
      }
    } catch {
      setReviews(previous);
      toast.error('Thao tác thất bại', 'Không thể cập nhật trạng thái đánh giá.');
    }
  };

  const handleConfirmHideReview = async ({ reason }: { reason: string }) => {
    if (!hideReviewTarget) return;
    setModalBusy(true);
    const previous = reviews;
    setReviews((prev) =>
      prev.map((item) => (item.id === hideReviewTarget.id ? { ...item, status: 'HIDDEN' } : item))
    );
    try {
      const res = await apiClient.patch<ApiResponse<{ id: string; status: string }>>(
        `/reviews/${hideReviewTarget.id}`,
        { status: 'HIDDEN', reason }
      );
      if (res.data.success) {
        toast.success(
          'Đã từ chối / ẩn đánh giá',
          'Đã gửi thông báo giải trình 3 phần về cho tác giả đánh giá.'
        );
        setHideReviewTarget(null);
      }
    } catch {
      setReviews(previous);
      toast.error('Thao tác thất bại', 'Không thể ẩn bài đánh giá.');
    } finally {
      setModalBusy(false);
    }
  };

  const toggleFeaturedReview = async (r: AdminReviewItem) => {
    const nextFeatured = !r.isFeatured;
    const previous = reviews;
    setReviews((prev) =>
      prev.map((item) => (item.id === r.id ? { ...item, isFeatured: nextFeatured } : item))
    );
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
      }
    } catch {
      setReviews(previous);
      toast.error('Thao tác thất bại', 'Không thể thay đổi trạng thái nổi bật.');
    }
  };

  // Official Gym Posts Actions
  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPost(true);
    try {
      const res = await apiClient.post<ApiResponse<AdminPostItem>>('/posts', {
        title: postTitle.trim(),
        category: postCategory,
        summary: postSummary.trim(),
        content: postContent.trim(),
        imageUrl: postImageUrl.trim() || null,
        authorName: postAuthorName.trim() || 'Ban Huấn Luyện FitCore',
        authorRole: postAuthorRole.trim() || 'FitCore Coaching Team',
        readTimeMin: Number(postReadTime) || 5,
        ctaLabel: postCtaLabel.trim() || null,
        ctaHref: postCtaHref.trim() || null,
        isFeatured: postFeatured,
        isPublished: true,
      });
      if (res.data.success) {
        toast.success('Đã đăng bài viết phòng Gym!', `${res.data.data.title} đã hiển thị trên /community.`);
        setShowPostModal(false);
        setPostTitle('');
        setPostSummary('');
        setPostContent('');
        await loadPosts();
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể tạo bài viết mới.';
      toast.error('Đăng bài thất bại', msg);
    } finally {
      setSavingPost(false);
    }
  };

  const togglePostPublished = async (p: AdminPostItem) => {
    const previous = posts;
    const nextPublished = !p.isPublished;
    setPosts((prev) =>
      prev.map((item) => (item.id === p.id ? { ...item, isPublished: nextPublished } : item))
    );
    try {
      await apiClient.patch(`/posts/${p.id}`, { isPublished: nextPublished });
      toast.success(p.isPublished ? 'Đã ẩn bài viết' : 'Đã hiển thị bài viết', p.title);
    } catch {
      setPosts(previous);
      toast.error('Thao tác thất bại', 'Không thể cập nhật trạng thái bài viết.');
    }
  };

  const togglePostFeatured = async (p: AdminPostItem) => {
    const previous = posts;
    const nextFeatured = !p.isFeatured;
    setPosts((prev) =>
      prev.map((item) => (item.id === p.id ? { ...item, isFeatured: nextFeatured } : item))
    );
    try {
      await apiClient.patch(`/posts/${p.id}`, { isFeatured: nextFeatured });
      toast.success(p.isFeatured ? 'Đã gỡ nổi bật' : 'Đã ghim bài viết nổi bật', p.title);
    } catch {
      setPosts(previous);
      toast.error('Thao tác thất bại', 'Không thể cập nhật trạng thái nổi bật.');
    }
  };

  const softDeletePost = async (p: AdminPostItem) => {
    setDeletePostTarget(p);
  };

  const handleConfirmSoftDeletePost = async ({ reason }: { reason: string }) => {
    if (!deletePostTarget) return;
    setModalBusy(true);
    const previous = posts;
    setPosts((prev) => prev.filter((item) => item.id !== deletePostTarget.id));
    try {
      await apiClient.delete(`/posts/${deletePostTarget.id}`, { data: { reason } });
      toast.info('Đã gỡ bài viết', `${deletePostTarget.title} đã được gỡ khỏi trang Cộng đồng.`);
      setDeletePostTarget(null);
    } catch (err) {
      setPosts(previous);
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể gỡ bài viết.';
      toast.error('Thao tác thất bại', msg);
    } finally {
      setModalBusy(false);
    }
  };

  const pendingCount = reviews.filter((r) => r.status === 'PENDING').length;

  const visibleReviews = reviews.filter((r) => {
    if (filter === 'PENDING') return r.status === 'PENDING';
    if (filter === 'PUBLISHED') return r.status === 'PUBLISHED';
    if (filter === 'HIDDEN') return r.status === 'HIDDEN';
    if (filter === 'FEATURED') return r.isFeatured;
    return true;
  });

  const {
    visibleItems: renderedReviews,
    hasMore: hasMoreReviews,
    sentinelRef: adminReviewSentinelRef,
    loadMore: loadMoreReviews,
  } = useLazySlice(visibleReviews, 12, 12);

  return (
    <div className="flex flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E4E4E7] bg-white px-6 py-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-zinc-400">
            ADMIN PORTAL / TRUNG TÂM CỘNG ĐỒNG FITCORE
          </p>
          <h1 className="text-xl font-extrabold uppercase tracking-tight">
            KIỂM DUYỆT ĐÁNH GIÁ &amp; BÀI VIẾT PHÒNG GYM
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap gap-2.5 text-[11px] font-extrabold uppercase">
            <button
              type="button"
              onClick={() => setSection('REVIEWS')}
              className={`inline-flex items-center gap-1.5 border border-[#0A0A0A] px-4 py-2.5 transition ${
                section === 'REVIEWS' ? 'bg-[#0A0A0A] text-white' : 'bg-white text-zinc-600 hover:bg-[#F5F5F7]'
              }`}
            >
              <MessageSquareQuote className="h-3.5 w-3.5 text-[#FF5500]" />
              KIỂM DUYỆT ĐÁNH GIÁ
              {pendingCount > 0 && (
                <span className="bg-[#FF5500] px-1.5 py-0.5 font-mono text-[10px] text-white">
                  {pendingCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setSection('POSTS')}
              className={`inline-flex items-center gap-1.5 border border-[#0A0A0A] px-4 py-2.5 transition ${
                section === 'POSTS' ? 'bg-[#0A0A0A] text-white' : 'bg-white text-zinc-600 hover:bg-[#F5F5F7]'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5 text-[#FF5500]" />
              BÀI VIẾT PHÒNG GYM ({posts.length})
            </button>
          </div>

          {section === 'POSTS' && (
            <button
              type="button"
              onClick={() => setShowPostModal(true)}
              className="inline-flex items-center gap-1.5 bg-[#FF5500] px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-white hover:bg-[#E04B00]"
            >
              <Plus className="h-4 w-4" /> ĐĂNG BÀI VIẾT MỚI
            </button>
          )}
        </div>
      </header>

      <main className="space-y-4 p-6">
        <LuxuryStageEntrance className="space-y-4">
        {section === 'REVIEWS' ? (
          <>
            <div className="flex flex-wrap gap-1.5">
              {(['ALL', 'PENDING', 'PUBLISHED', 'HIDDEN', 'FEATURED'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilter(tab)}
                  className={`px-3 py-2 text-[11px] font-extrabold uppercase transition ${
                    filter === tab
                      ? tab === 'PENDING'
                        ? 'bg-[#FF5500] text-white'
                        : 'bg-[#0A0A0A] text-white'
                      : 'border border-[#E4E4E7] bg-white text-zinc-600 hover:border-[#0A0A0A]'
                  }`}
                >
                  {tab === 'ALL'
                    ? `TẤT CẢ (${reviews.length})`
                    : tab === 'PENDING'
                      ? `CHỜ DUYỆT (${pendingCount})`
                      : tab === 'PUBLISHED'
                        ? 'ĐANG HIỆN'
                        : tab === 'HIDDEN'
                          ? 'ĐÃ ẨN'
                          : 'NỔI BẬT'}
                </button>
              ))}
            </div>

            {loadingReviews ? (
              <div className="border border-[#E4E4E7] bg-white p-8 text-center text-xs font-bold uppercase text-zinc-400">
                ĐANG TẢI DANH SÁCH ĐÁNH GIÁ...
              </div>
            ) : visibleReviews.length === 0 ? (
              <div className="border border-[#E4E4E7] bg-white p-8 text-center text-xs text-zinc-500">
                Không có bài đánh giá nào trong mục này.
              </div>
            ) : (
              <>
                <div className="space-y-4">
                  {renderedReviews.map((r) => (
                    <div
                      key={r.id}
                      className="cv-auto flex flex-col justify-between gap-4 border border-[#E4E4E7] bg-white p-5 sm:flex-row sm:items-start"
                    >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2 text-[10px] font-extrabold uppercase">
                        <span
                          className={`px-2 py-0.5 text-white ${
                            r.status === 'PUBLISHED'
                              ? 'bg-[#16A34A]'
                              : r.status === 'PENDING'
                                ? 'bg-[#FF5500]'
                                : 'bg-zinc-500'
                          }`}
                        >
                          {r.status === 'PENDING' ? 'CHỜ DUYỆT (PENDING)' : r.status}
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
                      <ExpandableText
                        text={r.content}
                        threshold={160}
                        maxWidthClass="max-w-2xl"
                        className="text-xs text-zinc-600"
                      />
                      <p className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-500">
                        <MessageSquareQuote className="h-3.5 w-3.5 text-[#FF5500]" />
                        <span>
                          {r.memberName} • {new Date(r.createdAt).toLocaleString('vi-VN')}
                        </span>
                      </p>
                    </div>

                    <div className="flex shrink-0 flex-wrap gap-2">
                      {r.status === 'PENDING' ? (
                        <>
                          <button
                            type="button"
                            onClick={() => void setReviewStatus(r, 'PUBLISHED')}
                            className="inline-flex items-center gap-1.5 bg-[#16A34A] px-3 py-2 text-[11px] font-extrabold uppercase text-white transition hover:bg-[#15803D]"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" /> DUYỆT HIỂN THỊ
                          </button>
                          <button
                            type="button"
                            onClick={() => void setReviewStatus(r, 'HIDDEN')}
                            className="inline-flex items-center gap-1.5 border border-[#DC2626] px-3 py-2 text-[11px] font-extrabold uppercase text-[#DC2626] transition hover:bg-[#DC2626] hover:text-white"
                          >
                            <EyeOff className="h-3.5 w-3.5" /> TỪ CHỐI
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => void toggleFeaturedReview(r)}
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
                            onClick={() =>
                              void setReviewStatus(r, r.status === 'PUBLISHED' ? 'HIDDEN' : 'PUBLISHED')
                            }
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
                        </>
                      )}
                    </div>
                  </div>
                ))}
                </div>
                {hasMoreReviews && (
                  <div ref={adminReviewSentinelRef} className="pt-2 text-center">
                    <button
                      type="button"
                      onClick={loadMoreReviews}
                      className="border border-[#0A0A0A] bg-white px-5 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#0A0A0A] transition hover:bg-[#0A0A0A] hover:text-white"
                    >
                      TẢI THÊM ĐÁNH GIÁ ({renderedReviews.length}/{visibleReviews.length})
                    </button>
                  </div>
                )}
              </>
            )}
          </>
        ) : loadingPosts ? (
          <div className="border border-[#E4E4E7] bg-white p-8 text-center text-xs font-bold uppercase text-zinc-400">
            ĐANG TẢI DANH SÁCH BÀI VIẾT PHÒNG GYM...
          </div>
        ) : posts.length === 0 ? (
          <div className="border border-[#E4E4E7] bg-white p-8 text-center text-xs text-zinc-500">
            Chưa có bài viết nào. Hãy bấm <strong>+ ĐĂNG BÀI VIẾT MỚI</strong> để xuất bản cẩm nang.
          </div>
        ) : (
          <div className="space-y-4">
            {posts.map((p) => (
              <div
                key={p.id}
                className="flex flex-col justify-between gap-4 border border-[#E4E4E7] bg-white p-5 sm:flex-row sm:items-center"
              >
                <div className="flex items-start gap-4">
                  {p.imageUrl && (
                    <img
                      src={p.imageUrl}
                      alt={p.title}
                      loading="lazy"
                      decoding="async"
                      className="hidden h-20 w-32 shrink-0 border border-[#0A0A0A] object-cover sm:block"
                    />
                  )}
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-[10px] font-extrabold uppercase">
                      <span className="bg-[#0A0A0A] px-2 py-0.5 text-white">
                        {CATEGORY_LABELS[p.category]}
                      </span>
                      <span
                        className={`px-2 py-0.5 text-white ${
                          p.isPublished ? 'bg-[#16A34A]' : 'bg-zinc-500'
                        }`}
                      >
                        {p.isPublished ? 'ĐANG HIỂN THỊ' : 'ĐANG ẨN'}
                      </span>
                      {p.isFeatured && (
                        <span className="bg-[#FF5500] px-2 py-0.5 text-white">NỔI BẬT</span>
                      )}
                      <span className="font-mono text-zinc-500">{p.readTimeMin} phút đọc</span>
                    </div>
                    <h2 className="text-sm font-extrabold uppercase">{p.title}</h2>
                    <ExpandableText
                      text={p.summary}
                      threshold={120}
                      maxWidthClass="max-w-2xl"
                      className="text-xs text-zinc-600"
                    />
                    <p className="text-[11px] font-semibold text-zinc-500">
                      Tác giả: <strong>{p.authorName}</strong> ({p.authorRole}) •{' '}
                      {new Date(p.createdAt).toLocaleDateString('vi-VN')}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void togglePostFeatured(p)}
                    className={`inline-flex items-center gap-1 border px-3 py-2 text-[10px] font-extrabold uppercase ${
                      p.isFeatured
                        ? 'border-[#FF5500] bg-[#FF5500] text-white'
                        : 'border-[#0A0A0A] bg-white text-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-white'
                    }`}
                  >
                    <Star className="h-3 w-3" /> {p.isFeatured ? 'BỎ GHIM' : 'GHIM'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void togglePostPublished(p)}
                    className={`inline-flex items-center gap-1 px-3 py-2 text-[10px] font-extrabold uppercase text-white ${
                      p.isPublished ? 'bg-zinc-700 hover:bg-zinc-900' : 'bg-[#16A34A] hover:bg-[#15803D]'
                    }`}
                  >
                    {p.isPublished ? (
                      <>
                        <EyeOff className="h-3 w-3" /> ẨN BÀI
                      </>
                    ) : (
                      <>
                        <Eye className="h-3 w-3" /> HIỆN BÀI
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void softDeletePost(p)}
                    className="inline-flex items-center gap-1 whitespace-nowrap border border-[#DC2626] px-3 py-2 text-[10px] font-extrabold uppercase text-[#DC2626] transition hover:bg-[#DC2626] hover:text-white"
                    title="Khóa / Lưu trữ bài viết"
                  >
                    <Lock className="h-3 w-3" /> KHÓA BÀI
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
        </LuxuryStageEntrance>
      </main>

      {/* Modal: Create Official Gym Article */}
      {showPostModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/75 p-4">
          <div className="my-auto w-full max-w-2xl border border-[#0A0A0A] bg-white">
            <div className="flex items-center justify-between bg-[#0A0A0A] px-5 py-4 text-white">
              <div>
                <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#FF5500]">
                  FITCORE OFFICIAL CMS • ĐỘC QUYỀN PHÒNG GYM
                </p>
                <h3 className="text-sm font-extrabold uppercase">ĐĂNG BÀI VIẾT CỘNG ĐỒNG MỚI</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPostModal(false)}
                aria-label="Đóng"
                className="text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleCreatePost(e)} className="space-y-4 p-5 text-xs">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="mb-1 block font-bold uppercase text-zinc-600">
                    Tiêu đề bài viết *
                  </label>
                  <input
                    required
                    minLength={5}
                    value={postTitle}
                    onChange={(e) => setPostTitle(e.target.value)}
                    placeholder="VD: 5 bài tập giãn cơ cổ vai gáy cho dân văn phòng"
                    className="w-full border border-[#E4E4E7] px-3 py-2 text-sm outline-none focus:border-[#0A0A0A]"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">Chuyên mục *</label>
                  <select
                    value={postCategory}
                    onChange={(e) => {
                      const next = e.target.value as PostCategory;
                      setPostCategory(next);
                      setPostImageUrl(COVER_PRESETS[next]);
                    }}
                    className="w-full border border-[#E4E4E7] bg-white px-3 py-2 text-sm outline-none"
                  >
                    <option value="WORKOUT_GUIDE">Hướng dẫn tập</option>
                    <option value="NUTRITION">Chế độ ăn</option>
                    <option value="BEGINNER">Người mới bắt đầu</option>
                    <option value="MOTIVATION">Truyền cảm hứng</option>
                  </select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">Tác giả / HLV</label>
                  <input
                    value={postAuthorName}
                    onChange={(e) => setPostAuthorName(e.target.value)}
                    className="w-full border border-[#E4E4E7] px-3 py-2 outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">Chức danh</label>
                  <input
                    value={postAuthorRole}
                    onChange={(e) => setPostAuthorRole(e.target.value)}
                    className="w-full border border-[#E4E4E7] px-3 py-2 outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">Thời gian đọc (phút)</label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={postReadTime}
                    onChange={(e) => setPostReadTime(Number(e.target.value))}
                    className="w-full border border-[#E4E4E7] px-3 py-2 outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-bold uppercase text-zinc-600">
                  Ảnh bìa bài viết (URL / Thư viện ảnh FitCore)
                </label>
                <input
                  value={postImageUrl}
                  onChange={(e) => setPostImageUrl(e.target.value)}
                  className="w-full border border-[#E4E4E7] px-3 py-2 font-mono text-xs outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block font-bold uppercase text-zinc-600">
                  Tóm tắt ngắn (tối thiểu 15 ký tự) *
                </label>
                <textarea
                  required
                  minLength={15}
                  rows={2}
                  value={postSummary}
                  onChange={(e) => setPostSummary(e.target.value)}
                  placeholder="Mô tả súc tích giá trị bài viết mang lại cho hội viên..."
                  className="w-full border border-[#E4E4E7] p-3 text-sm outline-none focus:border-[#0A0A0A]"
                />
              </div>

              <div>
                <label className="mb-1 block font-bold uppercase text-zinc-600">
                  Nội dung chi tiết bài viết (tối thiểu 30 ký tự) *
                </label>
                <textarea
                  required
                  minLength={30}
                  rows={5}
                  value={postContent}
                  onChange={(e) => setPostContent(e.target.value)}
                  placeholder="Chia từng mục rõ ràng (1, 2, 3...) để hội viên dễ áp dụng ngay tại phòng tập..."
                  className="w-full border border-[#E4E4E7] p-3 text-sm outline-none focus:border-[#0A0A0A]"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">
                    Nút hành động (CTA Label)
                  </label>
                  <input
                    value={postCtaLabel}
                    onChange={(e) => setPostCtaLabel(e.target.value)}
                    className="w-full border border-[#E4E4E7] px-3 py-2 outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">
                    Đường dẫn CTA (Href)
                  </label>
                  <input
                    value={postCtaHref}
                    onChange={(e) => setPostCtaHref(e.target.value)}
                    className="w-full border border-[#E4E4E7] px-3 py-2 font-mono outline-none"
                  />
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2 font-bold text-zinc-700">
                <input
                  type="checkbox"
                  checked={postFeatured}
                  onChange={(e) => setPostFeatured(e.target.checked)}
                  className="h-4 w-4 accent-[#FF5500]"
                />
                <span>Ghim bài viết nổi bật lên đầu trang /community</span>
              </label>

              <div className="flex justify-end gap-2 border-t border-[#E4E4E7] pt-3">
                <button
                  type="button"
                  onClick={() => setShowPostModal(false)}
                  className="border border-[#E4E4E7] px-4 py-2 font-bold uppercase text-zinc-600"
                >
                  HỦY
                </button>
                <button
                  type="submit"
                  disabled={savingPost}
                  className="bg-[#FF5500] px-5 py-2 font-extrabold uppercase text-white hover:bg-[#E04B00] disabled:opacity-50"
                >
                  {savingPost ? 'ĐANG ĐĂNG BÀI...' : 'XUẤT BẢN BÀI VIẾT'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <SoftDeleteModal
        open={Boolean(hideReviewTarget)}
        title="ẨN BÀI ĐÁNH GIÁ CỘNG ĐỒNG"
        targetName={
          hideReviewTarget ? `"${hideReviewTarget.title}" — ${hideReviewTarget.memberName}` : ''
        }
        description="Bài đánh giá sẽ được ẩn khỏi danh sách công khai và tự động gửi thông báo giải trình về cho hội viên."
        confirmLabel="XÁC NHẬN ẨN ĐÁNH GIÁ"
        notifiesUser
        presetReasons={[
          'Nội dung chứa ngôn từ chưa phù hợp tiêu chuẩn cộng đồng',
          'Bài đánh giá trùng lặp hoặc thông tin chưa chính xác',
          'Tạm ẩn chờ xác minh trải nghiệm thực tế cùng CSKH',
        ]}
        loading={modalBusy}
        onClose={() => setHideReviewTarget(null)}
        onConfirm={handleConfirmHideReview}
      />

      <SoftDeleteModal
        open={Boolean(deletePostTarget)}
        title="GỠ BÀI VIẾT CỘNG ĐỒNG"
        targetName={deletePostTarget ? deletePostTarget.title : ''}
        description="Bài viết sẽ được gỡ khỏi trang Cộng đồng (/community) và lưu lý do thực hiện vào nhật ký hệ thống."
        confirmLabel="XÁC NHẬN GỠ BÀI VIẾT"
        presetReasons={[
          'Nội dung bài viết đã cũ, thay thế bằng cẩm nang mới',
          'Cần tạm gỡ để biên tập lại thông tin chuyên môn',
          'Chiến dịch cộng đồng đính kèm đã kết thúc',
        ]}
        loading={modalBusy}
        onClose={() => setDeletePostTarget(null)}
        onConfirm={handleConfirmSoftDeletePost}
      />
    </div>
  );
}
