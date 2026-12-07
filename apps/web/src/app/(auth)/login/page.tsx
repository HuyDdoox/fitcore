'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { AlertTriangle, ArrowRight, Eye, EyeOff, PhoneCall, ShieldAlert } from 'lucide-react';
import { Role, type ApiResponse, type AuthResponseDto } from '@gympilot/shared';
import { FitCoreLogo } from '@/components/layout/FitCoreLogo';
import { useAuth } from '@/contexts/AuthContext';
import { apiClient } from '@/lib/api';
import { toast } from '@/lib/toast';

const loginSchema = z.object({
  email: z.string().email('Email không hợp lệ, vui lòng kiểm tra lại.'),
  password: z.string().min(8, 'Mật khẩu phải có ít nhất 8 ký tự.'),
});

const registerSchema = z
  .object({
    fullName: z.string().min(2, 'Họ và tên phải có ít nhất 2 ký tự.'),
    email: z.string().email('Email không hợp lệ, vui lòng kiểm tra lại.'),
    phone: z
      .string()
      .trim()
      .regex(/^[0-9+\-\s]{8,15}$/, 'Số điện thoại không hợp lệ.')
      .optional()
      .or(z.literal('')),
    password: z.string().min(8, 'Mật khẩu phải có ít nhất 8 ký tự.'),
    confirmPassword: z.string().min(8, 'Vui lòng nhập lại mật khẩu.'),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: 'Mật khẩu xác nhận không khớp.',
    path: ['confirmPassword'],
  });

type AuthForm = {
  fullName?: string;
  email: string;
  phone?: string;
  password: string;
  confirmPassword?: string;
};

const IS_DEMO_MODE = process.env.NEXT_PUBLIC_DEMO_MODE === 'true';

const DEMO_ACCOUNTS = [
  { role: Role.SUPER_ADMIN, email: 'admin@gmail.com', label: 'Super Admin' },
  { role: Role.BRANCH_MANAGER, email: 'manager@gmail.com', label: 'Branch Manager' },
  { role: Role.RECEPTIONIST, email: 'reception@gmail.com', label: 'Receptionist' },
  { role: Role.ACCOUNTANT, email: 'accountant@gmail.com', label: 'Accountant' },
  { role: Role.TRAINER, email: 'trainer@gmail.com', label: 'Trainer / PT' },
  { role: Role.MEMBER, email: 'member@gmail.com', label: 'Member' },
];

