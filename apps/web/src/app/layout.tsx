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
  title: 'FITCORE — Hệ Thống Phòng Tập & Huấn Luyện Cá Nhân Chuẩn Quốc Tế',
  description:
    'Hệ thống phòng tập thể hình, lớp nhóm Studio và huấn luyện viên cá nhân PT 1:1 chuẩn quốc tế tại TP.HCM.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" className={jakarta.variable}>
      <head>
        <link rel="preconnect" href="https://fitcore-api-oylw.onrender.com" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://fitcore-api-oylw.onrender.com" />
      </head>
      <body className="font-sans bg-[#0A0A0A] text-white">
        <Providers>
          {children}
          <ToastViewport />
        </Providers>
      </body>
    </html>
  );
}
