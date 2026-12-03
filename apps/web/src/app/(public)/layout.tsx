import type { ReactNode } from 'react';
import { PublicHeader } from '@/components/layout/PublicHeader';

export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-[#0A0A0A]">
      <PublicHeader />
      <div className="flex-1">{children}</div>
    </div>
  );
}
