'use client';

import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';

export type FitCoreModalSize = 'sm' | 'md' | 'lg' | 'xl';
export type FitCoreModalShadow = 'orange' | 'black' | 'none';

const MODAL_WIDTH_MAP: Record<FitCoreModalSize, string> = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-3xl',
};

const MODAL_HEIGHT_MAP: Record<FitCoreModalSize, string> = {
  sm: 'h-[min(440px,84vh)]',
  md: 'h-[min(560px,86vh)]',
  lg: 'h-[min(640px,88vh)]',
  xl: 'h-[min(700px,90vh)]',
};

const MODAL_SHADOW_MAP: Record<FitCoreModalShadow, string> = {
  orange: 'shadow-[6px_6px_0px_#FF5500]',
  black: 'shadow-[6px_6px_0px_#0A0A0A]',
  none: '',
};

export interface FitCoreModalProps {
  open: boolean;
  onClose: () => void;
  size?: FitCoreModalSize;
  widthClassName?: string;
  heightClassName?: string;
  accentShadow?: FitCoreModalShadow;
  testId?: string;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  eyebrow?: ReactNode;
  title?: ReactNode;
  titleId?: string;
  headerActions?: ReactNode;
  closeAriaLabel?: string;
  customHeader?: ReactNode;
  subHeader?: ReactNode;
  footer?: ReactNode;
  bodyClassName?: string;
  dialogClassName?: string;
  printFriendly?: boolean;
  closeOnBackdrop?: boolean;
  children: ReactNode;
}

/**
 * FitCoreModal — Neo-Brutalist Fixed-Geometry Modal Shell.
 * Locks both width and viewport-safe height (h-[min(...)] instead of variable max-h-*)
 * so Header, Tab Bar (subHeader), and Footer NEVER shift vertically when switching tabs,
 * filtering items, or displaying loading/empty states.
 */
export function FitCoreModal({
  open,
  onClose,
  size = 'lg',
  widthClassName,
  heightClassName,
  accentShadow = 'orange',
  testId,
  ariaLabel,
  ariaLabelledBy,
  eyebrow,
  title,
  titleId,
  headerActions,
  closeAriaLabel = 'Đóng hộp thoại',
  customHeader,
  subHeader,
  footer,
  bodyClassName = 'bg-[#F5F5F7] p-5',
  dialogClassName = '',
  printFriendly = false,
  closeOnBackdrop = true,
  children,
}: FitCoreModalProps) {
  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const resolvedWidth = widthClassName ?? MODAL_WIDTH_MAP[size];
  const resolvedHeight = heightClassName ?? MODAL_HEIGHT_MAP[size];
  const resolvedShadow = MODAL_SHADOW_MAP[accentShadow];
  const resolvedLabelledBy = ariaLabelledBy ?? (title && titleId ? titleId : undefined);

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm ${
        printFriendly ? 'print:static print:block print:bg-white print:p-0 print:backdrop-blur-none' : ''
      }`}
      onClick={() => {
        if (closeOnBackdrop) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        aria-labelledby={resolvedLabelledBy}
        data-testid={testId}
        onClick={(e) => e.stopPropagation()}
        className={`flex w-full flex-col overflow-hidden border-2 border-[#0A0A0A] bg-white text-[#0A0A0A] ${resolvedWidth} ${resolvedHeight} ${resolvedShadow} ${
          printFriendly
            ? 'print:h-auto print:max-h-none print:overflow-visible print:border-0 print:shadow-none'
            : ''
        } ${dialogClassName}`}
      >
        {/* Pinned Header (shrink-0, 0px vertical shift) */}
        {customHeader ? (
          <div className="shrink-0">{customHeader}</div>
        ) : (
          <div
            className={`flex shrink-0 items-center justify-between gap-4 border-b border-[#262626] bg-[#0A0A0A] px-5 py-4 text-white ${
              printFriendly ? 'print:border-b-2 print:border-[#0A0A0A] print:bg-white print:text-[#0A0A0A]' : ''
            }`}
          >
            <div className="min-w-0 flex-1">
              {eyebrow && (
                <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#FF5500]">
                  {eyebrow}
                </p>
              )}
              {title && (
                <h3
                  id={titleId}
                  className="mt-0.5 truncate text-base font-extrabold uppercase leading-snug"
                >
                  {title}
                </h3>
              )}
            </div>

            <div className={`flex shrink-0 items-center gap-2.5 ${printFriendly ? 'print:hidden' : ''}`}>
              {headerActions}
              <button
                type="button"
                aria-label={closeAriaLabel}
                onClick={onClose}
                className="flex h-9 w-9 shrink-0 items-center justify-center border border-[#262626] bg-[#161616] text-zinc-200 transition hover:border-[#FF5500] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* Pinned SubHeader / Tab Bar (shrink-0, 0px vertical shift) */}
        {subHeader && (
          <div className={`shrink-0 ${printFriendly ? 'print:hidden' : ''}`}>{subHeader}</div>
        )}

        {/* Scrollable Inner Body (flex-1 absorbs all content variance without moving the frame) */}
        <div
          className={`fitcore-scroll min-h-0 flex-1 overflow-y-auto ${
            printFriendly ? 'print:max-h-none print:overflow-visible' : ''
          } ${bodyClassName}`}
        >
          {children}
        </div>

        {/* Pinned Footer (shrink-0, 0px vertical shift) */}
        {footer && (
          <div className={`shrink-0 ${printFriendly ? 'print:hidden' : ''}`}>{footer}</div>
        )}
      </div>
    </div>
  );
}
