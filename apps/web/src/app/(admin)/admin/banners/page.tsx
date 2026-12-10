'use client';

import { useEffect, useState } from 'react';
import { Lock, Pencil, Plus, Upload } from 'lucide-react';
import type { ApiResponse } from '@gympilot/shared';
import { apiClient } from '@/lib/api';
import { LuxuryStageEntrance } from '@/components/ui/ScrollRevealSection';
import { useRealtimeListener } from '@/lib/realtime-sync';
import { toast } from '@/lib/toast';
import { uploadImageFile } from '@/lib/upload';
import { SoftDeleteModal } from '@/components/ui/SoftDeleteModal';

type DataSource = 'BRANCHES' | 'PLANS' | 'TRAINERS' | 'CLASSES';
type SortMode = 'ADMIN_SETUP' | 'TOP_POPULAR';

interface BannerItem {
  id: string;
  sortOrder: number;
  tabLabel: string;
  iconKey: string;
  badgeText: string;
  studioTag: string;
  headlineWhite: string;
  headlineOrange: string;
  description: string;
  ctaLabel: string;
  ctaHref: string;
  imageUrl: string | null;
  dataSource: DataSource;
  sortMode: SortMode;
  isActive: boolean;
}

const EMPTY_FORM = {
  sortOrder: 5,
  tabLabel: '',
  iconKey: 'layers',
  badgeText: 'SIGNATURE',
  studioTag: 'FITCORE STUDIO',
  headlineWhite: '',
  headlineOrange: '',
  description: '',
  ctaLabel: 'BẮT ĐẦU NGAY',
  ctaHref: '/memberships',
  imageUrl: '/images/banners/01-space.jpg',
  dataSource: 'BRANCHES' as DataSource,
  sortMode: 'ADMIN_SETUP' as SortMode,
  isActive: true,
};

