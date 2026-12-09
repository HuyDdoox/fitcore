'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { AlertTriangle, ArrowRight, Eye, EyeOff, MailCheck, PhoneCall, ShieldAlert } from 'lucide-react';
import { Role, type ApiResponse, type AuthResponseDto } from '@gympilot/shared';
import { FitCoreLogo } from '@/components/layout/FitCoreLogo';
import { useAuth } from '@/contexts/AuthContext';
import { apiClient } from '@/lib/api';
import { toast } from '@/lib/toast';

const DEFAULT_GOOGLE_CLIENT_ID =
  process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ||
  '319773349028-aqrpvu945fsfujmbcddctfl2b7rhkio2.apps.googleusercontent.com';

const VN_MOBILE_REGEX = /^(0|\+?84)(3|5|7|8|9)\d{8}$/;

function isSyntheticTestEmail(email: string): boolean {
  const lower = email.trim().toLowerCase();
  return (
    lower.endsWith('@gym.vn') ||
    lower.endsWith('@fitcore.local') ||
    lower.endsWith('@example.com')
  );
}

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
      .min(1, 'Vui lòng nhập số điện thoại di động Việt Nam.')
      .refine((v) => VN_MOBILE_REGEX.test(v.replace(/[\s.-]/g, '')), {
        message: 'Số điện thoại không hợp lệ (VD: 0909123456 hoặc +84909123456).',
      }),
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

  // Forgot & Reset Password (6-digit Email OTP) state
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotOtpSent, setForgotOtpSent] = useState(false);
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [forgotBusy, setForgotBusy] = useState(false);

  // Google OAuth 2.0 + Gmail Register OTP state
  const [googleClientId, setGoogleClientId] = useState(DEFAULT_GOOGLE_CLIENT_ID);
  const [emailOtpLive, setEmailOtpLive] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const oauthCallbackHandledRef = useRef(false);
  const [registerOtp, setRegisterOtp] = useState('');
  const [registerOtpSent, setRegisterOtpSent] = useState(false);
  const [registerOtpBusy, setRegisterOtpBusy] = useState(false);
  const [registerOtpCooldown, setRegisterOtpCooldown] = useState(0);

  // Pending post-signup email activation link state
  const [pendingActivationEmail, setPendingActivationEmail] = useState<string | null>(null);
  const [resendActivationBusy, setResendActivationBusy] = useState(false);
  const [resendActivationCooldown, setResendActivationCooldown] = useState(0);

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
    getValues,
    watch,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<AuthForm>();

  const watchedEmail = watch('email') ?? '';
  const isRealWatchedEmail =
    watchedEmail.trim().includes('@') && !isSyntheticTestEmail(watchedEmail);

  const redirectAfterAuth = useCallback(
    (userRole: Role) => {
      const rawRedirect =
        typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search).get('redirect')
          : null;
      const safeMemberRedirect =
        rawRedirect && rawRedirect.startsWith('/') && !rawRedirect.startsWith('//')
          ? rawRedirect
          : '/member';
      const target =
        userRole === Role.MEMBER
          ? safeMemberRedirect
          : userRole === Role.TRAINER
            ? '/trainer'
            : userRole === Role.RECEPTIONIST
              ? '/admin/reception'
              : userRole === Role.ACCOUNTANT
                ? '/admin/finance'
                : '/admin';
      router.push(target);
    },
    [router]
  );

  const handleGoogleCredential = useCallback(
    async (credential: string) => {
      setGoogleBusy(true);
      setLockedAccountInfo(null);
      try {
        const res = await apiClient.post<
          ApiResponse<AuthResponseDto & { isNewUser?: boolean }>
        >('/auth/google', { credential });
        if (res.data.success) {
          const { user, tokens, isNewUser } = res.data.data;
          setAuth(tokens.accessToken, user, tokens.refreshToken);
          toast.success(
            isNewUser ? 'Đăng ký Gmail thành công!' : 'Đăng nhập Google thành công!',
            `Chào mừng ${user.fullName} đến với FitCore.`
          );
          redirectAfterAuth(user.role);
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
        toast.error(
          'Đăng nhập Google thất bại',
          resData?.message ?? 'Không thể xác thực tài khoản Google.'
        );
      } finally {
        setGoogleBusy(false);
      }
    },
    [redirectAfterAuth, setAuth]
  );

  useEffect(() => {
    void apiClient
      .get<ApiResponse<{ googleClientId: string; emailOtpLive: boolean }>>('/auth/public-config')
      .then((res) => {
        if (res.data.success) {
          const remoteId = res.data.data.googleClientId?.trim();
          if (remoteId) {
            setGoogleClientId(remoteId);
          }
          setEmailOtpLive(Boolean(res.data.data.emailOtpLive));
        }
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (registerOtpCooldown <= 0) return;
    const t = window.setTimeout(() => setRegisterOtpCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [registerOtpCooldown]);

  useEffect(() => {
    if (resendActivationCooldown <= 0) return;
    const t = window.setTimeout(
      () => setResendActivationCooldown((c) => Math.max(0, c - 1)),
      1000
    );
    return () => window.clearTimeout(t);
  }, [resendActivationCooldown]);

  // Handle Same-Tab Google OAuth 2.0 redirect return (#access_token=...)
  useEffect(() => {
    if (typeof window === 'undefined' || oauthCallbackHandledRef.current) return;
    const rawHash = window.location.hash;
    if (!rawHash || rawHash.length < 2) return;
    const hashParams = new URLSearchParams(rawHash.slice(1));
    const accessToken = hashParams.get('access_token');
    const oauthError = hashParams.get('error');
    if (!accessToken && !oauthError) return;

    oauthCallbackHandledRef.current = true;
    const expectedState = window.sessionStorage.getItem('fitcore_google_oauth_state');
    const savedRedirect = window.sessionStorage.getItem('fitcore_google_oauth_redirect');
    const returnedState = hashParams.get('state');
    window.sessionStorage.removeItem('fitcore_google_oauth_state');
    window.sessionStorage.removeItem('fitcore_google_oauth_redirect');

    const cleanSearch =
      savedRedirect && savedRedirect.startsWith('/') && !savedRedirect.startsWith('//')
        ? `?redirect=${encodeURIComponent(savedRedirect)}`
        : window.location.search;
    window.history.replaceState(null, '', `${window.location.pathname}${cleanSearch}`);

    if (oauthError) {
      if (oauthError !== 'access_denied') {
        toast.error('Đăng nhập Google không thành công', `Mã lỗi từ Google: ${oauthError}`);
      }
      return;
    }
    if (expectedState && returnedState && expectedState !== returnedState) {
      toast.error('Phiên xác thực không khớp', 'Vui lòng bấm lại nút Đăng nhập bằng Google.');
      return;
    }
    if (accessToken) {
      void handleGoogleCredential(accessToken);
    }
  }, [handleGoogleCredential]);

  const handleGoogleButtonClick = () => {
    const activeClientId = googleClientId.trim() || DEFAULT_GOOGLE_CLIENT_ID;
    if (!activeClientId) {
      toast.info(
        'Chưa gắn Google Client ID',
        'Quản trị viên vui lòng dán Google OAuth Client ID tại /admin/integrations để kích hoạt nút đăng nhập Google.'
      );
      return;
    }
    if (typeof window === 'undefined') return;

    setGoogleBusy(true);
    setLockedAccountInfo(null);

    const stateBytes = new Uint8Array(16);
    window.crypto.getRandomValues(stateBytes);
    const state = Array.from(stateBytes, (b) => b.toString(16).padStart(2, '0')).join('');
    window.sessionStorage.setItem('fitcore_google_oauth_state', state);

    const currentRedirect = new URLSearchParams(window.location.search).get('redirect');
    if (currentRedirect && currentRedirect.startsWith('/') && !currentRedirect.startsWith('//')) {
      window.sessionStorage.setItem('fitcore_google_oauth_redirect', currentRedirect);
    } else {
      window.sessionStorage.removeItem('fitcore_google_oauth_redirect');
    }

    const redirectUri = `${window.location.origin}/login`;
    const params = new URLSearchParams({
      client_id: activeClientId,
      redirect_uri: redirectUri,
      response_type: 'token',
      scope: 'openid email profile',
      include_granted_scopes: 'true',
      prompt: 'select_account',
      state,
    });
    window.location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
  };

  const switchMode = (next: 'LOGIN' | 'REGISTER' | 'FORGOT') => {
    setMode(next);
    setLockedAccountInfo(null);
    setPendingActivationEmail(null);
    clearErrors();
    if (next !== 'FORGOT') {
      setForgotOtpSent(false);
      setResetToken('');
      setNewPassword('');
      setConfirmNewPassword('');
    }
    if (next !== 'REGISTER') {
      setRegisterOtp('');
      setRegisterOtpSent(false);
    }
  };

  const handleResendActivation = async () => {
    if (!pendingActivationEmail) return;
    setResendActivationBusy(true);
    try {
      const res = await apiClient.post<ApiResponse<{ message: string }>>(
        '/auth/resend-activation',
        { email: pendingActivationEmail }
      );
      if (res.data.success) {
        setResendActivationCooldown(60);
        toast.success('Đã gửi lại email kích hoạt', res.data.data.message);
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể gửi lại email kích hoạt lúc này.';
      toast.error('Gửi lại thất bại', msg);
    } finally {
      setResendActivationBusy(false);
    }
  };

  const handleSendRegisterOtp = async () => {
    const emailVal = (getValues('email') ?? '').trim();
    if (!emailVal || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) {
      toast.error('Email chưa hợp lệ', 'Vui lòng nhập đúng địa chỉ Email trước khi lấy mã OTP.');
      return;
    }
    setRegisterOtpBusy(true);
    try {
      const res = await apiClient.post<ApiResponse<{ message: string; emailOtpLive: boolean }>>(
        '/auth/send-register-otp',
        { email: emailVal }
      );
      if (res.data.success) {
        setRegisterOtpSent(true);
        setRegisterOtpCooldown(60);
        toast.success('Đã gửi mã OTP 6 chữ số', res.data.data.message);
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể gửi mã OTP xác thực.';
      toast.error('Gửi OTP thất bại', msg);
    } finally {
      setRegisterOtpBusy(false);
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
      const res = await apiClient.post<ApiResponse<{ message: string }>>(
        '/auth/forgot-password',
        { email: forgotEmail.trim() }
      );
      if (res.data.success) {
        setForgotOtpSent(true);
        setResetToken('');
        toast.success(
          'Đã cấp mã khôi phục',
          'Mã OTP 6 chữ số đã được gửi về hộp thư Email của bạn (hiệu lực 10 phút).'
        );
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
    if (!/^\d{6}$/.test(resetToken.trim())) {
      toast.error('Mã OTP chưa đúng định dạng', 'Vui lòng nhập đủ 6 chữ số OTP gửi về Email.');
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
        email: forgotEmail.trim(),
        otp: resetToken.trim(),
        newPassword,
      });
      if (res.data.success) {
        toast.success('Đặt lại mật khẩu thành công', 'Vui lòng đăng nhập bằng mật khẩu mới.');
        setValue('email', forgotEmail.trim());
        setValue('password', '');
        setForgotEmail('');
        setForgotOtpSent(false);
        setResetToken('');
        setNewPassword('');
        setConfirmNewPassword('');
        switchMode('LOGIN');
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Mã OTP không hợp lệ hoặc đã hết hạn.';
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

        if (resData?.code === 'EMAIL_NOT_ACTIVATED') {
          const targetEmail =
            (resData.details as { email?: string } | undefined)?.email || parsed.data.email;
          setPendingActivationEmail(targetEmail);
          toast.error(
            'Tài khoản chưa kích hoạt email',
            'Vui lòng mở hộp thư và bấm vào đường dẫn kích hoạt tài khoản FitCore.'
          );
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

    if (emailOtpLive && !isSyntheticTestEmail(parsed.data.email) && !/^\d{6}$/.test(registerOtp.trim())) {
      toast.error(
        'Thiếu mã xác thực OTP Email',
        'Vui lòng bấm GỬI OTP và nhập đủ 6 chữ số được gửi về hộp thư của bạn.'
      );
      return;
    }

    try {
      const response = await apiClient.post<
        ApiResponse<{
          requiresEmailActivation?: boolean;
          email?: string;
          message?: string;
          user: AuthResponseDto['user'];
          tokens: AuthResponseDto['tokens'] | null;
        }>
      >('/auth/register', {
        fullName: parsed.data.fullName,
        email: parsed.data.email,
        phone: parsed.data.phone.replace(/[\s.-]/g, ''),
        password: parsed.data.password,
        otpCode: registerOtp.trim() || undefined,
      });
      if (response.data.success) {
        const { user, tokens, requiresEmailActivation, email: registeredEmail, message } =
          response.data.data;
        if (requiresEmailActivation || !tokens) {
          setPendingActivationEmail(registeredEmail || parsed.data.email);
          setResendActivationCooldown(60);
          setRegisterOtp('');
          setRegisterOtpSent(false);
          toast.success(
            'Đăng ký thành công — Kiểm tra email kích hoạt!',
            message ||
              `Đường dẫn kích hoạt đã được gửi về ${registeredEmail || parsed.data.email} (hiệu lực 24 giờ).`
          );
          return;
        }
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
          <div className="border-t border-[#262626] pt-6 text-[11px] font-bold uppercase tracking-widest text-zinc-400">
            FITCORE ARCHITECTURAL FITNESS • HỆ THỐNG QUẢN TRỊ ĐA CHI NHÁNH
          </div>
        )}
      </div>

      {/* Right Auth Form Panel */}
      <div className="flex items-center justify-center p-8 lg:col-span-6 lg:p-14">
        <div className="w-full max-w-md">
          {/* Top 0px Mode Switcher */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              data-active={mode === 'LOGIN' ? 'true' : undefined}
              onClick={() => switchMode('LOGIN')}
              className={`border py-3 text-xs font-extrabold uppercase tracking-wider transition ${
                mode === 'LOGIN'
                  ? 'border-[#FF5500] bg-[#FF5500] text-[#0A0A0A]'
                  : 'border-[#262626] bg-[#161616] text-zinc-400 hover:text-white'
              }`}
            >
              ĐĂNG NHẬP
            </button>
            <button
              type="button"
              data-active={mode === 'REGISTER' ? 'true' : undefined}
              onClick={() => switchMode('REGISTER')}
              className={`border py-3 text-xs font-extrabold uppercase tracking-wider transition ${
                mode === 'REGISTER'
                  ? 'border-[#FF5500] bg-[#FF5500] text-[#0A0A0A]'
                  : 'border-[#262626] bg-[#161616] text-zinc-400 hover:text-white'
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
                  <p className="font-mono text-[11px] font-extrabold uppercase tracking-wider text-[#FF5500]">
                    TÀI KHOẢN HIỆN ĐANG TẠM KHÓA / NGƯNG KÍCH HOẠT
                  </p>
                  <p className="mt-0.5 text-[11px] text-zinc-300">
                    Vui lòng xem rõ nguyên nhân và đầu mối liên hệ mở khóa bên dưới:
                  </p>
                </div>
              </div>

              <div className="mt-3 space-y-2.5 leading-relaxed">
                <div className="border-l-2 border-[#DC2626] bg-[#261111] px-3 py-2">
                  <p className="font-mono text-[11px] font-bold uppercase text-red-400">
                    ① NGUYÊN NHÂN / LÝ DO
                  </p>
                  <p className="mt-0.5 font-bold text-white">{lockedAccountInfo.reason}</p>
                </div>

                <div className="border-l-2 border-[#FF5500] bg-[#161616] px-3 py-2">
                  <p className="flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase text-[#FF5500]">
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
                  <p className="flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase text-emerald-400">
                    <AlertTriangle className="h-3 w-3" /> ③ CÁCH GIẢI QUYẾT / XỬ LÝ
                  </p>
                  <p className="mt-0.5 text-emerald-100">{lockedAccountInfo.resolution}</p>
                </div>
              </div>
            </div>
          )}

          {pendingActivationEmail ? (
            <div
              data-testid="pending-activation-panel"
              className="mt-6 space-y-5 border-2 border-[#FF5500] bg-[#161616] p-6"
            >
              <div className="flex items-start gap-3 border-b border-[#262626] pb-4">
                <MailCheck className="mt-0.5 h-6 w-6 shrink-0 text-[#FF5500]" />
                <div>
                  <p className="font-mono text-[11px] font-extrabold uppercase tracking-widest text-[#FF5500]">
                    CHỜ KÍCH HOẠT TÀI KHOẢN QUA EMAIL
                  </p>
                  <h3 className="mt-1 text-base font-extrabold uppercase text-white">
                    KIỂM TRA HỘP THƯ CỦA BẠN
                  </h3>
                </div>
              </div>

              <div className="space-y-2.5 text-xs leading-relaxed text-zinc-300">
                <p>
                  Chúng tôi đã gửi email chứa{' '}
                  <strong className="text-white">đường dẫn kích hoạt tài khoản (hiệu lực 24h)</strong>{' '}
                  tới địa chỉ:
                </p>
                <p className="border-l-2 border-[#FF5500] bg-[#0A0A0A] px-3 py-2 font-mono text-sm font-bold text-white">
                  {pendingActivationEmail}
                </p>
                <p className="text-zinc-400">
                  Vui lòng mở hộp thư (kiểm tra cả mục Spam / Quảng cáo) và bấm vào nút{' '}
                  <strong className="text-white">KÍCH HOẠT TÀI KHOẢN NGAY</strong> để hoàn tất và
                  đăng nhập tự động.
                </p>
              </div>

              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  data-testid="resend-activation-btn"
                  disabled={resendActivationBusy || resendActivationCooldown > 0}
                  onClick={() => void handleResendActivation()}
                  className="inline-flex w-full items-center justify-center gap-2 bg-[#FF5500] py-3 text-xs font-extrabold uppercase tracking-wider text-[#0A0A0A] transition hover:bg-[#E04B00] disabled:opacity-50"
                >
                  <MailCheck className="h-4 w-4" />
                  <span>
                    {resendActivationBusy
                      ? 'ĐANG GỬI...'
                      : resendActivationCooldown > 0
                        ? `GỬI LẠI SAU ${resendActivationCooldown}s`
                        : 'GỬI LẠI LINK KÍCH HOẠT'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('LOGIN')}
                  className="w-full border border-[#262626] py-2.5 text-xs font-bold uppercase tracking-wider text-zinc-400 transition hover:border-white hover:text-white"
                >
                  ← QUAY LẠI ĐĂNG NHẬP
                </button>
              </div>
            </div>
          ) : mode === 'FORGOT' ? (
            <div className="mt-6 space-y-5">
              {!forgotOtpSent ? (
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
                      placeholder="nguyenvanan@gmail.com"
                      className="w-full border border-[#262626] bg-[#161616] px-4 py-3 text-sm text-white outline-none focus:border-[#FF5500]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={forgotBusy}
                    className="inline-flex w-full items-center justify-center gap-2 bg-[#FF5500] py-3.5 text-xs font-extrabold uppercase tracking-wider text-[#0A0A0A] transition hover:bg-[#E04B00] disabled:opacity-50"
                  >
                    {forgotBusy ? 'ĐANG XỬ LÝ...' : 'NHẬN MÃ KHÔI PHỤC'}
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </form>
              ) : (
                <form onSubmit={(e) => void handleConfirmResetPassword(e)} className="space-y-4">
                  <div className="border border-[#16A34A] bg-[#16A34A]/10 p-3 text-xs text-zinc-200">
                    Mã OTP 6 chữ số đã được gửi về <strong>{forgotEmail}</strong> (hiệu lực 10 phút).
                    Nhập mã OTP từ hộp thư và đặt mật khẩu mới bên dưới.
                  </div>
                  <div>
                    <label htmlFor="resetToken" className="mb-1.5 block text-xs font-semibold text-zinc-300">
                      Mã OTP 6 chữ số từ Email *
                    </label>
                    <input
                      id="resetToken"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      value={resetToken}
                      onChange={(e) => setResetToken(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="Nhập 6 chữ số OTP..."
                      className="w-full border border-[#262626] bg-[#161616] px-4 py-3 font-mono text-sm tracking-[0.35em] text-white outline-none focus:border-[#FF5500]"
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
                    className="inline-flex w-full items-center justify-center gap-2 bg-[#FF5500] py-3.5 text-xs font-extrabold uppercase tracking-wider text-[#0A0A0A] transition hover:bg-[#E04B00] disabled:opacity-50"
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
          <div className="mt-6 space-y-5">
            {/* 1-Click Unified 0px Native Google OAuth Button */}
            <div>
              <button
                type="button"
                data-testid="google-auth-btn"
                disabled={googleBusy}
                onClick={handleGoogleButtonClick}
                className="flex h-[46px] w-full items-center justify-center gap-3 border border-[#262626] bg-[#161616] px-4 text-xs font-extrabold uppercase tracking-wider text-white outline-none transition hover:border-[#FF5500] hover:bg-[#1F1F1F] focus-visible:border-[#FF5500] disabled:opacity-50"
              >
                <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                  />
                  <path
                    fill="#34A853"
                    d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                  />
                </svg>
                <span>
                  {googleBusy
                    ? 'ĐANG XÁC THỰC GOOGLE...'
                    : mode === 'REGISTER'
                      ? 'ĐĂNG KÝ NHANH BẰNG GOOGLE'
                      : 'TIẾP TỤC VỚI GOOGLE'}
                </span>
              </button>

              <div className="mt-4 flex items-center gap-3 text-[11px] font-bold uppercase tracking-widest text-zinc-400">
                <span className="h-px flex-1 bg-[#262626]" />
                <span>HOẶC DÙNG EMAIL &amp; MẬT KHẨU</span>
                <span className="h-px flex-1 bg-[#262626]" />
              </div>
            </div>

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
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
                Email / Gmail *
              </label>
              <div className="flex gap-2">
                <input
                  id="email"
                  type="email"
                  placeholder="nguyenvanan@gmail.com"
                  {...register('email')}
                  className="w-full border border-[#262626] bg-[#161616] px-4 py-3 text-sm text-white outline-none focus:border-[#FF5500]"
                />
                {mode === 'REGISTER' && (
                  <button
                    type="button"
                    data-testid="send-register-otp-btn"
                    disabled={registerOtpBusy || registerOtpCooldown > 0}
                    onClick={() => void handleSendRegisterOtp()}
                    className="inline-flex shrink-0 items-center gap-1.5 border border-[#FF5500] bg-[#161616] px-3 py-2 text-[11px] font-extrabold uppercase text-[#FF5500] transition hover:bg-[#FF5500] hover:text-[#0A0A0A] disabled:opacity-50"
                  >
                    <MailCheck className="h-3.5 w-3.5" />
                    <span>
                      {registerOtpBusy
                        ? '...'
                        : registerOtpCooldown > 0
                          ? `${registerOtpCooldown}s`
                          : 'GỬI OTP'}
                    </span>
                  </button>
                )}
              </div>
              {errors.email && (
                <p className="mt-1 text-xs text-[#DC2626]">{errors.email.message}</p>
              )}
            </div>

            {mode === 'REGISTER' &&
              (registerOtpSent || (emailOtpLive && isRealWatchedEmail)) && (
                <div>
                  <label
                    htmlFor="registerOtp"
                    className="mb-1.5 block text-xs font-semibold text-[#FF5500]"
                  >
                    Mã xác thực OTP 6 chữ số gửi về Email{' '}
                    {emailOtpLive && isRealWatchedEmail ? '*' : '(Tùy chọn)'}
                  </label>
                  <input
                    id="registerOtp"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={registerOtp}
                    onChange={(e) => setRegisterOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="Nhập 6 chữ số OTP trong hộp thư Email của bạn..."
                    className="w-full border border-[#FF5500] bg-[#161616] px-4 py-3 font-mono text-sm tracking-[0.3em] text-white outline-none"
                  />
                  {emailOtpLive && isRealWatchedEmail && (
                    <p className="mt-1.5 text-[11px] text-zinc-400">
                      Sau khi tạo tài khoản, hệ thống sẽ gửi thêm email chứa đường dẫn kích hoạt
                      (hiệu lực 24h) về hộp thư của bạn.
                    </p>
                  )}
                </div>
              )}

            {mode === 'REGISTER' && (
              <div>
                <label htmlFor="phone" className="mb-1.5 block text-xs font-semibold text-zinc-300">
                  Số điện thoại di động *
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
              className="inline-flex w-full items-center justify-center gap-2 bg-[#FF5500] py-3.5 text-xs font-extrabold uppercase tracking-wider text-[#0A0A0A] transition hover:bg-[#E04B00] disabled:opacity-50"
            >
              {isSubmitting
                ? 'ĐANG XỬ LÝ...'
                : mode === 'LOGIN'
                  ? 'ĐĂNG NHẬP NGAY'
                  : 'TẠO TÀI KHOẢN NGAY'}{' '}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
          </div>
          )}
        </div>
      </div>
    </div>
  );
}
