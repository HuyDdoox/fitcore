'use client';

import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, ChevronDown, ChevronUp, Search, UserX } from 'lucide-react';
import type { ApiResponse } from '@gympilot/shared';
import { apiClient } from '@/lib/api';
import { LuxuryStageEntrance } from '@/components/ui/ScrollRevealSection';
import { toast } from '@/lib/toast';

interface RosterMember {
  bookingId: string;
  memberId: string;
  memberName: string;
  memberEmail: string;
  memberPhone: string | null;
  status: 'BOOKED' | 'WAITLISTED' | 'ATTENDED' | 'NO_SHOW' | 'CANCELLED';
  waitlistPosition: number | null;
}

interface TrainerSession {
  id: string;
  branchName: string;
  className: string;
  category: string;
  room: string;
  trainerName: string;
  startsAt: string;
  endsAt: string;
  capacity: number;
  bookedCount: number;
  status: string;
  roster: RosterMember[];
}

const BOOKING_BADGE: Record<string, { label: string; cls: string }> = {
  BOOKED: { label: 'ĐÃ ĐẶT CHỖ', cls: 'bg-[#0A0A0A] text-white' },
  WAITLISTED: { label: 'HÀNG CHỜ', cls: 'bg-zinc-200 text-zinc-700' },
  ATTENDED: { label: 'CÓ MẶT', cls: 'bg-[#16A34A] text-white' },
  NO_SHOW: { label: 'VẮNG MẶT', cls: 'bg-[#DC2626] text-white' },
};

