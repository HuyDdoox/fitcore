'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Eye, Gift, Lock, Pencil, Plus, Search, Unlock, Upload, Users, X } from 'lucide-react';
import { Role, type ApiResponse } from '@gympilot/shared';
import { MemberCsvImportModal } from '@/components/admin/MemberCsvImportModal';
import { SoftDeleteModal } from '@/components/ui/SoftDeleteModal';
import { useAdminBranchStore } from '@/lib/admin-branch-store';
import { apiClient } from '@/lib/api';
import { LuxuryStageEntrance } from '@/components/ui/ScrollRevealSection';
import { useAuthStore } from '@/lib/auth-store';
import { MEMBER_STATUS_LABELS } from '@/lib/display-labels';
import { toast } from '@/lib/toast';
import { formatVnd } from '@/lib/utils';

interface MemberItem {
  id: string;
  status: string;
  gender?: string | null;
  qrToken?: string;
  joinedAt?: string;
  notes?: string | null;
  user?: {
    fullName: string;
    email: string;
    phone?: string | null;
  };
  fullName?: string;
  email?: string;
  phone?: string | null;
}

interface MembersResponsePayload {
  members?: MemberItem[];
  items?: MemberItem[];
  total?: number;
  pagination?: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
  };
}

interface MemberSummaryData {
  member: {
    id: string;
    fullName: string;
    email: string;
    phone: string | null;
    gender: string | null;
    notes: string | null;
    status: string;
    qrToken: string;
    homeBranch: { name: string; code: string } | null;
  };
  memberships: Array<{
    id: string;
    planName: string;
    status: string;
    endDate: string | null;
    sessionsLeft: number | null;
  }>;
  checkIns: Array<{ id: string; method: string; branchName: string; createdAt: string }>;
  payments: Array<{
    id: string;
    invoiceCode: string;
    planName: string;
    finalAmount: number;
    status: string;
    createdAt: string;
  }>;
  vouchers: Array<{ id: string; code: string; status: string; expiresAt: string }>;
}

interface VoucherOption {
  id: string;
  code: string;
  campaignName: string;
  isActive: boolean;
}

