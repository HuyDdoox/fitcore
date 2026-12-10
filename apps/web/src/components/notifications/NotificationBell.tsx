'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  CalendarCheck2,
  Check,
  CheckCheck,
  CreditCard,
  Dumbbell,
  Sparkles,
} from 'lucide-react';
import { apiClient } from '@/lib/api';
import { useAuthStore } from '@/lib/auth-store';
import {
  formatRelativeTimeVi,
  resolveNotificationMeta,
  type NotificationVisualKind,
} from '@/lib/notification-meta';
import { toast } from '@/lib/toast';

export interface UserNotificationItem {
  id: string;
  type?: string;
  title: string;
  content: string;
  isRead: boolean;
  sentAt?: string;
  createdAt?: string;
}

interface NotificationsApiResponse {
  success: boolean;
  data: UserNotificationItem[];
  meta?: {
    total: number;
    unreadCount: number;
  };
}

function NotificationKindIcon({ kind }: { kind: NotificationVisualKind }) {
  switch (kind) {
    case 'PAYMENT':
      return <CreditCard className="h-4 w-4" />;
    case 'PT':
      return <Dumbbell className="h-4 w-4" />;
    case 'CLASS':
      return <CalendarCheck2 className="h-4 w-4" />;
    default:
      return <Sparkles className="h-4 w-4" />;
  }
}

