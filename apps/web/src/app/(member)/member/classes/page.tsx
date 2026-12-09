'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, User } from 'lucide-react';
import type { ApiResponse } from '@gympilot/shared';
import { NotificationBell } from '@/components/notifications/NotificationBell';
import { FitTag } from '@/components/ui/FitTag';
import { apiClient } from '@/lib/api';
import { toast } from '@/lib/toast';

interface ApiSession {
  id: string;
  branchId: string;
  category: string;
  name: string;
  description?: string | null;
  imageUrl?: string | null;
  room: string;
  trainerName: string;
  startsAt: string;
  endsAt: string;
  capacity: number;
  bookedCount: number;
}

interface ApiMyBooking {
  id: string;
  sessionId: string;
  status: string;
  waitlistPosition: number | null;
}

type TimeSlotFilter = 'ALL' | 'MORNING' | 'NOON' | 'EVENING';

interface UiClass {
  id: string;
  cat: string;
  dayKey: string;
  hourVn: number;
  dateLabel: string;
  time: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  room: string;
  trainer: string;
  left: number;
  cap: number;
}

function toVnDayKey(isoOrMs: string | number): string {
  const ms = typeof isoOrMs === 'number' ? isoOrMs : new Date(isoOrMs).getTime();
  const vn = new Date(ms + 7 * 3_600_000);
  const y = vn.getUTCFullYear();
  const m = String(vn.getUTCMonth() + 1).padStart(2, '0');
  const d = String(vn.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toVnHour(iso: string): number {
  const ms = new Date(iso).getTime();
  return new Date(ms + 7 * 3_600_000).getUTCHours();
}

function fmtTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function fmtDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
  });
}