export default function AdminMembersPage() {
  const { user } = useAuthStore();
  const { selectedBranchId } = useAdminBranchStore();
  const canDelete = user?.role === Role.SUPER_ADMIN || user?.role === Role.BRANCH_MANAGER;

  const [members, setMembers] = useState<MemberItem[]>([]);
  const [page, setPage] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [vouchers, setVouchers] = useState<VoucherOption[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [showForm, setShowForm] = useState(false);
  const [showCsvModal, setShowCsvModal] = useState(false);

  // Create form
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [gender, setGender] = useState('MALE');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Edit modal
  const [editing, setEditing] = useState<MemberItem | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editGender, setEditGender] = useState('MALE');
  const [editStatus, setEditStatus] = useState('ACTIVE');
  const [editNotes, setEditNotes] = useState('');
  const [updating, setUpdating] = useState(false);

  // 360 Summary modal
  const [summary, setSummary] = useState<MemberSummaryData | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [giftVoucherId, setGiftVoucherId] = useState('');
  const [gifting, setGifting] = useState(false);
  const [subReason, setSubReason] = useState('');
  const [subBusyId, setSubBusyId] = useState<string | null>(null);

  const requestSeqRef = useRef(0);

  const loadMembers = useCallback(async () => {
    const reqId = ++requestSeqRef.current;
    try {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('limit', '15');
      if (selectedBranchId && selectedBranchId !== 'ALL') {
        params.set('branchId', selectedBranchId);
      }
      if (search.trim()) params.set('search', search.trim());
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      const res = await apiClient.get<ApiResponse<MembersResponsePayload | MemberItem[]>>(
        `/members${params.toString() ? `?${params.toString()}` : ''}`
      );
      if (reqId !== requestSeqRef.current) return;
      if (res.data.success) {
        const raw = res.data.data;
        const list = Array.isArray(raw) ? raw : raw.members ?? raw.items ?? [];
        setMembers(list);
        if (!Array.isArray(raw) && raw.pagination) {
          setTotalItems(raw.pagination.totalItems);
          setTotalPages(Math.max(1, raw.pagination.totalPages));
        } else {
          setTotalItems(list.length);
          setTotalPages(1);
        }
      }
    } catch {
      if (reqId !== requestSeqRef.current) return;
      toast.error('Yêu cầu đăng nhập', 'Vui lòng đăng nhập tài khoản Quản trị / Lễ tân tại /login.');
    }
  }, [page, selectedBranchId, search, statusFilter]);

  useEffect(() => {
    setPage(1);
  }, [selectedBranchId, search, statusFilter]);

  useEffect(() => {
    void loadMembers();
  }, [loadMembers]);

  useEffect(() => {
    void apiClient
      .get<ApiResponse<VoucherOption[]>>('/vouchers/admin')
      .then((res) => {
        if (res.data.success) {
          const active = res.data.data.filter((v) => v.isActive);
          setVouchers(active);
          if (active.length > 0) setGiftVoucherId(active[0].id);
        }
      })
      .catch(() => {});
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiClient.post<ApiResponse<MemberItem>>('/members', {
        fullName: fullName.trim(),
        email: email.trim(),
        phone: phone.trim() || undefined,
        gender,
        notes: notes.trim() || undefined,
      });
      if (res.data.success) {
        toast.success('Đã thêm hội viên mới', `${fullName.trim()} đã được tạo hồ sơ và cấp mã QR.`);
        setFullName('');
        setEmail('');
        setPhone('');
        setNotes('');
        setShowForm(false);
        await loadMembers();
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể tạo hội viên mới. Kiểm tra lại email không bị trùng.';
      toast.error('Tạo hội viên thất bại', msg);
    } finally {
      setSaving(false);
    }
  };

  const openEditModal = (m: MemberItem) => {
    setEditing(m);
    setEditName(m.user?.fullName ?? m.fullName ?? '');
    setEditPhone(m.user?.phone ?? m.phone ?? '');
    setEditGender(m.gender ?? 'MALE');
    setEditStatus(m.status);
    setEditNotes(m.notes ?? '');
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setUpdating(true);
    try {
      await apiClient.put(`/members/${editing.id}`, {
        fullName: editName.trim(),
        phone: editPhone.trim() || undefined,
        gender: editGender,
        status: editStatus,
        notes: editNotes.trim() || undefined,
      });
      toast.success('Đã cập nhật hội viên', `Thông tin của ${editName.trim()} đã được lưu.`);
      setEditing(null);
      await loadMembers();
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể cập nhật thông tin hội viên.';
      toast.error('Cập nhật thất bại', msg);
    } finally {
      setUpdating(false);
    }
  };

  const openSummary = async (id: string) => {
    setLoadingSummary(true);
    try {
      const res = await apiClient.get<ApiResponse<MemberSummaryData>>(`/members/${id}/summary`);
      if (res.data.success) setSummary(res.data.data);
    } catch {
      toast.error('Không thể tải chi tiết hội viên');
    } finally {
      setLoadingSummary(false);
    }
  };

  const handleGiftVoucher = async () => {
    if (!summary || !giftVoucherId) return;
    setGifting(true);
    try {
      await apiClient.post('/vouchers/admin/issue', {
        voucherId: giftVoucherId,
        memberId: summary.member.id,
      });
      toast.success('Đã tặng Voucher thành công!', `Voucher đã vào ví của ${summary.member.fullName}.`);
      await openSummary(summary.member.id);
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể tặng voucher cho hội viên này.';
      toast.error('Tặng voucher thất bại', msg);
    } finally {
      setGifting(false);
    }
  };

  const handleSubscriptionAction = async (
    subId: string,
    action: 'freeze' | 'unfreeze' | 'cancel'
  ) => {
    if (!summary) return;
    const trimmedReason = subReason.trim();
    if (trimmedReason.length < 5) {
      toast.error(
        'Vui lòng nhập lý do',
        'Lý do đóng băng / mở lại / hủy gói phải tối thiểu 5 ký tự.'
      );
      return;
    }
    setSubBusyId(subId);
    try {
      await apiClient.patch(`/payments/subscriptions/${subId}/${action}`, {
        reason: trimmedReason,
      });
      const label =
        action === 'freeze'
          ? 'Đã đóng băng gói tập'
          : action === 'unfreeze'
          ? 'Đã mở lại gói tập'
          : 'Đã hủy gói tập';
      toast.success(label, `Lý do: ${trimmedReason}`);
      setSubReason('');
      await Promise.all([openSummary(summary.member.id), loadMembers()]);
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể cập nhật trạng thái gói tập.';
      toast.error('Thao tác thất bại', msg);
    } finally {
      setSubBusyId(null);
    }
  };

  const [deleteTarget, setDeleteTarget] = useState<MemberItem | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const handleConfirmSoftDelete = async ({
    reason,
    resolution,
  }: {
    reason: string;
    resolution?: string;
  }) => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    try {
      const res = await apiClient.delete<{ success: boolean; message?: string }>(
        `/members/${deleteTarget.id}`,
        { data: { reason, resolution } }
      );
      toast.success(
        'Đã khóa tài khoản hội viên',
        res.data.message ?? 'Đã khóa tài khoản và gửi thông báo hướng dẫn mở khóa cho hội viên.'
      );
      setDeleteTarget(null);
      await loadMembers();
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể khóa hội viên này.';
      toast.error('Bị chặn theo quy tắc nghiệp vụ', msg);
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleRestoreMember = async (m: MemberItem) => {
    const name = m.user?.fullName ?? m.fullName ?? 'Hội viên';
    try {
      await apiClient.post(`/members/${m.id}/restore`, {
        reason: `Mở khóa & khôi phục tài khoản hội viên ${name} sau khi đã đối chiếu xong`,
      });
      toast.success('Đã mở khóa hội viên', `${name} đã có thể đăng nhập & tập luyện trở lại.`);
      await loadMembers();
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể khôi phục hội viên này.';
      toast.error('Thao tác thất bại', msg);
    }
  };

  return (
    <div className="flex flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E4E4E7] bg-white px-6 py-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-zinc-400">
            ADMIN PORTAL / QUẢN LÝ HỘI VIÊN
          </p>
          <h1 className="text-xl font-extrabold uppercase tracking-tight">DANH SÁCH HỘI VIÊN</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCsvModal(true)}
            className="inline-flex items-center gap-2 border border-[#0A0A0A] bg-white px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#0A0A0A] transition hover:bg-[#0A0A0A] hover:text-white"
          >
            <Upload className="h-4 w-4" /> NHẬP CSV
          </button>
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-2 bg-[#FF5500] px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-white hover:bg-[#E04B00]"
          >
            <Plus className="h-4 w-4" /> THÊM HỘI VIÊN
          </button>
        </div>
      </header>

      <main className="space-y-6 p-6">
        <LuxuryStageEntrance className="space-y-6">
        {showForm && (
          <form onSubmit={(e) => void handleCreate(e)} className="border border-[#0A0A0A] bg-white p-6">
            <h2 className="text-sm font-extrabold uppercase">TẠO HỒ SƠ HỘI VIÊN MỚI</h2>
            <div className="mt-4 grid gap-4 text-xs sm:grid-cols-3">
              <div>
                <label className="block font-bold text-zinc-600">Họ và tên *</label>
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Nguyễn Minh Anh"
                  className="mt-1 w-full border border-[#E4E4E7] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-bold text-zinc-600">Email *</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="minhanh@gym.vn"
                  className="mt-1 w-full border border-[#E4E4E7] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-bold text-zinc-600">Số điện thoại</label>
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0909123456"
                  className="mt-1 w-full border border-[#E4E4E7] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-bold text-zinc-600">Giới tính</label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value)}
                  className="mt-1 w-full border border-[#E4E4E7] bg-white px-3 py-2"
                >
                  <option value="MALE">Nam</option>
                  <option value="FEMALE">Nữ</option>
                  <option value="OTHER">Khác</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-bold text-zinc-600">Ghi chú</label>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Mục tiêu tập luyện, lưu ý sức khỏe..."
                  className="mt-1 w-full border border-[#E4E4E7] px-3 py-2"
                />
              </div>
            </div>
            <div className="mt-4 flex items-center gap-3">
              <button
                type="submit"
                disabled={saving}
                className="bg-[#0A0A0A] px-5 py-2.5 text-xs font-extrabold uppercase text-white hover:bg-[#FF5500]"
              >
                {saving ? 'ĐANG LƯU...' : 'LƯU HỘI VIÊN'}
              </button>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="border border-[#E4E4E7] px-4 py-2.5 text-xs font-bold uppercase text-zinc-600"
              >
                HỦY
              </button>
            </div>
          </form>
        )}

        <div className="border border-[#E4E4E7] bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E4E7] px-6 py-4">
            <div className="flex items-center gap-2 text-sm font-extrabold uppercase">
              <Users className="h-4 w-4 text-[#FF5500]" />
              <span>DANH SÁCH HỘI VIÊN ({totalItems || members.length})</span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="flex items-center border border-[#E4E4E7] bg-[#F5F5F7] px-3 py-2">
                <Search className="mr-2 h-3.5 w-3.5 text-zinc-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm tên / email / SĐT..."
                  className="w-44 bg-transparent outline-none"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="border border-[#E4E4E7] bg-white px-3 py-2 font-bold uppercase"
              >
                <option value="ALL">TẤT CẢ TRẠNG THÁI</option>
                <option value="ACTIVE">Đang tập (ACTIVE)</option>
                <option value="PAUSED">Bảo lưu (PAUSED)</option>
                <option value="EXPIRED">Hết hạn (EXPIRED)</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E4E4E7] bg-[#F5F5F7] font-bold uppercase text-zinc-600">
                <tr>
                  <th className="whitespace-nowrap px-5 py-3">HỌ TÊN</th>
                  <th className="whitespace-nowrap px-5 py-3">EMAIL / SĐT</th>
                  <th className="whitespace-nowrap px-5 py-3">MÃ QR CHECK-IN</th>
                  <th className="whitespace-nowrap px-5 py-3">TRẠNG THÁI</th>
                  <th className="sticky right-0 z-10 whitespace-nowrap bg-[#F5F5F7] px-5 py-3 text-right shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.08)]">
                    THAO TÁC
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7]">
                {members.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-8 text-center text-zinc-500">
                      Chưa có hội viên nào khớp bộ lọc.
                    </td>
                  </tr>
                ) : (
                  members.map((m) => {
                    const name = m.user?.fullName ?? m.fullName ?? '—';
                    const mail = m.user?.email ?? m.email ?? '—';
                    const tel = m.user?.phone ?? m.phone ?? '—';
                    return (
                      <tr key={m.id} className="group hover:bg-[#F5F5F7]/60">
                        <td className="whitespace-nowrap px-5 py-3.5 font-bold">{name}</td>
                        <td className="whitespace-nowrap px-5 py-3.5">
                          <p className="font-mono">{mail}</p>
                          <p className="text-zinc-500">{tel}</p>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 font-mono text-[11px] font-bold text-[#FF5500]">
                          {m.qrToken ?? '—'}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5">
                          <span
                            className={`inline-block whitespace-nowrap px-2.5 py-1 text-[10px] font-extrabold uppercase text-white ${
                              m.status === 'ACTIVE' ? 'bg-[#16A34A]' : 'bg-zinc-500'
                            }`}
                          >
                            {MEMBER_STATUS_LABELS[m.status] ?? m.status}
                          </span>
                        </td>
                        <td className="sticky right-0 whitespace-nowrap bg-white px-5 py-3.5 text-right shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.06)] group-hover:bg-[#F5F5F7]">
                          <div className="inline-flex flex-nowrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => void openSummary(m.id)}
                              className="inline-flex items-center gap-1 whitespace-nowrap border border-[#0A0A0A] px-2.5 py-1.5 text-[10px] font-bold uppercase hover:bg-[#0A0A0A] hover:text-white"
                              title="Xem chi tiết 360°"
                            >
                              <Eye className="h-3 w-3" /> CHI TIẾT
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(m)}
                              className="inline-flex items-center gap-1 whitespace-nowrap border border-[#E4E4E7] px-2.5 py-1.5 text-[10px] font-bold uppercase hover:border-[#0A0A0A]"
                              title="Chỉnh sửa hồ sơ"
                            >
                              <Pencil className="h-3 w-3" /> SỬA
                            </button>
                            {canDelete &&
                              (m.status === 'CANCELLED' ? (
                                <button
                                  type="button"
                                  onClick={() => void handleRestoreMember(m)}
                                  className="inline-flex items-center gap-1 whitespace-nowrap border border-emerald-600 bg-emerald-50 px-2.5 py-1.5 text-[10px] font-extrabold uppercase text-emerald-700 hover:bg-emerald-600 hover:text-white"
                                  title="Mở khóa tài khoản hội viên"
                                >
                                  <Unlock className="h-3 w-3" /> MỞ KHÓA
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget(m)}
                                  className="inline-flex items-center gap-1 whitespace-nowrap border border-[#DC2626] px-2.5 py-1.5 text-[10px] font-extrabold uppercase text-[#DC2626] hover:bg-[#DC2626] hover:text-white"
                                  title="Khóa tài khoản hội viên"
                                >
                                  <Lock className="h-3 w-3" /> KHÓA
                                </button>
                              ))}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E4E4E7] bg-[#F5F5F7] px-6 py-3 text-xs">
            <span className="font-mono font-bold text-zinc-600">
              Trang {page} / {totalPages} • Tổng {totalItems || members.length} hội viên
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="border border-[#0A0A0A] bg-white px-3.5 py-1.5 text-[11px] font-extrabold uppercase text-[#0A0A0A] transition hover:bg-[#0A0A0A] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
              >
                ← TRANG TRƯỚC
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="border border-[#0A0A0A] bg-white px-3.5 py-1.5 text-[11px] font-extrabold uppercase text-[#0A0A0A] transition hover:bg-[#0A0A0A] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
              >
                TRANG SAU →
              </button>
            </div>
          </div>
        </div>
        </LuxuryStageEntrance>
      </main>

      {/* Edit Member Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md border border-[#0A0A0A] bg-white">
            <div className="flex items-center justify-between bg-[#0A0A0A] px-5 py-4 text-white">
              <h3 className="text-sm font-extrabold uppercase">CHỈNH SỬA HỒ SƠ HỘI VIÊN</h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                aria-label="Đóng"
                className="text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleUpdate(e)} className="space-y-4 p-5 text-xs">
              <div>
                <label className="mb-1 block font-bold uppercase text-zinc-600">Họ và tên *</label>
                <input
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full border border-[#E4E4E7] px-3 py-2 text-sm outline-none focus:border-[#0A0A0A]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">Số điện thoại</label>
                  <input
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className="w-full border border-[#E4E4E7] px-3 py-2 text-sm outline-none focus:border-[#0A0A0A]"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">Trạng thái</label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value)}
                    className="w-full border border-[#E4E4E7] bg-white px-3 py-2 text-sm outline-none"
                  >
                    <option value="ACTIVE">Đang tập (ACTIVE)</option>
                    <option value="PAUSED">Bảo lưu (PAUSED)</option>
                    <option value="EXPIRED">Hết hạn (EXPIRED)</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block font-bold uppercase text-zinc-600">Ghi chú</label>
                <textarea
                  rows={3}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full border border-[#E4E4E7] p-3 text-sm outline-none focus:border-[#0A0A0A]"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="border border-[#E4E4E7] px-4 py-2 font-bold uppercase text-zinc-600"
                >
                  ĐÓNG
                </button>
                <button
                  type="submit"
                  disabled={updating}
                  className="bg-[#FF5500] px-5 py-2 font-extrabold uppercase text-white hover:bg-[#E04B00] disabled:opacity-50"
                >
                  {updating ? 'ĐANG LƯU...' : 'LƯU CẬP NHẬT'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Member 360 Detail & Gift Voucher Modal */}
      {(summary || loadingSummary) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto border border-[#0A0A0A] bg-white">
            <div className="flex items-center justify-between bg-[#0A0A0A] px-5 py-4 text-white">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-[#FF5500]">
                  HỒ SƠ 360° HỘI VIÊN
                </p>
                <h3 className="text-base font-extrabold uppercase">
                  {summary?.member.fullName ?? 'ĐANG TẢI...'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSummary(null)}
                aria-label="Đóng"
                className="text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {summary && (
              <div className="space-y-5 p-6 text-xs">
                <div className="grid gap-4 sm:grid-cols-12">
                  <div className="flex flex-col items-center justify-center border border-[#E4E4E7] bg-[#F5F5F7] p-3 sm:col-span-4">
                    <img
                      src={`https://api.qrserver.com/v1/create-qr-code/?size=150x150&margin=4&data=${encodeURIComponent(summary.member.qrToken)}`}
                      alt="QR hội viên"
                      loading="lazy"
                      decoding="async"
                      className="h-32 w-32 bg-white object-contain"
                    />
                    <p className="mt-2 break-all text-center font-mono text-[10px] font-bold">
                      {summary.member.qrToken}
                    </p>
                  </div>
                  <div className="space-y-2 sm:col-span-8">
                    <p>
                      <span className="font-bold text-zinc-500">Email:</span>{' '}
                      <span className="font-mono">{summary.member.email}</span>
                    </p>
                    <p>
                      <span className="font-bold text-zinc-500">SĐT:</span>{' '}
                      {summary.member.phone ?? '—'}
                    </p>
                    <p>
                      <span className="font-bold text-zinc-500">Chi nhánh:</span>{' '}
                      {summary.member.homeBranch?.name ?? 'FitCore'}
                    </p>
                    <p>
                      <span className="font-bold text-zinc-500">Ghi chú:</span>{' '}
                      {summary.member.notes ?? 'Chưa có ghi chú'}
                    </p>

                    {/* Gift Voucher at Counter */}
                    {vouchers.length > 0 && (
                      <div className="mt-3 border-t border-[#E4E4E7] pt-3">
                        <p className="mb-1.5 flex items-center gap-1 font-extrabold uppercase text-[#FF5500]">
                          <Gift className="h-3.5 w-3.5" /> Tặng Voucher tại quầy
                        </p>
                        <div className="flex gap-2">
                          <select
                            value={giftVoucherId}
                            onChange={(e) => setGiftVoucherId(e.target.value)}
                            className="flex-1 border border-[#E4E4E7] bg-white px-2.5 py-2 outline-none"
                          >
                            {vouchers.map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.code} — {v.campaignName}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={gifting}
                            onClick={() => void handleGiftVoucher()}
                            className="bg-[#0A0A0A] px-3.5 py-2 font-extrabold uppercase text-white hover:bg-[#FF5500] disabled:opacity-50"
                          >
                            {gifting ? '...' : 'TẶNG'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div>
                  <p className="mb-2 font-extrabold uppercase text-zinc-500">
                    GÓI HỘI VIÊN ({summary.memberships.length})
                  </p>
                  {!canDelete && summary.memberships.some((ms) => ms.status === 'ACTIVE' || ms.status === 'FROZEN') && (
                    <p className="mb-2 border border-[#E4E4E7] bg-[#F5F5F7] px-3 py-2 text-[11px] text-zinc-600">
                      Chế độ chỉ xem: Chỉ Quản lý chi nhánh / Super Admin mới có quyền đóng băng hoặc hủy gói hội viên.
                    </p>
                  )}
                  {canDelete && summary.memberships.some((ms) => ms.status === 'ACTIVE' || ms.status === 'FROZEN') && (
                    <div className="mb-2">
                      <input
                        value={subReason}
                        onChange={(e) => setSubReason(e.target.value)}
                        placeholder="Nhập lý do đóng băng / mở lại / hủy gói (tối thiểu 5 ký tự)..."
                        className="w-full border border-[#E4E4E7] px-3 py-2 text-xs outline-none focus:border-[#0A0A0A]"
                      />
                    </div>
                  )}
                  {summary.memberships.length === 0 ? (
                    <p className="text-zinc-500">Chưa đăng ký gói tập nào.</p>
                  ) : (
                    <div className="divide-y divide-[#E4E4E7] border border-[#E4E4E7]">
                      {summary.memberships.map((ms) => (
                        <div
                          key={ms.id}
                          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
                        >
                          <div>
                            <span className="font-bold">{ms.planName}</span>
                            <span className="ml-2 font-mono text-zinc-600">
                              {ms.status}
                              {ms.sessionsLeft !== null ? ` • Còn ${ms.sessionsLeft} buổi` : ''}
                            </span>
                          </div>
                          {canDelete && (ms.status === 'ACTIVE' || ms.status === 'FROZEN') && (
                            <div className="flex items-center gap-1.5">
                              {ms.status === 'ACTIVE' && (
                                <button
                                  type="button"
                                  disabled={subBusyId === ms.id}
                                  onClick={() => void handleSubscriptionAction(ms.id, 'freeze')}
                                  className="border border-[#0A0A0A] px-2.5 py-1 text-[10px] font-extrabold uppercase text-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-white disabled:opacity-50"
                                >
                                  ĐÓNG BĂNG
                                </button>
                              )}
                              {ms.status === 'FROZEN' && (
                                <button
                                  type="button"
                                  disabled={subBusyId === ms.id}
                                  onClick={() => void handleSubscriptionAction(ms.id, 'unfreeze')}
                                  className="bg-[#16A34A] px-2.5 py-1 text-[10px] font-extrabold uppercase text-white hover:bg-[#15803D] disabled:opacity-50"
                                >
                                  MỞ LẠI
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={subBusyId === ms.id}
                                onClick={() => void handleSubscriptionAction(ms.id, 'cancel')}
                                className="border border-[#DC2626] px-2.5 py-1 text-[10px] font-extrabold uppercase text-[#DC2626] hover:bg-[#DC2626] hover:text-white disabled:opacity-50"
                              >
                                HỦY GÓI
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <p className="mb-2 font-extrabold uppercase text-zinc-500">
                      HÓA ĐƠN ({summary.payments.length})
                    </p>
                    <div className="max-h-36 divide-y divide-[#E4E4E7] overflow-y-auto border border-[#E4E4E7]">
                      {summary.payments.length === 0 ? (
                        <p className="p-3 text-zinc-500">Chưa có hóa đơn.</p>
                      ) : (
                        summary.payments.map((p) => (
                          <div key={p.id} className="flex justify-between px-3 py-2">
                            <span className="font-mono font-bold">{p.invoiceCode}</span>
                            <span>
                              {formatVnd(p.finalAmount)} ({p.status})
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                  <div>
                    <p className="mb-2 font-extrabold uppercase text-zinc-500">
                      CHECK-IN GẦN NHẤT ({summary.checkIns.length})
                    </p>
                    <div className="max-h-36 divide-y divide-[#E4E4E7] overflow-y-auto border border-[#E4E4E7]">
                      {summary.checkIns.length === 0 ? (
                        <p className="p-3 text-zinc-500">Chưa check-in.</p>
                      ) : (
                        summary.checkIns.map((c) => (
                          <div key={c.id} className="flex justify-between px-3 py-2">
                            <span className="font-mono font-bold">{c.method}</span>
                            <span className="text-zinc-600">
                              {new Date(c.createdAt).toLocaleString('vi-VN')}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <MemberCsvImportModal
        open={showCsvModal}
        onClose={() => setShowCsvModal(false)}
        onImported={loadMembers}
      />

      <SoftDeleteModal
        open={Boolean(deleteTarget)}
        title="KHÓA TÀI KHOẢN HỘI VIÊN"
        targetName={
          deleteTarget
            ? `${deleteTarget.user?.fullName ?? deleteTarget.fullName ?? 'Hội viên'} (${deleteTarget.user?.email ?? deleteTarget.email ?? ''})`
            : ''
        }
        description="Chỉ được khóa tài khoản khi hội viên KHÔNG còn gói tập đang hoạt động (ACTIVE/FROZEN), hóa đơn chờ thanh toán hoặc lịch tập sắp tới."
        confirmLabel="XÁC NHẬN KHÓA TÀI KHOẢN"
        notifiesUser
        defaultResolution="Mang theo Email/SĐT đăng ký tới trực tiếp Quầy Lễ tân chi nhánh hoặc gọi Hotline Quản lý để đối chiếu nguyên nhân và mở khóa lại tài khoản."
        presetReasons={[
          'Hội viên đề nghị đóng & ngưng sử dụng tài khoản',
          'Vi phạm nội quy an toàn khu vực tập luyện nhiều lần',
          'Tài khoản đăng ký trùng lặp cần gom về hồ sơ chính',
        ]}
        loading={deleteBusy}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmSoftDelete}
      />
    </div>
  );
}
