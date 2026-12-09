import type { ReactNode } from 'react';

export type FitTagSurface = 'light' | 'dark';

type FitTagFamily = 'power' | 'mind' | 'cardio' | 'privilege';

const TAG_FAMILY_STYLES: Record<FitTagFamily, Record<FitTagSurface, string>> = {
  power: {
    light: 'border border-rose-300 border-l-[3px] border-l-rose-600 bg-rose-50 text-rose-800',
    dark: 'border border-rose-400/35 border-l-[3px] border-l-rose-400 bg-[#2E1A22] text-rose-200',
  },
  mind: {
    light: 'border border-teal-300 border-l-[3px] border-l-teal-600 bg-teal-50 text-teal-800',
    dark: 'border border-teal-400/35 border-l-[3px] border-l-teal-400 bg-[#152C2B] text-teal-200',
  },
  cardio: {
    light: 'border border-sky-300 border-l-[3px] border-l-blue-600 bg-sky-50 text-blue-800',
    dark: 'border border-sky-400/35 border-l-[3px] border-l-sky-400 bg-[#17263C] text-sky-200',
  },
  privilege: {
    light: 'border border-indigo-300 border-l-[3px] border-l-indigo-600 bg-indigo-50 text-indigo-900',
    dark: 'border border-indigo-400/35 border-l-[3px] border-l-indigo-400 bg-[#221F3A] text-indigo-200',
  },
};

function resolveFitTagFamily(label: string): FitTagFamily {
  const normalized = label
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toUpperCase();

  if (/HIIT|BOXING|STRENGTH|TANG CO|HUONG DAN|WORKOUT/.test(normalized)) {
    return 'power';
  }
  if (/YOGA|PILATES|PHUC HOI|CHE DO AN|NUTRITION/.test(normalized)) {
    return 'mind';
  }
  if (/CYCLING|CARDIO|GIAM MO|NGUOI MOI|BEGINNER/.test(normalized)) {
    return 'cardio';
  }
  return 'privilege';
}

export function getFitTagClasses(label: string, surface: FitTagSurface = 'light'): string {
  const family = resolveFitTagFamily(label);
  return TAG_FAMILY_STYLES[family][surface];
}

interface FitTagProps {
  label: string;
  surface?: FitTagSurface;
  className?: string;
  children?: ReactNode;
}

export function FitTag({ label, surface = 'light', className = '', children }: FitTagProps) {
  return (
    <span
      data-fit-tag="true"
      className={`inline-flex shrink-0 items-center whitespace-nowrap px-2 py-0.5 font-mono text-[11px] font-extrabold uppercase tracking-wider ${getFitTagClasses(
        label,
        surface
      )} ${className}`.trim()}
    >
      {children ?? label}
    </span>
  );
}
