import Link from 'next/link';
import { ShieldAlert } from 'lucide-react';

export default function ForbiddenPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#0A0A0A] px-6 text-center text-white">
      <div className="flex h-16 w-16 items-center justify-center border border-[#DC2626] bg-[#161616] text-[#DC2626]">
        <ShieldAlert className="h-8 w-8" />
      </div>
      <h1 className="mt-5 text-3xl font-extrabold uppercase tracking-tight">
        403 — KHÔNG CÓ QUYỀN TRUY CẬP
      </h1>
      <p className="mt-2 max-w-md text-sm text-zinc-400">
        Tài khoản hoặc phạm vi chi nhánh hiện tại của bạn không được phép truy cập tài nguyên này theo ma trận RBAC 6 vai trò.
      </p>
      <Link
        href="/"
        className="mt-6 bg-[#FF5500] px-6 py-3 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-[#E04B00]"
      >
        QUAY VỀ TRANG CHỦ
      </Link>
    </div>
  );
}
