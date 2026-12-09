'use client';

import { useEffect, useState } from 'react';

interface UserAvatarProps {
  src?: string | null;
  name?: string | null;
  alt?: string;
  className?: string;
  fallbackClassName?: string;
  initialsLength?: 1 | 2;
}

export function UserAvatar({
  src,
  name,
  alt,
  className = 'h-8 w-8 shrink-0 object-cover',
  fallbackClassName = 'flex h-8 w-8 shrink-0 items-center justify-center bg-[#0A0A0A] text-xs font-extrabold text-white',
  initialsLength = 2,
}: UserAvatarProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const cleanSrc = (src ?? '').trim();
  const cleanName = (name ?? '').trim();
  const initials = (cleanName ? cleanName.slice(0, initialsLength) : 'FC').toUpperCase();

  if (cleanSrc && !failed) {
    return (
      <img
        src={cleanSrc}
        alt={alt ?? (cleanName || 'Avatar')}
        referrerPolicy="no-referrer"
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className={className}
      />
    );
  }

  return (
    <div aria-label={alt ?? (cleanName || 'Avatar')} className={fallbackClassName}>
      {initials}
    </div>
  );
}
