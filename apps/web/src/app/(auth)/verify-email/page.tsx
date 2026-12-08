'use client';

import Link from 'next/link';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertTriangle, ArrowRight, CheckCircle2, Loader2, MailCheck } from 'lucide-react';
import { Role, type ApiResponse, type AuthResponseDto } from '@gympilot/shared';
import { FitCoreLogo } from '@/components/layout/FitCoreLogo';
import { useAuth } from '@/contexts/AuthContext';
import { apiClient } from '@/lib/api';
import { toast } from '@/lib/toast';

function VerifyEmailContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { setAuth } = useAuth();
  const calledRef = useRef(false);

  const [status, setStatus] = useState<'VERIFYING' | 'SUCCESS' | 'ERROR'>('VERIFYING');
  const [message, setMessage] = useState('Đang xác thực đường dẫn kích hoạt tài khoản FitCore...');
  const [activatedUserName, setActivatedUserName] = useState('');
  const [targetPath, setTargetPath] = useState('/member');

  const [resendEmail, setResendEmail] = useState('');
  const [resendBusy, setResendBusy] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = window.setTimeout(() => setResendCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [resendCooldown]);

  const resolveHomeByRole = useCallback((role: Role) => {
    if (role === Role.MEMBER) return '/member';
    if (role === Role.TRAINER) return '/trainer';
    if (role === Role.RECEPTIONIST) return '/admin/reception';
    if (role === Role.ACCOUNTANT) return '/admin/finance';
    return '/admin';
  }, []);

  useEffect(() => {
    if (calledRef.current) return;
    calledRef.current = true;

    const token = (searchParams.get('token') || '').trim();
    if (!token) {
      setStatus('ERROR');
      setMessage(
        'Đường dẫn kích hoạt không hợp lệ hoặc bị thiếu mã xác thực. Vui lòng nhập email để nhận lại link kích hoạt mới.'
      );
      return;
    }

    void apiClient
      .post<ApiResponse<AuthResponseDto & { message?: string }>>('/auth/verify-email', { token })
      .then((res) => {
        if (res.data.success) {
          const { user, tokens } = res.data.data;
          setAuth(tokens.accessToken, user, tokens.refreshToken);
          const nextPath = resolveHomeByRole(user.role);
          setTargetPath(nextPath);
          setActivatedUserName(user.fullName);
          setStatus('SUCCESS');
          setMessage(
            res.data.data.message ||
              'Kích hoạt tài khoản thành công! Đang đưa bạn vào hệ thống FitCore...'
          );
          toast.success('Kích hoạt email thành công!', `Chào mừng ${user.fullName} đến với FitCore.`);
          window.setTimeout(() => {
            router.push(nextPath);
          }, 2200);
        }
      })
      .catch((err) => {
        const msg =
          (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
          'Đường dẫn kích hoạt không hợp lệ hoặc đã hết hạn (24 giờ).';
        setStatus('ERROR');
        setMessage(msg);
      });
  }, [searchParams, setAuth, resolveHomeByRole, router]);

  const handleResend = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = resendEmail.trim();
    if (!cleaned || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) {
      toast.error('Email không hợp lệ', 'Vui lòng nhập đúng địa chỉ email đã đăng ký.');
      return;
    }
    setResendBusy(true);
    try {
      const res = await apiClient.post<ApiResponse<{ message: string }>>(
        '/auth/resend-activation',
        { email: cleaned }
      );
      if (res.data.success) {
        setResendCooldown(60);
        toast.success('Đã gửi lại email kích hoạt', res.data.data.message);
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể gửi lại email kích hoạt.';
      toast.error('Gửi lại thất bại', msg);
    } finally {
      setResendBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-between bg-[#0A0A0A] px-6 py-10 text-white">
      <div className="mx-auto w-full max-w-lg">
        <FitCoreLogo href="/" />
      </div>

      <main className="mx-auto my-10 w-full max-w-lg border-2 border-[#262626] bg-[#161616] p-8 shadow-[6px_6px_0px_#FF5500]">
        <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#FF5500]">
          FITCORE ACCOUNT ACTIVATION
        </p>

        {status === 'VERIFYING' && (
          <div className="mt-5 space-y-4">
            <div className="flex items-center gap-3">
              <Loader2 className="h-7 w-7 animate-spin text-[#FF5500]" />
              <h1 className="text-xl font-extrabold uppercase tracking-tight">
                ĐANG KÍCH HOẠT TÀI KHOẢN
              </h1>
            </div>
            <p className="text-sm text-zinc-300">{message}</p>
          </div>
        )}

        {status === 'SUCCESS' && (
          <div data-testid="verify-email-success" className="mt-5 space-y-5">
            <div className="flex items-start gap-3 border-l-4 border-emerald-500 bg-emerald-950/40 p-4">
              <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-400" />
              <div>
                <h1 className="text-xl font-extrabold uppercase tracking-tight text-white">
                  KÍCH HOẠT EMAIL THÀNH CÔNG
                </h1>
                <p className="mt-1 text-xs text-emerald-200">
                  Chào mừng <strong>{activatedUserName}</strong>! {message}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => router.push(targetPath)}
              className="inline-flex w-full items-center justify-center gap-2 bg-[#FF5500] py-3.5 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-[#E04B00]"
            >
              VÀO HỆ THỐNG NGAY <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        )}

        {status === 'ERROR' && (
          <div data-testid="verify-email-error" className="mt-5 space-y-5">
            <div className="flex items-start gap-3 border-l-4 border-[#DC2626] bg-[#261111] p-4">
              <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-[#FF5500]" />
              <div>
                <h1 className="text-lg font-extrabold uppercase tracking-tight text-white">
                  KHÔNG THỂ KÍCH HOẠT TÀI KHOẢN
                </h1>
                <p className="mt-1 text-xs leading-relaxed text-zinc-200">{message}</p>
              </div>
            </div>

            <form
              onSubmit={(e) => void handleResend(e)}
              className="space-y-3 border-t border-[#262626] pt-5"
            >
              <label
                htmlFor="resendActivationEmail"
                className="block text-xs font-bold uppercase tracking-wide text-zinc-300"
              >
                Nhận lại đường dẫn kích hoạt mới (Hiệu lực 24h)
              </label>
              <input
                id="resendActivationEmail"
                type="email"
                required
                value={resendEmail}
                onChange={(e) => setResendEmail(e.target.value)}
                placeholder="Nhập email bạn đã đăng ký..."
                className="w-full border border-[#262626] bg-[#0A0A0A] px-4 py-3 text-sm text-white outline-none focus:border-[#FF5500]"
              />
              <button
                type="submit"
                disabled={resendBusy || resendCooldown > 0}
                className="inline-flex w-full items-center justify-center gap-2 bg-[#FF5500] py-3 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-[#E04B00] disabled:opacity-50"
              >
                <MailCheck className="h-4 w-4" />
                <span>
                  {resendBusy
                    ? 'ĐANG GỬI...'
                    : resendCooldown > 0
                      ? `GỬI LẠI SAU ${resendCooldown}s`
                      : 'GỬI LẠI LINK KÍCH HOẠT'}
                </span>
              </button>
            </form>

            <Link
              href="/login"
              className="block w-full border border-[#262626] py-2.5 text-center text-xs font-bold uppercase tracking-wider text-zinc-400 transition hover:border-white hover:text-white"
            >
              ← QUAY LẠI TRANG ĐĂNG NHẬP
            </Link>
          </div>
        )}
      </main>

      <div className="mx-auto w-full max-w-lg text-center text-[11px] font-bold uppercase tracking-widest text-zinc-500">
        FITCORE STUDIO VIETNAM • BẢO MẬT TÀI KHOẢN ĐA LỚP
      </div>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#0A0A0A] text-white">
          <div className="flex items-center gap-3 border border-[#262626] bg-[#161616] px-6 py-4 text-xs font-bold uppercase tracking-wider">
            <Loader2 className="h-4 w-4 animate-spin text-[#FF5500]" />
            <span>ĐANG TẢI TRANG KÍCH HOẠT...</span>
          </div>
        </div>
      }
    >
      <VerifyEmailContent />
    </Suspense>
  );
}