export function NotificationBell({
  variant = 'light',
  viewport = 'all',
}: {
  variant?: 'light' | 'dark';
  viewport?: 'all' | 'mobile-only' | 'desktop-only';
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const [isDesktop, setIsDesktop] = useState(true);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'ALL' | 'UNREAD'>('ALL');
  const [busyAll, setBusyAll] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (viewport === 'all' || typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const sync = () => setIsDesktop(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, [viewport]);

  const shouldRender =
    viewport === 'all' ||
    (viewport === 'desktop-only' && isDesktop) ||
    (viewport === 'mobile-only' && !isDesktop);

  const queryKey = ['user-notifications', user?.id ?? 'anon'] as const;

  const { data, isLoading, refetch } = useQuery({
    queryKey,
    queryFn: async () => {
      const res = await apiClient.get<NotificationsApiResponse>('/notifications?limit=40');
      if (!res.data.success) {
        return { items: [] as UserNotificationItem[], unreadCount: 0, total: 0 };
      }
      const items = res.data.data;
      const unreadCount =
        res.data.meta?.unreadCount ?? items.filter((item) => !item.isRead).length;
      return {
        items,
        unreadCount,
        total: res.data.meta?.total ?? items.length,
      };
    },
    enabled: Boolean(user) && shouldRender,
    staleTime: 20_000,
    retry: false,
  });

  const items = data?.items ?? [];
  const unreadCount = data?.unreadCount ?? 0;
  const visibleItems = tab === 'UNREAD' ? items.filter((n) => !n.isRead) : items;

  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  if (!user || !shouldRender) return null;

  const markSingleRead = async (id: string, showToast = true) => {
    type BellCache = {
      items: UserNotificationItem[];
      unreadCount: number;
      total: number;
    };
    const previous = queryClient.getQueryData<BellCache>(queryKey);
    queryClient.setQueryData<BellCache>(queryKey, (prev) => {
      if (!prev) return prev;
      let decremented = 0;
      const nextItems = prev.items.map((n) => {
        if (n.id === id && !n.isRead) {
          decremented = 1;
          return { ...n, isRead: true };
        }
        return n;
      });
      return {
        ...prev,
        items: nextItems,
        unreadCount: Math.max(0, prev.unreadCount - decremented),
      };
    });
    try {
      await apiClient.patch(`/notifications/${id}/read`);
      if (showToast) toast.info('Đã đánh dấu đã đọc');
    } catch {
      if (previous) queryClient.setQueryData<BellCache>(queryKey, previous);
      if (showToast) toast.error('Không thể cập nhật thông báo');
    }
  };

  const markAllRead = async () => {
    type BellCache = {
      items: UserNotificationItem[];
      unreadCount: number;
      total: number;
    };
    const previous = queryClient.getQueryData<BellCache>(queryKey);
    setBusyAll(true);
    queryClient.setQueryData<BellCache>(queryKey, (prev) =>
      prev
        ? {
            ...prev,
            items: prev.items.map((n) => ({ ...n, isRead: true })),
            unreadCount: 0,
          }
        : prev
    );
    try {
      await apiClient.patch('/notifications/read-all');
      toast.success('Đã đọc tất cả thông báo');
    } catch {
      if (previous) queryClient.setQueryData<BellCache>(queryKey, previous);
      toast.error('Không thể cập nhật thông báo');
    } finally {
      setBusyAll(false);
    }
  };

  const isDark = variant === 'dark';

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label={unreadCount > 0 ? `Thông báo (${unreadCount} chưa đọc)` : 'Thông báo'}
        aria-expanded={open}
        data-testid="notification-bell"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) void refetch();
        }}
        className={`relative flex h-9 w-9 items-center justify-center border transition ${
          isDark
            ? open
              ? 'border-[#FF5500] bg-[#FF5500] text-[#0A0A0A]'
              : 'border-[#262626] bg-[#161616] text-zinc-200 hover:border-[#FF5500] hover:text-white'
            : open
              ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white'
              : 'border-slate-300 bg-white text-[#0A0A0A] hover:border-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-white'
        }`}
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span
            className={`absolute -right-1.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center bg-[#FF5500] px-1 font-mono text-[11px] font-black leading-none text-[#0A0A0A] ring-2 ${
              isDark ? 'ring-[#0A0A0A]' : 'ring-white'
            }`}
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Hộp thông báo"
          className="absolute right-0 top-full z-50 mt-2 w-[calc(100vw-2rem)] max-w-[420px] border-2 border-[#0A0A0A] bg-white text-[#0A0A0A] shadow-[6px_6px_0px_#0A0A0A]"
        >
          {/* High-Contrast Popover Header */}
          <div className="flex items-center justify-between gap-2 bg-[#0A0A0A] px-4 py-3 text-white">
            <div className="flex items-center gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider">THÔNG BÁO</span>
              {unreadCount > 0 && (
                <span className="bg-[#FF5500] px-1.5 py-0.5 font-mono text-[11px] font-black text-[#0A0A0A]">
                  {unreadCount} MỚI
                </span>
              )}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                disabled={busyAll}
                onClick={() => void markAllRead()}
                className="inline-flex items-center gap-1 border border-transparent px-2 py-1 text-[11px] font-extrabold uppercase tracking-wider text-[#FF5500] transition hover:text-white disabled:opacity-50"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                <span>ĐỌC TẤT CẢ</span>
              </button>
            )}
          </div>

          {/* All / Unread Quick Filter Bar */}
          <div className="flex items-center gap-2.5 border-b border-slate-200 bg-[#F1F5F9] px-4 py-2.5 text-[11px] font-extrabold uppercase">
            <button
              type="button"
              data-active={tab === 'ALL' ? 'true' : undefined}
              onClick={() => setTab('ALL')}
              className={`border px-3 py-1 transition ${
                tab === 'ALL'
                  ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:text-[#0A0A0A]'
              }`}
            >
              Tất cả ({items.length})
            </button>
            <button
              type="button"
              data-active={tab === 'UNREAD' ? 'true' : undefined}
              onClick={() => setTab('UNREAD')}
              className={`border px-3 py-1 transition ${
                tab === 'UNREAD'
                  ? 'border-[#FF5500] bg-[#FF5500] text-[#0A0A0A]'
                  : 'border-slate-300 bg-white text-slate-700 hover:text-[#0A0A0A]'
              }`}
            >
              Chưa đọc ({unreadCount})
            </button>
          </div>

          {/* Scrollable Notification Feed — Each item is ONE unified Icon+Text cluster */}
          <div className="fitcore-scroll max-h-[410px] space-y-2.5 overflow-y-auto bg-[#F8FAFC] p-3">
            {isLoading ? (
              <div className="space-y-2.5">
                {Array.from({ length: 3 }).map((_, idx) => (
                  <div key={idx} className="flex animate-pulse gap-3 border border-slate-200 bg-white p-3">
                    <div className="h-10 w-10 shrink-0 bg-slate-200" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3 w-2/3 bg-slate-200" />
                      <div className="h-3 w-full bg-slate-100" />
                    </div>
                  </div>
                ))}
              </div>
            ) : visibleItems.length === 0 ? (
              <div className="border border-slate-200 bg-white px-6 py-10 text-center">
                <Bell className="mx-auto h-7 w-7 text-slate-400" />
                <p className="mt-2 text-xs font-extrabold uppercase text-slate-700">
                  {tab === 'UNREAD' ? 'Bạn đã đọc hết thông báo!' : 'Chưa có thông báo mới'}
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  Mọi cập nhật hóa đơn, lịch PT 1:1 và lớp Studio sẽ xuất hiện ngay tại đây.
                </p>
              </div>
            ) : (
              visibleItems.map((n) => {
                const meta = resolveNotificationMeta(n, user.role);
                const timeLabel = formatRelativeTimeVi(n.sentAt ?? n.createdAt);
                const isStructuredNotice =
                  n.content.includes('• Nguyên nhân:') || n.content.includes('\n• ');
                const isExpanded =
                  expandedIds[n.id] !== undefined
                    ? expandedIds[n.id]
                    : isStructuredNotice && !n.isRead;
                const lines = n.content
                  .split('\n')
                  .map((l) => l.trim())
                  .filter(Boolean);
                return (
                  <div key={n.id} className="flex items-start gap-2.5">
                    {/* Unified Single Cluster Button: Icon + Badge/Time + Title + Description share ONE hover/active FX */}
                    <button
                      type="button"
                      data-testid="notification-item-cluster"
                      onClick={() => {
                        if (!n.isRead) void markSingleRead(n.id, false);
                        setOpen(false);
                        router.push(meta.href);
                      }}
                      className={`group/cluster flex min-w-0 flex-1 items-start gap-3 border p-3 text-left transition ${
                        n.isRead
                          ? 'border-[#CBD5E1] bg-white'
                          : 'border-[#0A0A0A] border-l-[4px] border-l-[#FF5500] bg-[#FFF7ED]'
                      }`}
                    >
                      <span
                        className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center border border-[#0A0A0A] transition-transform duration-150 group-hover/cluster:scale-105 ${meta.accentBg}`}
                      >
                        <NotificationKindIcon kind={meta.kind} />
                      </span>

                      <span className="block min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-1.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider ${meta.badgeCls}`}
                          >
                            {meta.badgeText}
                          </span>
                          <span className="font-mono text-[11px] font-semibold text-slate-600">
                            {timeLabel}
                          </span>
                        </span>

                        <span
                          className={`mt-1 block text-xs leading-snug ${
                            n.isRead
                              ? 'font-bold text-slate-800 group-hover/cluster:text-[#0A0A0A]'
                              : 'font-extrabold text-[#0A0A0A]'
                          }`}
                        >
                          {n.title}
                        </span>

                        {isStructuredNotice && isExpanded ? (
                          <span className="mt-1.5 block space-y-1 border border-[#E4E4E7] bg-white p-2.5 text-xs leading-relaxed text-slate-700">
                            {lines.map((line, idx) => {
                              const isReason = line.startsWith('• Nguyên nhân:');
                              const isContact = line.startsWith('• Liên hệ hỗ trợ:');
                              const isResolution = line.startsWith('• Hướng giải quyết:');
                              return (
                                <span
                                  key={idx}
                                  className={`block ${
                                    isReason
                                      ? 'font-bold text-[#DC2626]'
                                      : isContact
                                        ? 'font-semibold text-[#0A0A0A]'
                                        : isResolution
                                          ? 'font-semibold text-[#166534]'
                                          : 'text-slate-600'
                                  }`}
                                >
                                  {line}
                                </span>
                              );
                            })}
                          </span>
                        ) : (
                          <span className="mt-1 block line-clamp-2 text-xs leading-relaxed text-slate-600">
                            {n.content}
                          </span>
                        )}
                      </span>
                    </button>

                    {/* Separate Right Action Column (zero nested button conflicts) */}
                    <div className="flex shrink-0 flex-col items-end gap-2 pt-1">
                      {!n.isRead ? (
                        <>
                          <span className="h-2.5 w-2.5 bg-[#FF5500]" title="Chưa đọc" />
                          <button
                            type="button"
                            onClick={() => void markSingleRead(n.id, true)}
                            className="inline-flex items-center gap-1 border border-[#0A0A0A] bg-white px-2 py-1 text-[11px] font-extrabold uppercase text-[#0A0A0A] transition hover:bg-[#0A0A0A] hover:text-white"
                          >
                            <Check className="h-3 w-3" /> Đã đọc
                          </button>
                        </>
                      ) : (
                        <span className="text-[11px] font-bold uppercase text-slate-500">ĐÃ XEM</span>
                      )}

                      {isStructuredNotice && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedIds((prev) => ({ ...prev, [n.id]: !isExpanded }))
                          }
                          className="border border-slate-300 bg-white px-2 py-1 font-mono text-[11px] font-extrabold uppercase text-[#B53800] hover:border-[#0A0A0A]"
                        >
                          {isExpanded ? 'Thu gọn' : 'Chi tiết'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
