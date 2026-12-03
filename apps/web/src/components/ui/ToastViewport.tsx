'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useToastStore, type ToastVariant } from '@/lib/toast';

const VARIANT_STYLES: Record<
  ToastVariant,
  { border: string; bar: string; iconColor: string; label: string }
> = {
  success: {
    border: 'border-l-[#16A34A]',
    bar: 'bg-[#16A34A]',
    iconColor: 'text-[#16A34A]',
    label: 'THÀNH CÔNG',
  },
  error: {
    border: 'border-l-[#DC2626]',
    bar: 'bg-[#DC2626]',
    iconColor: 'text-[#DC2626]',
    label: 'LỖI HỆ THỐNG',
  },
  info: {
    border: 'border-l-[#FF5500]',
    bar: 'bg-[#FF5500]',
    iconColor: 'text-[#FF5500]',
    label: 'THÔNG BÁO',
  },
};

export function ToastViewport() {
  const { toasts, dismiss } = useToastStore();

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-5 top-5 z-[100] flex w-full max-w-sm flex-col gap-3"
    >
      <AnimatePresence initial={false}>
        {toasts.map((item) => {
          const style = VARIANT_STYLES[item.variant];
          const Icon =
            item.variant === 'success'
              ? CheckCircle2
              : item.variant === 'error'
                ? AlertTriangle
                : Info;

          return (
            <motion.div
              key={item.id}
              initial={{ opacity: 0, x: 48, scale: 0.96 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 48, scale: 0.96 }}
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              className={`pointer-events-auto relative overflow-hidden border border-[#262626] border-l-[3px] ${style.border} bg-[#0A0A0A]/95 p-4 text-white shadow-2xl backdrop-blur-md`}
            >
              <div className="flex items-start gap-3">
                <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${style.iconColor}`} />
                <div className="min-w-0 flex-1">
                  <p className={`font-mono text-[10px] font-extrabold uppercase tracking-widest ${style.iconColor}`}>
                    {style.label}
                  </p>
                  <p className="mt-0.5 text-xs font-bold leading-snug text-white">{item.title}</p>
                  {item.description && (
                    <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">
                      {item.description}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  aria-label="Đóng thông báo"
                  onClick={() => dismiss(item.id)}
                  className="text-zinc-500 transition hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Auto-dismiss progress bar */}
              <motion.div
                initial={{ scaleX: 1 }}
                animate={{ scaleX: 0 }}
                transition={{ duration: item.durationMs / 1000, ease: 'linear' }}
                style={{ transformOrigin: 'left' }}
                className={`absolute bottom-0 left-0 h-[2px] w-full ${style.bar}`}
              />
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
