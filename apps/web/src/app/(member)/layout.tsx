'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import {
  BarChart3,
  CalendarDays,
  CreditCard,
  Home,
  LogOut,
  Menu,
  MessageSquare,
  Package,
  Ticket,
  User,
  Users,
  X,
} from 'lucide-react';
import { FitCoreLogo } from '@/components/layout/FitCoreLogo';
import { NotificationBell } from '@/components/notifications/NotificationBell';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { useAuthStore } from '@/lib/auth-store';
import { toast } from '@/lib/toast';

const MEMBER_NAV = [
  { href: '/member', label: 'Tổng quan', icon: Home },
  { href: '/member/profile', label: 'Hồ sơ & Thẻ QR', icon: User },
  { href: '/memberships', label: 'Gói hội viên', icon: Package },
  { href: '/member/classes', label: 'Lịch lớp học', icon: CalendarDays },
  { href: '/member/trainers', label: 'HLV cá nhân', icon: Users },
  { href: '/member/progress', label: 'Tiến độ tập', icon: BarChart3 },
  { href: '/member/vouchers', label: 'Ví Voucher', icon: Ticket },
  { href: '/member/billing', label: 'Hóa đơn của tôi', icon: CreditCard },
  { href: '/community', label: 'Cộng đồng', icon: MessageSquare },
];

export default function MemberLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, initialized, logout } = useAuthStore();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (initialized && !user) {
      toast.info('Yêu cầu đăng nhập', 'Vui lòng đăng nhập để truy cập Member Portal.');
      router.replace('/login');
    }
  }, [initialized, user, router]);

  const handleLogout = async () => {
    await logout();
    toast.info('Đã đăng xuất', 'Hẹn gặp lại bạn tại FitCore!');
    router.push('/login');
  };

  if (!initialized || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0A0A0A] text-xs font-bold uppercase tracking-widest text-zinc-400">
        ĐANG XÁC THỰC PHIÊN ĐĂNG NHẬP...
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-[#E8ECF2] text-[#0A0A0A]">
      {/* Fixed Dark Sidebar (#0A0A0A) — 3px Ember Orange Active Left Bar */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-[#262626] bg-[#0A0A0A] text-white lg:flex">
        <div className="border-b border-[#262626] px-6 py-5">
          <FitCoreLogo href="/" />
        </div>

        <div className="border-b border-[#262626] px-4 py-3.5">
          <Link
            href="/member/profile"
            className="flex w-full items-center gap-2.5 border border-[#262626] bg-[#161616] px-3 py-2 text-left text-[11px] transition hover:border-[#FF5500]"
          >
            <UserAvatar
              src={user.avatarUrl}
              name={user.fullName}
              initialsLength={1}
              className="h-8 w-8 shrink-0 border border-[#262626] object-cover"
              fallbackClassName="flex h-8 w-8 shrink-0 items-center justify-center border border-[#262626] bg-[#0A0A0A] text-xs font-extrabold text-[#FF5500]"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate font-bold text-white">{user.fullName}</p>
              <div className="flex items-center justify-between gap-1">
                <span className="truncate font-mono text-[10px] font-bold uppercase tracking-wider text-[#FF5500]">
                  Hội viên FitCore
                </span>
                <span className="shrink-0 text-[10px] font-bold uppercase text-zinc-400">
                  Hồ sơ →
                </span>
              </div>
            </div>
          </Link>
        </div>

        <nav className="flex-1 space-y-1.5 overflow-y-auto px-3 py-3">
          {MEMBER_NAV.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                data-active={active ? 'true' : undefined}
                aria-current={active ? 'page' : undefined}
                className={`flex items-center gap-3 border-l-[3px] px-3.5 py-2.5 text-sm transition ${
                  active
                    ? 'border-[#FF5500] bg-[#161616] font-extrabold text-[#FF5500]'
                    : 'border-transparent font-medium text-zinc-400 hover:bg-[#161616] hover:text-white'
                }`}
              >
                <item.icon className="h-4 w-4 shrink-0" />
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

      {/* Main Alabaster Canvas (#F5F5F7) */}
      <div className="flex min-w-0 flex-1 flex-col pb-16 lg:pb-0">
        {/* Mobile Topbar with Full Drawer Trigger (< 1024px) */}
        <div className="sticky top-0 z-30 flex items-center justify-between border-b border-[#262626] bg-[#0A0A0A] px-4 py-3 text-white lg:hidden print:hidden">
          <FitCoreLogo href="/" />
          <div className="flex items-center gap-2">
            <NotificationBell variant="dark" viewport="mobile-only" />
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Mở menu hội viên"
              className="inline-flex items-center gap-1.5 border border-[#262626] bg-[#161616] px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-white hover:border-[#FF5500]"
            >
              <Menu className="h-4 w-4 text-[#FF5500]" />
              <span>MENU</span>
            </button>
          </div>
        </div>

        {children}
      </div>

      {/* Mobile Full Slide-Over Drawer (Exposes all 9 member links + Logout) */}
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
              <FitCoreLogo href="/" />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Đóng menu"
                className="flex h-8 w-8 items-center justify-center border border-[#262626] text-zinc-400 hover:border-white hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="border-b border-[#262626] px-5 py-3 text-xs">
              <p className="truncate font-extrabold uppercase text-white">{user.fullName}</p>
              <p className="truncate font-mono text-[11px] text-zinc-400">{user.email}</p>
            </div>
            <nav className="flex-1 space-y-1.5 overflow-y-auto px-3 py-3">
              {MEMBER_NAV.map((item) => {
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
                        ? 'border-[#FF5500] bg-[#161616] font-extrabold text-[#FF5500]'
                        : 'border-transparent font-medium text-zinc-300 hover:bg-[#161616] hover:text-white'
                    }`}
                  >
                    <item.icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
            <div className="border-t border-[#262626] p-4">
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="flex w-full items-center justify-center gap-2 border border-[#FF5500] bg-[#FF5500] py-2.5 text-xs font-extrabold uppercase tracking-wider text-white"
              >
                <LogOut className="h-4 w-4" />
                <span>ĐĂNG XUẤT</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 grid grid-cols-5 gap-1 border-t border-[#262626] bg-[#0A0A0A] p-1 text-white lg:hidden">
        {[
          { href: '/member', label: 'Tổng quan', icon: Home },
          { href: '/member/classes', label: 'Lớp học', icon: CalendarDays },
          { href: '/member/trainers', label: 'HLV', icon: Users },
          { href: '/member/vouchers', label: 'Voucher', icon: Ticket },
          { href: '/member/profile', label: 'Hồ sơ QR', icon: User },
        ].map((item) => {
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              data-active={active ? 'true' : undefined}
              aria-current={active ? 'page' : undefined}
              className={`flex flex-col items-center justify-center border-t-2 py-2 text-[11px] ${
                active ? 'border-[#FF5500] bg-[#161616] font-extrabold text-[#FF5500]' : 'border-transparent font-semibold text-zinc-400'
              }`}
            >
              <item.icon className="mb-1 h-4 w-4" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
