'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import {
  Activity,
  Bell,
  CalendarCheck2,
  CalendarClock,
  CheckCheck,
  Home,
  LogOut,
  Menu,
  UserCheck,
  X,
} from 'lucide-react';
import { Role, type ApiResponse } from '@gympilot/shared';
import { FitCoreLogo } from '@/components/layout/FitCoreLogo';
import { NotificationBell } from '@/components/notifications/NotificationBell';
import { apiClient } from '@/lib/api';
import { useAuthStore } from '@/lib/auth-store';
import { ROLE_LABELS } from '@/lib/display-labels';
import { toast } from '@/lib/toast';

interface TrainerNotification {
  id: string;
  type: string;
  title: string;
  content: string;
  isRead: boolean;
  sentAt?: string;
  createdAt?: string;
}

const ALLOWED_ROLES: Role[] = [Role.TRAINER, Role.BRANCH_MANAGER, Role.SUPER_ADMIN];

const TRAINER_NAV = [
  { href: '/trainer', label: 'Tổng quan ca dạy', icon: Home },
  { href: '/trainer/classes', label: 'Lớp học & Điểm danh', icon: CalendarCheck2 },
  { href: '/trainer/pt-bookings', label: 'Lịch hẹn PT 1:1', icon: CalendarClock },
  { href: '/trainer/clients', label: 'Học viên & InBody', icon: Activity },
  { href: '/trainer/profile', label: 'Hồ sơ & Đánh giá', icon: UserCheck },
];

