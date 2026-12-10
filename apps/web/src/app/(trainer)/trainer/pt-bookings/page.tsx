'use client';

import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, CheckCircle2, Search, X } from 'lucide-react';
import type { ApiResponse } from '@gympilot/shared';
import { apiClient } from '@/lib/api';
import { LuxuryStageEntrance } from '@/components/ui/ScrollRevealSection';
import { toast } from '@/lib/toast';

interface TrainerPtItem {
  id: string;
  memberId: string;
  memberName: string;
  memberEmail: string;
  memberPhone: string | null;
  memberHealthNotes: string | null;
  branchName: string;
  scheduledAt: string;
  durationMin: number;
  note: string | null;
  status: 'PENDING' | 'CONFIRMED' | 'COMPLETED' | 'CANCELLED';
}

const STATUS_BADGE: Record<TrainerPtItem['status'], { label: string; cls: string }> = {
  PENDING: { label: 'CHỜ DUYỆT', cls: 'bg-[#FF5500] text-white' },
  CONFIRMED: { label: 'ĐÃ XÁC NHẬN', cls: 'bg-[#16A34A] text-white' },
  COMPLETED: { label: 'HOÀN THÀNH', cls: 'bg-[#0A0A0A] text-white' },
  CANCELLED: { label: 'ĐÃ HỦY', cls: 'bg-zinc-200 text-zinc-600' },
};

