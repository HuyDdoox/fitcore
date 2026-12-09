'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import {
  BarChart3,
  Building2,
  CalendarDays,
  CreditCard,
  FileSpreadsheet,
  Home,
  KeyRound,
  LogOut,
  Menu,
  MessageSquareQuote,
  Package,
  Plug,
  QrCode,
  Ticket,
  User,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { Role, type ApiResponse, type BranchDto } from '@gympilot/shared';
import { FitCoreLogo } from '@/components/layout/FitCoreLogo';
import { NotificationBell } from '@/components/notifications/NotificationBell';
import { PortalShellSkeleton } from '@/components/ui/FitCoreSkeletons';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { useAdminBranchStore } from '@/lib/admin-branch-store';
import { apiClient } from '@/lib/api';
import { useAuthStore } from '@/lib/auth-store';
import { ROLE_LABELS } from '@/lib/display-labels';
import { toast } from '@/lib/toast';

const StaffProfileModal = dynamic(
  () => import('@/components/profile/StaffProfileModal').then((m) => m.StaffProfileModal),
  { ssr: false }
);

const FALLBACK_BRANCHES: Array<{ id: string; name: string }> = [
  { id: 'branch_q1', name: 'FitCore Signature — Quận 1' },
];

const ADMIN_NAV: Array<{
  href: string;
  label: string;
  icon: typeof Home;
  roles: Role[];
}> = [
  { href: '/admin/reception', label: 'Quầy Lễ tân', icon: QrCode, roles: [Role.RECEPTIONIST, Role.BRANCH_MANAGER, Role.SUPER_ADMIN] },
  { href: '/admin/finance', label: 'Kế toán & Đối soát', icon: FileSpreadsheet, roles: [Role.ACCOUNTANT, Role.BRANCH_MANAGER, Role.SUPER_ADMIN] },
  { href: '/admin', label: 'Tổng quan', icon: Home, roles: [Role.SUPER_ADMIN, Role.BRANCH_MANAGER, Role.ACCOUNTANT] },
  { href: '/admin/members', label: 'Hội viên', icon: Users, roles: [Role.SUPER_ADMIN, Role.BRANCH_MANAGER, Role.RECEPTIONIST] },
  { href: '/admin/plans', label: 'Gói tập', icon: Package, roles: [Role.SUPER_ADMIN, Role.BRANCH_MANAGER] },
  { href: '/admin/classes', label: 'Lớp học & Lịch', icon: CalendarDays, roles: [Role.SUPER_ADMIN, Role.BRANCH_MANAGER] },
  { href: '/admin/staff', label: 'HLV & Nhân sự', icon: UserCog, roles: [Role.SUPER_ADMIN, Role.BRANCH_MANAGER] },
  { href: '/admin/vouchers', label: 'Quản lý Voucher', icon: Ticket, roles: [Role.SUPER_ADMIN, Role.BRANCH_MANAGER, Role.ACCOUNTANT] },
  { href: '/admin/banners', label: 'Banner Trang chủ', icon: BarChart3, roles: [Role.SUPER_ADMIN, Role.BRANCH_MANAGER] },
  { href: '/admin/reviews', label: 'Cộng đồng & Bài viết', icon: MessageSquareQuote, roles: [Role.SUPER_ADMIN, Role.BRANCH_MANAGER] },
  { href: '/admin/payments', label: 'Thanh toán & QR', icon: CreditCard, roles: [Role.SUPER_ADMIN, Role.BRANCH_MANAGER, Role.RECEPTIONIST, Role.ACCOUNTANT] },
  { href: '/admin/branches', label: 'Chi nhánh', icon: Building2, roles: [Role.SUPER_ADMIN, Role.BRANCH_MANAGER] },
  { href: '/admin/integrations', label: 'Cổng SePay & Email/ZNS', icon: Plug, roles: [Role.SUPER_ADMIN] },
];

