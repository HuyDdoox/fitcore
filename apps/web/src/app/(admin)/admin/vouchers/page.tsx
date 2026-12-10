'use client';

import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Ban, Gift, Plus, Search, X } from 'lucide-react';
import { Role, type ApiResponse } from '@gympilot/shared';
import { apiClient } from '@/lib/api';
import { LuxuryStageEntrance } from '@/components/ui/ScrollRevealSection';
import { useAuthStore } from '@/lib/auth-store';
import { toast } from '@/lib/toast';
import { ExpandableText } from '@/components/ui/ExpandableText';
import { SoftDeleteModal } from '@/components/ui/SoftDeleteModal';

interface AdminVoucherApi {
  id: string;
  code: string;
  campaignName: string;
  audience?: 'PUBLIC' | 'MEMBER_ONLY';
  description?: string | null;
  discountType: 'PERCENT' | 'FIXED';
  discountValue: number;
  minOrderAmount: number;
  eligiblePlanIds: string[];
  usedCount: number;
  maxUses: number;
  validFrom: string;
  validTo: string;
  isActive: boolean;
}

interface MemberOption {
  id: string;
  fullName?: string;
  email?: string;
  user?: { fullName: string; email: string };
}

export default function AdminVouchersPage() {
  const { user } = useAuthStore();
  const canManage = user?.role === Role.SUPER_ADMIN || user?.role === Role.BRANCH_MANAGER;

  const [filter, setFilter] = useState<'ALL' | 'ACTIVE' | 'LOW' | 'INACTIVE'>('ALL');
  const [search, setSearch] = useState('');

  // Create modal state
  const [showCreate, setShowCreate] = useState(false);
  const [code, setCode] = useState('');
  const [campaignName, setCampaignName] = useState('');
  const [audience, setAudience] = useState<'PUBLIC' | 'MEMBER_ONLY'>('PUBLIC');
  const [description, setDescription] = useState('');
  const [discountType, setDiscountType] = useState<'PERCENT' | 'FIXED'>('PERCENT');
  const [discountValue, setDiscountValue] = useState('15');
  const [minOrderAmount, setMinOrderAmount] = useState('500000');
  const [maxUses, setMaxUses] = useState('100');
  const [validDays, setValidDays] = useState('60');
  const [creating, setCreating] = useState(false);

  // Issue modal state
  const [issueVoucher, setIssueVoucher] = useState<AdminVoucherApi | null>(null);
  const [issueMemberId, setIssueMemberId] = useState('');
  const [issuing, setIssuing] = useState(false);

  const { data: vouchers = [], isLoading, refetch } = useQuery({
    queryKey: ['admin-vouchers'],
    queryFn: async () => {
      const res = await apiClient.get<ApiResponse<AdminVoucherApi[]>>('/vouchers/admin');
      return res.data.success ? res.data.data : [];
    },
    retry: false,
  });

  const { data: members = [] } = useQuery({
    queryKey: ['admin-voucher-members'],
    enabled: canManage && Boolean(issueVoucher),
    queryFn: async () => {
      const res = await apiClient.get<
        ApiResponse<{ members?: MemberOption[]; items?: MemberOption[] } | MemberOption[]>
      >('/members?limit=100');
      if (!res.data.success) return [];
      const raw = res.data.data;
      const list = Array.isArray(raw) ? raw : raw.members ?? raw.items ?? [];
      if (list.length > 0 && !issueMemberId) setIssueMemberId(list[0].id);
      return list;
    },
    retry: false,
  });

  const stats = useMemo(() => {
    const activeCount = vouchers.filter((v) => v.isActive).length;
    const totalUsed = vouchers.reduce((s, v) => s + v.usedCount, 0);
    const totalLimit = vouchers.reduce((s, v) => s + v.maxUses, 0);
    const usageRate = totalLimit > 0 ? Math.round((totalUsed / totalLimit) * 100) : 0;
    return { activeCount, totalUsed, totalLimit, usageRate };
  }, [vouchers]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return vouchers.filter((v) => {
      const ratio = v.usedCount / Math.max(v.maxUses, 1);
      const isLow = v.isActive && ratio >= 0.8;
      if (filter === 'ACTIVE' && !v.isActive) return false;
      if (filter === 'LOW' && !isLow) return false;
      if (filter === 'INACTIVE' && v.isActive) return false;
      if (!q) return true;
      return v.code.toLowerCase().includes(q) || v.campaignName.toLowerCase().includes(q);
    });
  }, [vouchers, filter, search]);

  const handleCreateVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const now = new Date();
      const end = new Date(now.getTime() + Number(validDays) * 86_400_000);
      await apiClient.post('/vouchers/admin', {
        code: code.trim().toUpperCase(),
        campaignName: campaignName.trim(),
        audience,
        description: description.trim() || null,
        discountType,
        discountValue: Number(discountValue),
        minOrderAmount: Number(minOrderAmount) || 0,
        maxUses: Number(maxUses),
        validFrom: now.toISOString(),
        validTo: end.toISOString(),
      });
      toast.success('Đã tạo mã Voucher mới!', `Mã ${code.trim().toUpperCase()} đã sẵn sàng áp dụng.`);
      setShowCreate(false);
      setCode('');
      setCampaignName('');
      setAudience('PUBLIC');
      setDescription('');
      await refetch();
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể tạo voucher mới.';
      toast.error('Tạo voucher thất bại', msg);
    } finally {
      setCreating(false);
    }
  };

  const handleIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!issueVoucher || !issueMemberId) return;
    setIssuing(true);
    try {
      await apiClient.post('/vouchers/admin/issue', {
        voucherId: issueVoucher.id,
        memberId: issueMemberId,
      });
      toast.success('Đã phát hành Voucher!', `Mã ${issueVoucher.code} đã vào ví của hội viên.`);
      setIssueVoucher(null);
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể phát hành voucher.';
      toast.error('Phát hành thất bại', msg);
    } finally {
      setIssuing(false);
    }
  };

  const [revokeTarget, setRevokeTarget] = useState<AdminVoucherApi | null>(null);
  const [revoking, setRevoking] = useState(false);

  const handleConfirmRevoke = async ({ reason }: { reason: string }) => {
    if (!revokeTarget) return;
    setRevoking(true);
    try {
      const res = await apiClient.delete<{ success: boolean; message?: string }>(
        `/vouchers/admin/${revokeTarget.id}`,
        { data: { reason } }
      );
      toast.success(
        'Đã thu hồi mã Voucher',
        res.data.message ?? `Mã ${revokeTarget.code} đã ngưng áp dụng.`
      );
      setRevokeTarget(null);
      await refetch();
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể thu hồi voucher này.';
      toast.error('Bị chặn theo quy tắc nghiệp vụ', msg);
    } finally {
      setRevoking(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E4E4E7] bg-white px-6 py-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-zinc-400">
            ADMIN PORTAL / VOUCHER &amp; KHUYẾN MÃI
          </p>
          <h1 className="text-xl font-extrabold uppercase tracking-tight">
            {canManage ? 'QUẢN LÝ VOUCHER & KHUYẾN MÃI' : 'ĐỐI SOÁT VOUCHER & HIỆU QUẢ ƯU ĐÃI'}
          </h1>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-1.5 bg-[#FF5500] px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-white hover:bg-[#E04B00]"
          >
            <Plus className="h-3.5 w-3.5" /> TẠO VOUCHER MỚI
          </button>
        )}
      </header>

      <main className="space-y-6 p-6">
        <LuxuryStageEntrance className="space-y-6">
        {/* 4 Real Dynamic KPI Cards (Zero Hardcoded Numbers) */}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="border border-[#E4E4E7] border-t-[3px] border-t-[#FF5500] bg-white p-5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
              VOUCHER ĐANG CHẠY
            </p>
            <p className="mt-2 text-3xl font-extrabold tabular-nums">
              {stats.activeCount}{' '}
              <span className="text-sm font-semibold text-zinc-400">/ {vouchers.length} mã</span>
            </p>
          </div>

          <div className="border border-[#E4E4E7] border-t-[3px] border-t-[#FF5500] bg-white p-5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
              LƯỢT ĐÃ SỬ DỤNG THẬT
            </p>
            <p className="mt-2 text-3xl font-extrabold tabular-nums">
              {stats.totalUsed.toLocaleString('vi-VN')}
            </p>
          </div>

          <div className="border border-[#E4E4E7] border-t-[3px] border-t-[#0A0A0A] bg-white p-5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
              TỔNG HẠN MỨC PHÁT HÀNH
            </p>
            <p className="mt-2 text-3xl font-extrabold tabular-nums">
              {stats.totalLimit.toLocaleString('vi-VN')}
            </p>
          </div>

          <div className="border border-[#E4E4E7] border-t-[3px] border-t-[#0A0A0A] bg-white p-5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
              TỶ LỆ SỬ DỤNG QUOTA
            </p>
            <p className="mt-2 text-3xl font-extrabold tabular-nums text-[#FF5500]">
              {stats.usageRate}%
            </p>
          </div>
        </div>

        {/* Voucher Management Table */}
        <div className="border border-[#E4E4E7] bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E4E7] p-6 text-xs">
            <div className="flex items-center border border-[#E4E4E7] bg-[#F5F5F7] px-3 py-2">
              <Search className="mr-2 h-3.5 w-3.5 text-zinc-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm kiếm mã, chương trình..."
                className="w-60 bg-transparent outline-none"
              />
            </div>
            <div className="flex flex-wrap gap-1.5 font-bold uppercase">
              {(
                [
                  ['ALL', 'TẤT CẢ'],
                  ['ACTIVE', 'ĐANG HOẠT ĐỘNG'],
                  ['LOW', 'SẮP HẾT LƯỢT'],
                  ['INACTIVE', 'ĐÃ DỪNG'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  data-active={filter === key ? 'true' : undefined}
                  aria-pressed={filter === key}
                  onClick={() => setFilter(key)}
                  className={`border px-3.5 py-2 ${
                    filter === key
                      ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white'
                      : 'border-[#E4E4E7] bg-white text-zinc-700'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E4E4E7] bg-[#F5F5F7] uppercase text-zinc-600">
                <tr>
                  <th className="whitespace-nowrap px-6 py-3">MÃ VOUCHER</th>
                  <th className="whitespace-nowrap px-6 py-3">CHƯƠNG TRÌNH</th>
                  <th className="whitespace-nowrap px-6 py-3">MỨC GIẢM</th>
                  <th className="whitespace-nowrap px-6 py-3">ĐÃ DÙNG / GIỚI HẠN</th>
                  <th className="whitespace-nowrap px-6 py-3">HẠN SỬ DỤNG</th>
                  <th className="whitespace-nowrap px-6 py-3">TRẠNG THÁI</th>
                  {canManage && (
                    <th className="sticky right-0 z-10 whitespace-nowrap bg-[#F5F5F7] px-6 py-3 text-right shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.08)]">
                      PHÁT HÀNH
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7] tabular-nums">
                {isLoading ? (
                  <tr>
                    <td colSpan={canManage ? 7 : 6} className="px-6 py-8 text-center text-zinc-400">
                      ĐANG TẢI DANH SÁCH VOUCHER...
                    </td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={canManage ? 7 : 6} className="px-6 py-8 text-center text-zinc-500">
                      Không có voucher nào trong bộ lọc này.
                    </td>
                  </tr>
                ) : (
                  rows.map((v) => {
                    const pct = Math.min(100, Math.round((v.usedCount / Math.max(v.maxUses, 1)) * 100));
                    const low = v.isActive && pct >= 80;
                    return (
                      <tr key={v.id} className="group hover:bg-[#F5F5F7]/60">
                        <td className="whitespace-nowrap px-6 py-4 align-top font-mono font-extrabold">
                          <p>{v.code}</p>
                          <span
                            className={`mt-1 inline-block whitespace-nowrap px-1.5 py-0.5 text-[9px] font-extrabold uppercase ${
                              v.audience === 'MEMBER_ONLY'
                                ? 'bg-[#0A0A0A] text-[#FF5500]'
                                : 'bg-[#F5F5F7] text-zinc-700'
                            }`}
                          >
                            {v.audience === 'MEMBER_ONLY' ? 'HỘI VIÊN ONLY' : 'ƯU ĐÃI CHUNG'}
                          </span>
                        </td>
                        <td className="min-w-[220px] max-w-[320px] px-6 py-4 align-top font-medium">
                          <p className="font-bold text-[#0A0A0A]">{v.campaignName}</p>
                          {v.description && (
                            <ExpandableText
                              text={v.description}
                              threshold={70}
                              maxWidthClass="max-w-[300px]"
                              className="mt-0.5 text-[11px] text-zinc-500"
                            />
                          )}
                        </td>
                        <td className="whitespace-nowrap px-6 py-4 align-top font-bold">
                          {v.discountType === 'PERCENT'
                            ? `Giảm ${v.discountValue}%`
                            : `Giảm ${v.discountValue.toLocaleString('vi-VN')}₫`}
                        </td>
                        <td className="whitespace-nowrap px-6 py-4 align-top">
                          <div className="w-28">
                            <p className="font-mono font-bold">
                              {v.usedCount} / {v.maxUses}
                            </p>
                            <div className="mt-1 h-1.5 w-full bg-[#E4E4E7]">
                              <div className="h-full bg-[#FF5500]" style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-6 py-4 align-top font-mono">
                          {new Date(v.validTo).toLocaleDateString('vi-VN')}
                        </td>
                        <td className="whitespace-nowrap px-6 py-4 align-top">
                          <span
                            className={`inline-block whitespace-nowrap px-2.5 py-1 text-[10px] font-extrabold uppercase text-white ${
                              !v.isActive
                                ? 'bg-zinc-500'
                                : low
                                  ? 'bg-[#FF5500]'
                                  : 'bg-[#16A34A]'
                            }`}
                          >
                            {!v.isActive ? 'ĐÃ DỪNG' : low ? 'SẮP HẾT LƯỢT' : 'ĐANG CHẠY'}
                          </span>
                        </td>
                        {canManage && (
                          <td className="sticky right-0 whitespace-nowrap bg-white px-6 py-4 align-top text-right shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.06)] group-hover:bg-[#F5F5F7]">
                            <div className="inline-flex flex-nowrap items-center justify-end gap-1.5">
                              {v.isActive && (
                                <button
                                  type="button"
                                  onClick={() => setIssueVoucher(v)}
                                  className="inline-flex items-center gap-1 whitespace-nowrap border border-[#0A0A0A] px-2.5 py-1.5 text-[10px] font-extrabold uppercase hover:bg-[#0A0A0A] hover:text-white"
                                >
                                  <Gift className="h-3 w-3" /> CẤP CHO KHÁCH
                                </button>
                              )}
                              {v.isActive && (
                                <button
                                  type="button"
                                  onClick={() => setRevokeTarget(v)}
                                  className="inline-flex items-center gap-1 whitespace-nowrap border border-[#DC2626] px-2.5 py-1.5 text-[10px] font-extrabold uppercase text-[#DC2626] hover:bg-[#DC2626] hover:text-white"
                                  title="Thu hồi mã ưu đãi"
                                >
                                  <Ban className="h-3 w-3" /> THU HỒI
                                </button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
        </LuxuryStageEntrance>
      </main>

      {/* Create Voucher Modal (SUPER_ADMIN / BRANCH_MANAGER only) */}
      {showCreate && canManage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md border border-[#0A0A0A] bg-white">
            <div className="flex items-center justify-between bg-[#0A0A0A] px-5 py-4 text-white">
              <h3 className="text-sm font-extrabold uppercase">TẠO MÃ VOUCHER MỚI</h3>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                aria-label="Đóng"
                className="text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleCreateVoucher(e)} className="space-y-3.5 p-5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">Mã code *</label>
                  <input
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    placeholder="SUMMER20"
                    className="w-full border border-[#E4E4E7] px-3 py-2 font-mono uppercase outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">Loại giảm</label>
                  <select
                    value={discountType}
                    onChange={(e) => setDiscountType(e.target.value as 'PERCENT' | 'FIXED')}
                    className="w-full border border-[#E4E4E7] bg-white px-3 py-2"
                  >
                    <option value="PERCENT">Phần trăm (%)</option>
                    <option value="FIXED">Số tiền cố định (₫)</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block font-bold uppercase text-zinc-600">Tên chiến dịch *</label>
                <input
                  required
                  value={campaignName}
                  onChange={(e) => setCampaignName(e.target.value)}
                  placeholder="VD: Ưu đãi khai trương quý mới"
                  className="w-full border border-[#E4E4E7] px-3 py-2 outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">
                    Đối tượng áp dụng
                  </label>
                  <select
                    value={audience}
                    onChange={(e) => setAudience(e.target.value as 'PUBLIC' | 'MEMBER_ONLY')}
                    className="w-full border border-[#E4E4E7] bg-white px-3 py-2"
                  >
                    <option value="PUBLIC">PUBLIC — Ưu đãi chung mọi khách</option>
                    <option value="MEMBER_ONLY">MEMBER_ONLY — Riêng Hội viên</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">
                    Mô tả ngắn ưu đãi
                  </label>
                  <input
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="VD: Giảm cho khách gia hạn gói Quý..."
                    className="w-full border border-[#E4E4E7] px-3 py-2 outline-none"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">Giá trị giảm *</label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={discountValue}
                    onChange={(e) => setDiscountValue(e.target.value)}
                    className="w-full border border-[#E4E4E7] px-3 py-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">Đơn tối thiểu</label>
                  <input
                    type="number"
                    min={0}
                    value={minOrderAmount}
                    onChange={(e) => setMinOrderAmount(e.target.value)}
                    className="w-full border border-[#E4E4E7] px-3 py-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">Tổng lượt *</label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={maxUses}
                    onChange={(e) => setMaxUses(e.target.value)}
                    className="w-full border border-[#E4E4E7] px-3 py-2"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-bold uppercase text-zinc-600">Hiệu lực (ngày)</label>
                <input
                  type="number"
                  required
                  min={1}
                  value={validDays}
                  onChange={(e) => setValidDays(e.target.value)}
                  className="w-full border border-[#E4E4E7] px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="border border-[#E4E4E7] px-4 py-2 font-bold uppercase text-zinc-600"
                >
                  HỦY
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="bg-[#FF5500] px-5 py-2 font-extrabold uppercase text-white hover:bg-[#E04B00]"
                >
                  {creating ? 'ĐANG TẠO...' : 'TẠO VOUCHER'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Issue Voucher to Member Modal */}
      {issueVoucher && canManage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md border border-[#0A0A0A] bg-white">
            <div className="flex items-center justify-between bg-[#0A0A0A] px-5 py-4 text-white">
              <h3 className="text-sm font-extrabold uppercase">
                PHÁT HÀNH MÃ {issueVoucher.code}
              </h3>
              <button
                type="button"
                onClick={() => setIssueVoucher(null)}
                aria-label="Đóng"
                className="text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleIssue(e)} className="space-y-4 p-5 text-xs">
              <div>
                <label className="mb-1.5 block font-bold uppercase text-zinc-600">
                  Chọn hội viên nhận voucher *
                </label>
                <select
                  value={issueMemberId}
                  onChange={(e) => setIssueMemberId(e.target.value)}
                  className="w-full border border-[#E4E4E7] bg-white px-3 py-2 text-sm"
                >
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.user?.fullName ?? m.fullName ?? 'Hội viên'} (
                      {m.user?.email ?? m.email ?? ''})
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIssueVoucher(null)}
                  className="border border-[#E4E4E7] px-4 py-2 font-bold uppercase text-zinc-600"
                >
                  ĐÓNG
                </button>
                <button
                  type="submit"
                  disabled={issuing || !issueMemberId}
                  className="bg-[#0A0A0A] px-5 py-2 font-extrabold uppercase text-white hover:bg-[#FF5500]"
                >
                  {issuing ? 'ĐANG CẤP...' : 'CẤP VOUCHER'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <SoftDeleteModal
        open={Boolean(revokeTarget)}
        title="THU HỒI MÃ VOUCHER"
        targetName={revokeTarget ? `${revokeTarget.code} — ${revokeTarget.campaignName}` : ''}
        description="Chỉ được thu hồi khi không có đơn thanh toán chờ xác nhận đang áp dụng mã này. Các hội viên đang giữ mã chưa dùng sẽ nhận thông báo giải trình."
        confirmLabel="XÁC NHẬN THU HỒI MÃ"
        notifiesUser
        presetReasons={[
          'Chương trình khuyến mãi kết thúc sớm hơn dự kiến',
          'Điều chỉnh ngân sách ưu đãi sang chiến dịch mới',
          'Phát hiện mã được chia sẻ sai đối tượng áp dụng',
        ]}
        loading={revoking}
        onClose={() => setRevokeTarget(null)}
        onConfirm={handleConfirmRevoke}
      />
    </div>
  );
}