export default function MemberClassesPage() {
  const queryClient = useQueryClient();
  const [cat, setCat] = useState('TẤT CẢ');
  const [dayFilter, setDayFilter] = useState('ALL');
  const [slotFilter, setSlotFilter] = useState<TimeSlotFilter>('ALL');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const {
    data: sessions = [],
    isLoading: loadingSessions,
    refetch: refetchSessions,
  } = useQuery({
    queryKey: ['class-sessions'],
    queryFn: async () => {
      const res = await apiClient.get<ApiResponse<ApiSession[]>>('/classes/sessions');
      if (!res.data.success) return [];
      return res.data.data.map<UiClass>((s) => ({
        id: s.id,
        cat: s.category.toUpperCase(),
        dayKey: toVnDayKey(s.startsAt),
        hourVn: toVnHour(s.startsAt),
        dateLabel: fmtDate(s.startsAt),
        time: `${fmtTime(s.startsAt)} – ${fmtTime(s.endsAt)}`,
        name: s.name,
        description: s.description ?? null,
        imageUrl: s.imageUrl ?? null,
        room: s.room,
        trainer: s.trainerName,
        left: Math.max(0, s.capacity - s.bookedCount),
        cap: s.capacity,
      }));
    },
    retry: false,
  });

  const { data: myBookings = [], refetch: refetchMyBookings } = useQuery({
    queryKey: ['class-my-bookings'],
    queryFn: async () => {
      const res = await apiClient.get<ApiResponse<ApiMyBooking[]>>('/classes/my-bookings');
      return res.data.success ? res.data.data : [];
    },
    retry: false,
  });

  const bookedMap = useMemo(() => {
    const map: Record<string, { bookingId: string; status: string; waitlistPosition: number | null }> = {};
    for (const b of myBookings) {
      map[b.sessionId] = {
        bookingId: b.id,
        status: b.status,
        waitlistPosition: b.waitlistPosition,
      };
    }
    return map;
  }, [myBookings]);

  const categories = useMemo(() => {
    const set = new Set<string>(['TẤT CẢ']);
    for (const s of sessions) set.add(s.cat);
    return Array.from(set);
  }, [sessions]);

  const dayTabs = useMemo(() => {
    const todayKey = toVnDayKey(Date.now());
    const tomorrowKey = toVnDayKey(Date.now() + 86_400_000);
    const seen = new Map<string, string>();
    for (const s of sessions) {
      if (!seen.has(s.dayKey)) {
        const label =
          s.dayKey === todayKey
            ? 'HÔM NAY'
            : s.dayKey === tomorrowKey
              ? 'NGÀY MAI'
              : s.dateLabel.toUpperCase();
        seen.set(s.dayKey, label);
      }
    }
    return [
      { key: 'ALL', label: `7 NGÀY TỚI (${sessions.length})` },
      ...Array.from(seen.entries())
        .slice(0, 7)
        .map(([key, label]) => ({ key, label })),
    ];
  }, [sessions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sessions.filter((c) => {
      const matchCat = cat === 'TẤT CẢ' || c.cat === cat;
      const matchDay = dayFilter === 'ALL' || c.dayKey === dayFilter;
      const matchSlot =
        slotFilter === 'ALL' ||
        (slotFilter === 'MORNING' && c.hourVn < 11) ||
        (slotFilter === 'NOON' && c.hourVn >= 11 && c.hourVn < 15) ||
        (slotFilter === 'EVENING' && c.hourVn >= 15);
      const matchSearch =
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.trainer.toLowerCase().includes(q) ||
        c.room.toLowerCase().includes(q);
      return matchCat && matchDay && matchSlot && matchSearch;
    });
  }, [sessions, cat, dayFilter, slotFilter, search]);

  const handleBookOrCancel = async (cls: UiClass) => {
    const existing = bookedMap[cls.id];
    const prevSessions = queryClient.getQueryData<UiClass[]>(['class-sessions']);
    const prevMyBookings = queryClient.getQueryData<ApiMyBooking[]>(['class-my-bookings']);

    setBusyId(cls.id);
    if (existing) {
      // Optimistic 0ms cancel
      queryClient.setQueryData<ApiMyBooking[]>(['class-my-bookings'], (prev) =>
        (prev ?? []).filter((b) => b.sessionId !== cls.id)
      );
      queryClient.setQueryData<UiClass[]>(['class-sessions'], (prev) =>
        (prev ?? []).map((item) =>
          item.id === cls.id ? { ...item, left: Math.min(item.cap, item.left + 1) } : item
        )
      );
    } else {
      // Optimistic 0ms book
      const optimisticStatus = cls.left > 0 ? 'BOOKED' : 'WAITLISTED';
      queryClient.setQueryData<ApiMyBooking[]>(['class-my-bookings'], (prev) => [
        ...(prev ?? []),
        {
          id: `optimistic_${cls.id}`,
          sessionId: cls.id,
          status: optimisticStatus,
          waitlistPosition: optimisticStatus === 'WAITLISTED' ? 1 : null,
        },
      ]);
      if (cls.left > 0) {
        queryClient.setQueryData<UiClass[]>(['class-sessions'], (prev) =>
          (prev ?? []).map((item) =>
            item.id === cls.id ? { ...item, left: Math.max(0, item.left - 1) } : item
          )
        );
      }
    }

    try {
      if (existing) {
        await apiClient.patch(`/classes/bookings/${existing.bookingId}/cancel`);
        toast.success('Đã hủy đặt lớp', `Hủy thành công lớp ${cls.name}.`);
      } else {
        const res = await apiClient.post<ApiResponse<{ id: string; status: string }>>(
          `/classes/sessions/${cls.id}/book`
        );
        if (res.data.success) {
          const created = res.data.data;
          if (created.status === 'WAITLISTED') {
            toast.info('Đã vào danh sách chờ', `Lớp ${cls.name} hiện đã đầy — bạn đã vào hàng đợi ưu tiên.`);
          } else {
            toast.success('Đặt lớp thành công!', `Hẹn gặp bạn tại lớp ${cls.name} (${cls.room}).`);
          }
        }
      }
      void Promise.all([refetchSessions(), refetchMyBookings()]);
    } catch (err) {
      if (prevSessions) queryClient.setQueryData(['class-sessions'], prevSessions);
      if (prevMyBookings) queryClient.setQueryData(['class-my-bookings'], prevMyBookings);
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể thực hiện thao tác đặt/hủy lớp.';
      toast.error('Thao tác thất bại', msg);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="flex flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b-2 border-[#0A0A0A] bg-white px-6 py-4">
        <div>
          <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#B53800]">
            MEMBER PORTAL / LỊCH LỚP HỌC
          </p>
          <h1 className="text-2xl font-extrabold uppercase tracking-tight text-[#0A0A0A]">LỊCH HỌC &amp; ĐẶT LỚP</h1>
        </div>
        <div className="flex items-center gap-2.5 text-xs">
          <span className="hidden border border-slate-300 bg-[#E8ECF2] px-3 py-2 font-bold uppercase text-slate-800 sm:inline-block">
            FITCORE QUẬN 1
          </span>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm lớp, HLV, phòng..."
              className="w-52 border border-slate-300 bg-[#F8FAFC] py-2 pl-9 pr-3 outline-none focus:border-[#FF5500]"
            />
          </div>
          <NotificationBell variant="light" viewport="desktop-only" />
          <Link
            href="/member/profile"
            aria-label="Hồ sơ cá nhân"
            className="flex h-9 w-9 items-center justify-center bg-[#0A0A0A] text-white transition hover:bg-[#FF5500]"
          >
            <User className="h-4 w-4" />
          </Link>
        </div>
      </header>

      <main className="space-y-5 p-6">
        {/* Free-Gym Notice Banner */}
        <div className="flex flex-wrap items-center justify-between gap-3 border border-[#0A0A0A] border-l-[4px] border-l-[#16A34A] bg-white px-5 py-3.5 text-xs">
          <p className="text-zinc-700">
            <strong className="uppercase text-[#0A0A0A]">TẬP TỰ DO KHÔNG CẦN ĐẶT LỚP:</strong> Khi
            đã có gói Hội viên, bạn có thể quét thẻ QR tại quầy để tập tự do khu máy &amp; tạ bất cứ
            lúc nào. Đặt lớp nhóm bên dưới là quyền lợi cộng thêm hoàn toàn linh hoạt.
          </p>
          <Link
            href="/member/profile"
            className="shrink-0 bg-[#0A0A0A] px-3.5 py-2 text-[11px] font-extrabold uppercase text-white hover:bg-[#FF5500] hover:text-[#0A0A0A]"
          >
            MỞ THẺ QR TẬP TỰ DO →
          </Link>
        </div>

        {/* Multi-layer Filter Bar: Category + Day + Time-of-Day */}
        <div className="space-y-3 border border-[#E4E4E7] bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2 text-xs font-bold uppercase tracking-wider">
              {categories.map((tab) => (
                <button
                  key={tab}
                  type="button"
                  data-active={cat === tab ? 'true' : undefined}
                  aria-pressed={cat === tab}
                  onClick={() => setCat(tab)}
                  className={`border px-3.5 py-2 transition ${
                    cat === tab
                      ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white'
                      : 'border-[#E4E4E7] bg-white text-zinc-700 hover:border-[#0A0A0A]'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-zinc-600">
              <span>
                Hiển thị <strong className="text-[#0A0A0A]">{filtered.length}/{sessions.length}</strong> ca
              </span>
              <span>•</span>
              <span>
                Đang giữ chỗ: <strong className="text-[#0A0A0A]">{myBookings.length}</strong> lớp
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E4E4E7] pt-3">
            <div className="flex flex-wrap gap-2 text-[11px] font-extrabold uppercase tracking-wider">
              {dayTabs.map((d) => (
                <button
                  key={d.key}
                  type="button"
                  data-active={dayFilter === d.key ? 'true' : undefined}
                  aria-pressed={dayFilter === d.key}
                  onClick={() => setDayFilter(d.key)}
                  className={`border px-3 py-1.5 transition ${
                    dayFilter === d.key
                      ? 'border-[#FF5500] bg-[#FF5500] text-[#0A0A0A]'
                      : 'border-[#E4E4E7] bg-[#F5F5F7] text-zinc-700 hover:border-[#0A0A0A]'
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-2 text-[11px] font-extrabold uppercase tracking-wider">
              {(
                [
                  ['ALL', 'MỌI KHUNG GIỜ'],
                  ['MORNING', 'SÁNG (05h–11h)'],
                  ['NOON', 'TRƯA (11h–15h)'],
                  ['EVENING', 'CHIỀU & TỐI (15h–22h)'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  data-active={slotFilter === key ? 'true' : undefined}
                  aria-pressed={slotFilter === key}
                  onClick={() => setSlotFilter(key)}
                  className={`border px-3 py-1.5 transition ${
                    slotFilter === key
                      ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white'
                      : 'border-[#E4E4E7] bg-white text-zinc-700 hover:border-[#0A0A0A]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="divide-y divide-[#E4E4E7] border border-[#E4E4E7] bg-white">
          {loadingSessions ? (
            <div className="p-8 text-center text-xs font-bold uppercase tracking-widest text-zinc-600">
              ĐANG TẢI LỊCH LỚP HỌC...
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-8 text-center text-xs text-zinc-600">
              Không tìm thấy buổi học nào phù hợp với bộ lọc hiện tại.
            </div>
          ) : (
            filtered.map((cls) => {
              const booking = bookedMap[cls.id];
              const isFull = cls.left === 0 && !booking;
              const fillPct = Math.round(((cls.cap - cls.left) / Math.max(cls.cap, 1)) * 100);
              const isBusy = busyId === cls.id;
              return (
                <div key={cls.id} className="flex flex-wrap items-center justify-between gap-4 p-5">
                  <div className="flex min-w-0 flex-1 items-center gap-4">
                    <div className="relative h-20 w-32 shrink-0 overflow-hidden border border-[#0A0A0A] bg-[#0A0A0A]">
                      {cls.imageUrl ? (
                        <img
                          src={cls.imageUrl}
                          alt={cls.name}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover opacity-85"
                        />
                      ) : null}
                      <div className="absolute inset-0 flex flex-col justify-between bg-gradient-to-t from-black/85 via-black/25 to-transparent p-2">
                        <FitTag label={cls.cat} surface="dark" className="w-fit" />
                        <span className="font-mono text-[11px] font-bold text-white">
                          {cls.dateLabel}
                        </span>
                      </div>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-extrabold uppercase tracking-tight">
                        <span className="font-mono text-[#B53800]">{cls.time}</span> | {cls.name}
                      </p>
                      <p className="mt-0.5 text-xs font-semibold text-zinc-700">
                        {cls.room} • HLV {cls.trainer} • Hủy miễn phí trước 4 tiếng
                      </p>
                      {cls.description && (
                        <p className="mt-1 line-clamp-2 text-xs text-zinc-600">{cls.description}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-5">
                    <div className="w-36 text-right">
                      <p className="text-xs font-semibold tabular-nums text-zinc-600">
                        {isFull ? 'Hết chỗ — Danh sách chờ' : `Còn ${cls.left}/${cls.cap} chỗ`}
                      </p>
                      <div className="mt-1.5 h-1.5 w-full bg-[#E4E4E7]">
                        <div style={{ width: `${fillPct}%` }} className="h-full bg-[#FF5500]" />
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleBookOrCancel(cls)}
                      className={`w-36 py-2.5 text-xs font-extrabold uppercase tracking-wider transition disabled:opacity-50 ${
                        booking
                          ? 'bg-[#166534] text-white hover:bg-[#14532D]'
                          : isFull
                            ? 'bg-[#0A0A0A] text-white hover:bg-zinc-800'
                            : 'bg-[#FF5500] text-[#0A0A0A] hover:bg-[#E04B00]'
                      }`}
                    >
                      {isBusy
                        ? 'ĐANG XỬ LÝ...'
                        : booking
                          ? booking.status === 'WAITLISTED'
                            ? `CHỜ #${booking.waitlistPosition ?? 1} (HỦY)`
                            : 'ĐÃ ĐẶT (HỦY)'
                          : isFull
                            ? 'VÀO WAITLIST'
                            : 'ĐẶT LỊCH'}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </main>
    </div>
  );
}