export default function TrainerClassesPage() {
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [markingId, setMarkingId] = useState<string | null>(null);

  const { data: sessions = [], isLoading, refetch } = useQuery({
    queryKey: ['trainer-sessions'],
    queryFn: async () => {
      const res = await apiClient.get<ApiResponse<TrainerSession[]>>('/trainer/sessions');
      return res.data.success ? res.data.data : [];
    },
    retry: false,
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter(
      (s) =>
        s.className.toLowerCase().includes(q) ||
        s.room.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q)
    );
  }, [sessions, search]);

  const handleMarkAttendance = async (bookingId: string, status: 'ATTENDED' | 'NO_SHOW', name: string) => {
    setMarkingId(bookingId);
    try {
      await apiClient.patch(`/classes/bookings/${bookingId}/attendance`, { status });
      toast.success(
        status === 'ATTENDED' ? 'Đã điểm danh CÓ MẶT' : 'Đã ghi nhận VẮNG MẶT',
        `Học viên ${name} đã được cập nhật trạng thái.`
      );
      await refetch();
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể cập nhật điểm danh.';
      toast.error('Điểm danh thất bại', msg);
    } finally {
      setMarkingId(null);
    }
  };

  return (
    <div className="flex flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E4E4E7] bg-white px-6 py-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            TRAINER PORTAL / LỚP HỌC &amp; ĐIỂM DANH
          </p>
          <h1 className="text-2xl font-extrabold uppercase tracking-tight">
            LỊCH DẠY &amp; ROSTER HỌC VIÊN
          </h1>
        </div>
        <div className="relative text-xs">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm lớp, phòng, bộ môn..."
            className="w-56 border border-[#E4E4E7] bg-[#F5F5F7] py-2 pl-9 pr-3 outline-none focus:border-[#FF5500]"
          />
        </div>
      </header>

      <main className="space-y-4 p-6">
        <LuxuryStageEntrance className="space-y-4">
        {isLoading ? (
          <div className="border border-[#E4E4E7] bg-white p-8 text-center text-xs font-bold uppercase tracking-widest text-zinc-400">
            ĐANG TẢI DANH SÁCH LỚP PHỤ TRÁCH...
          </div>
        ) : filtered.length === 0 ? (
          <div className="border border-[#E4E4E7] bg-white p-10 text-center text-xs text-zinc-500">
            Không có lớp học nào được phân công phù hợp với bộ lọc.
          </div>
        ) : (
          filtered.map((s) => {
            const isOpen = expandedId === s.id || filtered.length === 1;
            const attendedCount = s.roster.filter((r) => r.status === 'ATTENDED').length;
            const noShowCount = s.roster.filter((r) => r.status === 'NO_SHOW').length;

            return (
              <div key={s.id} className="border border-[#E4E4E7] bg-white">
                <button
                  type="button"
                  onClick={() => setExpandedId(expandedId === s.id ? null : s.id)}
                  className="flex w-full flex-wrap items-center justify-between gap-4 p-5 text-left transition hover:bg-[#F5F5F7]/60"
                >
                  <div className="flex items-center gap-4">
                    <div className="flex h-14 w-24 shrink-0 items-center justify-center bg-[#0A0A0A] px-2 text-center text-xs font-extrabold uppercase text-[#FF5500]">
                      {s.category}
                    </div>
                    <div>
                      <p className="text-base font-extrabold uppercase tracking-tight">
                        {s.className}
                      </p>
                      <p className="mt-0.5 text-xs text-zinc-500">
                        {new Date(s.startsAt).toLocaleString('vi-VN')} • {s.room} • {s.branchName}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 text-xs">
                    <div className="text-right font-mono">
                      <p className="font-extrabold">
                        Sĩ số: {s.roster.length}/{s.capacity}
                      </p>
                      <p className="text-[11px] text-zinc-500">
                        Có mặt: <strong className="text-[#16A34A]">{attendedCount}</strong> • Vắng:{' '}
                        <strong className="text-[#DC2626]">{noShowCount}</strong>
                      </p>
                    </div>
                    {isOpen ? (
                      <ChevronUp className="h-5 w-5 text-zinc-500" />
                    ) : (
                      <ChevronDown className="h-5 w-5 text-zinc-500" />
                    )}
                  </div>
                </button>

                {isOpen && (
                  <div className="border-t border-[#E4E4E7] bg-[#F5F5F7]/50 p-5">
                    <p className="mb-3 text-[11px] font-extrabold uppercase tracking-wider text-zinc-500">
                      DANH SÁCH HỌC VIÊN ĐÃ ĐẶT LỚP ({s.roster.length})
                    </p>
                    {s.roster.length === 0 ? (
                      <p className="border border-[#E4E4E7] bg-white p-4 text-xs text-zinc-500">
                        Chưa có học viên nào đăng ký buổi học này.
                      </p>
                    ) : (
                      <div className="divide-y divide-[#E4E4E7] border border-[#E4E4E7] bg-white">
                        {s.roster.map((r) => {
                          const badge = BOOKING_BADGE[r.status] ?? {
                            label: r.status,
                            cls: 'bg-zinc-200 text-zinc-700',
                          };
                          return (
                            <div
                              key={r.bookingId}
                              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                            >
                              <div>
                                <p className="text-sm font-bold">{r.memberName}</p>
                                <p className="text-xs text-zinc-500">
                                  {r.memberEmail}
                                  {r.memberPhone ? ` • ${r.memberPhone}` : ''}
                                  {r.waitlistPosition ? ` • Chờ #${r.waitlistPosition}` : ''}
                                </p>
                              </div>

                              <div className="flex items-center gap-2">
                                <span
                                  className={`px-2.5 py-1 text-[10px] font-extrabold uppercase ${badge.cls}`}
                                >
                                  {badge.label}
                                </span>
                                {r.status !== 'WAITLISTED' && (
                                  <>
                                    <button
                                      type="button"
                                      disabled={markingId === r.bookingId || r.status === 'ATTENDED'}
                                      onClick={() =>
                                        void handleMarkAttendance(r.bookingId, 'ATTENDED', r.memberName)
                                      }
                                      className="inline-flex items-center gap-1 bg-[#16A34A] px-3 py-1.5 text-[11px] font-extrabold uppercase text-white transition hover:bg-[#15803D] disabled:opacity-40"
                                    >
                                      <Check className="h-3.5 w-3.5" /> CÓ MẶT
                                    </button>
                                    <button
                                      type="button"
                                      disabled={markingId === r.bookingId || r.status === 'NO_SHOW'}
                                      onClick={() =>
                                        void handleMarkAttendance(r.bookingId, 'NO_SHOW', r.memberName)
                                      }
                                      className="inline-flex items-center gap-1 border border-[#DC2626] px-3 py-1.5 text-[11px] font-extrabold uppercase text-[#DC2626] transition hover:bg-[#DC2626] hover:text-white disabled:opacity-40"
                                    >
                                      <UserX className="h-3.5 w-3.5" /> VẮNG
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
        </LuxuryStageEntrance>
      </main>
    </div>
  );
}