export default function TrainerLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, initialized, logout } = useAuthStore();
  const [notifications, setNotifications] = useState<TrainerNotification[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  const loadNotifications = useCallback(async () => {
    try {
      const res = await apiClient.get<ApiResponse<TrainerNotification[]>>('/notifications');
      if (res.data.success) setNotifications(res.data.data);
    } catch {
      // ignore transient network errors
    }
  }, []);

  useEffect(() => {
    if (!initialized) return;
    if (!user) {
      toast.info('Yêu cầu đăng nhập', 'Vui lòng đăng nhập tài khoản Huấn luyện viên.');
      router.replace('/login');
      return;
    }
    if (!ALLOWED_ROLES.includes(user.role)) {
      toast.error('Không có quyền truy cập', 'Khu vực này chỉ dành cho Huấn luyện viên.');
      router.replace('/403');
      return;
    }
    void loadNotifications();
  }, [initialized, user, router, loadNotifications]);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const markRead = async (id: string) => {
    try {
      await apiClient.patch(`/notifications/${id}/read`);
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    } catch {
      // ignore
    }
  };

  const markAllRead = async () => {
    try {
      await apiClient.patch('/notifications/read-all');
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      toast.success('Đã đánh dấu đọc tất cả thông báo');
    } catch {
      toast.error('Không thể cập nhật thông báo');
    }
  };

  const handleLogout = async () => {
    await logout();
    toast.info('Đã đăng xuất', 'Hẹn gặp lại HLV ở buổi dạy tiếp theo!');
    router.push('/login');
  };

  if (!initialized || !user || !ALLOWED_ROLES.includes(user.role)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0A0A0A] text-xs font-bold uppercase tracking-widest text-zinc-400">
        ĐANG XÁC THỰC QUYỀN HUẤN LUYỆN VIÊN...
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-[#E8ECF2] text-[#0A0A0A]">
      {/* Fixed Dark Sidebar (#0A0A0A) — COACH Badge */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-[#262626] bg-[#0A0A0A] text-white lg:flex">
        <div className="border-b border-[#262626] px-6 py-5">
          <FitCoreLogo href="/" badge="COACH" />
        </div>

        <div className="border-b border-[#262626] px-4 py-4 space-y-2.5">
          <div className="border border-[#262626] bg-[#161616] px-3 py-2.5 text-[11px]">
            <p className="truncate font-bold text-white">{user.fullName}</p>
            <p className="mt-0.5 font-mono font-bold uppercase tracking-wider text-[#FF5500]">
              {ROLE_LABELS[user.role] ?? user.role}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setNotifOpen(true);
              void loadNotifications();
            }}
            className="flex w-full items-center justify-between border border-[#262626] bg-[#161616] px-3 py-2 text-[11px] font-extrabold uppercase text-zinc-200 transition hover:border-[#FF5500] hover:text-white"
          >
            <span className="inline-flex items-center gap-2">
              <Bell className="h-3.5 w-3.5 text-[#FF5500]" />
              THÔNG BÁO CA DẠY
            </span>
            {unreadCount > 0 && (
              <span className="bg-[#FF5500] px-1.5 py-0.5 font-mono text-[10px] font-black text-white">
                {unreadCount}
              </span>
            )}
          </button>
        </div>

        <nav className="flex-1 space-y-1.5 overflow-y-auto px-3 py-3">
          {TRAINER_NAV.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                data-active={active ? 'true' : undefined}
                aria-current={active ? 'page' : undefined}
                className={`flex items-center gap-3 border-l-[3px] px-3.5 py-2.5 text-sm transition ${
                  active
                    ? 'border-[#FF5500] bg-[#161616] font-extrabold text-white'
                    : 'border-transparent font-medium text-zinc-400 hover:bg-[#161616] hover:text-white'
                }`}
              >
                <item.icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#FF5500]' : ''}`} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-[#262626] p-4">
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="flex w-full items-center gap-2.5 px-2 py-2 text-xs font-bold uppercase tracking-wider text-zinc-400 transition hover:text-white"
          >
            <LogOut className="h-4 w-4" />
            <span>ĐĂNG XUẤT</span>
          </button>
        </div>
      </aside>

      {/* Main Alabaster Canvas */}
      <div className="flex min-w-0 flex-1 flex-col pb-16 lg:pb-0">
        {/* Mobile Topbar with Notifications & Slide-Over Drawer Trigger (< 1024px) */}
        <div className="sticky top-0 z-30 flex items-center justify-between border-b border-[#262626] bg-[#0A0A0A] px-4 py-3 text-white lg:hidden">
          <FitCoreLogo href="/" badge="COACH" />
          <div className="flex items-center gap-2">
            <NotificationBell variant="dark" viewport="mobile-only" />
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Mở menu huấn luyện viên"
              className="inline-flex items-center gap-1.5 border border-[#262626] bg-[#161616] px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-white hover:border-[#FF5500]"
            >
              <Menu className="h-4 w-4 text-[#FF5500]" />
              <span>MENU</span>
            </button>
          </div>
        </div>

        {children}
      </div>

      {/* Mobile Full Slide-Over Drawer for Trainer Portal (lg:hidden) */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-black/75 backdrop-blur-sm lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="flex h-full w-72 max-w-[85vw] flex-col border-r border-[#262626] bg-[#0A0A0A] text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#262626] px-5 py-4">
              <FitCoreLogo href="/" badge="COACH" />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Đóng menu huấn luyện viên"
                className="flex h-8 w-8 items-center justify-center border border-[#262626] text-zinc-400 hover:border-white hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2.5 border-b border-[#262626] px-4 py-4">
              <div className="border border-[#262626] bg-[#161616] px-3 py-2.5 text-[11px]">
                <p className="truncate font-bold text-white">{user.fullName}</p>
                <p className="mt-0.5 font-mono font-bold uppercase tracking-wider text-[#FF5500]">
                  {ROLE_LABELS[user.role] ?? user.role}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setNotifOpen(true);
                  void loadNotifications();
                }}
                className="flex w-full items-center justify-between border border-[#262626] bg-[#161616] px-3 py-2 text-[11px] font-extrabold uppercase text-zinc-200 transition hover:border-[#FF5500] hover:text-white"
              >
                <span className="inline-flex items-center gap-2">
                  <Bell className="h-3.5 w-3.5 text-[#FF5500]" />
                  THÔNG BÁO CA DẠY
                </span>
                {unreadCount > 0 && (
                  <span className="bg-[#FF5500] px-1.5 py-0.5 font-mono text-[10px] font-black text-white">
                    {unreadCount}
                  </span>
                )}
              </button>
            </div>
            <nav className="flex-1 space-y-1.5 overflow-y-auto px-3 py-3">
              {TRAINER_NAV.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    data-active={active ? 'true' : undefined}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center gap-3 border-l-[3px] px-3.5 py-2.5 text-sm transition ${
                      active
                        ? 'border-[#FF5500] bg-[#161616] font-extrabold text-white'
                        : 'border-transparent font-medium text-zinc-300 hover:bg-[#161616] hover:text-white'
                    }`}
                  >
                    <item.icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#FF5500]' : ''}`} />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
            <div className="border-t border-[#262626] p-4">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  void handleLogout();
                }}
                className="flex w-full items-center justify-center gap-2 border border-[#FF5500] bg-[#FF5500] py-2.5 text-xs font-extrabold uppercase tracking-wider text-white"
              >
                <LogOut className="h-4 w-4" />
                <span>ĐĂNG XUẤT</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Slide-over Trainer Notification Drawer */}
      {notifOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/70">
          <div className="flex h-full w-full max-w-md flex-col border-l border-[#0A0A0A] bg-white">
            <div className="flex items-center justify-between bg-[#0A0A0A] px-5 py-4 text-white">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-[#FF5500]">
                  COACH ALERTS / THÔNG BÁO PT &amp; LỚP HỌC
                </p>
                <h2 className="text-sm font-extrabold uppercase">
                  HỘP THƯ THÔNG BÁO ({unreadCount} CHƯA ĐỌC)
                </h2>
              </div>
              <button
                type="button"
                aria-label="Đóng thông báo"
                onClick={() => setNotifOpen(false)}
                className="text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {unreadCount > 0 && (
              <div className="flex justify-end border-b border-[#E4E4E7] bg-[#F5F5F7] px-5 py-2.5">
                <button
                  type="button"
                  onClick={() => void markAllRead()}
                  className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase text-[#FF5500] hover:underline"
                >
                  <CheckCheck className="h-3.5 w-3.5" /> ĐỌC TẤT CẢ
                </button>
              </div>
            )}

            <div className="flex-1 divide-y divide-[#E4E4E7] overflow-y-auto">
              {notifications.length === 0 ? (
                <p className="p-8 text-center text-xs text-zinc-500">
                  Chưa có thông báo nào. Khi học viên đặt hoặc hủy lịch PT 1:1, thông báo sẽ hiện ngay tại đây.
                </p>
              ) : (
                notifications.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      if (!n.isRead) void markRead(n.id);
                    }}
                    className={`block w-full px-5 py-4 text-left text-xs transition hover:bg-[#F5F5F7] ${
                      n.isRead ? 'bg-white' : 'border-l-[3px] border-l-[#FF5500] bg-orange-50/40'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-extrabold uppercase text-[#0A0A0A]">{n.title}</p>
                      {!n.isRead && (
                        <span className="shrink-0 bg-[#FF5500] px-1.5 py-0.5 text-[9px] font-bold uppercase text-white">
                          MỚI
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-zinc-600">{n.content}</p>
                    <p className="mt-1.5 font-mono text-[10px] text-zinc-400">
                      {new Date(n.sentAt ?? n.createdAt ?? Date.now()).toLocaleString('vi-VN')}
                    </p>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 grid grid-cols-5 gap-1 border-t border-[#262626] bg-[#0A0A0A] p-1 text-white lg:hidden">
        {TRAINER_NAV.map((item) => {
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              data-active={active ? 'true' : undefined}
              aria-current={active ? 'page' : undefined}
              className={`flex flex-col items-center justify-center border-t-2 py-2 text-[10px] ${
                active ? 'border-[#FF5500] bg-[#161616] font-extrabold text-[#FF5500]' : 'border-transparent font-semibold text-zinc-400'
              }`}
            >
              <item.icon className="mb-1 h-4 w-4" />
              <span className="truncate">{item.label.split(' ')[0]}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
