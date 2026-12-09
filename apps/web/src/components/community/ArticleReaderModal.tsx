'use client';

import Link from 'next/link';
import { ArrowRight, X } from 'lucide-react';

export type PostCategory = 'WORKOUT_GUIDE' | 'NUTRITION' | 'BEGINNER' | 'MOTIVATION';

export interface CommunityPostItem {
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

export const POST_CATEGORY_META: Record<PostCategory, { label: string; badgeCls: string }> = {
  WORKOUT_GUIDE: {
    label: 'HƯỚNG DẪN TẬP',
    badgeCls: 'border border-rose-300 border-l-[3px] border-l-rose-600 bg-rose-50 text-rose-800',
  },
  NUTRITION: {
    label: 'CHẾ ĐỘ ĂN',
    badgeCls: 'border border-teal-300 border-l-[3px] border-l-teal-600 bg-teal-50 text-teal-800',
  },
  BEGINNER: {
    label: 'NGƯỜI MỚI BẮT ĐẦU',
    badgeCls: 'border border-sky-300 border-l-[3px] border-l-blue-600 bg-sky-50 text-blue-800',
  },
  MOTIVATION: {
    label: 'TRUYỀN CẢM HỨNG',
    badgeCls: 'border border-indigo-300 border-l-[3px] border-l-indigo-600 bg-indigo-50 text-indigo-900',
  },
};

export function ArticleReaderModal({
  post,
  onClose,
}: {
  post: CommunityPostItem;
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="my-auto w-full max-w-3xl border-2 border-[#0A0A0A] bg-white text-[#0A0A0A]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cover Banner */}
        <div className="relative h-60 w-full bg-[#0A0A0A]">
          {post.imageUrl && (
            <img
              src={post.imageUrl}
              alt={post.title}
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover opacity-80"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#0A0A0A] via-[#0A0A0A]/40 to-transparent" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng bài viết"
            className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center border border-white/30 bg-[#0A0A0A]/80 text-white hover:border-[#FF5500] hover:bg-[#FF5500]"
          >
            <X className="h-4 w-4" />
          </button>
          <div className="absolute inset-x-6 bottom-5 text-white">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider ${
                  POST_CATEGORY_META[post.category].badgeCls
                }`}
              >
                {POST_CATEGORY_META[post.category].label}
              </span>
              <span className="font-mono text-[11px] text-zinc-300">
                {post.readTimeMin} phút đọc • {new Date(post.createdAt).toLocaleDateString('vi-VN')}
              </span>
            </div>
            <h2 className="mt-2 text-xl font-extrabold uppercase leading-tight sm:text-2xl">
              {post.title}
            </h2>
          </div>
        </div>

        {/* Body */}
        <div className="max-h-[55vh] space-y-5 overflow-y-auto p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E4E7] pb-3 text-xs">
            <div>
              <p className="font-extrabold uppercase text-[#0A0A0A]">Tác giả: {post.authorName}</p>
              <p className="text-[11px] text-zinc-500">{post.authorRole}</p>
            </div>
            <span className="border border-[#0A0A0A] px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase">
              FITCORE OFFICIAL GUIDE
            </span>
          </div>

          <p className="border-l-[3px] border-[#FF5500] bg-[#F5F5F7] p-4 text-sm font-semibold text-[#0A0A0A]">
            {post.summary}
          </p>

          <div className="whitespace-pre-line text-sm leading-7 text-zinc-700">{post.content}</div>
        </div>

        {/* Contextual Footer CTA */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E4E4E7] bg-[#F5F5F7] px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="border border-[#0A0A0A] bg-white px-4 py-2.5 text-xs font-extrabold uppercase text-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-white"
          >
            ĐÓNG BÀI VIẾT
          </button>
          {post.ctaHref && (
            <Link
              href={post.ctaHref}
              onClick={onClose}
              className="inline-flex items-center gap-2 bg-[#FF5500] px-5 py-2.5 text-xs font-extrabold uppercase tracking-wider text-white hover:bg-[#E04B00]"
            >
              <span>{post.ctaLabel ?? 'KHÁM PHÁ NGAY'}</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
