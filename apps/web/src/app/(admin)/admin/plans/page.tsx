'use client';

import { useEffect, useState } from 'react';
import { Lock, Package, Pencil, Plus } from 'lucide-react';
import { Role, type ApiResponse, type BranchDto } from '@gympilot/shared';
import { apiClient } from '@/lib/api';
import { LuxuryStageEntrance } from '@/components/ui/ScrollRevealSection';
import { useAuthStore } from '@/lib/auth-store';
import { PLAN_TYPE_LABELS } from '@/lib/display-labels';
import { toast } from '@/lib/toast';
import { formatVnd } from '@/lib/utils';
import { ExpandableText } from '@/components/ui/ExpandableText';
import { FitTag } from '@/components/ui/FitTag';
import { SoftDeleteModal } from '@/components/ui/SoftDeleteModal';

type PlanTypeValue =
  | 'DROP_IN'
  | 'WEEKLY'
  | 'MONTHLY'
  | 'QUARTERLY'
  | 'YEARLY'
  | 'SESSION_PACK'
  | 'PT_PACK';

interface PlanItem {
  id: string;
  branchId?: string | null;
  name: string;
  type: PlanTypeValue;
  price: number;
  durationDays: number | null;
  totalSessions: number | null;
  description: string | null;
  isActive: boolean;
}

const EMPTY_PLAN = {
  branchId: '',
  name: '',
  type: 'MONTHLY' as PlanTypeValue,
  price: 990000,
  durationDays: '30',
  totalSessions: '',
  description: '',
  isActive: true,
};

