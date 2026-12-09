'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BookOpen,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  List,
  Search,
  User,
} from 'lucide-react';
import type { ApiResponse } from '@gympilot/shared';
import {
  ClassSessionDetailModal,
  getFallbackClassCurriculum,
  resolveFallbackTrainerAvatar,
  type ClassSessionDetailData,
  type ClassSyllabusStage,
} from '@/components/classes/ClassSessionDetailModal';
import { NotificationBell } from '@/components/notifications/NotificationBell';
import { FitTag } from '@/components/ui/FitTag';
import { ClassRowSkeletonList } from '@/components/ui/FitCoreSkeletons';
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
  trainerAvatar?: string | null;
  trainerSpecialty?: string | null;
  trainerBio?: string | null;
  startsAt: string;
  endsAt: string;
  durationMin?: number | null;
  capacity: number;
  bookedCount: number;
  level?: string | null;
  caloriesBurn?: string | null;
  equipmentNote?: string | null;
  focusSummary?: string | null;
  syllabus?: ClassSyllabusStage[] | null;
}

interface ApiMyBooking {
  id: string;
  sessionId: string;
  status: string;
  waitlistPosition: number | null;
}

type TimeSlotFilter = 'ALL' | 'MORNING' | 'NOON' | 'EVENING';
type ClassesViewMode = 'LIST' | 'CALENDAR';

interface UiClass extends ClassSessionDetailData {
  cat: string;
  dayKey: string;
  hourVn: number;
  dateLabel: string;
  time: string;
  trainer: string;
  left: number;
  cap: number;
  resolvedTrainerAvatar: string;
  resolvedTrainerSpecialty: string;
  resolvedFocusSummary: string;
  resolvedSyllabus: ClassSyllabusStage[];
}

const WEEKDAY_HEADERS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] as const;
const LIST_BATCH_SIZE = 10;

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