export default function AdminBannersPage() {
  const [banners, setBanners] = useState<BannerItem[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [uploadingImage, setUploadingImage] = useState(false);

  const handleBannerFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingImage(true);
    try {
      const url = await uploadImageFile(file, 'banners');
      setForm((prev) => ({ ...prev, imageUrl: url }));
      toast.success('Đã tải ảnh Banner lên máy chủ!', 'Bấm LƯU BANNER để áp dụng ngay.');
    } catch (err) {
      toast.error('Tải ảnh thất bại', err instanceof Error ? err.message : 'Vui lòng thử lại.');
    } finally {
      setUploadingImage(false);
    }
  };

  const loadBanners = async () => {
    try {
      const res = await apiClient.get<ApiResponse<BannerItem[]>>('/banners');
      if (res.data.success) setBanners(res.data.data);
    } catch {
      toast.error('Yêu cầu đăng nhập', 'Cần tài khoản SUPER_ADMIN / BRANCH_MANAGER để quản lý Banner.');
    }
  };

  useEffect(() => {
    void loadBanners();
  }, []);

  useRealtimeListener(['banners', 'home'], () => {
    void apiClient
      .get<ApiResponse<BannerItem[]>>('/banners', { headers: { 'x-bypass-cache': '1' } })
      .then((res) => {
        if (res.data.success) setBanners(res.data.data);
      })
      .catch(() => {});
  });

  const openCreate = () => {
    setEditingId(null);
    setForm({ ...EMPTY_FORM, sortOrder: banners.length + 1 });
    setShowForm(true);
  };

  const openEdit = (b: BannerItem) => {
    setEditingId(b.id);
    setForm({
      sortOrder: b.sortOrder,
      tabLabel: b.tabLabel,
      iconKey: b.iconKey,
      badgeText: b.badgeText,
      studioTag: b.studioTag,
      headlineWhite: b.headlineWhite,
      headlineOrange: b.headlineOrange,
      description: b.description,
      ctaLabel: b.ctaLabel,
      ctaHref: b.ctaHref,
      imageUrl: b.imageUrl ?? '',
      dataSource: b.dataSource,
      sortMode: b.sortMode ?? 'ADMIN_SETUP',
      isActive: b.isActive,
    });
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingId) {
        const res = await apiClient.put<ApiResponse<BannerItem>>(`/banners/${editingId}`, form);
        if (res.data.success) {
          toast.success('Đã cập nhật Banner', 'Mở Trang chủ để xem nội dung mới.');
          setShowForm(false);
          await loadBanners();
        }
      } else {
        const res = await apiClient.post<ApiResponse<BannerItem>>('/banners', form);
        if (res.data.success) {
          toast.success('Đã thêm Banner mới', 'Slide mới đã được lưu và hiển thị trên Trang chủ.');
          setShowForm(false);
          await loadBanners();
        }
      }
    } catch {
      toast.error('Không thể lưu Banner', 'Kiểm tra lại dữ liệu nhập và quyền tài khoản.');
    }
  };

  const toggleActive = async (b: BannerItem) => {
    const previous = banners;
    const nextActive = !b.isActive;
    setBanners((prev) =>
      prev.map((item) => (item.id === b.id ? { ...item, isActive: nextActive } : item))
    );
    try {
      await apiClient.put(`/banners/${b.id}`, { isActive: nextActive });
      toast.success('Đã cập nhật trạng thái', b.isActive ? 'Đã ẩn slide khỏi Trang chủ.' : 'Đã bật hiển thị slide.');
    } catch {
      setBanners(previous);
      toast.error('Thao tác thất bại', 'Không thể đổi trạng thái banner.');
    }
  };

  const [deleteTarget, setDeleteTarget] = useState<BannerItem | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const handleConfirmDeleteBanner = async ({ reason }: { reason: string }) => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    try {
      await apiClient.delete(`/banners/${deleteTarget.id}`, { data: { reason } });
      setBanners((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      toast.success('Đã xóa Banner', 'Slide đã được gỡ khỏi Trang chủ.');
      setDeleteTarget(null);
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể xóa banner.';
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
            ADMIN PORTAL / HOMEPAGE CMS
          </p>
          <h1 className="text-xl font-extrabold uppercase tracking-tight">
            QUẢN LÝ BANNER TRANG CHỦ
          </h1>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 bg-[#FF5500] px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-white hover:bg-[#E04B00]"
        >
          <Plus className="h-4 w-4" /> THÊM SLIDE MỚI
        </button>
      </header>

      <main className="space-y-6 p-6">
        <LuxuryStageEntrance className="space-y-6">

        {showForm && (
          <form onSubmit={handleSubmit} className="border border-[#0A0A0A] bg-white p-6">
            <h2 className="text-sm font-extrabold uppercase">
              {editingId ? 'CHỈNH SỬA BANNER' : 'TẠO SLIDE BANNER MỚI'}
            </h2>
            <div className="mt-4 grid gap-4 text-xs sm:grid-cols-3">
              <div>
                <label className="block font-bold text-zinc-600">Thứ tự (01..99)</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={form.sortOrder}
                  onChange={(e) => setForm({ ...form, sortOrder: Number(e.target.value) })}
                  className="mt-1 w-full border border-[#E4E4E7] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-bold text-zinc-600">Tên Tab bên phải</label>
                <input
                  required
                  value={form.tabLabel}
                  onChange={(e) => setForm({ ...form, tabLabel: e.target.value })}
                  placeholder="VD: KHÔNG GIAN HIỆN ĐẠI"
                  className="mt-1 w-full border border-[#E4E4E7] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-bold text-zinc-600">Nguồn dữ liệu Cột Giữa</label>
                <select
                  value={form.dataSource}
                  onChange={(e) => setForm({ ...form, dataSource: e.target.value as DataSource })}
                  className="mt-1 w-full border border-[#E4E4E7] bg-white px-3 py-2"
                >
                  <option value="BRANCHES">BRANCHES (Chi nhánh thật)</option>
                  <option value="PLANS">PLANS (Gói tập thật)</option>
                  <option value="TRAINERS">TRAINERS (Đội ngũ HLV thật)</option>
                  <option value="CLASSES">CLASSES (Lịch lớp học thật)</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-zinc-600">Tiêu đề dòng trắng</label>
                <input
                  required
                  value={form.headlineWhite}
                  onChange={(e) => setForm({ ...form, headlineWhite: e.target.value })}
                  className="mt-1 w-full border border-[#E4E4E7] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-bold text-zinc-600">Tiêu đề dòng cam (#FF5500)</label>
                <input
                  required
                  value={form.headlineOrange}
                  onChange={(e) => setForm({ ...form, headlineOrange: e.target.value })}
                  className="mt-1 w-full border border-[#E4E4E7] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-bold text-zinc-600">Nhãn nút CTA &amp; Link</label>
                <div className="mt-1 grid grid-cols-2 gap-2">
                  <input
                    value={form.ctaLabel}
                    onChange={(e) => setForm({ ...form, ctaLabel: e.target.value })}
                    className="border border-[#E4E4E7] px-2.5 py-2"
                  />
                  <input
                    value={form.ctaHref}
                    onChange={(e) => setForm({ ...form, ctaHref: e.target.value })}
                    className="border border-[#E4E4E7] px-2.5 py-2 font-mono"
                  />
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-bold text-zinc-600">
                  Ảnh Banner (Tải trực tiếp từ máy ≤ 2MB hoặc nhập URL)
                </label>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <input
                    value={form.imageUrl}
                    onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
                    placeholder="/images/banners/01-space.jpg hoặc https://..."
                    className="min-w-0 flex-1 border border-[#E4E4E7] px-3 py-2 font-mono"
                  />
                  <label className="inline-flex cursor-pointer items-center gap-1.5 bg-[#0A0A0A] px-3.5 py-2 text-[11px] font-extrabold uppercase text-white transition hover:bg-[#FF5500]">
                    <Upload className="h-3.5 w-3.5" />
                    <span>{uploadingImage ? 'ĐANG TẢI...' : 'TẢI ẢNH TỪ MÁY'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={uploadingImage}
                      onChange={(e) => void handleBannerFileUpload(e)}
                      className="hidden"
                    />
                  </label>
                </div>
                {form.imageUrl && (
                  <div className="mt-2 flex items-center gap-3 border border-[#E4E4E7] bg-[#F5F5F7] p-2">
                    <img
                      src={form.imageUrl}
                      alt="Xem trước Banner"
                      loading="lazy"
                      decoding="async"
                      className="h-12 w-24 border border-[#0A0A0A] object-cover"
                    />
                    <span className="truncate font-mono text-[10px] text-zinc-600">
                      {form.imageUrl}
                    </span>
                  </div>
                )}
              </div>
              <div>
                <label className="block font-bold text-zinc-600">Tiêu chí load dữ liệu</label>
                <select
                  value={form.sortMode}
                  onChange={(e) => setForm({ ...form, sortMode: e.target.value as SortMode })}
                  className="mt-1 w-full border border-[#E4E4E7] bg-white px-3 py-2"
                >
                  <option value="ADMIN_SETUP">Do Admin setup</option>
                  <option value="TOP_POPULAR">Tỷ lệ đăng ký cao nhất</option>
                </select>
              </div>
              <div className="sm:col-span-3">
                <label className="block font-bold text-zinc-600">Mô tả ngắn</label>
                <textarea
                  required
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="mt-1 w-full border border-[#E4E4E7] px-3 py-2"
                />
              </div>
            </div>
            <div className="mt-4 flex items-center gap-3">
              <button
                type="submit"
                className="bg-[#0A0A0A] px-5 py-2.5 text-xs font-extrabold uppercase text-white hover:bg-[#FF5500]"
              >
                LƯU BANNER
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
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E4E4E7] bg-[#F5F5F7] font-bold uppercase text-zinc-600">
                <tr>
                  <th className="whitespace-nowrap px-5 py-3">STT</th>
                  <th className="whitespace-nowrap px-5 py-3">TAB BÊN PHẢI</th>
                  <th className="whitespace-nowrap px-5 py-3">TIÊU ĐỀ HERO</th>
                  <th className="whitespace-nowrap px-5 py-3">NGUỒN DỮ LIỆU</th>
                  <th className="whitespace-nowrap px-5 py-3">TIÊU CHÍ LOAD</th>
                  <th className="whitespace-nowrap px-5 py-3">TRẠNG THÁI</th>
                  <th className="sticky right-0 z-10 whitespace-nowrap bg-[#F5F5F7] px-5 py-3 text-right">
                    THAO TÁC
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7]">
                {banners.map((b) => (
                  <tr key={b.id} className="group hover:bg-[#F5F5F7]/60">
                    <td className="whitespace-nowrap px-5 py-3.5 font-mono font-bold text-[#FF5500]">
                      {String(b.sortOrder).padStart(2, '0')}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 font-bold uppercase">{b.tabLabel}</td>
                    <td className="min-w-[200px] max-w-[300px] px-5 py-3.5">
                      <span className="font-bold">{b.headlineWhite}</span>{' '}
                      <span className="font-bold text-[#FF5500]">{b.headlineOrange}</span>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 font-mono text-[11px]">{b.dataSource}</td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-[11px] font-bold">
                      {b.sortMode === 'TOP_POPULAR' ? 'Tỷ lệ đăng ký cao nhất' : 'Do Admin setup'}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      <button
                        type="button"
                        onClick={() => void toggleActive(b)}
                        className={`inline-flex whitespace-nowrap px-2.5 py-1 text-[10px] font-extrabold uppercase text-white ${
                          b.isActive ? 'bg-[#16A34A]' : 'bg-zinc-500'
                        }`}
                      >
                        {b.isActive ? 'ĐANG HIỆN' : 'ĐANG ẨN'}
                      </button>
                    </td>
                    <td className="sticky right-0 whitespace-nowrap bg-white px-5 py-3.5 text-right shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.06)] group-hover:bg-[#F5F5F7]/60">
                      <div className="inline-flex flex-nowrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEdit(b)}
                          className="inline-flex h-8 w-8 items-center justify-center border border-[#0A0A0A] bg-white text-[#0A0A0A] transition hover:bg-[#0A0A0A] hover:text-white"
                          title="Chỉnh sửa banner"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(b)}
                          className="inline-flex h-8 w-8 items-center justify-center border border-[#DC2626] bg-white text-[#DC2626] transition hover:bg-[#DC2626] hover:text-white"
                          title="Khóa / Ẩn slide banner"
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
        title="KHÓA / ẨN SLIDE BANNER TRANG CHỦ"
        targetName={deleteTarget ? `${deleteTarget.tabLabel} — ${deleteTarget.headlineWhite}` : ''}
        description="Hệ thống chỉ khóa mềm và giữ lại tối thiểu 1 Banner đang hiển thị để đảm bảo giao diện Trang chủ luôn đầy đủ nội dung."
        confirmLabel="XÁC NHẬN KHÓA BANNER"
        presetReasons={[
          'Chiến dịch truyền thông / ưu đãi trên banner đã kết thúc',
          'Thay thế bằng bộ hình ảnh Studio mới',
          'Điều chỉnh bố cục nội dung hiển thị Trang chủ',
        ]}
        loading={deleteBusy}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDeleteBanner}
      />
    </div>
  );
}
