export type PtBookingMode = 'SINGLE' | 'WEEKLY' | 'MONTHLY';

export interface GeneratedPtSlot {
  dateStr: string;
  iso: string;
  weekday: number;
  shortLabel: string;
}

export const WEEKDAY_OPTIONS: ReadonlyArray<{ day: number; short: string; label: string }> = [
  { day: 1, short: 'T2', label: 'Thứ 2' },
  { day: 2, short: 'T3', label: 'Thứ 3' },
  { day: 3, short: 'T4', label: 'Thứ 4' },
  { day: 4, short: 'T5', label: 'Thứ 5' },
  { day: 5, short: 'T6', label: 'Thứ 6' },
  { day: 6, short: 'T7', label: 'Thứ 7' },
  { day: 0, short: 'CN', label: 'Chủ nhật' },
];

const SHORT_DAY_LABEL: Record<number, string> = {
  0: 'CN',
  1: 'T2',
  2: 'T3',
  3: 'T4',
  4: 'T5',
  5: 'T6',
  6: 'T7',
};

export function buildRecurringPtSlots(params: {
  mode: PtBookingMode;
  startDate: string;
  timeVal: string;
  weekdays: number[];
  offDays?: number[];
  nowMs?: number;
}): GeneratedPtSlot[] {
  const { mode, startDate, timeVal, weekdays, offDays = [], nowMs = Date.now() } = params;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{2}:\d{2}$/.test(timeVal)) {
    return [];
  }

  const [yStr, mStr, dStr] = startDate.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  const baseDayUtc = Date.UTC(year, month - 1, day);

  if (mode === 'SINGLE') {
    const slotDate = new Date(`${startDate}T${timeVal}:00+07:00`);
    if (Number.isNaN(slotDate.getTime())) return [];
    const weekday = new Date(baseDayUtc).getUTCDay();
    return [
      {
        dateStr: startDate,
        iso: slotDate.toISOString(),
        weekday,
        shortLabel: `${SHORT_DAY_LABEL[weekday] ?? ''} ${dStr}/${mStr}`.trim(),
      },
    ];
  }

  const spanDays = mode === 'WEEKLY' ? 7 : 28;
  const activeDays = new Set(weekdays.filter((w) => !offDays.includes(w)));
  if (activeDays.size === 0) return [];

  const result: GeneratedPtSlot[] = [];
  for (let offset = 0; offset < spanDays; offset += 1) {
    const dUtc = new Date(baseDayUtc + offset * 86_400_000);
    const weekday = dUtc.getUTCDay();
    if (!activeDays.has(weekday)) continue;

    const dateStr = dUtc.toISOString().slice(0, 10);
    const slotDate = new Date(`${dateStr}T${timeVal}:00+07:00`);
    if (Number.isNaN(slotDate.getTime()) || slotDate.getTime() <= nowMs) continue;

    result.push({
      dateStr,
      iso: slotDate.toISOString(),
      weekday,
      shortLabel: `${SHORT_DAY_LABEL[weekday] ?? ''} ${dateStr.slice(8, 10)}/${dateStr.slice(5, 7)}`.trim(),
    });
  }

  return result;
}

export function getPtTierLabel(plan: { totalSessions: number | null; name: string }): string {
  if (plan.totalSessions === 1) return 'THEO NGÀY • 1 BUỔI';
  if (plan.totalSessions && plan.totalSessions <= 5) {
    return `THEO TUẦN • ${plan.totalSessions} BUỔI`;
  }
  return `THEO THÁNG • ${plan.totalSessions ?? 12} BUỔI`;
}
