'use client';

import { useState } from 'react';

export function ExpandableText({
  text,
  fallback = '—',
  threshold = 85,
  className = 'text-zinc-500',
  maxWidthClass = 'max-w-[340px]',
}: {
  text: string | null | undefined;
  fallback?: string;
  threshold?: number;
  className?: string;
  maxWidthClass?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const clean = (text ?? '').trim();

  if (!clean) {
    return <span className="text-zinc-400">{fallback}</span>;
  }

  const isLong = clean.length > threshold;

  return (
    <div className={maxWidthClass}>
      <p
        title={isLong && !expanded ? clean : undefined}
        className={`${className} break-words leading-relaxed ${
          expanded ? 'whitespace-pre-line' : 'line-clamp-2'
        }`}
      >
        {clean}
      </p>
      {isLong && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="mt-1.5 inline-flex items-center border border-[#FF5500]/50 bg-orange-50/60 px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-wider text-[#FF5500]"
        >
          {expanded ? 'Thu gọn ▴' : 'Xem thêm ▾'}
        </button>
      )}
    </div>
  );
}
