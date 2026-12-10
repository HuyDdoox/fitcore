'use client';

import { useCallback, useEffect, useState } from 'react';
import { Lock, Pencil, Plus, Search, Unlock, UserCog, X } from 'lucide-react';
import { Role, type ApiResponse, type BranchDto } from '@gympilot/shared';
import { useAdminBranchStore } from '@/lib/admin-branch-store';
import { apiClient } from '@/lib/api';
import { LuxuryStageEntrance } from '@/components/ui/ScrollRevealSection';
import { useAuthStore } from '@/lib/auth-store';
import { ROLE_LABELS as DISPLAY_ROLE_LABELS } from '@/lib/display-labels';
import { toast } from '@/lib/toast';
import { ExpandableText } from '@/components/ui/ExpandableText';
import { SoftDeleteModal } from '@/components/ui/SoftDeleteModal';

interface StaffItem {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: Role;
  isActive: boolean;
  branchIds: string[];
  branches: Array<{ id: string; code: string; name: string }>;
  trainerProfile: { id: string; specialty: string | null; bio: string | null } | null;
  createdAt: string;
}

const ROLE_LABELS: Record<string, string> = {
  ALL: 'TẤT CẢ',
  TRAINER: 'HLV (TRAINER)',
  RECEPTIONIST: 'LỄ TÂN (RECEPTIONIST)',
  BRANCH_MANAGER: 'QUẢN LÝ CHI NHÁNH',
  ACCOUNTANT: 'KẾ TOÁN',
  SUPER_ADMIN: 'SUPER ADMIN',
};

const ALL_STAFF_ROLES: Role[] = [
  Role.TRAINER,
  Role.RECEPTIONIST,
  Role.BRANCH_MANAGER,
  Role.ACCOUNTANT,
  Role.SUPER_ADMIN,
];

const MANAGER_ALLOWED_ROLES: Role[] = [Role.TRAINER, Role.RECEPTIONIST];