export default function LoginPage() {
  const router = useRouter();
  const { setAuth } = useAuth();
  const [mode, setMode] = useState<'LOGIN' | 'REGISTER' | 'FORGOT'>('LOGIN');
  const [showPass, setShowPass] = useState(false);

  // Forgot & Reset Password state
  const [forgotEmail, setForgotEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [forgotBusy, setForgotBusy] = useState(false);
  const [lockedAccountInfo, setLockedAccountInfo] = useState<{
    reason: string;
    lockedAt?: string;
    branchName?: string;
    contactPerson: string;
    contactPhone: string;
    contactEmail: string;
    resolution: string;
  } | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const m = new URLSearchParams(window.location.search).get('mode');
      if (m === 'register') setMode('REGISTER');
    }
  }, []);

  const {
    register,
    handleSubmit,
    setValue,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<AuthForm>();

  const switchMode = (next: 'LOGIN' | 'REGISTER' | 'FORGOT') => {
    setMode(next);
    setLockedAccountInfo(null);
    clearErrors();
    if (next !== 'FORGOT') {
      setResetToken('');
      setNewPassword('');
      setConfirmNewPassword('');
    }
  };

  const handleRequestResetToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!forgotEmail.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(forgotEmail.trim())) {
      toast.error('Email không hợp lệ', 'Vui lòng nhập đúng email tài khoản cần khôi phục.');
      return;
    }
    setForgotBusy(true);
    try {
      const res = await apiClient.post<ApiResponse<{ message: string; resetToken?: string }>>(
        '/auth/forgot-password',
        { email: forgotEmail.trim() }
      );
      if (res.data.success) {
        const token = res.data.data.resetToken ?? '';
        setResetToken(token);
        toast.success('Đã cấp mã khôi phục', 'Nhập mật khẩu mới bên dưới để hoàn tất đặt lại.');
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể gửi yêu cầu khôi phục mật khẩu.';
      toast.error('Yêu cầu thất bại', msg);
    } finally {
      setForgotBusy(false);
    }
  };

  const handleConfirmResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetToken.trim()) {
      toast.error('Thiếu mã xác thực', 'Vui lòng nhập mã khôi phục đã nhận.');
      return;
    }
    if (newPassword.length < 8) {
      toast.error('Mật khẩu chưa đạt chuẩn', 'Mật khẩu mới phải có ít nhất 8 ký tự.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      toast.error('Mật khẩu không khớp', 'Mật khẩu xác nhận phải trùng khớp với mật khẩu mới.');
      return;
    }
    setForgotBusy(true);
    try {
      const res = await apiClient.post<ApiResponse<{ message: string }>>('/auth/reset-password', {
        resetToken: resetToken.trim(),
        newPassword,
      });
      if (res.data.success) {
        toast.success('Đặt lại mật khẩu thành công', 'Vui lòng đăng nhập bằng mật khẩu mới.');
        setValue('email', forgotEmail.trim());
        setValue('password', '');
        setForgotEmail('');
        setResetToken('');
        setNewPassword('');
        setConfirmNewPassword('');
        switchMode('LOGIN');
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Mã khôi phục không hợp lệ hoặc đã hết hạn.';
      toast.error('Đặt lại mật khẩu thất bại', msg);
    } finally {
      setForgotBusy(false);
    }
  };

  const onSubmit = async (values: AuthForm) => {
    clearErrors();
    setLockedAccountInfo(null);

    if (mode === 'LOGIN') {
      const parsed = loginSchema.safeParse(values);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          setError(issue.path[0] as keyof AuthForm, { message: issue.message });
        }
        toast.error('Thông tin chưa hợp lệ', parsed.error.issues[0]?.message);
        return;
      }

      try {
        const response = await apiClient.post<ApiResponse<AuthResponseDto>>(
          '/auth/login',
          parsed.data
        );
        if (response.data.success) {
          const { user, tokens } = response.data.data;
          setAuth(tokens.accessToken, user, tokens.refreshToken);
          toast.success('Đăng nhập thành công', `Chào mừng ${user.fullName}`);
          const rawRedirect =
            typeof window !== 'undefined'
              ? new URLSearchParams(window.location.search).get('redirect')
              : null;
          const safeMemberRedirect =
            rawRedirect && rawRedirect.startsWith('/') && !rawRedirect.startsWith('//')
              ? rawRedirect
              : '/member';
          const target =
            user.role === Role.MEMBER
              ? safeMemberRedirect
              : user.role === Role.TRAINER
                ? '/trainer'
                : user.role === Role.RECEPTIONIST
                  ? '/admin/reception'
                  : user.role === Role.ACCOUNTANT
                    ? '/admin/finance'
                    : '/admin';
          router.push(target);
        }
      } catch (err) {
        const resData = (
          err as {
            response?: {
              data?: {
                code?: string;
                message?: string;
                details?: {
                  reason?: string;
                  lockedAt?: string;
                  branchName?: string;
                  contactPerson?: string;
                  contactPhone?: string;
                  contactEmail?: string;
                  resolution?: string;
                };
              };
            };
          }
        )?.response?.data;

        if (resData?.code === 'ACCOUNT_LOCKED' && resData.details?.reason) {
          setLockedAccountInfo({
            reason: resData.details.reason,
            lockedAt: resData.details.lockedAt,
            branchName: resData.details.branchName,
            contactPerson:
              resData.details.contactPerson ?? 'Ban Quản lý & Quầy Lễ tân FitCore',
            contactPhone: resData.details.contactPhone ?? '028 3822 8899 / 1900 636 888',
            contactEmail: resData.details.contactEmail ?? 'support@fitcore.vn',
            resolution:
              resData.details.resolution ??
              'Liên hệ trực tiếp Quầy Lễ tân hoặc Hotline chi nhánh để đối chiếu và mở khóa lại tài khoản.',
          });
          toast.error('Tài khoản đang tạm khóa', resData.details.reason);
          return;
        }

        const msg = resData?.message ?? 'Email hoặc mật khẩu không chính xác.';
        toast.error('Đăng nhập thất bại', msg);
      }
      return;
    }

    // REGISTER MODE -> Real Member Signup on Supabase
    const parsed = registerSchema.safeParse(values);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        setError(issue.path[0] as keyof AuthForm, { message: issue.message });
      }
      toast.error('Thông tin đăng ký chưa hợp lệ', parsed.error.issues[0]?.message);
      return;
    }

    try {
      const response = await apiClient.post<ApiResponse<AuthResponseDto>>('/auth/register', {
        fullName: parsed.data.fullName,
        email: parsed.data.email,
        phone: parsed.data.phone || undefined,
        password: parsed.data.password,
      });
      if (response.data.success) {
        const { user, tokens } = response.data.data;
        setAuth(tokens.accessToken, user, tokens.refreshToken);
        toast.success('Đăng ký thành công', `Chào mừng ${user.fullName} gia nhập FitCore!`);
        const rawRedirect =
          typeof window !== 'undefined'
            ? new URLSearchParams(window.location.search).get('redirect')
            : null;
        const safeRedirect =
          rawRedirect && rawRedirect.startsWith('/') && !rawRedirect.startsWith('//')
            ? rawRedirect
            : '/member';
        router.push(safeRedirect);
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể đăng ký tài khoản. Email có thể đã tồn tại.';
      toast.error('Đăng ký thất bại', msg);
    }
  };

  return (
    <div className="grid min-h-screen bg-[#0A0A0A] text-white lg:grid-cols-12">
      {/* Left Brand Editorial Panel */}
      <div className="relative flex flex-col justify-between border-b border-[#262626] bg-[#161616] p-8 lg:col-span-6 lg:border-b-0 lg:border-r lg:p-12">
        <FitCoreLogo href="/" />

        <div className="my-12 border-l-[3px] border-[#FF5500] pl-6">
          <h1 className="text-[clamp(1.75rem,2.4vw,2.6rem)] font-extrabold uppercase leading-[1.35] tracking-tight text-balance">
            <span className="block">KỶ LUẬT TẠO NÊN</span>
            <span className="mt-1.5 block">SỨC MẠNH.</span>
          </h1>
          <p className="mt-3 text-xs font-bold uppercase tracking-widest text-zinc-400">
            BẮT ĐẦU HÀNH TRÌNH CỦA BẠN TẠI FITCORE
          </p>
        </div>

        {/* 6-Role Quick Fill (Visible only when NEXT_PUBLIC_DEMO_MODE=true) */}
        {IS_DEMO_MODE ? (
          <div className="border-t border-[#262626] pt-6">
            <p className="mb-3 text-[11px] font-bold uppercase tracking-widest text-[#FF5500]">
              TÀI KHOẢN TEST NHANH 6 VAI TRÒ (MẬT KHẨU: 12345678)
            </p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.role}
                  type="button"
                  onClick={() => {
                    switchMode('LOGIN');
                    setValue('email', acc.email);
                    setValue('password', '12345678');
                  }}
                  className="border border-[#262626] bg-[#0A0A0A] px-3 py-2 text-left text-xs transition hover:border-[#FF5500]"
                >
                  <p className="font-bold text-white">{acc.label}</p>
                  <p className="truncate text-[11px] text-zinc-400">{acc.email}</p>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="border-t border-[#262626] pt-6 text-[11px] font-bold uppercase tracking-widest text-zinc-500">
            FITCORE ARCHITECTURAL FITNESS • HỆ THỐNG QUẢN TRỊ ĐA CHI NHÁNH
          </div>
        )}
      </div>

      {/* Right Auth Form Panel */}
      <div className="flex items-center justify-center p-8 lg:col-span-6 lg:p-14">
        <div className="w-full max-w-md">
          {/* Top 0px Mode Switcher */}
          <div className="grid grid-cols-2 border border-[#262626]">
            <button
              type="button"
              onClick={() => switchMode('LOGIN')}
              className={`py-3 text-xs font-extrabold uppercase tracking-wider transition ${
                mode === 'LOGIN' ? 'bg-[#FF5500] text-white' : 'bg-[#161616] text-zinc-400'
              }`}
            >
              ĐĂNG NHẬP
            </button>
            <button
              type="button"
              onClick={() => switchMode('REGISTER')}
              className={`py-3 text-xs font-extrabold uppercase tracking-wider transition ${
                mode === 'REGISTER' ? 'bg-[#FF5500] text-white' : 'bg-[#161616] text-zinc-400'
              }`}
            >
              ĐĂNG KÝ
            </button>
          </div>

          <h2 className="mt-8 text-2xl font-extrabold uppercase tracking-tight">
            {mode === 'LOGIN'
              ? 'CHÀO MỪNG TRỞ LẠI'
              : mode === 'REGISTER'
                ? 'TẠO TÀI KHOẢN HỘI VIÊN'
                : 'KHÔI PHỤC MẬT KHẨU'}
          </h2>
          <p className="mt-1 text-xs text-zinc-400">
            {mode === 'LOGIN'
              ? 'Nhập email và mật khẩu để tiếp tục luyện tập'
              : mode === 'REGISTER'
                ? 'Đăng ký miễn phí, tự động tạo thẻ QR check-in ngay lập tức'
                : 'Nhập email đăng ký để nhận mã xác thực và đặt lại mật khẩu mới'}
          </p>

          {lockedAccountInfo && mode === 'LOGIN' && (
            <div
              data-testid="account-locked-panel"
              className="mt-5 border-2 border-[#DC2626] bg-[#1A0D0D] p-4 text-xs text-zinc-100"
            >
              <div className="flex items-start gap-2.5 border-b border-[#DC2626]/40 pb-3">
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#FF5500]" />
                <div>
                  <p className="font-mono text-[10px] font-extrabold uppercase tracking-wider text-[#FF5500]">
                    TÀI KHOẢN HIỆN ĐANG TẠM KHÓA / NGƯNG KÍCH HOẠT
                  </p>
                  <p className="mt-0.5 text-[11px] text-zinc-300">
                    Vui lòng xem rõ nguyên nhân và đầu mối liên hệ mở khóa bên dưới:
                  </p>
                </div>
              </div>

              <div className="mt-3 space-y-2.5 leading-relaxed">
                <div className="border-l-2 border-[#DC2626] bg-[#261111] px-3 py-2">
                  <p className="font-mono text-[10px] font-bold uppercase text-red-400">
                    ① NGUYÊN NHÂN / LÝ DO
                  </p>
                  <p className="mt-0.5 font-bold text-white">{lockedAccountInfo.reason}</p>
                </div>

                <div className="border-l-2 border-[#FF5500] bg-[#161616] px-3 py-2">
                  <p className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase text-[#FF5500]">
                    <PhoneCall className="h-3 w-3" /> ② LIÊN HỆ AI ĐỂ MỞ KHÓA
                  </p>
                  <p className="mt-0.5 font-semibold text-zinc-100">
                    {lockedAccountInfo.contactPerson}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-zinc-300">
                    Hotline: <strong className="text-white">{lockedAccountInfo.contactPhone}</strong>{' '}
                    • Email: <strong className="text-white">{lockedAccountInfo.contactEmail}</strong>
                  </p>
                </div>

                <div className="border-l-2 border-emerald-500 bg-[#0F1F17] px-3 py-2">
                  <p className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase text-emerald-400">
                    <AlertTriangle className="h-3 w-3" /> ③ CÁCH GIẢI QUYẾT / XỬ LÝ
                  </p>
                  <p className="mt-0.5 text-emerald-100">{lockedAccountInfo.resolution}</p>
                </div>
              </div>
            </div>
          )}

          {mode === 'FORGOT' ? (
            <div className="mt-6 space-y-5">
              {!resetToken ? (
                <form onSubmit={(e) => void handleRequestResetToken(e)} className="space-y-4">
                  <div>
                    <label htmlFor="forgotEmail" className="mb-1.5 block text-xs font-semibold text-zinc-300">
                      Email tài khoản *
                    </label>
                    <input
                      id="forgotEmail"
                      type="email"
                      required
                      value={forgotEmail}
                      onChange={(e) => setForgotEmail(e.target.value)}
                      placeholder="nguyenvanan@email.com"
                      className="w-full border border-[#262626] bg-[#161616] px-4 py-3 text-sm text-white outline-none focus:border-[#FF5500]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={forgotBusy}
                    className="inline-flex w-full items-center justify-center gap-2 bg-[#FF5500] py-3.5 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-[#E04B00] disabled:opacity-50"
                  >
                    {forgotBusy ? 'ĐANG XỬ LÝ...' : 'NHẬN MÃ KHÔI PHỤC'}
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </form>
              ) : (
                <form onSubmit={(e) => void handleConfirmResetPassword(e)} className="space-y-4">
                  <div className="border border-[#16A34A] bg-[#16A34A]/10 p-3 text-xs text-zinc-200">
                    Mã xác thực khôi phục đã được cấp cho <strong>{forgotEmail}</strong>. Nhập mật
                    khẩu mới bên dưới để hoàn tất.
                  </div>
                  <div>
                    <label htmlFor="resetToken" className="mb-1.5 block text-xs font-semibold text-zinc-300">
                      Mã xác thực *
                    </label>
                    <input
                      id="resetToken"
                      type="text"
                      required
                      value={resetToken}
                      onChange={(e) => setResetToken(e.target.value)}
                      className="w-full border border-[#262626] bg-[#161616] px-4 py-2.5 font-mono text-xs text-zinc-300 outline-none focus:border-[#FF5500]"
                    />
                  </div>
                  <div>
                    <label htmlFor="newPassword" className="mb-1.5 block text-xs font-semibold text-zinc-300">
                      Mật khẩu mới *
                    </label>
                    <input
                      id="newPassword"
                      type={showPass ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Tối thiểu 8 ký tự"
                      className="w-full border border-[#262626] bg-[#161616] px-4 py-3 text-sm text-white outline-none focus:border-[#FF5500]"
                    />
                  </div>
                  <div>
                    <label htmlFor="confirmNewPassword" className="mb-1.5 block text-xs font-semibold text-zinc-300">
                      Xác nhận mật khẩu mới *
                    </label>
                    <input
                      id="confirmNewPassword"
                      type={showPass ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      placeholder="Nhập lại mật khẩu mới"
                      className="w-full border border-[#262626] bg-[#161616] px-4 py-3 text-sm text-white outline-none focus:border-[#FF5500]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={forgotBusy}
                    className="inline-flex w-full items-center justify-center gap-2 bg-[#FF5500] py-3.5 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-[#E04B00] disabled:opacity-50"
                  >
                    {forgotBusy ? 'ĐANG CẬP NHẬT...' : 'ĐẶT LẠI MẬT KHẨU'}
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </form>
              )}

              <button
                type="button"
                onClick={() => switchMode('LOGIN')}
                className="w-full border border-[#262626] py-2.5 text-xs font-bold uppercase tracking-wider text-zinc-400 transition hover:border-white hover:text-white"
              >
                ← QUAY LẠI ĐĂNG NHẬP
              </button>
            </div>
          ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4" noValidate>
            {mode === 'REGISTER' && (
              <div>
                <label htmlFor="fullName" className="mb-1.5 block text-xs font-semibold text-zinc-300">
                  Họ và tên *
                </label>
                <input
                  id="fullName"
                  type="text"
                  placeholder="Nguyễn Văn An"
                  {...register('fullName')}
                  className="w-full border border-[#262626] bg-[#161616] px-4 py-3 text-sm text-white outline-none focus:border-[#FF5500]"
                />
                {errors.fullName && (
                  <p className="mt-1 text-xs text-[#DC2626]">{errors.fullName.message}</p>
                )}
              </div>
            )}

            <div>
              <label htmlFor="email" className="mb-1.5 block text-xs font-semibold text-zinc-300">
                Email *
              </label>
              <input
                id="email"
                type="email"
                placeholder="nguyenvanan@email.com"
                {...register('email')}
                className="w-full border border-[#262626] bg-[#161616] px-4 py-3 text-sm text-white outline-none focus:border-[#FF5500]"
              />
              {errors.email && (
                <p className="mt-1 text-xs text-[#DC2626]">{errors.email.message}</p>
              )}
            </div>

            {mode === 'REGISTER' && (
              <div>
                <label htmlFor="phone" className="mb-1.5 block text-xs font-semibold text-zinc-300">
                  Số điện thoại
                </label>
                <input
                  id="phone"
                  type="tel"
                  placeholder="0909 123 456"
                  {...register('phone')}
                  className="w-full border border-[#262626] bg-[#161616] px-4 py-3 text-sm text-white outline-none focus:border-[#FF5500]"
                />
                {errors.phone && (
                  <p className="mt-1 text-xs text-[#DC2626]">{errors.phone.message}</p>
                )}
              </div>
            )}

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="password" className="block text-xs font-semibold text-zinc-300">
                  Mật khẩu *
                </label>
                {mode === 'LOGIN' && (
                  <button
                    type="button"
                    onClick={() => switchMode('FORGOT')}
                    className="text-[11px] font-bold text-[#FF5500] transition hover:underline"
                  >
                    Quên mật khẩu?
                  </button>
                )}
              </div>
              <div className="relative">
                <input
                  id="password"
                  type={showPass ? 'text' : 'password'}
                  placeholder="Tối thiểu 8 ký tự"
                  {...register('password')}
                  className="w-full border border-[#262626] bg-[#161616] px-4 py-3 pr-11 text-sm text-white outline-none focus:border-[#FF5500]"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute right-3 top-3 text-zinc-400 hover:text-white"
                  aria-label="Hiện/ẩn mật khẩu"
                >
                  {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {errors.password && (
                <p className="mt-1 text-xs text-[#DC2626]">{errors.password.message}</p>
              )}
            </div>

            {mode === 'REGISTER' && (
              <div>
                <label htmlFor="confirmPassword" className="mb-1.5 block text-xs font-semibold text-zinc-300">
                  Xác nhận mật khẩu *
                </label>
                <input
                  id="confirmPassword"
                  type={showPass ? 'text' : 'password'}
                  placeholder="Nhập lại mật khẩu"
                  {...register('confirmPassword')}
                  className="w-full border border-[#262626] bg-[#161616] px-4 py-3 text-sm text-white outline-none focus:border-[#FF5500]"
                />
                {errors.confirmPassword && (
                  <p className="mt-1 text-xs text-[#DC2626]">{errors.confirmPassword.message}</p>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex w-full items-center justify-center gap-2 bg-[#FF5500] py-3.5 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-[#E04B00] disabled:opacity-50"
            >
              {isSubmitting
                ? 'ĐANG XỬ LÝ...'
                : mode === 'LOGIN'
                  ? 'ĐĂNG NHẬP NGAY'
                  : 'TẠO TÀI KHOẢN NGAY'}{' '}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
          )}
        </div>
      </div>
    </div>
  );
}
