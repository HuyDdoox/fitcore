'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  BadgeCheck,
  BookOpen,
  Clock,
  Flame,
  Loader2,
  MessageSquarePlus,
  Star,
  UserCheck,
} from 'lucide-react';
import type { ApiResponse } from '@gympilot/shared';
import {
  POST_CATEGORY_META,
  type CommunityPostItem,
  type PostCategory,
} from '@/components/community/ArticleReaderModal';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { FitTag } from '@/components/ui/FitTag';
import { FitCoreSectionDeck, type FitCoreDeckSection } from '@/components/ui/FitCoreSectionDeck';
import { apiClient } from '@/lib/api';
import { toast } from '@/lib/toast';
import { useIntersectionSentinel } from '@/lib/use-lazy-slice';

const ArticleReaderModal = dynamic(
  () => import('@/components/community/ArticleReaderModal').then((m) => m.ArticleReaderModal),
  { ssr: false }
);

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

interface PostsPageResponse {
  success: boolean;
  data: CommunityPostItem[];
  meta?: {
    total: number;
    limit: number;
    offset: number;
    hasMore: boolean;
    nextOffset: number | null;
  };
}

interface ReviewsPageResponse {
  success: boolean;
  data: ReviewItem[];
  meta?: {
    total: number;
    limit: number;
    offset: number;
    hasMore: boolean;
    nextOffset: number | null;
    overallCount: number;
    avgRating: number;
    distinctMembersCount: number;
  };
}

const POSTS_PAGE_SIZE = 2; // 1 crisp row x 2 articles per scroll step
const REVIEWS_PAGE_SIZE = 4; // 4 single-column reviews per lazy scroll batch

