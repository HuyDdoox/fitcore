'use client';

import { useCallback, useEffect, useState } from 'react';
import { Archive, Building2, Clock, MapPin, Pencil, Phone, Plus, RotateCcw, ShieldCheck, X } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { BranchStatus, Role, type ApiResponse, type BranchDto } from '@gympilot/shared';
import { apiClient } from '@/lib/api';
import { LuxuryStageEntrance } from '@/components/ui/ScrollRevealSection';
import { useAuthStore } from '@/lib/auth-store';
import { toast } from '@/lib/toast';
import { SoftDeleteModal } from '@/components/ui/SoftDeleteModal';

interface BranchFormState {
  code: string;
  name: string;
  address: string;
  phone: string;
  openTime: string;
  closeTime: string;
}

const EMPTY_FORM: BranchFormState = {
  code: '',
  name: '',
  address: '',
  phone: '',
  openTime: '05:30',
  closeTime: '22:30',
};

export default function AdminBranchesPage() {
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const isSuperAdmin = user?.role === Role.SUPER_ADMIN;

  const [branches, setBranches] = useState<BranchDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [editingBranch, setEditingBranch] = useState<BranchDto | null>(null);
  const [form, setForm] = useState<BranchFormState>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);

  const loadBranches = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.get<ApiResponse<BranchDto[]>>('/branches?includeInactive=true');
      if (res.data.success) {
        const list = res.data.data;
        setBranches(
          isSuperAdmin
            ? list
            : list.filter((b) => user?.branchIds.includes(b.id))
        );
      }
    } catch {
      toast.error('Không thể tải danh sách chi nhánh', 'Vui lòng kiểm tra kết nối hệ thống.');
    } finally {
      setLoading(false);
    }
  }, [isSuperAdmin, user?.branchIds]);

  useEffect(() => {
    void loadBranches();
  }, [loadBranches]);

  const openCreateModal = () => {
    setEditingBranch(null);
    setForm(EMPTY_FORM);
    setShowCreate(true);
  };

  const openEditModal = (b: BranchDto) => {
    setShowCreate(false);
    setEditingBranch(b);
    setForm({
      code: b.code,
      name: b.name,
      address: b.address ?? '',
      phone: b.phone ?? '',
      openTime: b.openTime ?? '05:30',
      closeTime: b.closeTime ?? '22:30',
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (editingBranch) {
        const res = await apiClient.put<ApiResponse<BranchDto>>(`/branches/${editingBranch.id}`, {
          name: form.name.trim(),
          address: form.address.trim() || null,
          phone: form.phone.trim() || null,
          openTime: form.openTime.trim() || null,
          closeTime: form.closeTime.trim() || null,
        });
        if (res.data.success) {
          toast.success('Đã cập nhật chi nhánh', `${form.name.trim()} đã lưu thay đổi.`);
          setEditingBranch(null);
        }
      } else {
        const res = await apiClient.post<ApiResponse<BranchDto>>('/branches', {
          code: form.code.trim().toUpperCase(),
          name: form.name.trim(),
          address: form.address.trim() || null,
          phone: form.phone.trim() || null,
          openTime: form.openTime.trim() || null,
          closeTime: form.closeTime.trim() || null,
          timezone: 'Asia/Ho_Chi_Minh',
        });
        if (res.data.success) {
          toast.success('Đã tạo chi nhánh mới', `${form.name.trim()} đã sẵn sàng hoạt động.`);
          setShowCreate(false);
        }
      }
      await queryClient.invalidateQueries({ queryKey: ['branches'] });
      await loadBranches();
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể lưu thông tin chi nhánh.';
      toast.error('Thao tác thất bại', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const [archiveTarget, setArchiveTarget] = useState<BranchDto | null>(null);
  const [archiveBusy, setArchiveBusy] = useState(false);

  const toggleArchive = async (b: BranchDto) => {
    if (b.status === BranchStatus.ACTIVE) {
      setArchiveTarget(b);
      return;
    }
    try {
      await apiClient.put(`/branches/${b.id}`, { status: BranchStatus.ACTIVE });
      toast.success('Đã kích hoạt lại chi nhánh', `${b.name} đang hoạt động trở lại.`);
      await queryClient.invalidateQueries({ queryKey: ['branches'] });
      await loadBranches();
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Chỉ SUPER_ADMIN mới có quyền đổi trạng thái chi nhánh.';
      toast.error('Không có quyền thực hiện', msg);
    }
  };

  const handleConfirmArchive = async ({ reason }: { reason: string }) => {
    if (!archiveTarget) return;
    setArchiveBusy(true);
    try {
      await apiClient.patch(`/branches/${archiveTarget.id}/archive`, { reason });
      toast.success('Đã lưu trữ chi nhánh', `${archiveTarget.name} đã chuyển sang INACTIVE.`);
      setArchiveTarget(null);
      await queryClient.invalidateQueries({ queryKey: ['branches'] });
      await loadBranches();
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể lưu trữ chi nhánh này.';
      toast.error('Bị chặn theo quy tắc nghiệp vụ', msg);
    } finally {
      setArchiveBusy(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E4E4E7] bg-white px-6 py-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-zinc-400">
            ADMIN PORTAL / HỆ THỐNG CHI NHÁNH
          </p>
          <h1 className="text-xl font-extrabold uppercase tracking-tight">QUẢN LÝ CHI NHÁNH</h1>
        </div>
        {isSuperAdmin ? (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 bg-[#FF5500] px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-[#E04B00]"
          >
            <Plus className="h-4 w-4" /> THÊM CHI NHÁNH
          </button>
        ) : (
          <div className="inline-flex items-center gap-2 border border-[#0A0A0A] bg-[#F5F5F7] px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-[#0A0A0A]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#FF5500]" />
            PHẠM VI QUẢN LÝ CHI NHÁNH ĐƯỢC PHÂN CÔNG
          </div>
        )}
      </header>

      <main className="space-y-6 p-6">
        <LuxuryStageEntrance className="space-y-6">
        {loading ? (
          <div className="border border-[#E4E4E7] bg-white p-8 text-center text-xs font-bold uppercase text-zinc-400">
            ĐANG TẢI DANH SÁCH CHI NHÁNH...
          </div>
        ) : branches.length === 0 ? (
          <div className="border border-[#E4E4E7] bg-white p-8 text-center text-xs text-zinc-500">
            Chưa có chi nhánh nào trong phạm vi hiển thị.
          </div>
        ) : (
          <div className="grid gap-5 md:grid-cols-2">
            {branches.map((b) => (
              <div
                key={b.id}
                className="flex flex-col justify-between border border-[#E4E4E7] border-t-[3px] border-t-[#0A0A0A] bg-white p-6"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="inline-flex items-center gap-1.5 bg-[#0A0A0A] px-2.5 py-1 font-mono text-[11px] font-extrabold text-white">
                        <Building2 className="h-3 w-3 text-[#FF5500]" />
                        {b.code}
                      </span>
                      <h2 className="mt-3 text-lg font-extrabold uppercase tracking-tight">
                        {b.name}
                      </h2>
                    </div>
                    <span
                      className={`inline-block whitespace-nowrap px-2.5 py-1 text-[10px] font-extrabold uppercase text-white ${
                        b.status === BranchStatus.ACTIVE ? 'bg-[#16A34A]' : 'bg-zinc-500'
                      }`}
                    >
                      {b.status === BranchStatus.ACTIVE ? 'ĐANG HOẠT ĐỘNG' : 'TẠM LƯU TRỮ'}
                    </span>
                  </div>

                  <div className="mt-4 space-y-2 border-t border-[#E4E4E7] pt-4 text-xs text-zinc-600">
                    <p className="flex items-center gap-2">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-[#FF5500]" />
                      <span>{b.address ?? 'Chưa cập nhật địa chỉ'}</span>
                    </p>
                    <p className="flex items-center gap-2">
                      <Phone className="h-3.5 w-3.5 shrink-0 text-[#FF5500]" />
                      <span className="font-mono font-semibold">{b.phone ?? '—'}</span>
                    </p>
                    <p className="flex items-center gap-2">
                      <Clock className="h-3.5 w-3.5 shrink-0 text-[#FF5500]" />
                      <span className="font-mono font-semibold">
                        Giờ mở cửa: {b.openTime ?? '05:30'} – {b.closeTime ?? '22:30'}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-[#E4E4E7] pt-4">
                  <button
                    type="button"
                    onClick={() => openEditModal(b)}
                    className="inline-flex items-center gap-1.5 border border-[#0A0A0A] bg-white px-3.5 py-2 text-[11px] font-extrabold uppercase text-[#0A0A0A] transition hover:bg-[#0A0A0A] hover:text-white"
                  >
                    <Pencil className="h-3.5 w-3.5" /> SỬA THÔNG TIN
                  </button>
                  {isSuperAdmin && (
                    <button
                      type="button"
                      onClick={() => void toggleArchive(b)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-[11px] font-extrabold uppercase text-white transition ${
                        b.status === BranchStatus.ACTIVE
                          ? 'bg-zinc-700 hover:bg-[#DC2626]'
                          : 'bg-[#16A34A] hover:bg-[#15803D]'
                      }`}
                    >
                      {b.status === BranchStatus.ACTIVE ? (
                        <>
                          <Archive className="h-3.5 w-3.5" /> LƯU TRỮ
                        </>
                      ) : (
                        <>
                          <RotateCcw className="h-3.5 w-3.5" /> KÍCH HOẠT LẠI
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
        </LuxuryStageEntrance>
      </main>

      {(showCreate || editingBranch) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-lg border border-[#0A0A0A] bg-white">
            <div className="flex items-center justify-between bg-[#0A0A0A] px-5 py-4 text-white">
              <h3 className="text-sm font-extrabold uppercase">
                {editingBranch ? `CẬP NHẬT CHI NHÁNH ${editingBranch.code}` : 'THÊM CHI NHÁNH MỚI'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowCreate(false);
                  setEditingBranch(null);
                }}
                aria-label="Đóng"
                className="text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-6 text-xs">
              {!editingBranch && (
                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">
                    Mã chi nhánh * (VD: Q3-SIGNATURE)
                  </label>
                  <input
                    required
                    value={form.code}
                    onChange={(e) => setForm({ ...form, code: e.target.value })}
                    placeholder="Q3-MAIN"
                    className="w-full border border-[#E4E4E7] px-3 py-2 font-mono text-sm uppercase outline-none focus:border-[#0A0A0A]"
                  />
                </div>
              )}
              <div>
                <label className="mb-1 block font-bold uppercase text-zinc-600">Tên chi nhánh *</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="FitCore Signature — Quận 3"
                  className="w-full border border-[#E4E4E7] px-3 py-2 text-sm outline-none focus:border-[#0A0A0A]"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold uppercase text-zinc-600">Địa chỉ</label>
                <input
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  placeholder="Số nhà, tên đường, quận..."
                  className="w-full border border-[#E4E4E7] px-3 py-2 text-sm outline-none focus:border-[#0A0A0A]"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">Hotline</label>
                  <input
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="028-3822-0001"
                    className="w-full border border-[#E4E4E7] px-3 py-2 font-mono text-sm outline-none focus:border-[#0A0A0A]"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">Giờ mở cửa</label>
                  <input
                    value={form.openTime}
                    onChange={(e) => setForm({ ...form, openTime: e.target.value })}
                    placeholder="05:30"
                    className="w-full border border-[#E4E4E7] px-3 py-2 font-mono text-sm outline-none focus:border-[#0A0A0A]"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">Giờ đóng cửa</label>
                  <input
                    value={form.closeTime}
                    onChange={(e) => setForm({ ...form, closeTime: e.target.value })}
                    placeholder="22:30"
                    className="w-full border border-[#E4E4E7] px-3 py-2 font-mono text-sm outline-none focus:border-[#0A0A0A]"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowCreate(false);
                    setEditingBranch(null);
                  }}
                  className="border border-[#E4E4E7] px-4 py-2 font-bold uppercase text-zinc-600"
                >
                  HỦY
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="bg-[#FF5500] px-5 py-2 font-extrabold uppercase text-white hover:bg-[#E04B00] disabled:opacity-50"
                >
                  {submitting ? 'ĐANG LƯU...' : 'LƯU CHI NHÁNH'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <SoftDeleteModal
        open={Boolean(archiveTarget)}
        title="TẠM NGƯNG CHI NHÁNH"
        targetName={archiveTarget ? `${archiveTarget.name} (${archiveTarget.code})` : ''}
        description="Chỉ được tạm ngưng vận hành (INACTIVE) khi KHÔNG phải chi nhánh hoạt động cuối cùng và đã điều chuyển hết hội viên ACTIVE / lịch lớp sắp diễn ra."
        confirmLabel="XÁC NHẬN TẠM NGƯNG"
        presetReasons={[
          'Tạm đóng cửa nâng cấp mặt bằng & trang thiết bị',
          'Chuyển địa điểm kinh doanh sang cơ sở mới',
          'Tạm ngưng vận hành chi nhánh theo kế hoạch quý',
        ]}
        loading={archiveBusy}
        onClose={() => setArchiveTarget(null)}
        onConfirm={handleConfirmArchive}
      />
    </div>
  );
}
