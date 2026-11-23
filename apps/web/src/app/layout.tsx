import type { Metadata } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';
import { Providers } from '@/components/providers';
import { ToastViewport } from '@/components/ui/ToastViewport';

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin', 'vietnamese'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-jakarta',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'FITCORE — Nền tảng Gym & Fitness Đa chi nhánh (Swiss Architectural)',
  description:
    'Hệ thống quản lý phòng tập chuẩn Swiss Architectural 0px: Public Website, Member Portal với Ví Voucher & QR Check-in, và Admin Dashboard 6 vai trò.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" className={jakarta.variable}>
      <body className="font-sans bg-[#0A0A0A] text-white">
        <Providers>
          {children}
          <ToastViewport />
        </Providers>
      </body>
    </html>
  );
}
