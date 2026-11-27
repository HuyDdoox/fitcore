'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import type { ApiResponse } from '@gympilot/shared';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { apiClient } from '@/lib/api';
import { formatVnd } from '@/lib/utils';

type Cycle = 'ALL' | 'MONTHLY' | 'QUARTERLY' | 'SESSION_PACK';

interface ApiPlan {
  id: string;
  name: string;
  type: string;
  price: number;
  durationDays: number | null;
  totalSessions: number | null;
  description: string | null;
  isActive: boolean;
}

export default function MembershipsPage() {
  const [cycle, setCycle] = useState<Cycle>('ALL');
  const [plans, setPlans] = useState<ApiPlan[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void apiClient
      .get<ApiResponse<ApiPlan[]>>('/plans?isActive=true')
      .then((res) => {
        if (res.data.success) setPlans(res.data.data);
      })
      .catch(() => {
        setPlans([]);
      })
      .finally(() => setLoading(false));
  }, []);

  const visiblePlans =
    cycle === 'ALL' ? plans : plans.filter((p) => p.type === cycle);

  return (
    <div className="min-h-[calc(100vh-65px)] bg-[#F5F5F7] text-[#0A0A0A]">
      {/* Dark Header Strip */}
      <section className="bg-[#0A0A0A] px-6 py-14 text-center text-white">
        <h1 className="text-3xl font-extrabold uppercase tracking-tight sm:text-4xl">
          GÓI HỘI VIÊN
        </h1>
        <p className="mt-2 text-sm text-zinc-400">
          Lựa chọn lộ trình tập luyện linh hoạt cho mục tiêu của bạn
        </p>

        {/* 0px Cycle Switcher */}
        <div className="mt-7 inline-flex flex-wrap border border-[#262626] bg-[#161616]">
          {(
            [
              ['ALL', 'TẤT CẢ GÓI'],
              ['MONTHLY', 'THEO THÁNG'],
              ['QUARTERLY', 'THEO QUÝ'],
              ['SESSION_PACK', 'THEO BUỔI'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setCycle(key)}
              className={`px-5 py-2.5 text-xs font-bold uppercase tracking-wider transition ${
                cycle === key
                  ? 'bg-[#FF5500] text-white'
                  : 'text-zinc-300 hover:bg-[#262626] hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      {/* Light Alabaster Pricing Grid */}
      <section className="mx-auto max-w-7xl px-6 py-14">
        {loading ? (
          <div className="border border-[#E4E4E7] bg-white p-10 text-center text-sm text-zinc-500">
            Đang tải danh sách gói tập từ cơ sở dữ liệu...
          </div>
        ) : visiblePlans.length === 0 ? (
          <div className="border border-[#E4E4E7] bg-white p-10 text-center text-sm text-zinc-500">
            Chưa có gói tập nào thuộc nhóm này.
          </div>
        ) : (
          <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
            {visiblePlans.map((plan, idx) => {
              const featured = idx === 1 || plan.type === 'QUARTERLY';
              const features = [
                plan.durationDays ? `Thời hạn sử dụng: ${plan.durationDays} ngày` : 'Linh hoạt thời gian',
                plan.totalSessions ? `Bao gồm ${plan.totalSessions} buổi tập check-in` : 'Không giới hạn lượt check-in QR',
                'Áp dụng trực tiếp mã giảm giá từ Ví Voucher',
                'Hỗ trợ đặt lớp nhóm & theo dõi InBody trên Member Portal',
              ];
              return (
                <div
                  key={plan.id}
                  className={`relative flex flex-col justify-between border p-8 ${
                    featured
                      ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white'
                      : 'border-[#E4E4E7] bg-white text-[#0A0A0A]'
                  }`}
                >
                  {featured && (
                    <div className="absolute left-0 right-0 top-0 flex justify-end border-t-[3px] border-[#FF5500]">
                      <span className="bg-[#FF5500] px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-white">
                        PHỔ BIẾN NHẤT
                      </span>
                    </div>
                  )}

                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-widest text-[#FF5500]">
                      0{idx + 1} / {plan.type}
                    </p>
                    <h2 className="mt-1 text-xl font-extrabold uppercase tracking-tight">
                      {plan.name}
                    </h2>
                    <p className={`mt-1 text-xs ${featured ? 'text-zinc-400' : 'text-zinc-500'}`}>
                      {plan.description ?? 'Gói hội viên tiêu chuẩn FitCore'}
                    </p>

                    <div className="mt-6 flex items-baseline gap-1.5">
                      <span className="text-3xl font-extrabold tabular-nums">
                        {formatVnd(plan.price)}
                      </span>
                    </div>

                    <ul className="mt-7 space-y-3.5 text-sm">
                      {features.map((feat) => (
                        <li key={feat} className="flex items-start gap-2.5">
                          <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#FF5500]" />
                          <span className={featured ? 'text-zinc-200' : 'text-zinc-700'}>
                            {feat}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <Link
                    href={`/checkout?planId=${encodeURIComponent(plan.id)}`}
                    className={`mt-8 block w-full py-3.5 text-center text-xs font-extrabold uppercase tracking-wider transition ${
                      featured
                        ? 'bg-[#FF5500] text-white hover:bg-[#E04B00]'
                        : 'border border-[#0A0A0A] bg-white text-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-white'
                    }`}
                  >
                    ĐĂNG KÝ NGAY
                  </Link>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Bottom Promo Banner */}
      <section className="border-t border-[#262626] bg-[#0A0A0A] px-6 py-6 text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
          <p className="text-base font-extrabold uppercase tracking-tight sm:text-lg">
            ƯU ĐÃI HỘI VIÊN MỚI —{' '}
            <span className="text-[#FF5500]">GIẢM NGAY 150.000₫ / 20%</span> VỚI VOUCHER GYMNEW150K &amp; FITCORE20
          </p>
          <Link
            href="/checkout"
            className="inline-flex items-center gap-2 bg-[#FF5500] px-5 py-3 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-[#E04B00]"
          >
            NHẬN ƯU ĐÃI <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      <PublicFooter />
    </div>
  );
}
