'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { ArrowLeft, LogOut, Menu, User, X } from 'lucide-react';
import { Role } from '@gympilot/shared';
import { FitCoreLogo } from './FitCoreLogo';
import { NotificationBell } from '@/components/notifications/NotificationBell';
import { useAuth } from '@/contexts/AuthContext';
import { prefetchApiUrl } from '@/lib/api';
import { ROLE_LABELS } from '@/lib/display-labels';
import { toast } from '@/lib/toast';

const PUBLIC_LINKS = [
  { href: '/', label: 'TRANG CHỦ' },
  { href: '/spaces', label: 'KHÔNG GIAN' },
  { href: '/equipment', label: 'THIẾT BỊ' },
  { href: '/trainers', label: 'HLV' },
  { href: '/memberships', label: 'GÓI TẬP' },
  { href: '/community', label: 'CỘNG ĐỒNG' },
];

export function PublicHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const headerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    const el = headerRef.current;
    if (!el || typeof document === 'undefined') return;

    const syncHeaderOffset = () => {
      const h = Math.max(56, Math.round(el.getBoundingClientRect().height));
      document.documentElement.style.setProperty('--fc-header-offset', `${h}px`);
    };

    syncHeaderOffset();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(syncHeaderOffset);
    ro.observe(el);
    return () => ro.disconnect();
  }, [user, pathname, mobileOpen]);

  const portalHref = !user
    ? '/member'
    : user.role === Role.MEMBER
      ? '/member'
      : user.role === Role.TRAINER
        ? '/trainer'
        : user.role === Role.RECEPTIONIST
          ? '/admin/reception'
          : user.role === Role.ACCOUNTANT
            ? '/admin/finance'
            : '/admin';
  const portalLabel = !user
    ? 'MEMBER PORTAL'
    : user.role === Role.MEMBER
      ? 'MEMBER PORTAL'
      : user.role === Role.TRAINER
        ? 'TRAINER PORTAL'
        : user.role === Role.RECEPTIONIST
          ? 'QUẦY LỄ TÂN'
          : user.role === Role.ACCOUNTANT
            ? 'KẾ TOÁN'
            : 'QUẢN TRỊ';

  const handlePrefetch = (href: string) => {
    if (href === '/') {
      prefetchApiUrl('/home');
    } else if (href === '/trainers') {
      prefetchApiUrl('/portal/trainers');
      prefetchApiUrl('/branches');
    } else if (href === '/memberships') {
      prefetchApiUrl('/plans?isActive=true');
      prefetchApiUrl('/vouchers/public');
      prefetchApiUrl('/classes/sessions');
    } else if (href === '/community') {
      prefetchApiUrl('/posts?limit=6&offset=0');
      prefetchApiUrl('/reviews?limit=6&offset=0');
    }
  };

  const handleLogout = async () => {
    await logout();
    toast.info('Đã đăng xuất', 'Hẹn gặp lại bạn tại FitCore!');
    router.push('/');
  };

  return (
    <header ref={headerRef} className="sticky top-0 z-40 border-b border-[#262626] bg-[#0A0A0A]">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-6">
        <FitCoreLogo href="/" />

        <nav className="hidden items-center gap-2 text-xs font-bold uppercase tracking-wider md:flex lg:gap-3">
          {PUBLIC_LINKS.map((item) => {
            const active =
              pathname === item.href ||
              (item.href === '/memberships' && pathname.startsWith('/checkout'));
            return (
              <Link
                key={item.href}
                href={item.href}
                data-active={active ? 'true' : undefined}
                aria-current={active ? 'page' : undefined}
                onMouseEnter={() => handlePrefetch(item.href)}
                onFocus={() => handlePrefetch(item.href)}
                className={`whitespace-nowrap border-b-2 px-2.5 py-1.5 transition ${
                  active
                    ? 'border-[#FF5500] bg-[#161616] font-black text-[#FF5500]'
                    : 'border-transparent text-zinc-300 hover:text-white'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2.5 text-xs font-bold uppercase tracking-wider">
          {user ? (
            <>
              <NotificationBell variant="dark" />
              <Link
                href={portalHref}
                className="inline-flex items-center gap-2 bg-[#FF5500] px-4 py-2.5 text-[#0A0A0A] transition hover:bg-[#E04B00]"
              >
                <User className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{user.fullName.split(' ').slice(-2).join(' ')}</span>
                <span className="sm:hidden">{portalLabel}</span>
              </Link>
              <button
                type="button"
                onClick={() => void handleLogout()}
                aria-label="Đăng xuất"
                className="inline-flex items-center gap-1.5 border border-[#262626] px-3.5 py-2.5 text-zinc-300 transition hover:border-white hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">THOÁT</span>
              </button>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="border border-[#262626] bg-transparent px-4 py-2.5 text-white transition hover:border-white"
              >
                ĐĂNG NHẬP
              </Link>
              <Link
                href="/login?mode=register"
                className="hidden bg-[#FF5500] px-4 py-2.5 text-[#0A0A0A] transition hover:bg-[#E04B00] sm:inline-flex"
              >
                ĐĂNG KÝ NGAY
              </Link>
            </>
          )}

          <button
            type="button"
            aria-label="Mở menu điều hướng"
            onClick={() => setMobileOpen((v) => !v)}
            className="inline-flex items-center justify-center border border-[#262626] p-2.5 text-zinc-200 transition hover:border-[#FF5500] hover:text-white md:hidden"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {user && pathname !== '/' && (
        <div className="border-t border-[#262626] bg-[#141414]">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-6 py-2 text-[11px]">
            <p className="truncate text-zinc-400">
              Đang đăng nhập:{' '}
              <span className="font-bold text-white">{user.fullName}</span>{' '}
              <span className="font-mono text-[#FF5500]">
                ({ROLE_LABELS[user.role] ?? user.role})
              </span>
            </p>
            <Link
              href={portalHref}
              className="inline-flex shrink-0 items-center gap-1.5 border border-[#262626] bg-[#0A0A0A] px-3 py-1 font-mono text-[11px] font-extrabold uppercase tracking-wider text-[#FF5500] transition hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>QUAY LẠI {portalLabel}</span>
            </Link>
          </div>
        </div>
      )}

      {mobileOpen && (
        <nav
          aria-label="Menu di động"
          className="border-t border-[#262626] bg-[#0A0A0A] px-6 py-4 md:hidden"
        >
          <div className="flex flex-col space-y-1.5">
            {PUBLIC_LINKS.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  data-active={active ? 'true' : undefined}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setMobileOpen(false)}
                  className={`border-l-[3px] px-3 py-2.5 text-xs font-extrabold uppercase tracking-wider transition ${
                    active
                      ? 'border-[#FF5500] bg-[#161616] text-[#FF5500]'
                      : 'border-transparent text-zinc-300 hover:bg-[#161616] hover:text-white'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            {!user && (
              <Link
                href="/login?mode=register"
                onClick={() => setMobileOpen(false)}
                className="mt-2 block bg-[#FF5500] px-4 py-3 text-center text-xs font-extrabold uppercase tracking-wider text-[#0A0A0A] hover:bg-[#E04B00]"
              >
                ĐĂNG KÝ NGAY
              </Link>
            )}
          </div>
        </nav>
      )}
    </header>
  );
}
