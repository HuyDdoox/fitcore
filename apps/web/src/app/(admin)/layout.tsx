'use client';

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
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { Role, type ApiResponse, type BranchDto } from '@gympilot/shared';
import { FitCoreLogo } from '@/components/layout/FitCoreLogo';
import { NotificationBell } from '@/components/notifications/NotificationBell';
import { useAdminBranchStore } from '@/lib/admin-branch-store';
import { apiClient } from '@/lib/api';
import { useAuthStore } from '@/lib/auth-store';
import { toast } from '@/lib/toast';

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
  const [pwModalOpen, setPwModalOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPw, setSavingPw] = useState(false);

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

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.error('Mật khẩu chưa đạt yêu cầu', 'Mật khẩu mới phải có ít nhất 8 ký tự.');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error('Xác nhận chưa khớp', 'Mật khẩu xác nhận không khớp với mật khẩu mới.');
      return;
    }
    setSavingPw(true);
    try {
      await apiClient.post('/auth/change-password', { currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwModalOpen(false);
      toast.success('Đổi mật khẩu thành công!', 'Mật khẩu mới đã được áp dụng cho tài khoản.');
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Đổi mật khẩu thất bại. Kiểm tra lại mật khẩu hiện tại.';
      toast.error('Không thể đổi mật khẩu', msg);
    } finally {
      setSavingPw(false);
    }
  };

  if (!initialized || !user || user.role === Role.MEMBER || user.role === Role.TRAINER) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0A0A0A] text-xs font-bold uppercase tracking-widest text-zinc-400">
        ĐANG KIỂM TRA QUYỀN TRUY CẬP QUẢN TRỊ...
      </div>
    );
  }

  const visibleNav = ADMIN_NAV.filter((item) => item.roles.includes(user.role));
  const selectableBranches = isGlobalScope
    ? branches
    : branches.filter((b) => user.branchIds.includes(b.id));

  return (
    <div className="flex min-h-screen bg-[#E8ECF2] text-[#0A0A0A]">
      {/* Fixed Dark Sidebar (#0A0A0A) with Branch Selector */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-[#262626] bg-[#0A0A0A] text-white lg:flex">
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

          <div className="border border-[#262626] bg-[#161616] px-3 py-2 text-[11px]">
            <p className="truncate font-bold text-white">{user.fullName}</p>
            <p className="font-mono font-bold uppercase tracking-wider text-[#FF5500]">
              {user.role}
            </p>
          </div>
        </div>

        <nav className="flex-1 py-3">
          {visibleNav.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.label}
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

        <div className="space-y-1 border-t border-[#262626] p-4">
          <button
            type="button"
            onClick={() => setPwModalOpen(true)}
            className="flex w-full items-center gap-2.5 px-2 py-2 text-xs font-bold uppercase tracking-wider text-zinc-400 transition hover:text-[#FF5500]"
          >
            <KeyRound className="h-4 w-4" />
            <span>ĐỔI MẬT KHẨU</span>
          </button>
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
              <div className="border border-[#262626] bg-[#161616] px-3 py-2 text-[11px]">
                <p className="truncate font-bold text-white">{user.fullName}</p>
                <p className="font-mono font-bold uppercase tracking-wider text-[#FF5500]">
                  {user.role}
                </p>
              </div>
            </div>

            <nav className="flex-1 overflow-y-auto py-3">
              {visibleNav.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.label}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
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

            <div className="space-y-1 border-t border-[#262626] p-4">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setPwModalOpen(true);
                }}
                className="flex w-full items-center gap-2.5 px-2 py-2 text-xs font-bold uppercase tracking-wider text-zinc-400 transition hover:text-[#FF5500]"
              >
                <KeyRound className="h-4 w-4" />
                <span>ĐỔI MẬT KHẨU</span>
              </button>
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="flex w-full items-center gap-2.5 px-2 py-2 text-xs font-bold uppercase tracking-wider text-zinc-400 transition hover:text-white"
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
            <NotificationBell variant="dark" />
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

      {/* Self-service Change Password Modal for Admin/Staff */}
      {pwModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md border border-[#0A0A0A] bg-white">
            <div className="flex items-center justify-between bg-[#0A0A0A] px-5 py-4 text-white">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-[#FF5500]">
                  BẢO MẬT TÀI KHOẢN ({user.role})
                </p>
                <h3 className="text-sm font-extrabold uppercase">ĐỔI MẬT KHẨU ĐĂNG NHẬP</h3>
              </div>
              <button
                type="button"
                aria-label="Đóng"
                onClick={() => setPwModalOpen(false)}
                className="text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleChangePassword(e)} className="space-y-4 p-5 text-xs">
              <div>
                <label className="mb-1 block font-bold uppercase text-zinc-600">
                  Mật khẩu hiện tại *
                </label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full border border-[#E4E4E7] px-3 py-2.5 text-sm outline-none focus:border-[#0A0A0A]"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold uppercase text-zinc-600">
                  Mật khẩu mới (tối thiểu 8 ký tự) *
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full border border-[#E4E4E7] px-3 py-2.5 text-sm outline-none focus:border-[#0A0A0A]"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold uppercase text-zinc-600">
                  Xác nhận mật khẩu mới *
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full border border-[#E4E4E7] px-3 py-2.5 text-sm outline-none focus:border-[#0A0A0A]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPwModalOpen(false)}
                  className="border border-[#E4E4E7] px-4 py-2 font-bold uppercase text-zinc-600"
                >
                  HỦY
                </button>
                <button
                  type="submit"
                  disabled={savingPw}
                  className="bg-[#FF5500] px-5 py-2 font-extrabold uppercase text-white hover:bg-[#E04B00] disabled:opacity-50"
                >
                  {savingPw ? 'ĐANG LƯU...' : 'CẬP NHẬT MẬT KHẨU'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