export default function AdminStaffPage() {
  const { user } = useAuthStore();
  const { selectedBranchId } = useAdminBranchStore();
  const isSuperAdmin = user?.role === Role.SUPER_ADMIN;

  const [staff, setStaff] = useState<StaffItem[]>([]);
  const [branches, setBranches] = useState<BranchDto[]>([]);
  const [roleTab, setRoleTab] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<StaffItem | null>(null);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('Gym@123456');
  const [role, setRole] = useState<Role>(Role.TRAINER);
  const [branchIds, setBranchIds] = useState<string[]>([]);
  const [specialty, setSpecialty] = useState('');
  const [bio, setBio] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (selectedBranchId && selectedBranchId !== 'ALL') {
        params.set('branchId', selectedBranchId);
      }
      if (roleTab !== 'ALL') {
        params.set('role', roleTab);
      }
      const [staffRes, branchRes] = await Promise.all([
        apiClient.get<ApiResponse<StaffItem[]>>(
          `/staff${params.toString() ? `?${params.toString()}` : ''}`
        ),
        apiClient.get<ApiResponse<BranchDto[]>>('/branches'),
      ]);
      if (staffRes.data.success) setStaff(staffRes.data.data);
      if (branchRes.data.success) setBranches(branchRes.data.data);
    } catch {
      toast.error('Không thể tải danh sách nhân sự', 'Vui lòng kiểm tra quyền quản trị.');
    } finally {
      setLoading(false);
    }
  }, [selectedBranchId, roleTab]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const selectableBranches = isSuperAdmin
    ? branches
    : branches.filter((b) => user?.branchIds.includes(b.id));

  const selectableRoles = isSuperAdmin ? ALL_STAFF_ROLES : MANAGER_ALLOWED_ROLES;

  const openCreateModal = () => {
    setEditing(null);
    setFullName('');
    setEmail('');
    setPhone('');
    setPassword('Gym@123456');
    setRole(Role.TRAINER);
    const defaultBranch =
      selectedBranchId !== 'ALL'
        ? selectedBranchId
        : selectableBranches[0]?.id ?? user?.branchIds[0] ?? 'branch_q1';
    setBranchIds([defaultBranch]);
    setSpecialty('');
    setBio('');
    setShowModal(true);
  };

  const openEditModal = (s: StaffItem) => {
    setEditing(s);
    setFullName(s.fullName);
    setEmail(s.email);
    setPhone(s.phone ?? '');
    setPassword('');
    setRole(s.role);
    setBranchIds(s.branchIds);
    setSpecialty(s.trainerProfile?.specialty ?? '');
    setBio(s.trainerProfile?.bio ?? '');
    setShowModal(true);
  };

  const toggleBranchSelection = (bid: string) => {
    setBranchIds((prev) =>
      prev.includes(bid) ? prev.filter((id) => id !== bid) : [...prev, bid]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (branchIds.length === 0) {
      toast.error('Thiếu chi nhánh', 'Vui lòng chọn ít nhất 1 chi nhánh làm việc.');
      return;
    }
    setSubmitting(true);
    try {
      if (editing) {
        const res = await apiClient.patch<ApiResponse<StaffItem>>(`/staff/${editing.id}`, {
          fullName: fullName.trim(),
          phone: phone.trim() || null,
          role,
          branchIds,
          specialty: role === Role.TRAINER ? specialty.trim() || null : undefined,
          bio: role === Role.TRAINER ? bio.trim() || null : undefined,
        });
        if (res.data.success) {
          toast.success('Đã cập nhật nhân sự', `${fullName.trim()} đã lưu thông tin mới.`);
          setShowModal(false);
        }
      } else {
        const res = await apiClient.post<ApiResponse<StaffItem>>('/staff', {
          fullName: fullName.trim(),
          email: email.trim(),
          phone: phone.trim() || null,
          password: password || '12345678',
          role,
          branchIds,
          specialty: role === Role.TRAINER ? specialty.trim() || null : undefined,
          bio: role === Role.TRAINER ? bio.trim() || null : undefined,
        });
        if (res.data.success) {
          toast.success('Đã thêm nhân sự mới', `${res.data.data.fullName} (${res.data.data.role})`);
          setShowModal(false);
        }
      }
      await loadData();
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể lưu hồ sơ nhân sự.';
      toast.error('Thao tác thất bại', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const [lockTarget, setLockTarget] = useState<StaffItem | null>(null);
  const [lockBusy, setLockBusy] = useState(false);

  const handleToggleActive = async (s: StaffItem) => {
    if (s.isActive) {
      setLockTarget(s);
      return;
    }
    try {
      const res = await apiClient.patch<ApiResponse<StaffItem>>(`/staff/${s.id}`, {
        isActive: true,
      });
      if (res.data.success) {
        toast.success('Đã mở khóa tài khoản', s.fullName);
        await loadData();
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể mở khóa nhân sự.';
      toast.error('Thao tác thất bại', msg);
    }
  };

  const handleConfirmLockStaff = async ({
    reason,
    resolution,
  }: {
    reason: string;
    resolution?: string;
  }) => {
    if (!lockTarget) return;
    setLockBusy(true);
    try {
      const res = await apiClient.patch<ApiResponse<StaffItem>>(`/staff/${lockTarget.id}`, {
        isActive: false,
        reason,
        resolution,
      });
      if (res.data.success) {
        toast.success('Đã khóa tài khoản', `${lockTarget.fullName} — đã gửi thông báo giải trình 3 phần.`);
        setLockTarget(null);
        await loadData();
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể khóa tài khoản nhân sự này.';
      toast.error('Bị chặn theo quy tắc nghiệp vụ', msg);
    } finally {
      setLockBusy(false);
    }
  };

  const canModifyRow = (s: StaffItem): boolean => {
    if (isSuperAdmin) return true;
    return s.role === Role.TRAINER || s.role === Role.RECEPTIONIST;
  };

  const filtered = staff.filter((s) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      s.fullName.toLowerCase().includes(q) ||
      s.email.toLowerCase().includes(q) ||
      (s.phone ?? '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="flex flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E4E4E7] bg-white px-6 py-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-zinc-400">
            ADMIN PORTAL / NHÂN SỰ &amp; PHÂN QUYỀN
          </p>
          <h1 className="text-xl font-extrabold uppercase tracking-tight">QUẢN LÝ HLV &amp; NHÂN SỰ</h1>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 bg-[#FF5500] px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-[#E04B00]"
        >
          <Plus className="h-4 w-4" /> THÊM NHÂN SỰ
        </button>
      </header>

      <main className="space-y-5 p-6">
        <LuxuryStageEntrance className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border border-[#E4E4E7] bg-white p-4">
          <div className="flex flex-wrap gap-1.5">
            {(['ALL', ...ALL_STAFF_ROLES] as string[]).map((r) => (
              <button
                key={r}
                type="button"
                data-active={roleTab === r ? 'true' : undefined}
                aria-pressed={roleTab === r}
                onClick={() => setRoleTab(r)}
                className={`px-3 py-1.5 text-[11px] font-extrabold uppercase transition ${
                  roleTab === r
                    ? 'bg-[#0A0A0A] text-white'
                    : 'bg-[#F5F5F7] text-zinc-600 hover:bg-[#E4E4E7]'
                }`}
              >
                {ROLE_LABELS[r] ?? r}
              </button>
            ))}
          </div>

          <div className="flex items-center border border-[#E4E4E7] bg-[#F5F5F7] px-3 py-2 text-xs">
            <Search className="mr-2 h-3.5 w-3.5 text-zinc-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm tên, email, SĐT..."
              className="w-52 bg-transparent outline-none"
            />
          </div>
        </div>

        <div className="border border-[#E4E4E7] bg-white">
          <div className="flex items-center gap-2 border-b border-[#E4E4E7] px-6 py-4 text-sm font-extrabold uppercase">
            <UserCog className="h-4 w-4 text-[#FF5500]" />
            <span>DANH SÁCH NHÂN SỰ ({filtered.length})</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E4E4E7] bg-[#F5F5F7] font-bold uppercase text-zinc-600">
                <tr>
                  <th className="whitespace-nowrap px-5 py-3">NHÂN SỰ</th>
                  <th className="whitespace-nowrap px-5 py-3">VAI TRÒ</th>
                  <th className="whitespace-nowrap px-5 py-3">CHI NHÁNH PHỤ TRÁCH</th>
                  <th className="whitespace-nowrap px-5 py-3">CHUYÊN MÔN HLV</th>
                  <th className="whitespace-nowrap px-5 py-3">TRẠNG THÁI</th>
                  <th className="sticky right-0 z-10 whitespace-nowrap bg-[#F5F5F7] px-5 py-3 text-right shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.08)]">
                    THAO TÁC
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7]">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-8 text-center text-zinc-400">
                      Đang tải dữ liệu nhân sự...
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-8 text-center text-zinc-400">
                      Không tìm thấy nhân sự phù hợp.
                    </td>
                  </tr>
                ) : (
                  filtered.map((s) => (
                    <tr key={s.id} className="group hover:bg-[#F5F5F7]/60">
                      <td className="whitespace-nowrap px-5 py-3.5 align-top">
                        <p className="font-bold">{s.fullName}</p>
                        <p className="font-mono text-[11px] text-zinc-500">
                          {s.email} {s.phone ? `• ${s.phone}` : ''}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 align-top">
                        <span className="inline-block whitespace-nowrap bg-[#0A0A0A] px-2.5 py-1 text-[10px] font-bold uppercase text-white">
                          {DISPLAY_ROLE_LABELS[s.role] ?? s.role}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 align-top">
                        <div className="flex flex-wrap gap-1">
                          {s.branches.map((b) => (
                            <span
                              key={b.id}
                              className="inline-block whitespace-nowrap border border-[#E4E4E7] bg-[#F5F5F7] px-2 py-0.5 font-mono text-[10px] font-bold"
                            >
                              {b.code}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="min-w-[180px] max-w-[260px] px-5 py-3.5 align-top text-zinc-600">
                        <ExpandableText
                          text={s.trainerProfile?.specialty}
                          threshold={60}
                          maxWidthClass="max-w-[240px]"
                          className="text-zinc-600"
                        />
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 align-top">
                        <span
                          className={`inline-block whitespace-nowrap px-2.5 py-1 text-[10px] font-extrabold uppercase text-white ${
                            s.isActive ? 'bg-[#16A34A]' : 'bg-zinc-500'
                          }`}
                        >
                          {s.isActive ? 'HOẠT ĐỘNG' : 'ĐANG KHÓA'}
                        </span>
                      </td>
                      <td className="sticky right-0 whitespace-nowrap bg-white px-5 py-3.5 align-top text-right shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.06)] group-hover:bg-[#F5F5F7]">
                        {canModifyRow(s) ? (
                          <div className="inline-flex flex-nowrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(s)}
                              className="inline-flex items-center gap-1 whitespace-nowrap border border-[#E4E4E7] px-2.5 py-1.5 text-[10px] font-bold uppercase hover:border-[#0A0A0A]"
                            >
                              <Pencil className="h-3 w-3" /> SỬA
                            </button>
                            {s.id !== user?.id && (
                              <button
                                type="button"
                                onClick={() => void handleToggleActive(s)}
                                className={`inline-flex items-center gap-1 whitespace-nowrap px-2.5 py-1.5 text-[10px] font-bold uppercase text-white ${
                                  s.isActive
                                    ? 'bg-zinc-700 hover:bg-[#DC2626]'
                                    : 'bg-[#16A34A] hover:bg-[#15803D]'
                                }`}
                              >
                                {s.isActive ? (
                                  <>
                                    <Lock className="h-3 w-3" /> KHÓA
                                  </>
                                ) : (
                                  <>
                                    <Unlock className="h-3 w-3" /> MỞ
                                  </>
                                )}
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className="whitespace-nowrap text-[10px] font-bold uppercase text-zinc-400">
                            CẤP CAO HƠN
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
        </LuxuryStageEntrance>
      </main>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto border border-[#0A0A0A] bg-white">
            <div className="flex items-center justify-between bg-[#0A0A0A] px-5 py-4 text-white">
              <h3 className="text-sm font-extrabold uppercase">
                {editing ? 'CHỈNH SỬA HỒ SƠ NHÂN SỰ' : 'THÊM NHÂN SỰ MỚI'}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                aria-label="Đóng"
                className="text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-6 text-xs">
              <div>
                <label className="mb-1 block font-bold uppercase text-zinc-600">Họ và tên *</label>
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Nguyễn Văn Minh"
                  className="w-full border border-[#E4E4E7] px-3 py-2 text-sm outline-none focus:border-[#0A0A0A]"
                />
              </div>

              {!editing && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block font-bold uppercase text-zinc-600">Email *</label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="hlv@gym.vn"
                      className="w-full border border-[#E4E4E7] px-3 py-2 text-sm outline-none focus:border-[#0A0A0A]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold uppercase text-zinc-600">Mật khẩu *</label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full border border-[#E4E4E7] px-3 py-2 text-sm outline-none focus:border-[#0A0A0A]"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">Số điện thoại</label>
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="0909123456"
                    className="w-full border border-[#E4E4E7] px-3 py-2 text-sm outline-none focus:border-[#0A0A0A]"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">Vai trò *</label>
                  <select
                    aria-label="Chọn vai trò nhân sự"
                    value={role}
                    onChange={(e) => setRole(e.target.value as Role)}
                    className="w-full border border-[#E4E4E7] bg-white px-3 py-2 text-sm font-semibold outline-none focus:border-[#0A0A0A]"
                  >
                    {selectableRoles.map((r) => (
                      <option key={r} value={r}>
                        {DISPLAY_ROLE_LABELS[r] ?? r}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block font-bold uppercase text-zinc-600">
                  Chi nhánh phụ trách *
                </label>
                <div className="grid gap-2 sm:grid-cols-2">
                  {selectableBranches.map((b) => {
                    const checked = branchIds.includes(b.id);
                    return (
                      <label
                        key={b.id}
                        className={`flex cursor-pointer items-center gap-2 border px-3 py-2 ${
                          checked ? 'border-[#FF5500] bg-[#FF5500]/5' : 'border-[#E4E4E7]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleBranchSelection(b.id)}
                          className="accent-[#FF5500]"
                        />
                        <span className="font-semibold">{b.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {role === Role.TRAINER && (
                <div className="space-y-3 border-t border-[#E4E4E7] pt-3">
                  <div>
                    <label className="mb-1 block font-bold uppercase text-zinc-600">
                      Chuyên môn (Strength / Yoga / Boxing...)
                    </label>
                    <input
                      value={specialty}
                      onChange={(e) => setSpecialty(e.target.value)}
                      placeholder="Strength & Conditioning"
                      className="w-full border border-[#E4E4E7] px-3 py-2 text-sm outline-none focus:border-[#0A0A0A]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold uppercase text-zinc-600">Giới thiệu HLV</label>
                    <textarea
                      rows={2}
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      placeholder="Kinh nghiệm huấn luyện, chứng chỉ..."
                      className="w-full border border-[#E4E4E7] p-3 text-sm outline-none focus:border-[#0A0A0A]"
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="border border-[#E4E4E7] px-4 py-2 font-bold uppercase text-zinc-600"
                >
                  HỦY
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="bg-[#FF5500] px-5 py-2 font-extrabold uppercase text-white hover:bg-[#E04B00] disabled:opacity-50"
                >
                  {submitting ? 'ĐANG LƯU...' : 'LƯU NHÂN SỰ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <SoftDeleteModal
        open={Boolean(lockTarget)}
        title="KHÓA TÀI KHOẢN NHÂN SỰ / HLV"
        targetName={lockTarget ? `${lockTarget.fullName} (${lockTarget.email})` : ''}
        description="Chỉ cho khóa khi KHÔNG tự khóa chính mình và HLV không còn ca dạy lớp nhóm hoặc lịch PT 1:1 sắp diễn ra."
        confirmLabel="XÁC NHẬN KHÓA TÀI KHOẢN"
        notifiesUser
        defaultResolution="Liên hệ trực tiếp Quản lý Chi nhánh hoặc Ban Giám đốc FitCore để đối chiếu bàn giao công việc và mở khóa lại tài khoản."
        presetReasons={[
          'Nhân sự nghỉ phép dài hạn / tạm ngưng công tác',
          'Chờ rà soát đối chiếu bàn giao công việc nội bộ',
          'Kết thúc hợp đồng lao động / chuyển bộ phận',
        ]}
        loading={lockBusy}
        onClose={() => setLockTarget(null)}
        onConfirm={handleConfirmLockStaff}
      />
    </div>
  );
}
