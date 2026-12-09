'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CalendarDays, ChevronDown, Layers, Lock, Pencil, Plus, X } from 'lucide-react';
import { Role, type ApiResponse, type BranchDto } from '@gympilot/shared';
import { useAdminBranchStore } from '@/lib/admin-branch-store';
import { apiClient } from '@/lib/api';
import { useAuthStore } from '@/lib/auth-store';
import { toast } from '@/lib/toast';
import { ExpandableText } from '@/components/ui/ExpandableText';
import { FitTag } from '@/components/ui/FitTag';
import { SoftDeleteModal } from '@/components/ui/SoftDeleteModal';

interface GymClassCatalogItem {
  id: string;
  branchId: string;
  branchName: string;
  categoryName: string;
  name: string;
  description: string | null;
  imageUrl?: string | null;
  capacity: number;
  durationMin: number;
  isActive: boolean;
}

interface ClassSessionItem {
  id: string;
  branchId: string;
  category: string;
  name: string;
  room: string;
  trainerId: string;
  trainerName: string;
  startsAt: string;
  endsAt: string;
  capacity: number;
  bookedCount: number;
}

interface TrainerOption {
  id: string;
  name: string;
  branchId: string;
}

function defaultStartLocal(): string {
  const d = new Date(Date.now() + 24 * 3_600_000);
  d.setMinutes(0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`;
}

function defaultEndLocal(): string {
  const d = new Date(Date.now() + 25 * 3_600_000);
  d.setMinutes(0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`;
}

function toLocalInputValue(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return defaultStartLocal();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function AdminClassesPage() {
  const { user } = useAuthStore();
  const { selectedBranchId } = useAdminBranchStore();
  const isSuperAdmin = user?.role === Role.SUPER_ADMIN;

  const [catalog, setCatalog] = useState<GymClassCatalogItem[]>([]);
  const [sessions, setSessions] = useState<ClassSessionItem[]>([]);
  const [branches, setBranches] = useState<BranchDto[]>([]);
  const [trainers, setTrainers] = useState<TrainerOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewTab, setViewTab] = useState<'CATALOG' | 'SCHEDULE'>('CATALOG');
  const [visibleScheduleCount, setVisibleScheduleCount] = useState(15);
  const scheduleSentinelRef = useRef<HTMLDivElement | null>(null);

  const [showCatalogModal, setShowCatalogModal] = useState(false);
  const [catBranchId, setCatBranchId] = useState('branch_q1');
  const [catCategory, setCatCategory] = useState('YOGA');
  const [catName, setCatName] = useState('');
  const [catCapacity, setCatCapacity] = useState(16);
  const [catDuration, setCatDuration] = useState(60);
  const [catDesc, setCatDesc] = useState('');
  const [catImageUrl, setCatImageUrl] = useState('/images/classes/hiit-blast.jpg');

  const [showSessionModal, setShowSessionModal] = useState(false);
  const [sessBranchId, setSessBranchId] = useState('branch_q1');
  const [sessClassId, setSessClassId] = useState('');
  const [sessTrainerId, setSessTrainerId] = useState('');
  const [sessRoom, setSessRoom] = useState('Studio 01');
  const [sessStart, setSessStart] = useState(defaultStartLocal);
  const [sessEnd, setSessEnd] = useState(defaultEndLocal);
  const [sessCapacity, setSessCapacity] = useState(15);
  const [sessWeeks, setSessWeeks] = useState(1);
  const [submitting, setSubmitting] = useState(false);

  // Edit existing session modal state
  const [editingSession, setEditingSession] = useState<ClassSessionItem | null>(null);
  const [editTrainerId, setEditTrainerId] = useState('');
  const [editRoom, setEditRoom] = useState('');
  const [editStart, setEditStart] = useState('');
  const [editEnd, setEditEnd] = useState('');
  const [editCapacity, setEditCapacity] = useState(15);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const q =
        selectedBranchId && selectedBranchId !== 'ALL'
          ? `?branchId=${encodeURIComponent(selectedBranchId)}`
          : '';
      const [catRes, sessRes, brRes, trRes] = await Promise.all([
        apiClient.get<ApiResponse<GymClassCatalogItem[]>>(`/classes/catalog${q}`),
        apiClient.get<ApiResponse<ClassSessionItem[]>>(`/classes/sessions${q}`),
        apiClient.get<ApiResponse<BranchDto[]>>('/branches'),
        apiClient.get<ApiResponse<TrainerOption[]>>('/trainers'),
      ]);
      if (catRes.data.success) setCatalog(catRes.data.data);
      if (sessRes.data.success) setSessions(sessRes.data.data);
      if (brRes.data.success) setBranches(brRes.data.data);
      if (trRes.data.success) setTrainers(trRes.data.data);
    } catch {
      toast.error('Không thể tải dữ liệu lớp học', 'Vui lòng thử lại sau.');
    } finally {
      setLoading(false);
    }
  }, [selectedBranchId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    const allowed = isSuperAdmin
      ? branches
      : branches.filter((b) => user?.branchIds.includes(b.id));
    if (selectedBranchId && selectedBranchId !== 'ALL') {
      setSessBranchId(selectedBranchId);
      setCatBranchId(selectedBranchId);
    } else if (allowed.length > 0 && !allowed.some((b) => b.id === sessBranchId)) {
      setSessBranchId(allowed[0].id);
      setCatBranchId(allowed[0].id);
    }
  }, [branches, isSuperAdmin, selectedBranchId, sessBranchId, user?.branchIds]);

  useEffect(() => {
    if (catalog.length === 0) return;
    const branchClasses = catalog.filter((c) => c.branchId === sessBranchId);
    const pool = branchClasses.length > 0 ? branchClasses : catalog;
    if (!sessClassId || !pool.some((c) => c.id === sessClassId)) {
      setSessClassId(pool[0].id);
      setSessCapacity(pool[0].capacity);
    }
  }, [catalog, sessBranchId, sessClassId]);

  const allowedBranches = isSuperAdmin
    ? branches
    : branches.filter((b) => user?.branchIds.includes(b.id));

  const openCatalogModal = () => {
    const defBranch =
      selectedBranchId !== 'ALL'
        ? selectedBranchId
        : allowedBranches[0]?.id ?? user?.branchIds[0] ?? 'branch_q1';
    setCatBranchId(defBranch);
    setCatCategory('HIIT');
    setCatName('');
    setCatCapacity(16);
    setCatDuration(60);
    setCatDesc('');
    setCatImageUrl('/images/classes/hiit-blast.jpg');
    setShowCatalogModal(true);
  };

  const openSessionModal = () => {
    const defBranch =
      selectedBranchId !== 'ALL'
        ? selectedBranchId
        : allowedBranches[0]?.id ?? user?.branchIds[0] ?? 'branch_q1';
    setSessBranchId(defBranch);
    const matchingClasses = catalog.filter((c) => c.branchId === defBranch);
    const firstClass = matchingClasses[0] ?? catalog[0];
    setSessClassId(firstClass?.id ?? '');
    setSessCapacity(firstClass?.capacity ?? 15);
    const firstTrainer = trainers.find((t) => t.branchId === defBranch) ?? trainers[0];
    setSessTrainerId(firstTrainer?.id ?? '');
    setSessRoom('Studio 01');
    setSessStart(defaultStartLocal());
    setSessEnd(defaultEndLocal());
    setSessWeeks(1);
    setShowSessionModal(true);
  };

  const openEditSessionModal = (s: ClassSessionItem) => {
    setEditingSession(s);
    setEditTrainerId(s.trainerId || '');
    setEditRoom(s.room);
    setEditStart(toLocalInputValue(s.startsAt));
    setEditEnd(toLocalInputValue(s.endsAt));
    setEditCapacity(s.capacity);
  };

  const handleCreateCatalog = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiClient.post<ApiResponse<GymClassCatalogItem>>('/classes/catalog', {
        branchId: catBranchId,
        categoryName: catCategory.trim(),
        name: catName.trim(),
        capacity: Number(catCapacity),
        durationMin: Number(catDuration),
        description: catDesc.trim() || null,
        imageUrl: catImageUrl.trim() || null,
      });
      if (res.data.success) {
        toast.success('Đã tạo môn học mới', res.data.data.name);
        setShowCatalogModal(false);
        setViewTab('CATALOG');
        await loadData();
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể tạo môn học.';
      toast.error('Thao tác thất bại', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessClassId) {
      toast.error('Chưa có môn học', 'Vui lòng tạo môn học trước khi xếp lịch.');
      return;
    }
    setSubmitting(true);
    try {
      const weeks = Math.max(1, Math.min(8, Number(sessWeeks) || 1));
      if (weeks > 1) {
        const res = await apiClient.post<ApiResponse<{ createdCount: number }>>(
          '/classes/sessions/batch-weekly',
          {
            branchId: sessBranchId,
            classId: sessClassId,
            trainerId: sessTrainerId || null,
            room: sessRoom.trim(),
            startsAt: new Date(sessStart).toISOString(),
            endsAt: new Date(sessEnd).toISOString(),
            capacity: Number(sessCapacity),
            weeks,
          }
        );
        if (res.data.success) {
          toast.success(
            `Đã xếp lịch định kỳ ${res.data.data.createdCount} tuần liên tiếp!`,
            `Phòng ${sessRoom.trim()} đã kiểm tra sạch trùng phòng và trùng HLV.`
          );
          setShowSessionModal(false);
          setViewTab('SCHEDULE');
          setVisibleScheduleCount(999);
          await loadData();
        }
      } else {
        const res = await apiClient.post<ApiResponse<ClassSessionItem>>('/classes/sessions', {
          branchId: sessBranchId,
          classId: sessClassId,
          trainerId: sessTrainerId || null,
          room: sessRoom.trim(),
          startsAt: new Date(sessStart).toISOString(),
          endsAt: new Date(sessEnd).toISOString(),
          capacity: Number(sessCapacity),
        });
        if (res.data.success) {
          toast.success('Đã xếp lịch ca dạy mới', `${res.data.data.name} • ${res.data.data.room}`);
          setShowSessionModal(false);
          setViewTab('SCHEDULE');
          setVisibleScheduleCount(999);
          await loadData();
        }
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể tạo ca dạy mới.';
      toast.error('Thao tác thất bại', msg);
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    if (viewTab !== 'SCHEDULE' || visibleScheduleCount >= sessions.length) return;
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') return;
    const node = scheduleSentinelRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisibleScheduleCount((prev) => Math.min(sessions.length, prev + 15));
        }
      },
      { rootMargin: '0px 0px -16px 0px', threshold: 0.05 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [viewTab, visibleScheduleCount, sessions.length]);

  const handleUpdateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSession) return;
    setSubmitting(true);
    try {
      const res = await apiClient.patch<ApiResponse<ClassSessionItem>>(
        `/classes/sessions/${editingSession.id}`,
        {
          trainerId: editTrainerId || undefined,
          room: editRoom.trim(),
          startsAt: new Date(editStart).toISOString(),
          endsAt: new Date(editEnd).toISOString(),
          capacity: Number(editCapacity),
        }
      );
      if (res.data.success) {
        toast.success('Đã cập nhật ca dạy', `${editingSession.name} • ${editRoom.trim()}`);
        setEditingSession(null);
        await loadData();
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể cập nhật ca dạy (kiểm tra trùng phòng hoặc trùng lịch HLV).';
      toast.error('Cập nhật thất bại', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const [cancelTarget, setCancelTarget] = useState<ClassSessionItem | null>(null);
  const [deleteClassTarget, setDeleteClassTarget] = useState<GymClassCatalogItem | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const handleCancelSession = async (sess: ClassSessionItem) => {
    setCancelTarget(sess);
  };

  const handleConfirmCancelSession = async ({ reason }: { reason: string }) => {
    if (!cancelTarget) return;
    setActionBusy(true);
    try {
      const res = await apiClient.patch<ApiResponse<{ id: string; notifiedCount: number }>>(
        `/classes/sessions/${cancelTarget.id}/cancel`,
        { reason }
      );
      if (res.data.success) {
        const count = res.data.data.notifiedCount;
        toast.success(
          'Đã hủy buổi học',
          count > 0
            ? `Đã gửi thông báo giải trình 3 phần đến ${count} hội viên đã đặt chỗ.`
            : 'Buổi học đã được hủy khỏi lịch mở.'
        );
        setCancelTarget(null);
        await loadData();
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể hủy buổi học.';
      toast.error('Thao tác thất bại', msg);
    } finally {
      setActionBusy(false);
    }
  };

  const handleConfirmSoftDeleteClass = async ({ reason }: { reason: string }) => {
    if (!deleteClassTarget) return;
    setActionBusy(true);
    try {
      const res = await apiClient.delete<{ success: boolean; message?: string }>(
        `/classes/catalog/${deleteClassTarget.id}`,
        { data: { reason } }
      );
      toast.success(
        'Đã khóa môn học',
        res.data.message ?? `${deleteClassTarget.name} đã được tạm ngưng khỏi danh mục mở.`
      );
      setDeleteClassTarget(null);
      await loadData();
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể khóa môn học này.';
      toast.error('Bị chặn theo quy tắc nghiệp vụ', msg);
    } finally {
      setActionBusy(false);
    }
  };

  const classesForBranch = catalog.filter((c) => c.branchId === sessBranchId);

  return (
    <div className="flex flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E4E4E7] bg-white px-6 py-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-zinc-400">
            ADMIN PORTAL / ĐIỀU PHỐI LỚP HỌC
          </p>
          <h1 className="text-xl font-extrabold uppercase tracking-tight">
            QUẢN LÝ MÔN HỌC &amp; LỊCH CA DẠY
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openCatalogModal}
            className="inline-flex items-center gap-2 border border-[#0A0A0A] bg-white px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#0A0A0A] transition hover:bg-[#0A0A0A] hover:text-white"
          >
            <Plus className="h-4 w-4" /> TẠO MÔN HỌC
          </button>
          <button
            type="button"
            onClick={openSessionModal}
            className="inline-flex items-center gap-2 bg-[#FF5500] px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-[#E04B00]"
          >
            <Plus className="h-4 w-4" /> XẾP LỊCH CA DẠY
          </button>
        </div>
      </header>

      <main className="space-y-5 p-6">
        {/* 2-Tab Switcher: View Classes Catalog vs View Schedule (Prevents long vertical stacking) */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            data-testid="tab-classes-catalog"
            data-active={viewTab === 'CATALOG' ? 'true' : undefined}
            aria-pressed={viewTab === 'CATALOG'}
            onClick={() => setViewTab('CATALOG')}
            className={`flex items-center justify-center gap-2.5 border-2 border-[#0A0A0A] px-5 py-3.5 text-xs font-extrabold uppercase tracking-wider transition ${
              viewTab === 'CATALOG'
                ? 'bg-[#0A0A0A] text-white'
                : 'bg-white text-zinc-600 hover:bg-[#F5F5F7] hover:text-[#0A0A0A]'
            }`}
          >
            <Layers
              className={`h-4 w-4 shrink-0 ${viewTab === 'CATALOG' ? 'text-[#FF5500]' : 'text-zinc-500'}`}
            />
            <span>XEM LỚP • DANH MỤC MÔN HỌC ĐANG MỞ ({catalog.length})</span>
          </button>
          <button
            type="button"
            data-testid="tab-classes-schedule"
            data-active={viewTab === 'SCHEDULE' ? 'true' : undefined}
            aria-pressed={viewTab === 'SCHEDULE'}
            onClick={() => setViewTab('SCHEDULE')}
            className={`flex items-center justify-center gap-2.5 border-2 border-[#0A0A0A] px-5 py-3.5 text-xs font-extrabold uppercase tracking-wider transition ${
              viewTab === 'SCHEDULE'
                ? 'bg-[#0A0A0A] text-white'
                : 'bg-white text-zinc-600 hover:bg-[#F5F5F7] hover:text-[#0A0A0A]'
            }`}
          >
            <CalendarDays
              className={`h-4 w-4 shrink-0 ${viewTab === 'SCHEDULE' ? 'text-[#FF5500]' : 'text-zinc-500'}`}
            />
            <span>XEM LỊCH • CA DẠY SẮP DIỄN RA ({sessions.length})</span>
          </button>
        </div>

        {/* Tab 1: Class Catalog Grid */}
        {viewTab === 'CATALOG' && (
          <div className="border border-[#E4E4E7] bg-white p-5">
            {catalog.length === 0 ? (
              <p className="py-6 text-center text-xs text-zinc-500">Chưa có môn học nào.</p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {catalog.map((c) => (
                  <div
                    key={c.id}
                    className="flex flex-col overflow-hidden border border-[#E4E4E7] bg-[#F5F5F7] text-xs"
                  >
                    {c.imageUrl && (
                      <div className="relative h-28 w-full bg-[#0A0A0A]">
                        <img
                          src={c.imageUrl}
                          alt={c.name}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover opacity-90"
                        />
                      </div>
                    )}
                    <div className="flex flex-1 flex-col justify-between p-3.5">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <FitTag label={c.categoryName} surface="light" />
                          <span className="whitespace-nowrap font-mono text-[10px] font-bold text-zinc-500">
                            {c.durationMin}P • {c.capacity} CHỖ
                          </span>
                        </div>
                        <p className="mt-2 font-extrabold uppercase text-[#0A0A0A]">{c.name}</p>
                        {c.description && (
                          <ExpandableText
                            text={c.description}
                            threshold={78}
                            maxWidthClass="w-full"
                            className="mt-1 text-[11px] text-zinc-600"
                          />
                        )}
                      </div>
                      <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#E4E4E7] pt-2.5">
                        <p className="truncate text-[10px] font-semibold text-zinc-500">
                          {c.branchName}
                        </p>
                        <button
                          type="button"
                          onClick={() => setDeleteClassTarget(c)}
                          className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap border border-[#DC2626] bg-white px-2.5 py-1 text-[10px] font-extrabold uppercase text-[#DC2626] transition hover:bg-[#DC2626] hover:text-white"
                          title="Khóa / Tạm ngưng môn học"
                        >
                          <Lock className="h-3 w-3" /> KHÓA MÔN
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Scheduled Sessions Table */}
        {viewTab === 'SCHEDULE' && (
          <div className="border border-[#E4E4E7] bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E4E4E7] bg-[#F5F5F7] font-bold uppercase text-zinc-600">
                  <tr>
                    <th className="whitespace-nowrap px-5 py-3">MÔN HỌC</th>
                    <th className="whitespace-nowrap px-5 py-3">PHÒNG TẬP</th>
                    <th className="whitespace-nowrap px-5 py-3">HLV PHỤ TRÁCH</th>
                    <th className="whitespace-nowrap px-5 py-3">THỜI GIAN</th>
                    <th className="whitespace-nowrap px-5 py-3">SĨ SỐ</th>
                    <th className="sticky right-0 z-10 whitespace-nowrap bg-[#F5F5F7] px-5 py-3 text-right">
                      THAO TÁC
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E4E7] tabular-nums">
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-8 text-center text-zinc-400">
                        Đang tải lịch lớp học...
                      </td>
                    </tr>
                  ) : sessions.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-8 text-center text-zinc-400">
                        Chưa có ca dạy nào được xếp lịch.
                      </td>
                    </tr>
                  ) : (
                    sessions.slice(0, visibleScheduleCount).map((s) => (
                      <tr key={s.id} className="group hover:bg-[#F5F5F7]/60">
                        <td className="whitespace-nowrap px-5 py-3.5">
                          <p className="font-extrabold uppercase text-[#0A0A0A]">{s.name}</p>
                          <p className="font-mono text-[11px] font-bold text-[#B53800]">
                            {s.category}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 font-semibold">{s.room}</td>
                        <td className="whitespace-nowrap px-5 py-3.5 font-semibold">
                          {s.trainerName}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 font-mono text-[11px]">
                          {new Date(s.startsAt).toLocaleString('vi-VN')}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 font-mono font-bold">
                          {s.bookedCount} / {s.capacity}
                        </td>
                        <td className="sticky right-0 whitespace-nowrap bg-white px-5 py-3.5 text-right shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.06)] group-hover:bg-[#F5F5F7]/60">
                          <div className="inline-flex flex-nowrap items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => openEditSessionModal(s)}
                              className="inline-flex items-center gap-1 whitespace-nowrap border border-[#0A0A0A] bg-white px-2.5 py-1.5 text-[11px] font-extrabold uppercase text-[#0A0A0A] transition hover:bg-[#0A0A0A] hover:text-white"
                            >
                              <Pencil className="h-3 w-3" /> SỬA CA DẠY
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleCancelSession(s)}
                              className="inline-flex items-center gap-1 whitespace-nowrap border border-[#DC2626] bg-white px-2.5 py-1.5 text-[11px] font-extrabold uppercase text-[#DC2626] transition hover:bg-[#DC2626] hover:text-white"
                            >
                              <Lock className="h-3 w-3" /> HỦY BUỔI HỌC
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            {!loading && visibleScheduleCount < sessions.length && (
              <div
                ref={scheduleSentinelRef}
                className="flex flex-wrap items-center justify-between gap-3 border-t-2 border-t-[#FF5500] bg-[#F8FAFC] px-5 py-3.5"
              >
                <span className="font-mono text-[11px] font-bold uppercase text-zinc-700">
                  ĐANG HIỂN THỊ {Math.min(visibleScheduleCount, sessions.length)}/{sessions.length}{' '}
                  CA DẠY • CUỘN XUỐNG ĐỂ TẢI TIẾP
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setVisibleScheduleCount((prev) => Math.min(sessions.length, prev + 15))
                  }
                  className="inline-flex items-center gap-1.5 border border-[#0A0A0A] bg-white px-3.5 py-1.5 font-mono text-[11px] font-extrabold uppercase text-[#0A0A0A] transition hover:bg-[#0A0A0A] hover:text-white"
                >
                  <span>TẢI THÊM 15 CA</span>
                  <ChevronDown className="h-3.5 w-3.5 text-[#FF5500]" />
                </button>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Modal 1: Create Gym Class Catalog */}
      {showCatalogModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md border border-[#0A0A0A] bg-white">
            <div className="flex items-center justify-between bg-[#0A0A0A] px-5 py-4 text-white">
              <h3 className="text-sm font-extrabold uppercase">TẠO MÔN HỌC MỚI</h3>
              <button
                type="button"
                onClick={() => setShowCatalogModal(false)}
                aria-label="Đóng"
                className="text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleCreateCatalog(e)} className="space-y-4 p-5 text-xs">
              <div>
                <label className="mb-1 block font-bold uppercase text-zinc-600">Chi nhánh *</label>
                <select
                  aria-label="Chi nhánh môn học"
                  value={catBranchId}
                  onChange={(e) => setCatBranchId(e.target.value)}
                  className="w-full border border-[#E4E4E7] bg-white px-3 py-2 text-sm outline-none"
                >
                  {allowedBranches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">Bộ môn *</label>
                  <input
                    required
                    value={catCategory}
                    onChange={(e) => setCatCategory(e.target.value)}
                    placeholder="YOGA / HIIT / BOXING"
                    className="w-full border border-[#E4E4E7] px-3 py-2 text-sm uppercase outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">Tên lớp *</label>
                  <input
                    required
                    value={catName}
                    onChange={(e) => setCatName(e.target.value)}
                    placeholder="CORE STRENGTH"
                    className="w-full border border-[#E4E4E7] px-3 py-2 text-sm outline-none"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">Sức chứa *</label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    required
                    value={catCapacity}
                    onChange={(e) => setCatCapacity(Number(e.target.value))}
                    className="w-full border border-[#E4E4E7] px-3 py-2 text-sm outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">Thời lượng (phút)</label>
                  <input
                    type="number"
                    min={15}
                    max={180}
                    required
                    value={catDuration}
                    onChange={(e) => setCatDuration(Number(e.target.value))}
                    className="w-full border border-[#E4E4E7] px-3 py-2 text-sm outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-bold uppercase text-zinc-600">
                  Ảnh minh họa lớp học (URL / thư viện)
                </label>
                <input
                  value={catImageUrl}
                  onChange={(e) => setCatImageUrl(e.target.value)}
                  placeholder="/images/classes/yoga-flow.jpg"
                  className="w-full border border-[#E4E4E7] px-3 py-2 font-mono text-xs outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold uppercase text-zinc-600">Mô tả</label>
                <textarea
                  rows={2}
                  value={catDesc}
                  onChange={(e) => setCatDesc(e.target.value)}
                  className="w-full border border-[#E4E4E7] p-3 text-sm outline-none"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCatalogModal(false)}
                  className="border border-[#E4E4E7] px-4 py-2 font-bold uppercase text-zinc-600"
                >
                  HỦY
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="bg-[#FF5500] px-5 py-2 font-extrabold uppercase text-white hover:bg-[#E04B00]"
                >
                  {submitting ? 'ĐANG LƯU...' : 'LƯU MÔN HỌC'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: Schedule Class Session */}
      {showSessionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-lg border border-[#0A0A0A] bg-white">
            <div className="flex items-center justify-between bg-[#0A0A0A] px-5 py-4 text-white">
              <h3 className="text-sm font-extrabold uppercase">XẾP LỊCH CA DẠY MỚI</h3>
              <button
                type="button"
                onClick={() => setShowSessionModal(false)}
                aria-label="Đóng"
                className="text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleCreateSession(e)} className="space-y-4 p-5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">Chi nhánh *</label>
                  <select
                    aria-label="Chi nhánh ca dạy"
                    value={sessBranchId}
                    onChange={(e) => {
                      const nextBid = e.target.value;
                      setSessBranchId(nextBid);
                      const firstCls = catalog.find((c) => c.branchId === nextBid);
                      if (firstCls) setSessClassId(firstCls.id);
                    }}
                    className="w-full border border-[#E4E4E7] bg-white px-3 py-2 text-sm outline-none"
                  >
                    {allowedBranches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">Môn học *</label>
                  <select
                    aria-label="Chọn môn học"
                    required
                    value={sessClassId}
                    onChange={(e) => setSessClassId(e.target.value)}
                    className="w-full border border-[#E4E4E7] bg-white px-3 py-2 text-sm outline-none"
                  >
                    {(classesForBranch.length > 0 ? classesForBranch : catalog).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.categoryName})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="mb-1 block font-bold uppercase text-zinc-600">Huấn luyện viên</label>
                  <select
                    aria-label="Chọn HLV"
                    value={sessTrainerId}
                    onChange={(e) => setSessTrainerId(e.target.value)}
                    className="w-full border border-[#E4E4E7] bg-white px-3 py-2 text-sm outline-none"
                  >
                    <option value="">-- Tự động phân công --</option>
                    {trainers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">Sĩ số *</label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    required
                    value={sessCapacity}
                    onChange={(e) => setSessCapacity(Number(e.target.value))}
                    className="w-full border border-[#E4E4E7] px-3 py-2 text-sm outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-bold uppercase text-zinc-600">Phòng tập *</label>
                <input
                  required
                  value={sessRoom}
                  onChange={(e) => setSessRoom(e.target.value)}
                  placeholder="Studio 01"
                  className="w-full border border-[#E4E4E7] px-3 py-2 text-sm outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">Bắt đầu *</label>
                  <input
                    type="datetime-local"
                    required
                    value={sessStart}
                    onChange={(e) => setSessStart(e.target.value)}
                    className="w-full border border-[#E4E4E7] px-3 py-2 text-sm outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">Kết thúc *</label>
                  <input
                    type="datetime-local"
                    required
                    value={sessEnd}
                    onChange={(e) => setSessEnd(e.target.value)}
                    className="w-full border border-[#E4E4E7] px-3 py-2 text-sm outline-none"
                  />
                </div>
              </div>

              <div className="border border-[#E4E4E7] bg-[#F5F5F7] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="font-bold uppercase text-zinc-700">
                    Lặp lịch hàng tuần (1 – 8 tuần)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={8}
                    value={sessWeeks}
                    onChange={(e) => setSessWeeks(Number(e.target.value))}
                    className="w-20 border border-[#0A0A0A] bg-white px-2.5 py-1 font-mono text-sm font-bold text-center outline-none"
                  />
                </div>
                <p className="mt-1 text-[11px] text-zinc-500">
                  Nhập lớn hơn 1 để tự động tạo ca dạy lặp lại cùng khung giờ mỗi tuần (tự kiểm tra trùng phòng &amp; trùng HLV).
                </p>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSessionModal(false)}
                  className="border border-[#E4E4E7] px-4 py-2 font-bold uppercase text-zinc-600"
                >
                  HỦY
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="bg-[#FF5500] px-5 py-2 font-extrabold uppercase text-white hover:bg-[#E04B00]"
                >
                  {submitting
                    ? 'ĐANG LƯU...'
                    : sessWeeks > 1
                      ? `TẠO CHUỖI ${sessWeeks} TUẦN`
                      : 'XÁC NHẬN XẾP LỊCH'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 3: Edit Class Session */}
      {editingSession && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-lg border border-[#0A0A0A] bg-white">
            <div className="flex items-center justify-between bg-[#0A0A0A] px-5 py-4 text-white">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-[#FF5500]">
                  ĐIỀU CHỈNH LỊCH CA DẠY
                </p>
                <h3 className="text-sm font-extrabold uppercase">{editingSession.name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingSession(null)}
                aria-label="Đóng"
                className="text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleUpdateSession(e)} className="space-y-4 p-5 text-xs">
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="mb-1 block font-bold uppercase text-zinc-600">
                    Đổi Huấn luyện viên
                  </label>
                  <select
                    aria-label="Đổi HLV ca dạy"
                    value={editTrainerId}
                    onChange={(e) => setEditTrainerId(e.target.value)}
                    className="w-full border border-[#E4E4E7] bg-white px-3 py-2 text-sm outline-none"
                  >
                    {trainers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">Sĩ số *</label>
                  <input
                    type="number"
                    min={Math.max(1, editingSession.bookedCount)}
                    max={100}
                    required
                    value={editCapacity}
                    onChange={(e) => setEditCapacity(Number(e.target.value))}
                    className="w-full border border-[#E4E4E7] px-3 py-2 text-sm outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-bold uppercase text-zinc-600">Phòng tập *</label>
                <input
                  required
                  value={editRoom}
                  onChange={(e) => setEditRoom(e.target.value)}
                  className="w-full border border-[#E4E4E7] px-3 py-2 text-sm outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">Bắt đầu *</label>
                  <input
                    type="datetime-local"
                    required
                    value={editStart}
                    onChange={(e) => setEditStart(e.target.value)}
                    className="w-full border border-[#E4E4E7] px-3 py-2 text-sm outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">Kết thúc *</label>
                  <input
                    type="datetime-local"
                    required
                    value={editEnd}
                    onChange={(e) => setEditEnd(e.target.value)}
                    className="w-full border border-[#E4E4E7] px-3 py-2 text-sm outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingSession(null)}
                  className="border border-[#E4E4E7] px-4 py-2 font-bold uppercase text-zinc-600"
                >
                  HỦY
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="bg-[#0A0A0A] px-5 py-2 font-extrabold uppercase text-white hover:bg-[#FF5500]"
                >
                  {submitting ? 'ĐANG LƯU...' : 'LƯU THAY ĐỔI'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <SoftDeleteModal
        open={Boolean(cancelTarget)}
        title="HỦY CA DẠY LỚP NHÓM"
        targetName={
          cancelTarget
            ? `${cancelTarget.name} — ${cancelTarget.room} (${new Date(cancelTarget.startsAt).toLocaleString('vi-VN')})`
            : ''
        }
        description="Toàn bộ học viên đã đặt chỗ sẽ tự động được hoàn lượt miễn phí và nhận thông báo giải trình (Nguyên nhân • Liên hệ • Hướng dẫn đặt lại)."
        confirmLabel="XÁC NHẬN HỦY CA DẠY"
        notifiesUser
        presetReasons={[
          'HLV phụ trách nghỉ đột xuất / thay đổi lịch công tác',
          'Bảo trì đột xuất thiết bị & âm thanh phòng Studio',
          'Sĩ số đăng ký chưa đủ điều kiện mở lớp theo quy định',
        ]}
        loading={actionBusy}
        onClose={() => setCancelTarget(null)}
        onConfirm={handleConfirmCancelSession}
      />

      <SoftDeleteModal
        open={Boolean(deleteClassTarget)}
        title="KHÓA / TẠM NGƯNG MÔN HỌC"
        targetName={deleteClassTarget ? `${deleteClassTarget.name} (${deleteClassTarget.branchName})` : ''}
        description="Hệ thống chỉ khóa mềm (lưu lịch sử kiểm toán) khi KHÔNG còn ca dạy sắp diễn ra trên lịch."
        confirmLabel="XÁC NHẬN KHÓA MÔN"
        presetReasons={[
          'Tạm ngưng đào tạo bộ môn theo lịch mùa mới',
          'Chuyển đổi cơ cấu phòng Studio sang bộ môn khác',
          'Đã thay thế bằng phiên bản giáo trình nâng cấp',
        ]}
        loading={actionBusy}
        onClose={() => setDeleteClassTarget(null)}
        onConfirm={handleConfirmSoftDeleteClass}
      />
    </div>
  );
}
