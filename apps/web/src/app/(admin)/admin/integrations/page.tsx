'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  BellRing,
  Building2,
  CheckCircle2,
  Copy,
  CreditCard,
  Mail,
  MessageSquare,
  Plug,
  RefreshCw,
  Save,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { Role, type ApiResponse } from '@gympilot/shared';
import { API_BASE_URL, apiClient } from '@/lib/api';
import { useAuthStore } from '@/lib/auth-store';
import { toast } from '@/lib/toast';
import { ExpandableText } from '@/components/ui/ExpandableText';
import { LuxuryStageEntrance, ScrollRevealSection } from '@/components/ui/ScrollRevealSection';

interface IntegrationSettingsDto {
  activeGateway: 'SANDBOX' | 'SEPAY' | 'PAYOS';
  bankCode: string;
  bankShortName: string;
  accountNo: string;
  accountName: string;
  orderPrefix: string;
  sepayWebhookApiKey: string;
  payosEnabled: boolean;
  payosClientId: string;
  payosApiKey: string;
  payosChecksumKey: string;
  emailProvider: 'SMTP' | 'RESEND';
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  smtpPass: string;
  emailFrom: string;
  resendApiKey: string;
  zaloEnabled: boolean;
  zaloAccessToken: string;
  zaloTemplateReceipt: string;
  zaloTemplateSchedule: string;
  zaloTemplateReminder: string;
  googleClientId?: string;
  hasSepayKey: boolean;
  hasPayosKeys: boolean;
  hasSmtpCredentials: boolean;
  hasResendKey: boolean;
  hasZaloToken: boolean;
}

interface DeliveryLogItem {
  id: string;
  channel: 'EMAIL' | 'ZALO_ZNS';
  provider: string;
  recipient: string;
  subjectOrTemplate: string;
  payloadPreview: string;
  status: 'SENT' | 'SANDBOX' | 'FAILED';
  errorMessage: string | null;
  createdAt: string;
}

const BANK_OPTIONS = [
  { shortName: 'MBBank', code: 'MB', label: 'MB Bank (Quân Đội)' },
  { shortName: 'Vietcombank', code: 'VCB', label: 'Vietcombank (VCB)' },
  { shortName: 'ACB', code: 'ACB', label: 'ACB (Á Châu)' },
  { shortName: 'Techcombank', code: 'TCB', label: 'Techcombank (TCB)' },
  { shortName: 'BIDV', code: 'BIDV', label: 'BIDV' },
  { shortName: 'VietinBank', code: 'ICB', label: 'VietinBank' },
  { shortName: 'VPBank', code: 'VPB', label: 'VPBank' },
  { shortName: 'TPBank', code: 'TPB', label: 'TPBank' },
  { shortName: 'Sacombank', code: 'STB', label: 'Sacombank' },
  { shortName: 'VIB', code: 'VIB', label: 'VIB' },
  { shortName: 'OCB', code: 'OCB', label: 'OCB' },
];

const API_ORIGIN = API_BASE_URL;