function fmtDayKeyLong(dayKey: string): string {
  const d = new Date(`${dayKey}T12:00:00+07:00`);
  if (Number.isNaN(d.getTime())) return dayKey;
  return d.toLocaleDateString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function buildTwoWeekGrid(weekOffset: number): Array<{
  dayKey: string;
  dayNum: string;
  monthNum: string;
  isToday: boolean;
  isPast: boolean;
}> {
  const todayKey = toVnDayKey(Date.now());
  const todayNoonMs = new Date(`${todayKey}T12:00:00+07:00`).getTime();
  const vnToday = new Date(todayNoonMs + 7 * 3_600_000);
  const dow = vnToday.getUTCDay(); // 0=Sun..6=Sat
  const offsetToMonday = dow === 0 ? -6 : 1 - dow;
  const mondayMs = todayNoonMs + (offsetToMonday + weekOffset * 7) * 86_400_000;

  return Array.from({ length: 14 }, (_, idx) => {
    const cellMs = mondayMs + idx * 86_400_000;
    const dayKey = toVnDayKey(cellMs);
    const [, mm, dd] = dayKey.split('-');
    return {
      dayKey,
      dayNum: dd,
      monthNum: mm,
      isToday: dayKey === todayKey,
      isPast: dayKey < todayKey,
    };
  });
}

export default function MemberClassesPage() {
  const queryClient = useQueryClient();
  const [viewMode, setViewMode] = useState<ClassesViewMode>('LIST');
  const [cat, setCat] = useState('TẤT CẢ');
  const [dayFilter, setDayFilter] = useState('ALL');
  const [slotFilter, setSlotFilter] = useState<TimeSlotFilter>('ALL');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [calendarWeekOffset, setCalendarWeekOffset] = useState(0);
  const [selectedCalendarDay, setSelectedCalendarDay] = useState<string>(() =>
    toVnDayKey(Date.now())
  );
  const [visibleCount, setVisibleCount] = useState(LIST_BATCH_SIZE);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  const {
    data: sessions = [],
    isLoading: loadingSessions,
    refetch: refetchSessions,
  } = useQuery({
    queryKey: ['class-sessions'],
    queryFn: async () => {
      const res = await apiClient.get<ApiResponse<ApiSession[]>>('/classes/sessions');
      if (!res.data.success) return [];
      return res.data.data.map<UiClass>((s) => {
        const computedMin = Math.max(
          30,
          Math.round(
            s.durationMin ||
              (new Date(s.endsAt).getTime() - new Date(s.startsAt).getTime()) / 60_000 ||
              60
          )
        );
        const fallback = getFallbackClassCurriculum(s.category, computedMin);
        const resolvedSyllabus =
          Array.isArray(s.syllabus) && s.syllabus.length > 0 ? s.syllabus : fallback.syllabus;

        return {
          id: s.id,
          category: s.category.toUpperCase(),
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
          trainerName: s.trainerName,
          trainerAvatar: s.trainerAvatar ?? null,
          trainerSpecialty: s.trainerSpecialty ?? null,
          trainerBio: s.trainerBio ?? null,
          startsAt: s.startsAt,
          endsAt: s.endsAt,
          durationMin: computedMin,
          capacity: s.capacity,
          bookedCount: s.bookedCount,
          left: Math.max(0, s.capacity - s.bookedCount),
          cap: s.capacity,
          level: s.level ?? fallback.level,
          caloriesBurn: s.caloriesBurn ?? fallback.caloriesBurn,
          equipmentNote: s.equipmentNote ?? fallback.equipmentNote,
          focusSummary: s.focusSummary ?? fallback.focusSummary,
          syllabus: resolvedSyllabus,
          resolvedTrainerAvatar:
            s.trainerAvatar?.trim() || resolveFallbackTrainerAvatar(s.trainerName),
          resolvedTrainerSpecialty:
            s.trainerSpecialty?.trim() || 'Chuyên gia Huấn luyện Nhóm (NASM / ACE)',
          resolvedFocusSummary: s.focusSummary?.trim() || fallback.focusSummary,
          resolvedSyllabus,
        };
      });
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

  // Base filtered sessions (Category + Time Slot + Search) — shared by List & Calendar
  const baseFiltered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sessions.filter((c) => {
      const matchCat = cat === 'TẤT CẢ' || c.cat === cat;
      const matchSlot =
        slotFilter === 'ALL' ||
        (slotFilter === 'MORNING' && c.hourVn < 11) ||
        (slotFilter === 'NOON' && c.hourVn >= 11 && c.hourVn < 15) ||
        (slotFilter === 'EVENING' && c.hourVn >= 15);
      const matchSearch =
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.trainer.toLowerCase().includes(q) ||
        c.room.toLowerCase().includes(q) ||
        c.resolvedFocusSummary.toLowerCase().includes(q);
      return matchCat && matchSlot && matchSearch;
    });
  }, [sessions, cat, slotFilter, search]);

  const filtered = useMemo(() => {
    if (dayFilter === 'ALL') return baseFiltered;
    return baseFiltered.filter((c) => c.dayKey === dayFilter);
  }, [baseFiltered, dayFilter]);

  useEffect(() => {
    setVisibleCount(LIST_BATCH_SIZE);
  }, [cat, dayFilter, slotFilter, search]);

  const visibleSessions = useMemo(
    () => filtered.slice(0, visibleCount),
    [filtered, visibleCount]
  );
  const hasMoreSessions = visibleCount < filtered.length;

  useEffect(() => {
    if (viewMode !== 'LIST' || !hasMoreSessions) return;
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') return;
    const node = loadMoreRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisibleCount((prev) => Math.min(filtered.length, prev + LIST_BATCH_SIZE));
        }
      },
      { rootMargin: '0px 0px -16px 0px', threshold: 0.05 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [viewMode, hasMoreSessions, filtered.length]);

  const sessionsByDayKey = useMemo(() => {
    const map = new Map<string, UiClass[]>();
    for (const s of baseFiltered) {
      const list = map.get(s.dayKey) ?? [];
      list.push(s);
      map.set(s.dayKey, list);
    }
    return map;
  }, [baseFiltered]);

  // Auto-select first day that has sessions if today has none left (e.g. late at night)
  useEffect(() => {
    if (sessions.length === 0) return;
    if (!sessions.some((s) => s.dayKey === selectedCalendarDay)) {
      setSelectedCalendarDay(sessions[0].dayKey);
    }
  }, [sessions, selectedCalendarDay]);

  const calendarDays = useMemo(() => buildTwoWeekGrid(calendarWeekOffset), [calendarWeekOffset]);

  const selectedDaySessions = useMemo(
    () => sessionsByDayKey.get(selectedCalendarDay) ?? [],
    [sessionsByDayKey, selectedCalendarDay]
  );

  const selectedDayGroups = useMemo(() => {
    const morning = selectedDaySessions.filter((c) => c.hourVn < 11);
    const noon = selectedDaySessions.filter((c) => c.hourVn >= 11 && c.hourVn < 15);
    const evening = selectedDaySessions.filter((c) => c.hourVn >= 15);
    return [
      { key: 'MORNING', label: 'CA SÁNG (05:00 – 11:00)', items: morning },
      { key: 'NOON', label: 'CA TRƯA (11:00 – 15:00)', items: noon },
      { key: 'EVENING', label: 'CA CHIỀU & TỐI (15:00 – 22:00)', items: evening },
    ].filter((g) => g.items.length > 0);
  }, [selectedDaySessions]);

  const selectedModalSession = useMemo(
    () => (selectedSessionId ? sessions.find((s) => s.id === selectedSessionId) ?? null : null),
    [sessions, selectedSessionId]
  );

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
          item.id === cls.id
            ? {
                ...item,
                bookedCount: Math.max(0, item.bookedCount - 1),
                left: Math.min(item.cap, item.left + 1),
              }
            : item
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
            item.id === cls.id
              ? {
                  ...item,
                  bookedCount: Math.min(item.cap, item.bookedCount + 1),
                  left: Math.max(0, item.left - 1),
                }
              : item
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
          <h1 className="text-2xl font-extrabold uppercase tracking-tight text-[#0A0A0A]">
            LỊCH HỌC &amp; ĐẶT LỚP
          </h1>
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
              placeholder="Tìm lớp, HLV, bài tập..."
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
            lúc nào. Ấn vào từng buổi học bên dưới để xem chi tiết HLV &amp; giáo án 3 chặng trước khi đặt.
          </p>
          <Link
            href="/member/profile"
            className="shrink-0 bg-[#0A0A0A] px-3.5 py-2 text-[11px] font-extrabold uppercase text-white hover:bg-[#FF5500] hover:text-[#0A0A0A]"
          >
            MỞ THẺ QR TẬP TỰ DO →
          </Link>
        </div>

        {/* Multi-layer Filter Bar: View Switcher + Category + Day/Slot */}
        <div className="space-y-3 border border-[#E4E4E7] bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* View Mode Toggle */}
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                data-testid="classes-view-list"
                data-active={viewMode === 'LIST' ? 'true' : undefined}
                aria-pressed={viewMode === 'LIST'}
                onClick={() => setViewMode('LIST')}
                className={`inline-flex items-center gap-2 border px-3.5 py-2 text-xs font-extrabold uppercase tracking-wider transition ${
                  viewMode === 'LIST'
                    ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white'
                    : 'border-[#0A0A0A] bg-white text-[#0A0A0A] hover:bg-[#F5F5F7]'
                }`}
              >
                <List className="h-3.5 w-3.5" />
                DẠNG DANH SÁCH
              </button>
              <button
                type="button"
                data-testid="classes-view-calendar"
                data-active={viewMode === 'CALENDAR' ? 'true' : undefined}
                aria-pressed={viewMode === 'CALENDAR'}
                onClick={() => setViewMode('CALENDAR')}
                className={`inline-flex items-center gap-2 border px-3.5 py-2 text-xs font-extrabold uppercase tracking-wider transition ${
                  viewMode === 'CALENDAR'
                    ? 'border-[#FF5500] bg-[#FF5500] text-[#0A0A0A]'
                    : 'border-[#0A0A0A] bg-white text-[#0A0A0A] hover:bg-[#F5F5F7]'
                }`}
              >
                <CalendarDays className="h-3.5 w-3.5" />
                DẠNG LỊCH THEO NGÀY
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-zinc-600">
              <span>
                Hiển thị{' '}
                <strong className="text-[#0A0A0A]">
                  {viewMode === 'CALENDAR' ? selectedDaySessions.length : filtered.length}/
                  {sessions.length}
                </strong>{' '}
                ca
              </span>
              <span>•</span>
              <span>
                Đang giữ chỗ: <strong className="text-[#0A0A0A]">{myBookings.length}</strong> lớp
              </span>
            </div>
          </div>

          {/* Discipline Category Filter */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E4E4E7] pt-3">
            <div className="flex flex-wrap gap-2 text-xs font-bold uppercase tracking-wider">
              {categories.map((tab) => (
                <button
                  key={tab}
                  type="button"
                  data-active={cat === tab ? 'true' : undefined}
                  aria-pressed={cat === tab}
                  onClick={() => setCat(tab)}
                  className={`border px-3.5 py-1.5 transition ${
                    cat === tab
                      ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white'
                      : 'border-[#E4E4E7] bg-white text-zinc-700 hover:border-[#0A0A0A]'
                  }`}
                >
                  {tab}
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

          {/* Day Pills (shown in LIST mode; in CALENDAR mode user picks dates directly on the calendar grid) */}
          {viewMode === 'LIST' && (
            <div className="flex flex-wrap gap-2 border-t border-[#E4E4E7] pt-3 text-[11px] font-extrabold uppercase tracking-wider">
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
          )}
        </div>

        {/* VIEW 1: INTERACTIVE CALENDAR VIEW */}
        {viewMode === 'CALENDAR' ? (
          <div data-testid="classes-calendar-view" className="space-y-5">
            {/* Calendar Grid Panel */}
            <div className="border-2 border-[#0A0A0A] bg-white p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E4E7] pb-3">
                <div>
                  <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#B53800]">
                    CHỌN NGÀY TRÊN LỊCH ĐỂ XEM LỚP &amp; GIÁO ÁN
                  </p>
                  <h2 className="mt-0.5 text-base font-extrabold uppercase text-[#0A0A0A]">
                    LỊCH HỌC 2 TUẦN ({calendarDays[0]?.dayNum}/{calendarDays[0]?.monthNum} –{' '}
                    {calendarDays[13]?.dayNum}/{calendarDays[13]?.monthNum})
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setCalendarWeekOffset((v) => v - 1)}
                    className="inline-flex items-center gap-1 border border-[#0A0A0A] bg-white px-3 py-1.5 text-[11px] font-extrabold uppercase text-[#0A0A0A] transition hover:bg-[#0A0A0A] hover:text-white"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" /> TUẦN TRƯỚC
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCalendarWeekOffset(0);
                      setSelectedCalendarDay(toVnDayKey(Date.now()));
                    }}
                    className="border border-[#FF5500] bg-[#FF5500] px-3 py-1.5 text-[11px] font-extrabold uppercase text-[#0A0A0A] transition hover:bg-[#E04B00]"
                  >
                    HÔM NAY
                  </button>
                  <button
                    type="button"
                    onClick={() => setCalendarWeekOffset((v) => v + 1)}
                    className="inline-flex items-center gap-1 border border-[#0A0A0A] bg-white px-3 py-1.5 text-[11px] font-extrabold uppercase text-[#0A0A0A] transition hover:bg-[#0A0A0A] hover:text-white"
                  >
                    TUẦN SAU <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Weekday Headers */}
              <div className="mt-3 grid grid-cols-7 gap-2 text-center">
                {WEEKDAY_HEADERS.map((wd) => (
                  <div
                    key={wd}
                    className="border border-[#E4E4E7] bg-[#F5F5F7] py-1.5 font-mono text-xs font-extrabold uppercase text-[#0A0A0A]"
                  >
                    {wd}
                  </div>
                ))}
              </div>

              {/* 14-Day Grid */}
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-7">
                {calendarDays.map((cell) => {
                  const daySessions = sessionsByDayKey.get(cell.dayKey) ?? [];
                  const bookedCountInDay = daySessions.filter((s) => Boolean(bookedMap[s.id])).length;
                  const uniqueCats = Array.from(new Set(daySessions.map((s) => s.cat)));
                  const isSelected = selectedCalendarDay === cell.dayKey;

                  return (
                    <button
                      key={cell.dayKey}
                      type="button"
                      data-testid="calendar-day-cell"
                      data-day-key={cell.dayKey}
                      data-has-sessions={daySessions.length > 0 ? 'true' : 'false'}
                      data-active={isSelected ? 'true' : undefined}
                      aria-pressed={isSelected}
                      onClick={() => setSelectedCalendarDay(cell.dayKey)}
                      className={`flex min-h-[112px] flex-col justify-between border p-2.5 text-left transition ${
                        isSelected
                          ? 'border-2 border-[#0A0A0A] bg-[#FFF7F2] shadow-[3px_3px_0px_#FF5500]'
                          : daySessions.length > 0
                            ? 'border-[#CBD5E1] bg-white hover:border-[#0A0A0A]'
                            : 'border-[#E4E4E7] bg-[#F8FAFC] text-zinc-500 hover:border-zinc-400'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono text-xs font-extrabold text-[#0A0A0A]">
                          {cell.dayNum}/{cell.monthNum}
                        </span>
                        {cell.isToday && (
                          <span className="bg-[#FF5500] px-1.5 py-0.5 text-[11px] font-extrabold uppercase text-[#0A0A0A]">
                            NAY
                          </span>
                        )}
                      </div>

                      <div className="my-1.5 space-y-1">
                        <p
                          className={`text-xs font-extrabold ${
                            daySessions.length > 0 ? 'text-[#B53800]' : 'text-zinc-500'
                          }`}
                        >
                          {daySessions.length > 0 ? `${daySessions.length} LỚP MỞ` : 'Trống'}
                        </p>

                        {bookedCountInDay > 0 && (
                          <span className="inline-block bg-[#166534] px-1.5 py-0.5 text-[11px] font-extrabold uppercase text-white">
                            ĐÃ ĐẶT ({bookedCountInDay})
                          </span>
                        )}
                      </div>

                      {uniqueCats.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {uniqueCats.slice(0, 2).map((cName) => (
                            <span
                              key={cName}
                              className="border border-zinc-300 bg-[#F5F5F7] px-1.5 py-0.5 text-[11px] font-bold uppercase text-zinc-700"
                            >
                              {cName}
                            </span>
                          ))}
                          {uniqueCats.length > 2 && (
                            <span className="text-[11px] font-bold text-zinc-600">
                              +{uniqueCats.length - 2}
                            </span>
                          )}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Selected Day Agenda */}
            <div
              data-testid="calendar-day-agenda"
              className="border-2 border-[#0A0A0A] bg-white p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-[#0A0A0A] pb-3">
                <div>
                  <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#B53800]">
                    CHI TIẾT LỊCH TRONG NGÀY ĐÃ CHỌN
                  </p>
                  <h3 className="mt-0.5 text-lg font-extrabold uppercase capitalize text-[#0A0A0A]">
                    {fmtDayKeyLong(selectedCalendarDay)}
                  </h3>
                </div>
                <span className="border border-[#0A0A0A] bg-[#F5F5F7] px-3 py-1.5 font-mono text-xs font-extrabold uppercase text-[#0A0A0A]">
                  {selectedDaySessions.length} BUỔI HỌC KHẢ DỤNG
                </span>
              </div>

              {loadingSessions ? (
                <div className="pt-4">
                  <ClassRowSkeletonList rows={3} />
                </div>
              ) : selectedDayGroups.length === 0 ? (
                <div className="py-10 text-center text-xs text-zinc-600">
                  Không có lớp học nào vào ngày này theo bộ lọc hiện tại. Hãy chọn ngày có nhãn{' '}
                  <strong className="text-[#0A0A0A]">LỚP MỞ</strong> ở lịch phía trên.
                </div>
              ) : (
                <div className="mt-5 space-y-6">
                  {selectedDayGroups.map((group) => (
                    <div key={group.key} className="space-y-3">
                      <div className="flex items-center justify-between border-l-[4px] border-l-[#FF5500] bg-[#F5F5F7] px-3.5 py-2">
                        <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#0A0A0A]">
                          {group.label}
                        </h4>
                        <span className="font-mono text-[11px] font-bold uppercase text-zinc-600">
                          {group.items.length} CA
                        </span>
                      </div>

                      <div className="grid gap-3 md:grid-cols-2">
                        {group.items.map((cls) => {
                          const booking = bookedMap[cls.id];
                          const isFull = cls.left === 0 && !booking;
                          const isBusy = busyId === cls.id;
                          const mainExercises = cls.resolvedSyllabus[1]?.exercises.slice(0, 2) ?? [];

                          return (
                            <div
                              key={cls.id}
                              className="flex flex-col justify-between border border-[#CBD5E1] bg-white p-4 transition hover:border-[#0A0A0A]"
                            >
                              <div>
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-2">
                                    <span className="inline-flex items-center gap-1 font-mono text-xs font-extrabold text-[#B53800]">
                                      <Clock className="h-3.5 w-3.5" />
                                      {cls.time}
                                    </span>
                                    <FitTag label={cls.cat} surface="light" />
                                  </div>
                                  <span className="text-xs font-bold tabular-nums text-[#166534]">
                                    {isFull ? 'Waitlist' : `Còn ${cls.left}/${cls.cap} chỗ`}
                                  </span>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => setSelectedSessionId(cls.id)}
                                  className="mt-2 block text-left text-base font-extrabold uppercase tracking-tight text-[#0A0A0A] hover:text-[#B53800]"
                                >
                                  {cls.name}
                                </button>
                                <p className="text-xs font-semibold text-zinc-600">
                                  {cls.room} • {cls.durationMin} phút • {cls.caloriesBurn}
                                </p>

                                {/* Trainer Row */}
                                <div className="mt-3 flex items-center gap-2.5 border-t border-[#E4E4E7] pt-3">
                                  <img
                                    src={cls.resolvedTrainerAvatar}
                                    alt={cls.trainer}
                                    className="h-10 w-10 shrink-0 border border-[#0A0A0A] object-cover object-top"
                                  />
                                  <div className="min-w-0">
                                    <p className="truncate text-xs font-extrabold uppercase text-[#0A0A0A]">
                                      HLV {cls.trainer}
                                    </p>
                                    <p className="truncate text-xs text-zinc-600">
                                      {cls.resolvedTrainerSpecialty}
                                    </p>
                                  </div>
                                </div>

                                {/* Workout Focus & Exercise Preview */}
                                <div className="mt-3 border border-[#E4E4E7] bg-[#F8FAFC] p-3">
                                  <p className="text-xs font-bold text-[#0A0A0A]">
                                    <span className="uppercase text-[#B53800]">Dạy gì: </span>
                                    {cls.resolvedFocusSummary}
                                  </p>
                                  {mainExercises.length > 0 && (
                                    <ul className="mt-1.5 space-y-1 text-xs text-zinc-600">
                                      {mainExercises.map((ex, i) => (
                                        <li key={i} className="line-clamp-1">
                                          • {ex}
                                        </li>
                                      ))}
                                    </ul>
                                  )}
                                </div>
                              </div>

                              {/* Action Buttons */}
                              <div className="mt-4 flex flex-wrap items-center gap-3 pt-1">
                                <button
                                  type="button"
                                  data-testid="calendar-session-detail-btn"
                                  onClick={() => setSelectedSessionId(cls.id)}
                                  className="inline-flex flex-1 items-center justify-center gap-1.5 border border-[#0A0A0A] bg-white px-3 py-2 text-xs font-extrabold uppercase tracking-wider text-[#0A0A0A] transition hover:bg-[#0A0A0A] hover:text-white"
                                >
                                  <BookOpen className="h-3.5 w-3.5" />
                                  XEM GIÁO ÁN
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleBookOrCancel(cls)}
                                  className={`flex-1 px-3 py-2 text-xs font-extrabold uppercase tracking-wider transition disabled:opacity-50 ${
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
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          /* VIEW 2: LIST VIEW (Default — Progressive Scroll-to-Load 10/batch) */
          <div className="space-y-4">
            <div className="divide-y divide-[#E4E4E7] border border-[#E4E4E7] bg-white">
              {loadingSessions ? (
                <ClassRowSkeletonList rows={5} />
              ) : filtered.length === 0 ? (
                <div className="p-8 text-center text-xs text-zinc-600">
                  Không tìm thấy buổi học nào phù hợp với bộ lọc hiện tại.
                </div>
              ) : (
                visibleSessions.map((cls) => {
                  const booking = bookedMap[cls.id];
                  const isFull = cls.left === 0 && !booking;
                  const fillPct = Math.round(((cls.cap - cls.left) / Math.max(cls.cap, 1)) * 100);
                  const isBusy = busyId === cls.id;
                  return (
                    <div key={cls.id} className="flex flex-wrap items-center justify-between gap-4 p-5">
                      <div className="flex min-w-0 flex-1 items-center gap-4">
                        <button
                          type="button"
                          aria-label={`Xem chi tiết buổi học ${cls.name}`}
                          onClick={() => setSelectedSessionId(cls.id)}
                          className="relative h-20 w-32 shrink-0 overflow-hidden border border-[#0A0A0A] bg-[#0A0A0A] text-left"
                        >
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
                        </button>
                        <div className="min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() => setSelectedSessionId(cls.id)}
                            className="block text-left text-sm font-extrabold uppercase tracking-tight text-[#0A0A0A] hover:text-[#B53800]"
                          >
                            <span className="font-mono text-[#B53800]">{cls.time}</span> | {cls.name}
                          </button>
                          <p className="mt-0.5 text-xs font-semibold text-zinc-700">
                            {cls.room} • HLV {cls.trainer} • Hủy miễn phí trước 4 tiếng
                          </p>
                          <p className="mt-1 line-clamp-1 text-xs text-zinc-600">
                            <strong className="text-[#0A0A0A]">Trọng tâm:</strong>{' '}
                            {cls.resolvedFocusSummary}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        <div className="mr-1 w-32 text-right">
                          <p className="text-xs font-semibold tabular-nums text-zinc-600">
                            {isFull ? 'Hết chỗ — Hàng chờ' : `Còn ${cls.left}/${cls.cap} chỗ`}
                          </p>
                          <div className="mt-1.5 h-1.5 w-full bg-[#E4E4E7]">
                            <div style={{ width: `${fillPct}%` }} className="h-full bg-[#FF5500]" />
                          </div>
                        </div>

                        <button
                          type="button"
                          data-testid="btn-session-detail"
                          onClick={() => setSelectedSessionId(cls.id)}
                          className="inline-flex items-center gap-1.5 border border-[#0A0A0A] bg-white px-3.5 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#0A0A0A] transition hover:bg-[#0A0A0A] hover:text-white"
                        >
                          <BookOpen className="h-3.5 w-3.5" />
                          CHI TIẾT BÀI TẬP
                        </button>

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

            {!loadingSessions && hasMoreSessions && (
              <div
                ref={loadMoreRef}
                data-testid="member-classes-scroll-gate"
                className="flex flex-wrap items-center justify-between gap-4 border border-[#CBD5E1] border-t-2 border-t-[#FF5500] bg-white px-5 py-4"
              >
                <div className="flex items-center gap-3 text-xs font-bold text-zinc-700">
                  <span className="h-2.5 w-2.5 shrink-0 animate-pulse bg-[#FF5500]" />
                  <span>
                    ĐANG HIỂN THỊ{' '}
                    <strong className="font-mono text-[#0A0A0A]">
                      {visibleSessions.length}/{filtered.length}
                    </strong>{' '}
                    LỚP HỌC • CUỘN XUỐNG ĐỂ TẢI TIẾP
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setVisibleCount((prev) => Math.min(filtered.length, prev + LIST_BATCH_SIZE))
                  }
                  className="inline-flex items-center gap-2 border border-[#0A0A0A] bg-[#F5F5F7] px-4 py-2 font-mono text-[11px] font-extrabold uppercase tracking-wider text-[#0A0A0A] transition hover:bg-[#0A0A0A] hover:text-white"
                >
                  <span>
                    TẢI THÊM {Math.min(LIST_BATCH_SIZE, filtered.length - visibleSessions.length)}{' '}
                    LỚP TIẾP THEO
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 text-[#FF5500]" />
                </button>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Shared Class Session Detail Modal */}
      <ClassSessionDetailModal
        session={selectedModalSession}
        onClose={() => setSelectedSessionId(null)}
        mode="MEMBER"
        bookingState={selectedModalSession ? bookedMap[selectedModalSession.id] ?? null : null}
        isBusy={selectedModalSession ? busyId === selectedModalSession.id : false}
        onPrimaryAction={() => {
          if (selectedModalSession) void handleBookOrCancel(selectedModalSession);
        }}
        onFilterByTrainer={(trainerName) => {
          setSearch(trainerName);
          setCat('TẤT CẢ');
          setSlotFilter('ALL');
          setDayFilter('ALL');
          setViewMode('LIST');
          setSelectedSessionId(null);
        }}
      />
    </div>
  );
}
