'use client';

import type { ReactNode } from 'react';

export type FitCoreTabVariant = 'black' | 'orange' | 'cobalt';

export interface FitCoreTabItem<T extends string = string> {
  id: T;
  label: ReactNode;
  icon?: ReactNode;
  testId?: string;
  activeVariant?: FitCoreTabVariant;
}

export interface FitCoreTabBarProps<T extends string> {
  tabs: FitCoreTabItem<T>[];
  activeTab: T;
  onTabChange: (tab: T) => void;
  columns?: 2 | 3 | 'auto';
  size?: 'sm' | 'md';
  className?: string;
}

const ACTIVE_TAB_CLS: Record<FitCoreTabVariant, string> = {
  black: 'border-[#0A0A0A] bg-[#0A0A0A] text-white',
  orange: 'border-[#FF5500] bg-[#FF5500] text-[#0A0A0A]',
  cobalt: 'border-[#0A0A0A] bg-[#2563EB] text-white',
};

const COLUMNS_CLS: Record<2 | 3 | 'auto', string> = {
  2: 'grid grid-cols-2 gap-3',
  3: 'grid grid-cols-1 gap-2.5 sm:grid-cols-3',
  auto: 'flex flex-wrap items-center gap-2.5',
};

const SIZE_CLS: Record<'sm' | 'md', string> = {
  sm: 'px-3 py-2 text-[11px]',
  md: 'px-4 py-3 text-xs',
};

/**
 * FitCoreTabBar — Reusable Neo-Brutalist Tab Bar with guaranteed >=10px gap
 * so outer hover borders never collide and WCAG AA contrast stays crisp.
 */
export function FitCoreTabBar<T extends string>({
  tabs,
  activeTab,
  onTabChange,
  columns = 2,
  size = 'md',
  className = '',
}: FitCoreTabBarProps<T>) {
  return (
    <div className={`${COLUMNS_CLS[columns]} ${className}`}>
      {tabs.map((tab) => {
        const isActive = tab.id === activeTab;
        const variant = tab.activeVariant ?? 'black';
        return (
          <button
            key={tab.id}
            type="button"
            data-testid={tab.testId}
            data-active={isActive ? 'true' : undefined}
            aria-pressed={isActive}
            onClick={() => onTabChange(tab.id)}
            className={`inline-flex items-center justify-center gap-2 border font-extrabold uppercase tracking-wider transition ${SIZE_CLS[size]} ${
              isActive
                ? ACTIVE_TAB_CLS[variant]
                : 'border-[#0A0A0A] bg-white text-zinc-700 hover:text-[#0A0A0A]'
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export type FitCoreScrollHeightPreset = 'xs' | 'sm' | 'md' | 'lg';

const SCROLL_HEIGHT_MAP: Record<FitCoreScrollHeightPreset, string> = {
  xs: 'h-[240px]',
  sm: 'h-[300px]',
  md: 'h-[340px]',
  lg: 'h-[380px]',
};

export interface FitCoreFixedScrollBoxProps {
  heightPreset?: FitCoreScrollHeightPreset;
  heightClassName?: string;
  isLoading?: boolean;
  isEmpty?: boolean;
  loadingContent?: ReactNode;
  emptyContent?: ReactNode;
  className?: string;
  contentClassName?: string;
  testId?: string;
  children: ReactNode;
}

/**
 * FitCoreFixedScrollBox — Fixed-height inline scroll container (h-[...], never max-h-*).
 * Keeps exact pixel geometry regardless of item count (0, 1, or 50 items) and centers
 * loading/empty states vertically inside the locked box.
 */
export function FitCoreFixedScrollBox({
  heightPreset = 'md',
  heightClassName,
  isLoading = false,
  isEmpty = false,
  loadingContent,
  emptyContent,
  className = '',
  contentClassName = '',
  testId,
  children,
}: FitCoreFixedScrollBoxProps) {
  const resolvedHeight = heightClassName ?? SCROLL_HEIGHT_MAP[heightPreset];

  return (
    <div
      data-testid={testId}
      className={`fitcore-scroll overflow-y-auto ${resolvedHeight} ${className}`}
    >
      {isLoading ? (
        <div className="flex h-full flex-col items-center justify-center p-6 text-center">
          {loadingContent ?? (
            <p className="font-mono text-xs font-bold uppercase text-zinc-600">
              ĐANG TẢI DỮ LIỆU...
            </p>
          )}
        </div>
      ) : isEmpty ? (
        <div className="flex h-full flex-col items-center justify-center p-6 text-center">
          {emptyContent ?? (
            <p className="text-xs text-zinc-600">Hiện chưa có mục nào khả dụng.</p>
          )}
        </div>
      ) : contentClassName ? (
        <div className={contentClassName}>{children}</div>
      ) : (
        children
      )}
    </div>
  );
}