export default function AdminIntegrationsPage() {
  const { user } = useAuthStore();
  const isSuperAdmin = user?.role === Role.SUPER_ADMIN;

  const [form, setForm] = useState<IntegrationSettingsDto | null>(null);
  const [deliveries, setDeliveries] = useState<DeliveryLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [testEmailAddr, setTestEmailAddr] = useState('member@gmail.com');
  const [testZaloPhone, setTestZaloPhone] = useState('0909123456');
  const [sendingEmail, setSendingEmail] = useState(false);
  const [sendingZalo, setSendingZalo] = useState(false);
  const [runningJobs, setRunningJobs] = useState(false);
  const [outboxAutoReveal, setOutboxAutoReveal] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [cfgRes, logRes] = await Promise.all([
        apiClient.get<ApiResponse<IntegrationSettingsDto>>('/integrations/settings'),
        apiClient.get<ApiResponse<DeliveryLogItem[]>>('/integrations/deliveries?limit=40'),
      ]);
      if (cfgRes.data.success) setForm(cfgRes.data.data);
      if (logRes.data.success) setDeliveries(logRes.data.data);
    } catch {
      toast.error(
        'Không thể tải cấu hình tích hợp',
        'Trang này chỉ dành riêng cho tài khoản SUPER_ADMIN.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isSuperAdmin) {
      void loadAll();
    } else {
      setLoading(false);
    }
  }, [isSuperAdmin, loadAll]);

  const copyText = (value: string, label: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(value);
      toast.info(`Đã sao chép ${label}`, value);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    try {
      const res = await apiClient.put<ApiResponse<IntegrationSettingsDto>>('/integrations/settings', {
        activeGateway: form.activeGateway,
        bankCode: form.bankCode,
        bankShortName: form.bankShortName,
        accountNo: form.accountNo,
        accountName: form.accountName,
        orderPrefix: form.orderPrefix,
        sepayWebhookApiKey: form.sepayWebhookApiKey,
        payosEnabled: form.payosEnabled,
        payosClientId: form.payosClientId,
        payosApiKey: form.payosApiKey,
        payosChecksumKey: form.payosChecksumKey,
        emailProvider: form.emailProvider,
        smtpHost: form.smtpHost,
        smtpPort: Number(form.smtpPort),
        smtpUser: form.smtpUser,
        smtpPass: form.smtpPass,
        emailFrom: form.emailFrom,
        resendApiKey: form.resendApiKey,
        zaloEnabled: form.zaloEnabled,
        zaloAccessToken: form.zaloAccessToken,
        zaloTemplateReceipt: form.zaloTemplateReceipt,
        zaloTemplateSchedule: form.zaloTemplateSchedule,
        zaloTemplateReminder: form.zaloTemplateReminder,
        googleClientId: form.googleClientId ?? '',
      });
      if (res.data.success) {
        const d = res.data.data;
        setForm(d);
        toast.success(
          'Đã lưu cấu hình tích hợp',
          `VietQR ${d.bankShortName} (${d.accountNo}) đã đồng bộ tức thì lên trang /checkout.`
        );
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể lưu cấu hình.';
      toast.error('Lưu cấu hình thất bại', msg);
    } finally {
      setSaving(false);
    }
  };

  const handleTestEmail = async () => {
    setSendingEmail(true);
    try {
      const res = await apiClient.post<ApiResponse<DeliveryLogItem>>('/integrations/test-email', {
        to: testEmailAddr.trim(),
      });
      if (res.data.success) {
        const d = res.data.data;
        toast.success(
          `Đã gửi Email thử (${d.status})`,
          d.status === 'SENT'
            ? `Email thật đã gửi tới ${d.recipient}.`
            : `Chế độ SANDBOX: đã lưu bản ghi kiểm tra tới ${d.recipient} (điền SMTP/Resend để bắn thật).`
        );
        setOutboxAutoReveal(true);
        await loadAll();
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể gửi Email thử.';
      toast.error('Gửi thử thất bại', msg);
    } finally {
      setSendingEmail(false);
    }
  };

  const handleTestZalo = async () => {
    setSendingZalo(true);
    try {
      const res = await apiClient.post<ApiResponse<DeliveryLogItem>>('/integrations/test-zalo', {
        phone: testZaloPhone.trim(),
      });
      if (res.data.success) {
        const d = res.data.data;
        toast.success(
          `Đã gửi Zalo ZNS thử (${d.status})`,
          `SĐT chuẩn hóa: ${d.recipient} — ${d.status === 'SENT' ? 'Đã gửi thật qua Zalo OA' : 'Chế độ SANDBOX (điền Access Token & Template ID để gửi thật)'}`
        );
        setOutboxAutoReveal(true);
        await loadAll();
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể gửi Zalo ZNS thử.';
      toast.error('Gửi thử thất bại', msg);
    } finally {
      setSendingZalo(false);
    }
  };

  const handleRunReminders = async () => {
    setRunningJobs(true);
    try {
      const res = await apiClient.post<
        ApiResponse<{ expiredCount: number; reminderSentCount: number; skippedDuplicates: number }>
      >('/integrations/run-reminders');
      if (res.data.success) {
        const d = res.data.data;
        toast.success(
          'Đã hoàn tất quét nhắc hạn gói',
          `Hết hạn: ${d.expiredCount} • Đã gửi nhắc: ${d.reminderSentCount} • Bỏ qua trùng: ${d.skippedDuplicates}`
        );
        await loadAll();
      }
    } catch {
      toast.error('Chạy quét nhắc hạn thất bại');
    } finally {
      setRunningJobs(false);
    }
  };

  if (!isSuperAdmin) {
    return (
      <div className="p-8">
        <div className="border border-[#DC2626] bg-white p-6 text-sm font-bold text-[#DC2626]">
          Trang cấu hình SePay / PayOS / Email / Zalo ZNS chỉ dành cho tài khoản SUPER_ADMIN.
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E4E4E7] bg-white px-6 py-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-zinc-400">
            ADMIN PORTAL / KẾT NỐI THANH TOÁN &amp; THÔNG BÁO TỰ ĐỘNG
          </p>
          <h1 className="text-xl font-extrabold uppercase tracking-tight">
            CẤU HÌNH SEPAY VIETQR, PAYOS, EMAIL &amp; ZALO ZNS
          </h1>
        </div>
        <button
          type="button"
          disabled={runningJobs}
          onClick={() => void handleRunReminders()}
          className="inline-flex items-center gap-2 border border-[#0A0A0A] bg-white px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#0A0A0A] transition hover:bg-[#0A0A0A] hover:text-white disabled:opacity-50"
        >
          <BellRing className="h-4 w-4 text-[#FF5500]" />
          <span>{runningJobs ? 'ĐANG QUÉT...' : 'CHẠY QUÉT NHẮC GIA HẠN NGAY'}</span>
        </button>
      </header>

      <main className="space-y-6 p-6">
        <LuxuryStageEntrance className="space-y-6">
        {/* SePay & PayOS Webhook Endpoints Strip */}
        <section className="border border-[#0A0A0A] bg-[#0A0A0A] p-6 text-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#262626] pb-4">
            <div className="flex items-center gap-2">
              <Plug className="h-4 w-4 text-[#FF5500]" />
              <h2 className="text-sm font-extrabold uppercase tracking-wider">
                HƯỚNG DẪN CẮM SEPAY THẬT (MY.SEPAY.VN) TRONG 3 BƯỚC
              </h2>
            </div>
            <span className="bg-[#FF5500] px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase">
              SEPAY READY
            </span>
          </div>

          <div className="mt-4 grid gap-4 text-xs md:grid-cols-2">
            <div className="min-w-0 border border-[#262626] bg-[#161616] p-4">
              <p className="font-extrabold uppercase text-[#FF5500]">
                1. Webhook URL cho SePay (Tích hợp Webhooks)
              </p>
              <div className="mt-2 flex min-w-0 items-center justify-between gap-2 border border-[#262626] bg-[#0A0A0A] px-3 py-2 font-mono text-[11px]">
                <span className="min-w-0 truncate">{`${API_ORIGIN}/payments/webhook/sepay`}</span>
                <button
                  type="button"
                  onClick={() => copyText(`${API_ORIGIN}/payments/webhook/sepay`, 'SePay Webhook URL')}
                  className="inline-flex shrink-0 items-center gap-1 text-[#FF5500] hover:underline"
                >
                  <Copy className="h-3.5 w-3.5" /> COPY
                </button>
              </div>
              <p className="mt-2 break-words text-zinc-400">
                Kiểu chứng thực trên SePay: <strong>API Key</strong> (SePay gửi header{' '}
                <code className="break-all text-white">Authorization: Apikey &lt;key&gt;</code>) • Tiền tố mã
                thanh toán: <strong className="text-white">{form?.orderPrefix ?? 'INV'}</strong>
              </p>
            </div>

            <div className="min-w-0 border border-[#262626] bg-[#161616] p-4">
              <p className="font-extrabold uppercase text-zinc-300">
                2. Webhook URL dự phòng cho PayOS (HMAC-SHA256)
              </p>
              <div className="mt-2 flex min-w-0 items-center justify-between gap-2 border border-[#262626] bg-[#0A0A0A] px-3 py-2 font-mono text-[11px]">
                <span className="min-w-0 truncate">{`${API_ORIGIN}/payments/webhook/payos`}</span>
                <button
                  type="button"
                  onClick={() => copyText(`${API_ORIGIN}/payments/webhook/payos`, 'PayOS Webhook URL')}
                  className="inline-flex shrink-0 items-center gap-1 text-[#FF5500] hover:underline"
                >
                  <Copy className="h-3.5 w-3.5" /> COPY
                </button>
              </div>
              <p className="mt-2 break-words text-zinc-400">
                Xác thực chữ ký bảo mật <code className="text-white">HMAC-SHA256</code> bằng{' '}
                <code className="text-white">PAYOS_CHECKSUM_KEY</code>.
              </p>
            </div>
          </div>
        </section>

        {loading || !form ? (
          <div className="border border-[#E4E4E7] bg-white p-8 text-center text-xs font-bold uppercase text-zinc-400">
            ĐANG TẢI CẤU HÌNH TÍCH HỢP...
          </div>
        ) : (
          <form onSubmit={(e) => void handleSave(e)} className="space-y-6">
            {/* Card A: SePay VietQR & PayOS */}
            <section className="border border-[#E4E4E7] bg-white p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E4E7] pb-4">
                <div className="flex items-center gap-2">
                  <CreditCard className="h-4 w-4 text-[#FF5500]" />
                  <h2 className="text-sm font-extrabold uppercase">
                    A. TÀI KHOẢN NGÂN HÀNG VIETQR (SEPAY) &amp; PAYOS
                  </h2>
                </div>
                <span className="inline-flex items-center gap-1 bg-[#16A34A]/10 px-2.5 py-1 text-[10px] font-extrabold uppercase text-[#16A34A]">
                  <CheckCircle2 className="h-3.5 w-3.5" /> ĐỒNG BỘ TỨC THÌ LÊN /CHECKOUT
                </span>
              </div>

              <div className="mt-5">
                <p className="mb-2 text-[11px] font-extrabold uppercase tracking-wider text-zinc-600">
                  CHẾ ĐỘ CỔNG THANH TOÁN QR ĐANG HOẠT ĐỘNG TRÊN /CHECKOUT
                </p>
                <div className="grid gap-3 text-xs md:grid-cols-3">
                  {(
                    [
                      {
                        id: 'SANDBOX' as const,
                        title: 'NGÂN HÀNG ẢO (SANDBOX)',
                        desc: 'Quét mã QR bằng điện thoại mở App Ngân hàng ảo 0₫ — tự kích hoạt gói tức thì.',
                      },
                      {
                        id: 'PAYOS' as const,
                        title: 'PAYOS VIETQR (TIỀN THẬT)',
                        desc: 'Tạo đơn QR động chính chủ PayOS, tự đối soát orderCode & Webhook HMAC.',
                      },
                      {
                        id: 'SEPAY' as const,
                        title: 'SEPAY VIETQR (TIỀN THẬT)',
                        desc: 'Sinh mã qr.sepay.vn theo STK ngân hàng & nhận Webhook API Key từ my.sepay.vn.',
                      },
                    ] as const
                  ).map((gw) => {
                    const active = form.activeGateway === gw.id;
                    return (
                      <button
                        key={gw.id}
                        type="button"
                        data-testid={`gateway-mode-${gw.id.toLowerCase()}`}
                        onClick={() =>
                          setForm({
                            ...form,
                            activeGateway: gw.id,
                            payosEnabled: gw.id === 'PAYOS' ? true : form.payosEnabled,
                          })
                        }
                        className={`border-2 p-3.5 text-left transition ${
                          active
                            ? 'border-[#FF5500] bg-[#FF5500]/5'
                            : 'border-[#E4E4E7] bg-white hover:border-[#0A0A0A]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-extrabold uppercase text-[#0A0A0A]">{gw.title}</span>
                          {active && (
                            <span className="bg-[#FF5500] px-1.5 py-0.5 font-mono text-[9px] font-extrabold text-white">
                              ACTIVE
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-zinc-500">{gw.desc}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mt-5 grid gap-4 text-xs md:grid-cols-3">
                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">Ngân hàng SePay *</label>
                  <select
                    aria-label="Chọn ngân hàng VietQR"
                    value={form.bankShortName}
                    onChange={(e) => {
                      const picked = BANK_OPTIONS.find((b) => b.shortName === e.target.value);
                      setForm({
                        ...form,
                        bankShortName: e.target.value,
                        bankCode: picked?.code ?? form.bankCode,
                      });
                    }}
                    className="w-full border border-[#E4E4E7] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#0A0A0A]"
                  >
                    {BANK_OPTIONS.map((b) => (
                      <option key={b.shortName} value={b.shortName}>
                        {b.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">
                    Số tài khoản nhận tiền *
                  </label>
                  <input
                    required
                    value={form.accountNo}
                    onChange={(e) => setForm({ ...form, accountNo: e.target.value })}
                    placeholder="VD: 0901000001"
                    className="w-full border border-[#E4E4E7] px-3 py-2.5 font-mono text-sm outline-none focus:border-[#0A0A0A]"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">
                    Tên chủ tài khoản *
                  </label>
                  <input
                    required
                    aria-label="Tên chủ tài khoản VietQR"
                    value={form.accountName}
                    onChange={(e) => setForm({ ...form, accountName: e.target.value })}
                    placeholder="FITCORE STUDIO"
                    className="w-full border border-[#E4E4E7] px-3 py-2.5 text-sm uppercase outline-none focus:border-[#0A0A0A]"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">
                    SePay Webhook API Key
                  </label>
                  <input
                    value={form.sepayWebhookApiKey}
                    onChange={(e) => setForm({ ...form, sepayWebhookApiKey: e.target.value })}
                    placeholder="Dán API Key cài trong my.sepay.vn"
                    className="w-full border border-[#E4E4E7] px-3 py-2.5 font-mono text-sm outline-none focus:border-[#0A0A0A]"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">
                    Tiền tố mã thanh toán
                  </label>
                  <input
                    value={form.orderPrefix}
                    onChange={(e) => setForm({ ...form, orderPrefix: e.target.value.toUpperCase() })}
                    placeholder="INV"
                    className="w-full border border-[#E4E4E7] px-3 py-2.5 font-mono text-sm uppercase outline-none focus:border-[#0A0A0A]"
                  />
                </div>

                <div className="flex items-end">
                  <label className="flex w-full cursor-pointer items-center gap-2 border border-[#E4E4E7] bg-[#F5F5F7] px-3 py-2.5 font-bold">
                    <input
                      type="checkbox"
                      checked={form.payosEnabled}
                      onChange={(e) => setForm({ ...form, payosEnabled: e.target.checked })}
                      className="accent-[#FF5500]"
                    />
                    <span>Bật thêm cổng chuyển hướng PayOS</span>
                  </label>
                </div>
              </div>

              {form.payosEnabled && (
                <div className="mt-4 grid gap-4 border-t border-[#E4E4E7] pt-4 text-xs md:grid-cols-3">
                  <div>
                    <label className="mb-1 block font-bold uppercase text-zinc-600">PayOS Client ID</label>
                    <input
                      value={form.payosClientId}
                      onChange={(e) => setForm({ ...form, payosClientId: e.target.value })}
                      className="w-full border border-[#E4E4E7] px-3 py-2 font-mono text-sm outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold uppercase text-zinc-600">PayOS API Key</label>
                    <input
                      value={form.payosApiKey}
                      onChange={(e) => setForm({ ...form, payosApiKey: e.target.value })}
                      className="w-full border border-[#E4E4E7] px-3 py-2 font-mono text-sm outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold uppercase text-zinc-600">
                      PayOS Checksum Key (HMAC)
                    </label>
                    <input
                      value={form.payosChecksumKey}
                      onChange={(e) => setForm({ ...form, payosChecksumKey: e.target.value })}
                      className="w-full border border-[#E4E4E7] px-3 py-2 font-mono text-sm outline-none"
                    />
                  </div>
                </div>
              )}
            </section>

            {/* Card B & C: Email & Zalo ZNS */}
            <div className="grid gap-6 lg:grid-cols-2">
              <section className="min-w-0 border border-[#E4E4E7] bg-white p-6">
                <div className="flex items-center justify-between border-b border-[#E4E4E7] pb-4">
                  <div className="flex items-center gap-2">
                    <Mail className="h-4 w-4 text-[#FF5500]" />
                    <h2 className="text-sm font-extrabold uppercase">B. EMAIL TỰ ĐỘNG (SMTP / RESEND)</h2>
                  </div>
                  <span className="bg-[#0A0A0A] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                    {form.hasSmtpCredentials || form.hasResendKey ? 'LIVE READY' : 'SANDBOX'}
                  </span>
                </div>

                <div className="mt-4 space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block font-bold uppercase text-zinc-600">Nhà cung cấp</label>
                      <select
                        value={form.emailProvider}
                        onChange={(e) =>
                          setForm({ ...form, emailProvider: e.target.value as 'SMTP' | 'RESEND' })
                        }
                        className="w-full border border-[#E4E4E7] bg-white px-3 py-2 text-sm outline-none"
                      >
                        <option value="SMTP">Gmail / SMTP App Password</option>
                        <option value="RESEND">Resend Cloud API</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block font-bold uppercase text-zinc-600">Địa chỉ người gửi</label>
                      <input
                        value={form.emailFrom}
                        onChange={(e) => setForm({ ...form, emailFrom: e.target.value })}
                        className="w-full border border-[#E4E4E7] px-3 py-2 text-sm outline-none"
                      />
                    </div>
                  </div>

                  {form.emailProvider === 'SMTP' ? (
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="mb-1 block font-bold uppercase text-zinc-600">SMTP Host</label>
                        <input
                          value={form.smtpHost}
                          onChange={(e) => setForm({ ...form, smtpHost: e.target.value })}
                          placeholder="smtp.gmail.com"
                          className="w-full border border-[#E4E4E7] px-3 py-2 font-mono text-sm outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-bold uppercase text-zinc-600">SMTP Port</label>
                        <input
                          type="number"
                          value={form.smtpPort}
                          onChange={(e) => setForm({ ...form, smtpPort: Number(e.target.value) })}
                          className="w-full border border-[#E4E4E7] px-3 py-2 font-mono text-sm outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-bold uppercase text-zinc-600">SMTP Email (User)</label>
                        <input
                          value={form.smtpUser}
                          onChange={(e) => setForm({ ...form, smtpUser: e.target.value })}
                          placeholder="studio@gmail.com"
                          className="w-full border border-[#E4E4E7] px-3 py-2 text-sm outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-bold uppercase text-zinc-600">
                          App Password (16 ký tự)
                        </label>
                        <input
                          value={form.smtpPass}
                          onChange={(e) => setForm({ ...form, smtpPass: e.target.value })}
                          placeholder="xxxx xxxx xxxx xxxx"
                          className="w-full border border-[#E4E4E7] px-3 py-2 font-mono text-sm outline-none"
                        />
                      </div>
                    </div>
                  ) : (
                    <div>
                      <label className="mb-1 block font-bold uppercase text-zinc-600">Resend API Key</label>
                      <input
                        value={form.resendApiKey}
                        onChange={(e) => setForm({ ...form, resendApiKey: e.target.value })}
                        placeholder="re_xxxxxxxx..."
                        className="w-full border border-[#E4E4E7] px-3 py-2 font-mono text-sm outline-none"
                      />
                    </div>
                  )}

                  {/* Quick Test Email */}
                  <div className="border-t border-[#E4E4E7] pt-3">
                    <p className="mb-1.5 font-extrabold uppercase text-zinc-500">Bắn thử Email ngay</p>
                    <div className="flex flex-wrap gap-2 sm:flex-nowrap">
                      <input
                        type="email"
                        aria-label="Email nhận thử"
                        value={testEmailAddr}
                        onChange={(e) => setTestEmailAddr(e.target.value)}
                        className="min-w-0 flex-1 border border-[#E4E4E7] px-3 py-2 text-sm outline-none"
                      />
                      <button
                        type="button"
                        disabled={sendingEmail}
                        onClick={() => void handleTestEmail()}
                        className="inline-flex shrink-0 items-center gap-1.5 bg-[#0A0A0A] px-4 py-2 font-extrabold uppercase text-white hover:bg-[#FF5500] disabled:opacity-50"
                      >
                        <Send className="h-3.5 w-3.5" /> {sendingEmail ? '...' : 'GỬI EMAIL THỬ'}
                      </button>
                    </div>
                  </div>
                </div>
              </section>

              <section className="min-w-0 border border-[#E4E4E7] bg-white p-6">
                <div className="flex items-center justify-between border-b border-[#E4E4E7] pb-4">
                  <div className="flex items-center gap-2">
                    <MessageSquare className="h-4 w-4 text-[#FF5500]" />
                    <h2 className="text-sm font-extrabold uppercase">C. ZALO OA ZNS TỰ ĐỘNG</h2>
                  </div>
                  <span className="bg-[#0A0A0A] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                    {form.zaloEnabled && form.hasZaloToken ? 'LIVE READY' : 'SANDBOX'}
                  </span>
                </div>

                <div className="mt-4 space-y-3 text-xs">
                  <label className="flex cursor-pointer items-center gap-2 border border-[#E4E4E7] bg-[#F5F5F7] px-3 py-2 font-bold">
                    <input
                      type="checkbox"
                      checked={form.zaloEnabled}
                      onChange={(e) => setForm({ ...form, zaloEnabled: e.target.checked })}
                      className="accent-[#FF5500]"
                    />
                    <span>Kích hoạt gửi Zalo ZNS thật (business.openapi.zalo.me)</span>
                  </label>

                  <div>
                    <label className="mb-1 block font-bold uppercase text-zinc-600">
                      Zalo OA Access Token
                    </label>
                    <input
                      value={form.zaloAccessToken}
                      onChange={(e) => setForm({ ...form, zaloAccessToken: e.target.value })}
                      placeholder="Dán Zalo OA Access Token..."
                      className="w-full border border-[#E4E4E7] px-3 py-2 font-mono text-sm outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="mb-1 block font-bold uppercase text-zinc-600">Template Biên lai</label>
                      <input
                        value={form.zaloTemplateReceipt}
                        onChange={(e) => setForm({ ...form, zaloTemplateReceipt: e.target.value })}
                        placeholder="VD: 301928"
                        className="w-full border border-[#E4E4E7] px-2.5 py-2 font-mono text-xs outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-bold uppercase text-zinc-600">Template Lịch tập</label>
                      <input
                        value={form.zaloTemplateSchedule}
                        onChange={(e) => setForm({ ...form, zaloTemplateSchedule: e.target.value })}
                        placeholder="VD: 301929"
                        className="w-full border border-[#E4E4E7] px-2.5 py-2 font-mono text-xs outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-bold uppercase text-zinc-600">Template Nhắc hạn</label>
                      <input
                        value={form.zaloTemplateReminder}
                        onChange={(e) => setForm({ ...form, zaloTemplateReminder: e.target.value })}
                        placeholder="VD: 301930"
                        className="w-full border border-[#E4E4E7] px-2.5 py-2 font-mono text-xs outline-none"
                      />
                    </div>
                  </div>

                  {/* Quick Test Zalo */}
                  <div className="border-t border-[#E4E4E7] pt-3">
                    <p className="mb-1.5 font-extrabold uppercase text-zinc-500">
                      Bắn thử Zalo ZNS ngay (tự chuyển 09... → 849...)
                    </p>
                    <div className="flex flex-wrap gap-2 sm:flex-nowrap">
                      <input
                        type="tel"
                        aria-label="SĐT nhận Zalo thử"
                        value={testZaloPhone}
                        onChange={(e) => setTestZaloPhone(e.target.value)}
                        className="min-w-0 flex-1 border border-[#E4E4E7] px-3 py-2 font-mono text-sm outline-none"
                      />
                      <button
                        type="button"
                        disabled={sendingZalo}
                        onClick={() => void handleTestZalo()}
                        className="inline-flex shrink-0 items-center gap-1.5 bg-[#0A0A0A] px-4 py-2 font-extrabold uppercase text-white hover:bg-[#FF5500] disabled:opacity-50"
                      >
                        <Send className="h-3.5 w-3.5" /> {sendingZalo ? '...' : 'GỬI ZALO THỬ'}
                      </button>
                    </div>
                  </div>
                </div>
              </section>
            </div>

            {/* Card D: Google OAuth 2.0 (1-Click Gmail Sign-In / Sign-Up) */}
            <section className="border border-[#E4E4E7] bg-white p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E4E7] pb-4">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-[#FF5500]" />
                  <h2 className="text-sm font-extrabold uppercase">
                    D. ĐĂNG KÝ &amp; ĐĂNG NHẬP GOOGLE (GMAIL OAUTH 2.0)
                  </h2>
                </div>
                <span className="bg-[#0A0A0A] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                  {form.googleClientId?.trim() ? 'GOOGLE READY' : 'CHƯA CẤU HÌNH'}
                </span>
              </div>

              <div className="mt-4 grid gap-4 text-xs md:grid-cols-12">
                <div className="min-w-0 md:col-span-7">
                  <label
                    htmlFor="googleClientIdInput"
                    className="mb-1 block font-bold uppercase text-zinc-600"
                  >
                    Google OAuth Client ID (Web Application)
                  </label>
                  <input
                    id="googleClientIdInput"
                    aria-label="Google OAuth Client ID"
                    value={form.googleClientId ?? ''}
                    onChange={(e) => setForm({ ...form, googleClientId: e.target.value })}
                    placeholder="VD: 1234567890-abcdefg.apps.googleusercontent.com"
                    className="w-full border border-[#E4E4E7] px-3 py-2.5 font-mono text-sm outline-none focus:border-[#0A0A0A]"
                  />
                </div>
                <div className="min-w-0 space-y-2 border border-[#E4E4E7] bg-[#F5F5F7] p-3 leading-relaxed text-zinc-600 md:col-span-5">
                  <div>
                    <p className="font-extrabold uppercase text-[#0A0A0A]">
                      Authorized Redirect URIs (Chuyển trang cùng Tab):
                    </p>
                    <div className="mt-1 flex min-w-0 items-center justify-between gap-2 font-mono text-[11px] text-[#0A0A0A]">
                      <span className="min-w-0 truncate">https://fitcore-huydo2.vercel.app/login</span>
                      <button
                        type="button"
                        onClick={() =>
                          copyText(
                            'https://fitcore-huydo2.vercel.app/login',
                            'Google Redirect URI'
                          )
                        }
                        className="inline-flex shrink-0 items-center gap-1 font-bold text-[#FF5500] hover:underline"
                      >
                        <Copy className="h-3 w-3" /> COPY
                      </button>
                    </div>
                    <p className="font-mono text-[11px] text-zinc-500">
                      http://localhost:3000/login
                    </p>
                  </div>
                  <div className="border-t border-[#E4E4E7] pt-2">
                    <p className="font-extrabold uppercase text-[#0A0A0A]">
                      Authorized JavaScript Origins:
                    </p>
                    <p className="mt-0.5 break-all font-mono text-[11px] text-zinc-600">
                      https://fitcore-huydo2.vercel.app • http://localhost:3000
                    </p>
                  </div>
                </div>
              </div>
            </section>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 bg-[#FF5500] px-6 py-3 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-[#E04B00] disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                <span>{saving ? 'ĐANG LƯU...' : 'LƯU TOÀN BỘ CẤU HÌNH'}</span>
              </button>
            </div>
          </form>
        )}
        </LuxuryStageEntrance>

        {/* Stage 2 (Scroll-to-Load): Outbox Message Delivery Log */}
        <ScrollRevealSection
          surface="light"
          forceReveal={outboxAutoReveal}
          gateLabel={`CUỘN XUỐNG ĐỂ XEM NHẬT KÝ GIAO VẬN EMAIL & ZALO ZNS (${deliveries.length})`}
        >
        {/* Outbox Message Delivery Log */}
        <section className="border border-[#E4E4E7] bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E4E7] px-6 py-4">
            <div className="flex items-center gap-2 text-sm font-extrabold uppercase">
              <ShieldCheck className="h-4 w-4 text-[#FF5500]" />
              <span>NHẬT KÝ GIAO VẬN EMAIL &amp; ZALO ZNS ({deliveries.length})</span>
            </div>
            <button
              type="button"
              onClick={() => void loadAll()}
              className="inline-flex items-center gap-1.5 border border-[#E4E4E7] px-3 py-1.5 text-[11px] font-bold uppercase hover:border-[#0A0A0A]"
            >
              <RefreshCw className="h-3.5 w-3.5" /> LÀM MỚI
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E4E4E7] bg-[#F5F5F7] font-bold uppercase text-zinc-600">
                <tr>
                  <th className="whitespace-nowrap px-4 py-3">THỜI GIAN</th>
                  <th className="whitespace-nowrap px-4 py-3">KÊNH</th>
                  <th className="whitespace-nowrap px-4 py-3">NGƯỜI NHẬN</th>
                  <th className="whitespace-nowrap px-4 py-3">TIÊU ĐỀ / TEMPLATE</th>
                  <th className="whitespace-nowrap px-4 py-3">NỘI DUNG TÓM TẮT</th>
                  <th className="sticky right-0 z-10 whitespace-nowrap bg-[#F5F5F7] px-5 py-3 text-right">
                    TRẠNG THÁI
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7]">
                {deliveries.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-8 text-center text-zinc-400">
                      Chưa có bản ghi gửi Email / Zalo ZNS nào. Hãy thử bấm nút Gửi thử ở trên.
                    </td>
                  </tr>
                ) : (
                  deliveries.map((d) => (
                    <tr key={d.id} className="group hover:bg-[#F5F5F7]/60">
                      <td className="whitespace-nowrap px-4 py-3 align-top font-mono text-[11px] text-zinc-500">
                        {new Date(d.createdAt).toLocaleString('vi-VN')}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 align-top">
                        <span className="inline-flex items-center gap-1 whitespace-nowrap bg-[#0A0A0A] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                          <Building2 className="h-3 w-3 text-[#FF5500]" />
                          {d.channel}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 align-top font-mono font-bold">
                        {d.recipient}
                      </td>
                      <td className="min-w-[180px] max-w-[240px] px-4 py-3 align-top font-semibold">
                        <ExpandableText
                          text={d.subjectOrTemplate}
                          threshold={60}
                          maxWidthClass="max-w-[240px]"
                          className="font-semibold text-[#0A0A0A]"
                        />
                      </td>
                      <td className="min-w-[200px] max-w-[280px] px-4 py-3 align-top">
                        <ExpandableText
                          text={d.payloadPreview}
                          threshold={70}
                          maxWidthClass="max-w-[280px]"
                          className="text-zinc-600"
                        />
                        {d.errorMessage && (
                          <span className="mt-1 block text-[10px] font-bold text-[#DC2626]">
                            {d.errorMessage}
                          </span>
                        )}
                      </td>
                      <td className="sticky right-0 whitespace-nowrap bg-white px-5 py-3 text-right align-top shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.06)] group-hover:bg-[#F5F5F7]/60">
                        <span
                          className={`inline-block whitespace-nowrap px-2.5 py-1 text-[10px] font-extrabold uppercase text-white ${
                            d.status === 'SENT'
                              ? 'bg-[#16A34A]'
                              : d.status === 'FAILED'
                                ? 'bg-[#DC2626]'
                                : 'bg-[#FF5500]'
                          }`}
                        >
                          {d.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
        </ScrollRevealSection>
      </main>
    </div>
  );
}