export default function TrainerPtBookingsPage() {
  const queryClient = useQueryClient();
  const [statusTab, setStatusTab] = useState<'ALL' | TrainerPtItem['status']>('ALL');
  const [search, setSearch] = useState('');
  const [modalAction, setModalAction] = useState<{
    booking: TrainerPtItem;
    nextStatus: 'COMPLETED' | 'CANCELLED';
  } | null>(null);
  const [actionNote, setActionNote] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const { data: rows = [], isLoading, refetch } = useQuery({
    queryKey: ['trainer-pt-bookings'],
    queryFn: async () => {
      const res = await apiClient.get<ApiResponse<TrainerPtItem[]>>('/trainer/pt-bookings');
      return res.data.success ? res.data.data : [];
    },
    retry: false,
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      const matchTab = statusTab === 'ALL' || r.status === statusTab;
      const matchSearch =
        !q ||
        r.memberName.toLowerCase().includes(q) ||
        (r.memberPhone ?? '').toLowerCase().includes(q) ||
        (r.note ?? '').toLowerCase().includes(q);
      return matchTab && matchSearch;
    });
  }, [rows, statusTab, search]);

  const updateStatus = async (
    id: string,
    status: 'CONFIRMED' | 'COMPLETED' | 'CANCELLED',
    note?: string
  ) => {
    const previous = queryClient.getQueryData<TrainerPtItem[]>(['trainer-pt-bookings']);
    setBusyId(id);
    setModalAction(null);
    setActionNote('');
    queryClient.setQueryData<TrainerPtItem[]>(['trainer-pt-bookings'], (prev) =>
      (prev ?? []).map((row) =>
        row.id === id
          ? { ...row, status, note: note?.trim() ? note.trim() : row.note }
          : row
      )
    );
    try {
      await apiClient.patch(`/trainer/pt-bookings/${id}/status`, {
        status,
        note: note?.trim() || undefined,
      });
      const label =
        status === 'CONFIRMED'
          ? 'Đã xác nhận lịch hẹn PT!'
          : status === 'COMPLETED'
            ? 'Đã đánh dấu hoàn thành buổi tập!'
            : 'Đã hủy lịch hẹn PT';
      toast.success(label, 'Thông báo đã được gửi tự động tới học viên.');
      void refetch();
    } catch (err) {
      if (previous) queryClient.setQueryData(['trainer-pt-bookings'], previous);
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể cập nhật trạng thái lịch hẹn PT.';
      toast.error('Thao tác thất bại', msg);
    } finally {
      setBusyId(null);
    }
  };

  const count = (st: TrainerPtItem['status']) => rows.filter((r) => r.status === st).length;

  return (
    <div className="flex flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E4E4E7] bg-white px-6 py-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            TRAINER PORTAL / QUẢN LÝ LỊCH HẸN PT 1:1
          </p>
          <h1 className="text-2xl font-extrabold uppercase tracking-tight">
            LỊCH HẸN HUẤN LUYỆN 1:1
          </h1>
        </div>
        <div className="relative text-xs">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm học viên, SĐT..."
            className="w-56 border border-[#E4E4E7] bg-[#F5F5F7] py-2 pl-9 pr-3 outline-none focus:border-[#FF5500]"
          />
        </div>
      </header>

      <main className="space-y-5 p-6">
        <LuxuryStageEntrance className="space-y-5">
        <div className="flex flex-wrap gap-2 text-xs font-bold uppercase tracking-wider">
          {(
            [
              ['ALL', `TẤT CẢ (${rows.length})`],
              ['PENDING', `CHỜ DUYỆT (${count('PENDING')})`],
              ['CONFIRMED', `ĐÃ XÁC NHẬN (${count('CONFIRMED')})`],
              ['COMPLETED', `HOÀN THÀNH (${count('COMPLETED')})`],
              ['CANCELLED', `ĐÃ HỦY (${count('CANCELLED')})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setStatusTab(id)}
              className={`border px-4 py-2 transition ${
                statusTab === id
                  ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white'
                  : 'border-[#E4E4E7] bg-white text-zinc-700 hover:border-[#0A0A0A]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="divide-y divide-[#E4E4E7] border border-[#E4E4E7] bg-white">
          {isLoading ? (
            <div className="p-8 text-center text-xs font-bold uppercase tracking-widest text-zinc-400">
              ĐANG TẢI DANH SÁCH LỊCH PT 1:1...
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-10 text-center text-xs text-zinc-500">
              Chưa có lịch hẹn PT 1:1 nào ở trạng thái này.
            </div>
          ) : (
            filtered.map((pt) => {
              const badge = STATUS_BADGE[pt.status];
              return (
                <div
                  key={pt.id}
                  className="flex flex-wrap items-center justify-between gap-4 p-5"
                >
                  <div className="max-w-xl">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`px-2 py-0.5 text-[10px] font-extrabold uppercase ${badge.cls}`}>
                        {badge.label}
                      </span>
                      <p className="text-sm font-extrabold uppercase">{pt.memberName}</p>
                      <span className="font-mono text-xs text-zinc-500">
                        • {pt.durationMin} phút
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-zinc-600">
                      {new Date(pt.scheduledAt).toLocaleString('vi-VN')} • {pt.branchName}
                      {pt.memberPhone ? ` • SĐT: ${pt.memberPhone}` : ''}
                    </p>
                    {pt.memberHealthNotes && (
                      <p className="mt-1 text-xs text-[#FF5500]">
                        Lưu ý sức khỏe: {pt.memberHealthNotes}
                      </p>
                    )}
                    {pt.note && (
                      <p className="mt-1 text-xs italic text-zinc-500">Ghi chú: {pt.note}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {pt.status === 'PENDING' && (
                      <>
                        <button
                          type="button"
                          disabled={busyId === pt.id}
                          onClick={() => void updateStatus(pt.id, 'CONFIRMED')}
                          className="inline-flex items-center gap-1.5 bg-[#16A34A] px-4 py-2 text-xs font-extrabold uppercase text-white transition hover:bg-[#15803D] disabled:opacity-50"
                        >
                          <Check className="h-3.5 w-3.5" /> XÁC NHẬN
                        </button>
                        <button
                          type="button"
                          disabled={busyId === pt.id}
                          onClick={() => {
                            setActionNote('');
                            setModalAction({ booking: pt, nextStatus: 'CANCELLED' });
                          }}
                          className="inline-flex items-center gap-1.5 border border-[#0A0A0A] px-3.5 py-2 text-xs font-bold uppercase transition hover:bg-[#0A0A0A] hover:text-white disabled:opacity-50"
                        >
                          <X className="h-3.5 w-3.5" /> TỪ CHỐI
                        </button>
                      </>
                    )}

                    {pt.status === 'CONFIRMED' && (
                      <>
                        <button
                          type="button"
                          disabled={busyId === pt.id}
                          onClick={() => {
                            setActionNote('');
                            setModalAction({ booking: pt, nextStatus: 'COMPLETED' });
                          }}
                          className="inline-flex items-center gap-1.5 bg-[#FF5500] px-4 py-2 text-xs font-extrabold uppercase text-white transition hover:bg-[#E04B00] disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> HOÀN THÀNH BUỔI
                        </button>
                        <button
                          type="button"
                          disabled={busyId === pt.id}
                          onClick={() => {
                            setActionNote('');
                            setModalAction({ booking: pt, nextStatus: 'CANCELLED' });
                          }}
                          className="inline-flex items-center gap-1.5 border border-[#DC2626] px-3.5 py-2 text-xs font-bold uppercase text-[#DC2626] transition hover:bg-[#DC2626] hover:text-white disabled:opacity-50"
                        >
                          HỦY LỊCH
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
        </LuxuryStageEntrance>
      </main>

      {/* Sharp 0px Modal for Completion / Cancellation Note */}
      {modalAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md border border-[#0A0A0A] bg-white">
            <div className="flex items-center justify-between bg-[#0A0A0A] px-5 py-4 text-white">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-[#FF5500]">
                  {modalAction.nextStatus === 'COMPLETED'
                    ? 'HOÀN THÀNH BUỔI TẬP PT'
                    : 'HỦY / TỪ CHỐI LỊCH HẸN'}
                </p>
                <h3 className="text-base font-extrabold uppercase">
                  {modalAction.booking.memberName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalAction(null)}
                aria-label="Đóng"
                className="flex h-8 w-8 items-center justify-center border border-[#262626] text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void updateStatus(modalAction.booking.id, modalAction.nextStatus, actionNote);
              }}
              className="space-y-4 p-5 text-xs"
            >
              <div>
                <label className="mb-1.5 block font-bold uppercase text-zinc-600">
                  {modalAction.nextStatus === 'COMPLETED'
                    ? 'Ghi chú kết quả & dặn dò sau buổi tập'
                    : 'Lý do từ chối / hủy lịch (gửi cho học viên)'}
                </label>
                <textarea
                  rows={3}
                  value={actionNote}
                  onChange={(e) => setActionNote(e.target.value)}
                  placeholder={
                    modalAction.nextStatus === 'COMPLETED'
                      ? 'VD: Hoàn thành 4x8 Squat 60kg, form ổn định, buổi sau tăng tạ nhẹ...'
                      : 'VD: Trùng lịch huấn luyện khác, mời học viên dời sang 18:30...'
                  }
                  className="w-full border border-[#E4E4E7] p-3 text-sm outline-none focus:border-[#0A0A0A]"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalAction(null)}
                  className="border border-[#E4E4E7] px-4 py-2.5 font-bold uppercase text-zinc-600"
                >
                  ĐÓNG
                </button>
                <button
                  type="submit"
                  disabled={busyId === modalAction.booking.id}
                  className={`px-5 py-2.5 font-extrabold uppercase text-white disabled:opacity-50 ${
                    modalAction.nextStatus === 'COMPLETED'
                      ? 'bg-[#FF5500] hover:bg-[#E04B00]'
                      : 'bg-[#DC2626] hover:bg-red-700'
                  }`}
                >
                  {busyId === modalAction.booking.id ? 'ĐANG LƯU...' : 'XÁC NHẬN'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
