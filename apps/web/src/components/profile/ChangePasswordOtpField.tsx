'use client';

import { useEffect, useState } from 'react';
import { MailCheck, ShieldCheck } from 'lucide-react';
import type { ApiResponse } from '@gympilot/shared';
import { apiClient } from '@/lib/api';
import { toast } from '@/lib/toast';

function isSyntheticTestEmail(email: string): boolean {
  const lower = email.trim().toLowerCase();
  return (
    lower.endsWith('@gym.vn') ||
    lower.endsWith('@fitcore.local') ||
    lower.endsWith('@example.com')
  );
}

interface ChangePasswordOtpFieldProps {
  email?: string | null;
  otp: string;
  onOtpChange: (value: string) => void;
  disabled?: boolean;
}

export function ChangePasswordOtpField({
  email,
  otp,
  onOtpChange,
  disabled = false,
}: ChangePasswordOtpFieldProps) {
  const [emailOtpLive, setEmailOtpLive] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    void apiClient
      .get<ApiResponse<{ googleClientId: string; emailOtpLive: boolean }>>('/auth/public-config')
      .then((res) => {
        if (res.data.success) {
          setEmailOtpLive(Boolean(res.data.data.emailOtpLive));
        }
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [cooldown]);

  const emailStr = (email || '').trim();
  const isSynthetic = !emailStr || isSyntheticTestEmail(emailStr);
  const isRequired = emailOtpLive && !isSynthetic;

  const handleSendOtp = async () => {
    setSending(true);
    try {
      const res = await apiClient.post<ApiResponse<{ message: string; emailOtpLive: boolean }>>(
        '/auth/send-change-password-otp'
      );
      if (res.data.success) {
        setSent(true);
        setCooldown(60);
        toast.success('Đã gửi mã OTP đổi mật khẩu', res.data.data.message);
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể gửi mã OTP lúc này.';
      toast.error('Gửi OTP thất bại', msg);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="border border-[#0A0A0A] bg-[#F8FAFC] p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <ShieldCheck className="h-4 w-4 text-[#FF5500]" />
          <label
            htmlFor="change-password-otp-input"
            className="text-xs font-extrabold uppercase tracking-wide text-[#0A0A0A]"
          >
            Mã xác thực OTP Email {isRequired ? '*' : '(Tùy chọn)'}
          </label>
        </div>
        <button
          type="button"
          data-testid="send-change-pw-otp-btn"
          disabled={disabled || sending || cooldown > 0}
          onClick={() => void handleSendOtp()}
          className="inline-flex items-center gap-1.5 border border-[#FF5500] bg-[#0A0A0A] px-3 py-1.5 text-[11px] font-extrabold uppercase text-white transition hover:bg-[#FF5500] disabled:opacity-50"
        >
          <MailCheck className="h-3.5 w-3.5" />
          <span>
            {sending ? 'ĐANG GỬI...' : cooldown > 0 ? `GỬI LẠI (${cooldown}s)` : 'GỬI MÃ OTP'}
          </span>
        </button>
      </div>

      <p className="mt-1.5 text-[11px] text-slate-600">
        {sent
          ? `Đã gửi mã OTP 6 chữ số (hiệu lực 10 phút) tới ${emailStr || 'email tài khoản của bạn'}.`
          : isRequired
            ? `Bắt buộc xác thực mã OTP 6 chữ số gửi về ${emailStr} trước khi cập nhật mật khẩu mới.`
            : `Bấm "Gửi mã OTP" để nhận mã xác thực 6 chữ số qua email${emailStr ? ` (${emailStr})` : ''}.`}
      </p>

      <input
        id="change-password-otp-input"
        type="text"
        inputMode="numeric"
        maxLength={6}
        required={isRequired}
        disabled={disabled}
        value={otp}
        onChange={(e) => onOtpChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
        placeholder="Nhập 6 chữ số OTP..."
        className="mt-2.5 w-full border border-slate-300 bg-white px-3 py-2.5 font-mono text-sm tracking-[0.35em] text-[#0A0A0A] outline-none focus:border-[#FF5500]"
      />
    </div>
  );
}