function CommunityHubPageContent() {
  const searchParams = useSearchParams();
  // Controlled Exclusive 1-Section Deck index (0: Articles & Reviews Hub, 1: Bottom CTA)
  const [deckIndex, setDeckIndex] = useState(0);

  // Pillar 1: Official Gym Knowledge Articles (Left Column — 2 articles/row inside locked 1-view box)
  const [postFilter, setPostFilter] = useState<'ALL' | PostCategory>('ALL');
  const [readingPost, setReadingPost] = useState<CommunityPostItem | null>(null);
  const articleScrollRef = useRef<HTMLDivElement | null>(null);

  // Pillar 2: Multi-Member Verified Reviews (Right Column — 1 review/row scrollable feed)
  const [reviewFilter, setReviewFilter] = useState<'ALL' | ReviewType>('ALL');
  const [showForm, setShowForm] = useState(false);
  const reviewScrollRef = useRef<HTMLDivElement | null>(null);

  const [type, setType] = useState<ReviewType>('SERVICE');
  const [trainerId, setTrainerId] = useState('');
  const [rating, setRating] = useState(5);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const {
    data: postsPages,
    isLoading: loadingPosts,
    isFetchingNextPage: fetchingMorePosts,
    hasNextPage: hasMorePosts,
    fetchNextPage: fetchMorePosts,
  } = useInfiniteQuery({
    queryKey: ['community-posts', postFilter],
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const params = new URLSearchParams({
        limit: String(POSTS_PAGE_SIZE),
        offset: String(pageParam),
      });
      if (postFilter !== 'ALL') params.set('category', postFilter);
      const res = await apiClient.get<PostsPageResponse>(`/posts?${params.toString()}`);
      return res.data;
    },
    getNextPageParam: (lastPage) =>
      lastPage.meta?.hasMore ? (lastPage.meta.nextOffset ?? undefined) : undefined,
  });

  const {
    data: reviewsPages,
    isLoading: loadingReviews,
    isFetchingNextPage: fetchingMoreReviews,
    hasNextPage: hasMoreReviews,
    fetchNextPage: fetchMoreReviews,
    refetch: refetchReviews,
  } = useInfiniteQuery({
    queryKey: ['community-reviews', reviewFilter],
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const params = new URLSearchParams({
        limit: String(REVIEWS_PAGE_SIZE),
        offset: String(pageParam),
      });
      if (reviewFilter !== 'ALL') params.set('type', reviewFilter);
      const res = await apiClient.get<ReviewsPageResponse>(`/reviews?${params.toString()}`);
      return res.data;
    },
    getNextPageParam: (lastPage) =>
      lastPage.meta?.hasMore ? (lastPage.meta.nextOffset ?? undefined) : undefined,
  });

  const { data: trainers = [] } = useQuery({
    queryKey: ['community-trainers-options'],
    queryFn: async () => {
      const res = await apiClient.get<ApiResponse<TrainerOption[]>>('/portal/trainers');
      return res.data.success ? res.data.data : [];
    },
    enabled: showForm,
  });

  const actionParam = searchParams.get('action');
  const typeParam = searchParams.get('type');
  const trainerIdParam = searchParams.get('trainerId');
  const sectionParam = searchParams.get('section');

  useEffect(() => {
    if (sectionParam === 'cta') {
      setDeckIndex(1);
    }
    if (actionParam === 'write-review') {
      setDeckIndex(0);
      setShowForm(true);
      if (typeParam === 'TRAINER') {
        setType('TRAINER');
      } else if (typeParam === 'SERVICE') {
        setType('SERVICE');
      }
      if (trainerIdParam) {
        setTrainerId(trainerIdParam);
      }
      reviewScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [actionParam, typeParam, trainerIdParam, sectionParam]);

  useEffect(() => {
    if (!trainerId && trainers.length > 0) {
      setTrainerId(trainers[0]!.id);
    }
  }, [trainerId, trainers]);

  const posts = useMemo(
    () => (postsPages?.pages ?? []).flatMap((p) => (p.success ? p.data : [])),
    [postsPages]
  );
  const totalPosts = postsPages?.pages[0]?.meta?.total ?? posts.length;

  const reviews = useMemo(
    () => (reviewsPages?.pages ?? []).flatMap((p) => (p.success ? p.data : [])),
    [reviewsPages]
  );
  const firstReviewMeta = reviewsPages?.pages[0]?.meta;
  const totalFilteredReviews = firstReviewMeta?.total ?? reviews.length;
  const overallReviewsCount = firstReviewMeta?.overallCount ?? reviews.length;
  const avgRating =
    firstReviewMeta?.avgRating !== undefined
      ? firstReviewMeta.avgRating.toFixed(1)
      : reviews.length > 0
        ? (reviews.reduce((s, r) => s + r.rating, 0) / reviews.length).toFixed(1)
        : '5.0';
  const distinctMembersCount =
    firstReviewMeta?.distinctMembersCount ?? new Set(reviews.map((r) => r.memberName)).size;

  // Scroll-Container IntersectionObserver for Left Column (Articles — never auto-dumps at top)
  const postSentinelRef = useIntersectionSentinel({
    onIntersect: () => {
      if ((articleScrollRef.current?.scrollTop ?? 0) <= 16) return;
      if (hasMorePosts && !fetchingMorePosts) void fetchMorePosts();
    },
    enabled: Boolean(hasMorePosts) && !fetchingMorePosts,
    rootRef: articleScrollRef,
    rootMargin: '0px 0px -16px 0px',
  });

  // Scroll-Container IntersectionObserver for Right Column (Reviews)
  const reviewSentinelRef = useIntersectionSentinel({
    onIntersect: () => {
      if (hasMoreReviews && !fetchingMoreReviews) void fetchMoreReviews();
    },
    enabled: Boolean(hasMoreReviews) && !fetchingMoreReviews,
    rootRef: reviewScrollRef,
    rootMargin: '0px 0px -16px 0px',
  });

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
        await refetchReviews();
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

  const deckSections: FitCoreDeckSection[] = [
    {
      id: 'community-hub',
      label: 'CẨM NANG & ĐÁNH GIÁ',
      surface: 'light',
      bgClass: 'bg-[#E8ECF2] text-[#0A0A0A]',
      content: (
        <div className="flex flex-1 flex-col bg-[#E8ECF2] text-[#0A0A0A]">
          {/* Compact Dark Editorial Header — fits 1366x600 cleanly in 1 view */}
          <section className="border-b border-[#262626] bg-[#0A0A0A] px-6 py-3 text-white sm:pl-14 xl:px-6">
            <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#FF5500]">
                  CỘNG ĐỒNG FITCORE • BÀI VIẾT CHUYÊN MÔN &amp; ĐÁNH GIÁ XÁC THỰC
                </p>
                <h1 className="mt-0.5 text-2xl font-extrabold uppercase leading-tight tracking-tight sm:text-3xl">
                  KIẾN THỨC TẬP LUYỆN &amp; TRẢI NGHIỆM HỘI VIÊN
                </h1>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="border border-[#262626] bg-[#161616] px-3 py-1.5 text-center">
                  <p className="font-mono text-base font-extrabold leading-tight text-white">
                    {totalPosts}
                  </p>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    CẨM NANG
                  </p>
                </div>
                <div className="border border-[#262626] bg-[#161616] px-3 py-1.5 text-center">
                  <p className="font-mono text-base font-extrabold leading-tight text-[#FF5500]">
                    {avgRating} / 5.0
                  </p>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    {overallReviewsCount} ĐÁNH GIÁ
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowForm(true);
                    reviewScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="inline-flex items-center gap-2 bg-[#FF5500] px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#0A0A0A] transition hover:bg-[#E04B00]"
                >
                  <MessageSquarePlus className="h-4 w-4" /> VIẾT ĐÁNH GIÁ
                </button>
              </div>
            </div>
          </section>

          {/* Split 2-Column Main Hub — Both columns lock cleanly inside 1 desktop viewport */}
          <main className="mx-auto w-full max-w-7xl flex-1 px-6 py-3 sm:pl-14 xl:px-6">
            <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
              {/* ================================================================ */}
              {/* LEFT COLUMN (7/12): OFFICIAL GYM ARTICLES — 2 CARDS PER ROW      */}
              {/* ================================================================ */}
              <section id="gym-articles" data-fc-stagger="1" className="space-y-2.5 lg:col-span-7">
                <div className="space-y-1.5 border-b border-[#0A0A0A] pb-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <p className="inline-flex items-center gap-1 font-mono text-[11px] font-bold uppercase tracking-widest text-[#B53800]">
                        <BookOpen className="h-3.5 w-3.5" /> 01 /
                      </p>
                      <h2 className="text-base font-extrabold uppercase tracking-tight sm:text-lg">
                        CẨM NANG TẬP LUYỆN &amp; DINH DƯỠNG
                      </h2>
                    </div>
                    <span className="font-mono text-[11px] font-bold uppercase text-zinc-600">
                      {posts.length}/{totalPosts} BÀI
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5 text-[11px] font-extrabold uppercase">
                    {(
                      [
                        ['ALL', 'TẤT CẢ'],
                        ['WORKOUT_GUIDE', 'HƯỚNG DẪN TẬP'],
                        ['NUTRITION', 'CHẾ ĐỘ ĂN'],
                        ['BEGINNER', 'NGƯỜI MỚI'],
                        ['MOTIVATION', 'CẢM HỨNG'],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => {
                          setPostFilter(key);
                          articleScrollRef.current?.scrollTo({ top: 0 });
                        }}
                        className={`flex-1 whitespace-nowrap border border-[#0A0A0A] px-2 py-1.5 tracking-wider transition ${
                          postFilter === key
                            ? 'bg-[#FF5500] text-[#0A0A0A]'
                            : 'bg-white text-zinc-700 hover:bg-[#F5F5F7]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Independent Scrollable Article Feed (fits 100% inside 1 desktop screen) */}
                <div
                  ref={articleScrollRef}
                  className="fitcore-scroll pr-1 lg:h-[calc(100vh-var(--fc-header-offset,65px)-240px)] lg:overflow-y-auto"
                >
                  {loadingPosts ? (
                    <div className="grid gap-4 sm:grid-cols-2">
                      {Array.from({ length: 2 }).map((_, idx) => (
                        <div
                          key={idx}
                          className="h-[228px] animate-pulse border border-[#E4E4E7] bg-white"
                        />
                      ))}
                    </div>
                  ) : posts.length === 0 ? (
                    <div className="border border-[#E4E4E7] bg-white p-8 text-center text-xs text-zinc-600">
                      Chưa có bài viết nào trong chuyên mục này.
                    </div>
                  ) : (
                    <>
                      <div className="grid gap-4 sm:grid-cols-2">
                        {posts.map((post) => {
                          const catMeta = POST_CATEGORY_META[post.category];
                          return (
                            <article
                              key={post.id}
                              onClick={() => setReadingPost(post)}
                              className="cv-auto group flex cursor-pointer flex-col justify-between border border-[#E4E4E7] bg-white transition duration-150 hover:-translate-x-[1px] hover:-translate-y-[1px] hover:border-[#0A0A0A] hover:shadow-[0_0_0_1px_#0A0A0A,4px_4px_0px_#0A0A0A]"
                            >
                              <div>
                                <div className="relative h-24 w-full overflow-hidden bg-[#0A0A0A] [@media(min-height:760px)]:h-36">
                                  {post.imageUrl ? (
                                    <img
                                      src={post.imageUrl}
                                      alt={post.title}
                                      loading="lazy"
                                      decoding="async"
                                      className="h-full w-full object-cover opacity-90 transition duration-500 group-hover:scale-105"
                                    />
                                  ) : null}
                                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                                  <span
                                    className={`absolute left-2.5 top-2 px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-wider ${catMeta.badgeCls}`}
                                  >
                                    {catMeta.label}
                                  </span>
                                  {post.isFeatured && (
                                    <span className="absolute right-2.5 top-2 inline-flex items-center gap-1 bg-white/95 px-2 py-0.5 text-[11px] font-extrabold uppercase text-[#0A0A0A]">
                                      <Flame className="h-3 w-3 text-[#B53800]" /> NỔI BẬT
                                    </span>
                                  )}
                                </div>

                                <div className="p-3">
                                  <div className="flex h-4 items-center justify-between font-mono text-[11px] text-zinc-600">
                                    <span className="inline-flex items-center gap-1">
                                      <Clock className="h-3 w-3 text-[#B53800]" />
                                      {post.readTimeMin} phút đọc
                                    </span>
                                    <span>{new Date(post.createdAt).toLocaleDateString('vi-VN')}</span>
                                  </div>

                                  <h3 className="mt-1 h-10 line-clamp-2 text-xs font-extrabold uppercase leading-5 tracking-tight text-[#0A0A0A] transition group-hover:text-[#B53800]">
                                    {post.title}
                                  </h3>

                                  <p className="mt-1 h-8 line-clamp-2 text-[11px] leading-4 text-zinc-600">
                                    {post.summary}
                                  </p>
                                </div>
                              </div>

                              <div className="flex h-8 items-center justify-between border-t border-[#E4E4E7] bg-[#F5F5F7]/60 px-3 text-[11px]">
                                <span className="inline-flex items-center gap-1 truncate font-bold text-[#0A0A0A]">
                                  <UserCheck className="h-3 w-3 shrink-0 text-[#B53800]" />
                                  <span className="truncate">{post.authorName}</span>
                                </span>
                                <span className="inline-flex shrink-0 items-center gap-1 font-extrabold uppercase text-[#B53800]">
                                  ĐỌC NGAY <ArrowRight className="h-3 w-3" />
                                </span>
                              </div>
                            </article>
                          );
                        })}
                      </div>

                      {/* Lazy Load Sentinel for Articles */}
                      <div ref={postSentinelRef} className="py-2.5 text-center">
                        {fetchingMorePosts ? (
                          <span className="inline-flex items-center gap-2 font-mono text-[11px] font-bold uppercase text-zinc-600">
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#B53800]" />
                            ĐANG TẢI THÊM BÀI VIẾT...
                          </span>
                        ) : hasMorePosts ? (
                          <button
                            type="button"
                            onClick={() => void fetchMorePosts()}
                            className="border border-[#0A0A0A] bg-white px-4 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#0A0A0A] transition hover:bg-[#0A0A0A] hover:text-white"
                          >
                            TẢI THÊM BÀI VIẾT ({posts.length}/{totalPosts})
                          </button>
                        ) : (
                          <p className="font-mono text-[11px] uppercase text-zinc-600">
                            • ĐÃ HIỂN THỊ TOÀN BỘ {totalPosts} BÀI CẨM NANG •
                          </p>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </section>

              {/* ================================================================ */}
              {/* RIGHT COLUMN (5/12): LOCKED SCROLLABLE VERIFIED REVIEWS FEED     */}
              {/* ================================================================ */}
              <aside id="member-reviews" data-fc-stagger="2" className="space-y-2.5 lg:col-span-5">
                <div className="space-y-1.5 border-b border-[#0A0A0A] pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#B53800]">
                        02 /
                      </p>
                      <h2 className="text-base font-extrabold uppercase tracking-tight sm:text-lg">
                        NHẬN XÉT THỰC TẾ ({distinctMembersCount} HV)
                      </h2>
                    </div>
                    <span className="font-mono text-[11px] font-bold uppercase text-zinc-600">
                      {reviews.length}/{totalFilteredReviews}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex flex-wrap gap-1.5 text-[11px] font-extrabold uppercase">
                      {(
                        [
                          ['ALL', 'TẤT CẢ'],
                          ['SERVICE', 'DỊCH VỤ'],
                          ['TRAINER', 'HLV'],
                        ] as const
                      ).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => {
                            setReviewFilter(key);
                            reviewScrollRef.current?.scrollTo({ top: 0 });
                          }}
                          className={`border border-[#0A0A0A] px-2.5 py-1.5 tracking-wider transition ${
                            reviewFilter === key
                              ? 'bg-[#0A0A0A] text-white'
                              : 'bg-white text-zinc-600 hover:bg-[#F5F5F7]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setShowForm((v) => !v);
                        reviewScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="inline-flex items-center gap-1.5 bg-[#FF5500] px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#0A0A0A] transition hover:bg-[#E04B00]"
                    >
                      <MessageSquarePlus className="h-3.5 w-3.5" />
                      {showForm ? 'ĐÓNG FORM' : 'VIẾT ĐÁNH GIÁ'}
                    </button>
                  </div>
                </div>

                {/* Independent Scrollable 1-Column Review Feed (includes inline Write Form so page NEVER overflows) */}
                <div
                  ref={reviewScrollRef}
                  className="fitcore-scroll space-y-2.5 pr-1 lg:h-[calc(100vh-var(--fc-header-offset,65px)-240px)] lg:overflow-y-auto"
                >
                  {showForm && (
                    <form onSubmit={handleSubmit} className="border border-[#0A0A0A] bg-white p-3.5 text-xs">
                      <div className="flex items-center justify-between gap-2 border-b border-[#E4E4E7] pb-2.5">
                        <h3 className="font-extrabold uppercase tracking-tight">
                          ĐĂNG ĐÁNH GIÁ (HỘI VIÊN ĐÃ MUA GÓI)
                        </h3>
                        <FitTag label="FITCORE VERIFIED" surface="light" />
                      </div>

                      <div className="mt-2.5 space-y-2.5">
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setType('SERVICE')}
                            className={`border py-1.5 font-extrabold uppercase ${
                              type === 'SERVICE'
                                ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white'
                                : 'border-[#E4E4E7] bg-[#F5F5F7] text-zinc-600'
                            }`}
                          >
                            DỊCH VỤ
                          </button>
                          <button
                            type="button"
                            onClick={() => setType('TRAINER')}
                            className={`border py-1.5 font-extrabold uppercase ${
                              type === 'TRAINER'
                                ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white'
                                : 'border-[#E4E4E7] bg-[#F5F5F7] text-zinc-600'
                            }`}
                          >
                            HUẤN LUYỆN VIÊN
                          </button>
                        </div>

                        {type === 'TRAINER' && (
                          <div>
                            <label className="block font-bold text-zinc-600">Chọn PT cần đánh giá</label>
                            <select
                              value={trainerId}
                              onChange={(e) => setTrainerId(e.target.value)}
                              className="mt-1 w-full border border-[#E4E4E7] bg-white px-3 py-1.5"
                            >
                              {trainers.map((t) => (
                                <option key={t.id} value={t.id}>
                                  {t.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}

                        <div className="flex items-center justify-between">
                          <label className="font-bold text-zinc-600">Đánh giá ({rating} sao)</label>
                          <div className="flex items-center gap-1">
                            {[1, 2, 3, 4, 5].map((star) => (
                              <button
                                key={star}
                                type="button"
                                onClick={() => setRating(star)}
                                className="p-0.5"
                                aria-label={`${star} sao`}
                              >
                                <Star
                                  className={`h-4 w-4 ${
                                    star <= rating ? 'fill-[#FF5500] text-[#FF5500]' : 'text-zinc-300'
                                  }`}
                                />
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <label className="block font-bold text-zinc-600">Tiêu đề bài đánh giá *</label>
                          <input
                            required
                            minLength={5}
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                            placeholder="VD: Không gian rất sạch, HLV hướng dẫn cực kỳ tận tâm"
                            className="mt-1 w-full border border-[#E4E4E7] px-3 py-1.5 text-xs outline-none focus:border-[#0A0A0A]"
                          />
                        </div>

                        <div>
                          <label className="block font-bold text-zinc-600">
                            Nội dung chi tiết (tối thiểu 15 ký tự) *
                          </label>
                          <textarea
                            required
                            minLength={15}
                            rows={2}
                            value={content}
                            onChange={(e) => setContent(e.target.value)}
                            placeholder="Chia sẻ trải nghiệm thực tế của bạn sau khi tập luyện tại FitCore..."
                            className="mt-1 w-full border border-[#E4E4E7] px-3 py-1.5 text-xs outline-none focus:border-[#0A0A0A]"
                          />
                        </div>
                      </div>

                      <div className="mt-3 flex items-center gap-2">
                        <button
                          type="submit"
                          disabled={submitting}
                          className="flex-1 bg-[#FF5500] py-2 text-[11px] font-extrabold uppercase tracking-wider text-[#0A0A0A] hover:bg-[#E04B00] disabled:opacity-50"
                        >
                          {submitting ? 'ĐANG GỬI DUYỆT...' : 'ĐĂNG BÀI ĐÁNH GIÁ'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowForm(false)}
                          className="border border-[#E4E4E7] px-3.5 py-2 text-[11px] font-bold uppercase text-zinc-600"
                        >
                          HỦY
                        </button>
                      </div>
                    </form>
                  )}

                  {loadingReviews ? (
                    Array.from({ length: 3 }).map((_, idx) => (
                      <div
                        key={idx}
                        className="h-28 animate-pulse border border-[#E4E4E7] border-t-[3px] border-t-zinc-300 bg-white p-3.5"
                      />
                    ))
                  ) : reviews.length === 0 ? (
                    <div className="border border-[#E4E4E7] bg-white p-6 text-center text-xs text-zinc-600">
                      Chưa có đánh giá nào trong bộ lọc này.
                    </div>
                  ) : (
                    <>
                      {reviews.map((rev) => (
                        <article
                          key={rev.id}
                          className="cv-auto border border-[#E4E4E7] border-t-[3px] border-t-[#FF5500] bg-white p-3 transition hover:border-[#0A0A0A]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-0.5">
                              {Array.from({ length: 5 }).map((_, i) => (
                                <Star
                                  key={i}
                                  className={`h-3 w-3 ${
                                    i < rev.rating
                                      ? 'fill-[#FF5500] text-[#FF5500]'
                                      : 'text-zinc-200'
                                  }`}
                                />
                              ))}
                            </div>
                            <FitTag
                              label={
                                rev.type === 'TRAINER'
                                  ? `PT • ${rev.trainerName ?? 'HLV'}`
                                  : 'DỊCH VỤ & STUDIO'
                              }
                              surface="light"
                              className="max-w-[60%] truncate"
                            />
                          </div>

                          <h3 className="mt-1.5 text-xs font-extrabold uppercase leading-snug tracking-tight text-[#0A0A0A]">
                            {rev.title}
                          </h3>
                          <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-zinc-600">
                            {rev.content}
                          </p>

                          <div className="mt-2 flex items-center justify-between border-t border-[#E4E4E7] pt-2 text-[11px]">
                            <div className="flex min-w-0 items-center gap-1.5 font-bold text-[#0A0A0A]">
                              <span className="truncate">{rev.memberName}</span>
                              {rev.verifiedBuyer && (
                                <span className="inline-flex shrink-0 items-center gap-0.5 bg-[#16A34A]/10 px-1.5 py-0.5 text-[11px] font-extrabold uppercase text-[#166534]">
                                  <BadgeCheck className="h-3 w-3" /> ĐÃ MUA GÓI
                                </span>
                              )}
                            </div>
                            <span className="shrink-0 font-mono text-[11px] text-zinc-600">
                              {new Date(rev.createdAt).toLocaleDateString('vi-VN')}
                            </span>
                          </div>
                        </article>
                      ))}

                      {/* Infinite Scroll Sentinel inside Review Panel */}
                      <div ref={reviewSentinelRef} className="py-2 text-center">
                        {fetchingMoreReviews ? (
                          <span className="inline-flex items-center gap-2 font-mono text-[11px] font-bold uppercase text-zinc-600">
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#B53800]" />
                            ĐANG TẢI THÊM ĐÁNH GIÁ...
                          </span>
                        ) : hasMoreReviews ? (
                          <button
                            type="button"
                            onClick={() => void fetchMoreReviews()}
                            className="w-full border border-[#0A0A0A] bg-white py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#0A0A0A] transition hover:bg-[#0A0A0A] hover:text-white"
                          >
                            CUỘN HOẶC BẤM ĐỂ XEM THÊM ({reviews.length}/{totalFilteredReviews})
                          </button>
                        ) : (
                          <p className="font-mono text-[11px] uppercase text-zinc-600">
                            • ĐÃ HIỂN THỊ ĐỦ {totalFilteredReviews} ĐÁNH GIÁ XÁC THỰC •
                          </p>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </aside>
            </div>
          </main>
        </div>
      ),
    },
    {
      id: 'community-cta',
      label: 'ĐĂNG KÝ TRẢI NGHIỆM',
      surface: 'dark',
      bgClass: 'bg-[#0A0A0A] text-white',
      hasEmbeddedFooter: true,
      content: (
        <div className="flex flex-1 flex-col justify-between bg-[#0A0A0A] text-white">
          <section
            data-testid="community-bottom-cta"
            className="mx-auto flex w-full max-w-7xl flex-1 items-center px-6 py-4 sm:pl-14 xl:px-6"
          >
            <div
              data-fc-stagger="1"
              className="flex w-full flex-wrap items-center justify-between gap-4 border border-[#262626] bg-[#161616] p-5"
            >
              <div>
                <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#FF5500]">
                  SẴN SÀNG TRẢI NGHIỆM THỰC TẾ CÙNG CỘNG ĐỒNG FITCORE
                </p>
                <h2 className="mt-1 text-lg font-extrabold uppercase tracking-tight sm:text-xl">
                  CHỌN GÓI HỘI VIÊN HOẶC ĐẶT LỊCH KÈM RIÊNG PT 1:1 NGAY HÔM NAY
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href="/memberships?section=plans&tab=gym"
                  data-testid="cta-community-plans"
                  className="inline-flex items-center gap-2 border border-[#262626] bg-[#0A0A0A] px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-zinc-200 transition hover:border-white hover:text-white"
                >
                  XEM GÓI HỘI VIÊN
                </Link>
                <Link
                  href="/memberships?section=trial"
                  data-testid="cta-community-trial"
                  className="inline-flex items-center gap-2 bg-[#FF5500] px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#0A0A0A] transition hover:bg-[#E04B00]"
                >
                  NHẬN TẬP THỬ 0₫ <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/trainers"
                  data-testid="cta-community-trainers"
                  className="inline-flex items-center gap-2 border border-[#262626] bg-[#0A0A0A] px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-zinc-200 transition hover:border-white hover:text-white"
                >
                  CHỌN HLV PT 1:1
                </Link>
              </div>
            </div>
          </section>
          <PublicFooter compact onScrollTop={() => setDeckIndex(0)} />
        </div>
      ),
    },
  ];

  return (
    <div className="w-full">
      <FitCoreSectionDeck
        surface="light"
        activeIndex={deckIndex}
        onActiveIndexChange={setDeckIndex}
        sections={deckSections}
      />

      {/* Lazy-loaded Article Reader Modal */}
      {readingPost && (
        <ArticleReaderModal post={readingPost} onClose={() => setReadingPost(null)} />
      )}
    </div>
  );
}

export default function CommunityHubPage() {
  return (
    <Suspense fallback={<div className="h-[calc(100vh-65px)] bg-[#E8ECF2]" />}>
      <CommunityHubPageContent />
    </Suspense>
  );
}