export default function AdminLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, initialized, logout } = useAuthStore();
  const { selectedBranchId, setSelectedBranchId } = useAdminBranchStore();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [staffModal, setStaffModal] = useState<{ open: boolean; tab: 'PROFILE' | 'SECURITY' }>({
    open: false,
    tab: 'PROFILE',
  });

  useEffect(() => {
    const handleOpenProfile = () => setStaffModal({ open: true, tab: 'PROFILE' });
    window.addEventListener('fitcore:open-staff-profile', handleOpenProfile);
    return () => window.removeEventListener('fitcore:open-staff-profile', handleOpenProfile);
  }, []);

  const { data: branches = FALLBACK_BRANCHES } = useQuery({
    queryKey: ['branches'],
    queryFn: async () => {
      const res = await apiClient.get<ApiResponse<BranchDto[]>>('/branches');
      return res.data.success && res.data.data.length > 0 ? res.data.data : FALLBACK_BRANCHES;
    },
    retry: false,
    enabled: Boolean(user && user.role !== Role.MEMBER),
  });

  const isGlobalScope =
    user?.role === Role.SUPER_ADMIN || user?.role === Role.ACCOUNTANT;

  useEffect(() => {
    if (!user || isGlobalScope) return;
    if (user.branchIds.length > 0 && !user.branchIds.includes(selectedBranchId)) {
      setSelectedBranchId(user.branchIds[0]);
    }
  }, [user, isGlobalScope, selectedBranchId, setSelectedBranchId]);

  useEffect(() => {
    if (!initialized) return;
    if (!user) {
      toast.info('Yêu cầu đăng nhập', 'Vui lòng đăng nhập tài khoản quản trị.');
      router.replace('/login');
      return;
    }
    if (user.role === Role.MEMBER) {
      toast.error('Không có quyền truy cập', 'Tài khoản Hội viên không thể truy cập trang Quản trị.');
      router.replace('/403');
      return;
    }
    if (user.role === Role.TRAINER) {
      router.replace('/trainer');
    }
  }, [initialized, user, router]);

  const handleLogout = async () => {
    setMobileMenuOpen(false);
    await logout();
    toast.info('Đã đăng xuất', 'Phiên làm việc quản trị đã kết thúc.');
    router.push('/login');
  };

  if (!initialized || !user || user.role === Role.MEMBER || user.role === Role.TRAINER) {
    return <PortalShellSkeleton />;
  }

  const visibleNav = ADMIN_NAV.filter((item) => item.roles.includes(user.role));
  const selectableBranches = isGlobalScope
    ? branches
    : branches.filter((b) => user.branchIds.includes(b.id));

  return (
    <div className="flex min-h-screen bg-[#E8ECF2] text-[#0A0A0A]">
      {/* Viewport-Pinned Dark Sidebar (#0A0A0A) with Branch Selector */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-[#262626] bg-[#0A0A0A] text-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:max-h-screen lg:self-start print:hidden">
        <div className="border-b border-[#262626] px-6 py-5">
          <FitCoreLogo href="/" badge="ADMIN" />
        </div>

        {/* Branch Selector & Current Authenticated Role */}
        <div className="space-y-2 border-b border-[#262626] px-4 py-4">
          <select
            aria-label="Chọn chi nhánh"
            value={selectedBranchId}
            onChange={(e) => setSelectedBranchId(e.target.value)}
            className="w-full border border-[#262626] bg-[#161616] px-3 py-2 text-xs font-semibold text-white outline-none focus:border-[#FF5500]"
          >
            {isGlobalScope && <option value="ALL">Tất cả chi nhánh</option>}
            {(selectableBranches.length > 0 ? selectableBranches : branches).map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setStaffModal({ open: true, tab: 'PROFILE' })}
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
              <div className="mt-0.5 flex items-center justify-between gap-1">
                <span className="truncate font-mono text-[11px] font-bold uppercase tracking-wider text-[#FF5500]">
                  {ROLE_LABELS[user.role] ?? user.role}
                </span>
                <span className="shrink-0 text-[11px] font-bold uppercase text-zinc-300">
                  Hồ sơ →
                </span>
              </div>
            </div>
          </button>
        </div>

        <nav className="fitcore-scroll flex-1 space-y-2 overflow-y-auto px-3 py-3">
          {visibleNav.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.label}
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

        <div className="space-y-2 border-t border-[#262626] p-3">
          <button
            type="button"
            onClick={() => setStaffModal({ open: true, tab: 'PROFILE' })}
            className="flex w-full items-center gap-2.5 px-3 py-2 text-xs font-bold uppercase tracking-wider text-zinc-400 transition hover:text-[#FF5500]"
          >
            <User className="h-4 w-4" />
            <span>HỒ SƠ CÁ NHÂN</span>
          </button>
          <button
            type="button"
            onClick={() => setStaffModal({ open: true, tab: 'SECURITY' })}
            className="flex w-full items-center gap-2.5 px-3 py-2 text-xs font-bold uppercase tracking-wider text-zinc-400 transition hover:text-[#FF5500]"
          >
            <KeyRound className="h-4 w-4" />
            <span>ĐỔI MẬT KHẨU</span>
          </button>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="flex w-full items-center gap-2.5 px-3 py-2 text-xs font-bold uppercase tracking-wider text-zinc-400 transition hover:text-white"
          >
            <LogOut className="h-4 w-4" />
            <span>ĐĂNG XUẤT</span>
          </button>
        </div>
      </aside>

      {/* Mobile Slide-Over Admin Drawer (lg:hidden) */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="flex w-72 max-w-[85vw] flex-col border-r border-[#262626] bg-[#0A0A0A] text-white">
            <div className="flex items-center justify-between border-b border-[#262626] px-5 py-4">
              <FitCoreLogo href="/" badge="ADMIN" />
              <button
                type="button"
                aria-label="Đóng menu quản trị"
                onClick={() => setMobileMenuOpen(false)}
                className="border border-[#262626] p-2 text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2 border-b border-[#262626] px-4 py-4">
              <select
                aria-label="Chọn chi nhánh mobile"
                value={selectedBranchId}
                onChange={(e) => setSelectedBranchId(e.target.value)}
                className="w-full border border-[#262626] bg-[#161616] px-3 py-2 text-xs font-semibold text-white outline-none focus:border-[#FF5500]"
              >
                {isGlobalScope && <option value="ALL">Tất cả chi nhánh</option>}
                {(selectableBranches.length > 0 ? selectableBranches : branches).map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setStaffModal({ open: true, tab: 'PROFILE' });
                }}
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
                  <div className="mt-0.5 flex items-center justify-between gap-1">
                    <span className="truncate font-mono text-[11px] font-bold uppercase tracking-wider text-[#FF5500]">
                      {ROLE_LABELS[user.role] ?? user.role}
                    </span>
                    <span className="shrink-0 text-[11px] font-bold uppercase text-zinc-300">
                      Hồ sơ →
                    </span>
                  </div>
                </div>
              </button>
            </div>

            <nav className="flex-1 space-y-2 overflow-y-auto px-3 py-3">
              {visibleNav.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.label}
                    href={item.href}
                    data-active={active ? 'true' : undefined}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => setMobileMenuOpen(false)}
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

            <div className="space-y-2 border-t border-[#262626] p-3">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setStaffModal({ open: true, tab: 'PROFILE' });
                }}
                className="flex w-full items-center gap-2.5 px-3 py-2 text-xs font-bold uppercase tracking-wider text-zinc-400 transition hover:text-[#FF5500]"
              >
                <User className="h-4 w-4" />
                <span>HỒ SƠ CÁ NHÂN</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setStaffModal({ open: true, tab: 'SECURITY' });
                }}
                className="flex w-full items-center gap-2.5 px-3 py-2 text-xs font-bold uppercase tracking-wider text-zinc-400 transition hover:text-[#FF5500]"
              >
                <KeyRound className="h-4 w-4" />
                <span>ĐỔI MẬT KHẨU</span>
              </button>
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="flex w-full items-center gap-2.5 px-3 py-2 text-xs font-bold uppercase tracking-wider text-zinc-400 transition hover:text-white"
              >
                <LogOut className="h-4 w-4" />
                <span>ĐĂNG XUẤT</span>
              </button>
            </div>
          </div>
          <button
            type="button"
            aria-label="Đóng nền menu"
            onClick={() => setMobileMenuOpen(false)}
            className="flex-1 bg-black/60"
          />
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Top Bar for Admin (lg:hidden) */}
        <div className="flex items-center justify-between border-b border-[#262626] bg-[#0A0A0A] px-4 py-3 text-white lg:hidden">
          <FitCoreLogo href="/" badge="ADMIN" />
          <div className="flex items-center gap-2">
            <NotificationBell variant="dark" viewport="mobile-only" />
            <button
              type="button"
              aria-label="Mở menu quản trị"
              onClick={() => setMobileMenuOpen(true)}
              className="inline-flex items-center gap-1.5 border border-[#262626] px-3 py-2 text-xs font-bold uppercase text-white hover:border-[#FF5500]"
            >
              <Menu className="h-4 w-4" />
              <span>MENU</span>
            </button>
          </div>
        </div>

        {children}
      </div>

      {/* Self-service Staff Profile & Security Modal (Admin / Manager / Receptionist / Accountant) */}
      <StaffProfileModal
        open={staffModal.open}
        initialTab={staffModal.tab}
        onClose={() => setStaffModal((prev) => ({ ...prev, open: false }))}
      />
    </div>
  );
}
