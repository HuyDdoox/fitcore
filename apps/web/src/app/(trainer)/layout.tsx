'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import {
  Activity,
  CalendarCheck2,
  CalendarClock,
  Home,
  LogOut,
  UserCheck,
} from 'lucide-react';
import { Role } from '@gympilot/shared';
import { FitCoreLogo } from '@/components/layout/FitCoreLogo';
import { useAuthStore } from '@/lib/auth-store';
import { toast } from '@/lib/toast';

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
    }
  }, [initialized, user, router]);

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
    <div className="flex min-h-screen bg-[#F5F5F7] text-[#0A0A0A]">
      {/* Fixed Dark Sidebar (#0A0A0A) — COACH Badge */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-[#262626] bg-[#0A0A0A] text-white lg:flex">
        <div className="border-b border-[#262626] px-6 py-5">
          <FitCoreLogo href="/" badge="COACH" />
        </div>

        <div className="border-b border-[#262626] px-4 py-4">
          <div className="border border-[#262626] bg-[#161616] px-3 py-2.5 text-[11px]">
            <p className="truncate font-bold text-white">{user.fullName}</p>
            <p className="mt-0.5 font-mono font-bold uppercase tracking-wider text-[#FF5500]">
              {user.role}
            </p>
          </div>
        </div>

        <nav className="flex-1 py-3">
          {TRAINER_NAV.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 border-l-[3px] px-5 py-3 text-sm font-medium transition ${
                  active
                    ? 'border-[#FF5500] bg-[#161616] text-white'
                    : 'border-transparent text-zinc-400 hover:bg-[#161616] hover:text-white'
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
      <div className="flex min-w-0 flex-1 flex-col pb-16 lg:pb-0">{children}</div>

      {/* Mobile Bottom Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 grid grid-cols-5 border-t border-[#262626] bg-[#0A0A0A] text-white lg:hidden">
        {TRAINER_NAV.map((item) => {
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center justify-center border-t-2 py-2.5 text-[10px] font-semibold ${
                active ? 'border-[#FF5500] text-[#FF5500]' : 'border-transparent text-zinc-400'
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
