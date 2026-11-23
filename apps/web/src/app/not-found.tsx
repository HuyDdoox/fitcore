import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#0A0A0A] px-6 text-center text-white">
      <p className="font-mono text-sm font-extrabold uppercase tracking-widest text-[#FF5500]">
        404
      </p>
      <h1 className="mt-2 text-3xl font-extrabold uppercase tracking-tight">
        KHÔNG TÌM THẤY TRANG
      </h1>
      <p className="mt-2 max-w-md text-sm text-zinc-400">
        Đường dẫn bạn truy cập không tồn tại trong hệ thống FITCORE.
      </p>
      <Link
        href="/"
        className="mt-6 bg-[#FF5500] px-6 py-3 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-[#E04B00]"
      >
        VỀ TRANG CHỦ
      </Link>
    </div>
  );
}