export default function AdminPlansPage() {
  const { user } = useAuthStore();
  const isSuperAdmin = user?.role === Role.SUPER_ADMIN;
  const [plans, setPlans] = useState<PlanItem[]>([]);
  const [branches, setBranches] = useState<BranchDto[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_PLAN);

  const loadPlans = async () => {
    try {
      const [planRes, brRes] = await Promise.all([
        apiClient.get<ApiResponse<PlanItem[]>>('/plans'),
        apiClient.get<ApiResponse<BranchDto[]>>('/branches'),
      ]);
      if (planRes.data.success) setPlans(planRes.data.data);
      if (brRes.data.success) setBranches(brRes.data.data);
    } catch {
      toast.error('Lỗi tải dữ liệu', 'Không thể tải danh sách gói tập lúc này.');
    }
  };

  useEffect(() => {
    void loadPlans();
  }, []);

  const allowedBranches = isSuperAdmin
    ? branches
    : branches.filter((b) => user?.branchIds.includes(b.id));

  const branchNameMap = new Map(branches.map((b) => [b.id, b.name]));

  const openCreate = () => {
    setEditingId(null);
    setForm({
      ...EMPTY_PLAN,
      branchId: isSuperAdmin ? '' : (allowedBranches[0]?.id ?? user?.branchIds[0] ?? ''),
    });
    setShowForm(true);
  };

  const openEdit = (p: PlanItem) => {
    setEditingId(p.id);
    setForm({
      branchId: p.branchId ?? '',
      name: p.name,
      type: p.type,
      price: p.price,
      durationDays: p.durationDays ? String(p.durationDays) : '',
      totalSessions: p.totalSessions ? String(p.totalSessions) : '',
      description: p.description ?? '',
      isActive: p.isActive,
    });
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      branchId: form.branchId ? form.branchId : null,
      name: form.name.trim(),
      type: form.type,
      price: Number(form.price),
      durationDays: form.durationDays ? Number(form.durationDays) : null,
      totalSessions: form.totalSessions ? Number(form.totalSessions) : null,
      description: form.description.trim() || null,
      isActive: form.isActive,
    };
    try {
      if (editingId) {
        await apiClient.put(`/plans/${editingId}`, payload);
        toast.success('Đã cập nhật gói tập', 'Trang /memberships & /checkout đã đồng bộ ngay.');
      } else {
        await apiClient.post('/plans', payload);
        toast.success('Đã tạo gói tập mới', `${payload.name} đã được lưu vào hệ thống.`);
      }
      setShowForm(false);
      await loadPlans();
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Cần đăng nhập SUPER_ADMIN / BRANCH_MANAGER để thêm hoặc sửa gói tập.';
      toast.error('Không thể lưu gói tập', msg);
    }
  };

  const toggleActive = async (p: PlanItem) => {
    try {
      await apiClient.put(`/plans/${p.id}`, { isActive: !p.isActive });
      toast.success('Đã đổi trạng thái gói tập', p.isActive ? 'Đã chuyển sang TẠM NGƯNG.' : 'Đã mở bán lại.');
      await loadPlans();
    } catch {
      toast.error('Thao tác thất bại', 'Kiểm tra quyền tài khoản quản trị.');
    }
  };

  const [deleteTarget, setDeleteTarget] = useState<PlanItem | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const handleConfirmSoftDelete = async ({ reason }: { reason: string }) => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    try {
      const res = await apiClient.delete<{ success: boolean; message?: string }>(
        `/plans/${deleteTarget.id}`,
        { data: { reason } }
      );
      toast.success(
        'Đã xử lý gói tập',
        res.data.message ?? 'Gói tập đã được khóa & ngưng mở bán.'
      );
      setDeleteTarget(null);
      await loadPlans();
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể khóa gói tập này.';
      toast.error('Bị chặn theo quy tắc nghiệp vụ', msg);
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E4E4E7] bg-white px-6 py-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-zinc-400">
            ADMIN PORTAL / GÓI HỘI VIÊN
          </p>
          <h1 className="text-xl font-extrabold uppercase tracking-tight">QUẢN LÝ GÓI TẬP</h1>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 bg-[#FF5500] px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-white hover:bg-[#E04B00]"
        >
          <Plus className="h-4 w-4" /> TẠO GÓI MỚI
        </button>
      </header>

      <main className="space-y-6 p-6">
        <LuxuryStageEntrance className="space-y-6">

        {showForm && (
          <form onSubmit={handleSubmit} className="border border-[#0A0A0A] bg-white p-6">
            <h2 className="text-sm font-extrabold uppercase">
              {editingId ? 'CHỈNH SỬA GÓI TẬP' : 'TẠO GÓI HỘI VIÊN MỚI'}
            </h2>
            <div className="mt-4 grid gap-4 text-xs sm:grid-cols-3">
              <div>
                <label className="block font-bold text-zinc-600">Tên gói tập *</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="VD: Signature Monthly"
                  className="mt-1 w-full border border-[#E4E4E7] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-bold text-zinc-600">Loại gói</label>
                <select
                  value={form.type}
                  onChange={(e) => setForm({ ...form, type: e.target.value as PlanTypeValue })}
                  className="mt-1 w-full border border-[#E4E4E7] bg-white px-3 py-2"
                >
                  <option value="DROP_IN">DROP_IN (Theo ngày / Vé lẻ)</option>
                  <option value="WEEKLY">WEEKLY (Theo tuần — 7 ngày)</option>
                  <option value="MONTHLY">MONTHLY (Theo tháng — 30 ngày)</option>
                  <option value="QUARTERLY">QUARTERLY (Theo quý — 90 ngày)</option>
                  <option value="YEARLY">YEARLY (Theo năm — 365 ngày)</option>
                  <option value="SESSION_PACK">SESSION_PACK (Theo buổi)</option>
                  <option value="PT_PACK">PT_PACK (HLV kèm 1:1)</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-zinc-600">Giá bán (VND) *</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={form.price}
                  onChange={(e) => setForm({ ...form, price: Number(e.target.value) })}
                  className="mt-1 w-full border border-[#E4E4E7] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-bold text-zinc-600">Thời hạn (ngày)</label>
                <input
                  type="number"
                  min={1}
                  value={form.durationDays}
                  onChange={(e) => setForm({ ...form, durationDays: e.target.value })}
                  placeholder="30"
                  className="mt-1 w-full border border-[#E4E4E7] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-bold text-zinc-600">Số buổi (để trống nếu không giới hạn)</label>
                <input
                  type="number"
                  min={1}
                  value={form.totalSessions}
                  onChange={(e) => setForm({ ...form, totalSessions: e.target.value })}
                  placeholder="12"
                  className="mt-1 w-full border border-[#E4E4E7] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-bold text-zinc-600">Mô tả ngắn</label>
                <input
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Quyền lợi nổi bật của gói..."
                  className="mt-1 w-full border border-[#E4E4E7] px-3 py-2"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block font-bold text-zinc-600">
                  Phạm vi chi nhánh áp dụng (All-Access vs Riêng chi nhánh)
                </label>
                <select
                  aria-label="Phạm vi chi nhánh áp dụng"
                  value={form.branchId}
                  onChange={(e) => setForm({ ...form, branchId: e.target.value })}
                  className="mt-1 w-full border border-[#E4E4E7] bg-white px-3 py-2 font-semibold outline-none focus:border-[#0A0A0A]"
                >
                  {isSuperAdmin && (
                    <option value="">Toàn chuỗi FitCore (All-Access liên chi nhánh)</option>
                  )}
                  {allowedBranches.map((b) => (
                    <option key={b.id} value={b.id}>
                      Riêng chi nhánh: {b.name} ({b.code})
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="mt-4 flex items-center gap-3">
              <button
                type="submit"
                className="bg-[#0A0A0A] px-5 py-2.5 text-xs font-extrabold uppercase text-white hover:bg-[#FF5500]"
              >
                LƯU GÓI TẬP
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
          <div className="flex items-center gap-2 border-b border-[#E4E4E7] px-6 py-4 text-sm font-extrabold uppercase">
            <Package className="h-4 w-4 text-[#FF5500]" />
            <span>DANH SÁCH GÓI HỘI VIÊN ({plans.length})</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E4E4E7] bg-[#F5F5F7] font-bold uppercase text-zinc-600">
                <tr>
                  <th className="whitespace-nowrap px-5 py-3">TÊN GÓI</th>
                  <th className="whitespace-nowrap px-4 py-3">LOẠI</th>
                  <th className="whitespace-nowrap px-4 py-3">PHẠM VI</th>
                  <th className="whitespace-nowrap px-4 py-3">GIÁ BÁN</th>
                  <th className="whitespace-nowrap px-4 py-3">THỜI HẠN / BUỔI</th>
                  <th className="whitespace-nowrap px-4 py-3">TRẠNG THÁI</th>
                  <th className="sticky right-0 z-10 whitespace-nowrap bg-[#F5F5F7] px-5 py-3 text-right">
                    THAO TÁC
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7] tabular-nums">
                {plans.map((p) => (
                  <tr key={p.id} className="group hover:bg-[#F5F5F7]/60">
                    <td className="min-w-[240px] max-w-[340px] px-5 py-3.5 align-top">
                      <p className="font-bold text-[#0A0A0A]">{p.name}</p>
                      <ExpandableText text={p.description} className="mt-0.5 text-zinc-500" />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 align-top">
                      <span className="inline-block whitespace-nowrap border border-[#E4E4E7] bg-[#F5F5F7] px-2 py-0.5 text-[11px] font-bold text-[#0A0A0A]">
                        {PLAN_TYPE_LABELS[p.type] ?? p.type}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 align-top">
                      {!p.branchId ? (
                        <FitTag label="ALL-ACCESS" surface="light" />
                      ) : (
                        <span className="inline-block whitespace-nowrap border border-[#E4E4E7] bg-[#F5F5F7] px-2.5 py-1 text-[10px] font-bold text-zinc-700">
                          {branchNameMap.get(p.branchId) ?? p.branchId}
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 align-top font-extrabold text-[#FF5500]">
                      {formatVnd(p.price)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 align-top">
                      <p className="font-bold text-[#0A0A0A]">
                        {p.durationDays ? `${p.durationDays} ngày` : 'Linh hoạt'}
                      </p>
                      <p className="text-[11px] text-zinc-500">
                        {p.totalSessions ? `${p.totalSessions} buổi tập` : 'Không giới hạn buổi'}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 align-top">
                      <button
                        type="button"
                        onClick={() => void toggleActive(p)}
                        className={`inline-flex whitespace-nowrap px-2.5 py-1 text-[10px] font-extrabold uppercase text-white transition hover:opacity-90 ${
                          p.isActive ? 'bg-[#16A34A]' : 'bg-zinc-500'
                        }`}
                      >
                        {p.isActive ? 'ĐANG BÁN' : 'TẠM NGƯNG'}
                      </button>
                    </td>
                    <td className="sticky right-0 whitespace-nowrap bg-white px-5 py-3.5 text-right align-top shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.06)] group-hover:bg-[#F5F5F7]/60">
                      <div className="inline-flex flex-nowrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          className="inline-flex h-8 w-8 items-center justify-center border border-[#0A0A0A] bg-white text-[#0A0A0A] transition hover:bg-[#0A0A0A] hover:text-white"
                          title="Chỉnh sửa gói tập"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(p)}
                          className="inline-flex h-8 w-8 items-center justify-center border border-[#DC2626] bg-white text-[#DC2626] transition hover:bg-[#DC2626] hover:text-white"
                          title="Khóa / Ngưng bán gói tập"
                        >
                          <Lock className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        </LuxuryStageEntrance>
      </main>

      <SoftDeleteModal
        open={Boolean(deleteTarget)}
        title="KHÓA / NGƯNG BÁN GÓI HỘI VIÊN"
        targetName={deleteTarget ? `${deleteTarget.name} (${formatVnd(deleteTarget.price)})` : ''}
        description="Hệ thống chỉ khóa mềm (lưu lịch sử kiểm toán) khi KHÔNG còn hội viên đang sử dụng (ACTIVE/FROZEN) hoặc đơn chờ thanh toán."
        confirmLabel="XÁC NHẬN KHÓA GÓI"
        presetReasons={[
          'Ngưng kinh doanh gói tập theo chính sách giá mới',
          'Gói khuyến mãi ngắn hạn đã kết thúc chương trình',
          'Thay thế bằng gói hội viên phiên bản nâng cấp',
        ]}
        loading={deleteBusy}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmSoftDelete}
      />
    </div>
  );
}
