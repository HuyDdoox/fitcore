'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { ClipboardList, Plus, User } from 'lucide-react';
import type { ApiResponse } from '@gympilot/shared';
import { NotificationBell } from '@/components/notifications/NotificationBell';
import { LuxuryStageEntrance, ScrollRevealSection } from '@/components/ui/ScrollRevealSection';
import { apiClient } from '@/lib/api';

const MemberInBodyLineChart = dynamic(
  () => import('@/components/charts/MemberInBodyLineChart').then((m) => m.MemberInBodyLineChart),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full items-center justify-center bg-[#F5F5F7] font-mono text-xs font-bold uppercase text-zinc-400">
        ĐANG TẢI BIỂU ĐỒ...
      </div>
    ),
  }
);

interface BodyMetric {
  id: string;
  date: string;
  weightKg: number;
  bodyFatPct: number;
  muscleMassKg: number;
  bmi: number;
  note: string;
}

interface WorkoutPlanItem {
  id: string;
  trainerId: string;
  trainerName: string;
  title: string;
  goal: string | null;
  schedule: string;
  exercises: string;
  notes: string | null;
  createdAt: string;
}

export default function MemberProgressPage() {
  const [records, setRecords] = useState<BodyMetric[]>([]);
  const [stage2Revealed, setStage2Revealed] = useState(false);
  const [workoutPlans, setWorkoutPlans] = useState<WorkoutPlanItem[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [weightKg, setWeightKg] = useState('68.0');
  const [bodyFatPct, setBodyFatPct] = useState('15.8');
  const [muscleMassKg, setMuscleMassKg] = useState('35.1');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    void apiClient
      .get<ApiResponse<BodyMetric[]>>('/portal/progress')
      .then((res) => {
        if (res.data.success) setRecords(res.data.data);
      })
      .catch(() => {});

    void apiClient
      .get<ApiResponse<WorkoutPlanItem[]>>('/portal/workout-plans')
      .then((res) => {
        if (res.data.success) setWorkoutPlans(res.data.data);
      })
      .catch(() => {});
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await apiClient.post<ApiResponse<BodyMetric>>('/portal/progress', {
        weightKg: Number(weightKg),
        bodyFatPct: Number(bodyFatPct),
        muscleMassKg: Number(muscleMassKg),
        note: note || undefined,
      });
      if (res.data.success) {
        const created = res.data.data;
        setRecords((prev) => [created, ...prev]);
        setShowForm(false);
        setNote('');
        setFeedback('Đã lưu chỉ số InBody mới thành công!');
      }
    } catch {
      setFeedback('Không thể lưu chỉ số. Vui lòng kiểm tra đăng nhập và giá trị hợp lệ.');
    } finally {
      setSaving(false);
    }
  };

  const latest = records[0];
  const chartData = [...records].reverse().map((r) => ({
    date: r.date,
    weight: r.weightKg,
    fat: r.bodyFatPct,
  }));

  return (
    <div className="flex flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b-2 border-[#0A0A0A] bg-white px-6 py-4">
        <div>
          <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#FF5500]">
            MEMBER PORTAL / TIẾN ĐỘ TẬP
          </p>
          <h1 className="text-2xl font-extrabold uppercase tracking-tight text-[#0A0A0A]">
            TIẾN ĐỘ &amp; CHỈ SỐ CƠ THỂ
          </h1>
        </div>
        <div className="flex items-center gap-2.5 text-xs">
          <button
            type="button"
            onClick={() => setShowForm((s) => !s)}
            className="inline-flex items-center gap-1.5 bg-[#FF5500] px-4 py-2.5 font-bold uppercase tracking-wider text-white hover:bg-[#E04B00]"
          >
            <Plus className="h-3.5 w-3.5" /> CẬP NHẬT CHỈ SỐ
          </button>
          <NotificationBell variant="light" viewport="desktop-only" />
          <div className="flex h-9 w-9 items-center justify-center bg-[#0A0A0A] text-white">
            <User className="h-4 w-4" />
          </div>
        </div>
      </header>

      <main className="space-y-6 p-6">
        {feedback && (
          <div className="border border-[#16A34A] bg-[#16A34A]/10 p-3 text-xs font-bold text-[#16A34A]">
            {feedback}
          </div>
        )}

        {showForm && (
          <form onSubmit={handleSave} className="border border-[#0A0A0A] bg-white p-6">
            <h2 className="text-sm font-extrabold uppercase">NHẬP CHỈ SỐ INBODY MỚI</h2>
            <div className="mt-4 grid gap-4 text-xs sm:grid-cols-4">
              <div>
                <label className="block font-bold text-zinc-600">Cân nặng (kg)</label>
                <input
                  type="number"
                  step="0.1"
                  required
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                  className="mt-1 w-full border border-[#E4E4E7] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-bold text-zinc-600">Tỷ lệ mỡ (%)</label>
                <input
                  type="number"
                  step="0.1"
                  required
                  value={bodyFatPct}
                  onChange={(e) => setBodyFatPct(e.target.value)}
                  className="mt-1 w-full border border-[#E4E4E7] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-bold text-zinc-600">Khối lượng cơ (kg)</label>
                <input
                  type="number"
                  step="0.1"
                  required
                  value={muscleMassKg}
                  onChange={(e) => setMuscleMassKg(e.target.value)}
                  className="mt-1 w-full border border-[#E4E4E7] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-bold text-zinc-600">Ghi chú</label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="VD: Đo sau tập sáng"
                  className="mt-1 w-full border border-[#E4E4E7] px-3 py-2"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="mt-4 bg-[#0A0A0A] px-5 py-2.5 text-xs font-extrabold uppercase text-white hover:bg-[#FF5500]"
            >
              {saving ? 'ĐANG LƯU...' : 'LƯU CHỈ SỐ INBODY'}
            </button>
          </form>
        )}

        {/* Stage 1: 4 InBody KPI Cards + Progress Chart */}
        <LuxuryStageEntrance className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { label: 'CÂN NẶNG', val: latest ? `${latest.weightKg} kg` : '—', top: 'border-t-[#FF5500]' },
            { label: 'TỶ LỆ MỠ', val: latest ? `${latest.bodyFatPct}%` : '—', top: 'border-t-[#FF5500]' },
            { label: 'KHỐI LƯỢNG CƠ', val: latest ? `${latest.muscleMassKg} kg` : '—', top: 'border-t-[#FF5500]' },
            { label: 'CHỈ SỐ BMI', val: latest ? `${latest.bmi}` : '—', top: 'border-t-[#0A0A0A]' },
          ].map((k) => (
            <div key={k.label} className={`border border-[#E4E4E7] border-t-[3px] ${k.top} bg-white p-5`}>
              <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">{k.label}</p>
              <p className="mt-2 text-3xl font-extrabold tabular-nums">{k.val}</p>
            </div>
          ))}
        </div>

        {/* Chart */}
        <div className="border border-[#E4E4E7] bg-white p-6">
          <h2 className="text-sm font-extrabold uppercase tracking-tight">
            BIỂU ĐỒ CÂN NẶNG &amp; TỶ LỆ MỠ
          </h2>
          <div className="mt-5 h-56 w-full">
            <MemberInBodyLineChart data={chartData} />
          </div>
        </div>
        </LuxuryStageEntrance>

        {/* Stage 2 (Scroll-to-Load): Trainer Prescribed Workout Plans */}
        <ScrollRevealSection
          surface="light"
          gateLabel={`CUỘN XUỐNG ĐỂ XEM GIÁO ÁN TỪ HLV (${workoutPlans.length})`}
          onReveal={() => setStage2Revealed(true)}
        >
        <section className="border border-[#0A0A0A] bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E4E7] pb-3">
            <div className="flex items-center gap-2">
              <ClipboardList className="h-4 w-4 text-[#FF5500]" />
              <h2 className="text-sm font-extrabold uppercase tracking-tight">
                GIÁO ÁN TẬP LUYỆN TỪ HUẤN LUYỆN VIÊN ({workoutPlans.length})
              </h2>
            </div>
            <span className="font-mono text-[10px] font-bold uppercase text-zinc-500">
              ĐỒNG BỘ TRỰC TIẾP TỪ TRAINER PORTAL
            </span>
          </div>

          {workoutPlans.length === 0 ? (
            <p className="mt-4 text-xs text-zinc-500">
              Bạn chưa được giao giáo án cá nhân hóa nào. Khi Huấn luyện viên giao giáo án mới, nội dung bài tập sẽ xuất hiện ngay tại đây.
            </p>
          ) : (
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              {workoutPlans.map((wp) => (
                <div key={wp.id} className="border border-[#E4E4E7] bg-[#F5F5F7] p-4 text-xs">
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#E4E4E7] pb-2.5">
                    <div>
                      <h3 className="text-sm font-extrabold uppercase text-[#0A0A0A]">{wp.title}</h3>
                      <p className="mt-0.5 text-[11px] font-semibold text-zinc-500">
                        HLV: <strong className="text-[#0A0A0A]">{wp.trainerName}</strong> •{' '}
                        {new Date(wp.createdAt).toLocaleDateString('vi-VN')}
                      </p>
                    </div>
                    <span className="bg-[#0A0A0A] px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase text-[#FF5500]">
                      {wp.schedule}
                    </span>
                  </div>
                  {wp.goal && (
                    <p className="mt-2 font-bold text-[#0A0A0A]">
                      Mục tiêu: <span className="font-medium text-zinc-700">{wp.goal}</span>
                    </p>
                  )}
                  <div className="mt-2.5 border border-[#E4E4E7] bg-white p-3">
                    <p className="mb-1 text-[10px] font-extrabold uppercase tracking-wider text-zinc-400">
                      BÀI TẬP CHI TIẾT
                    </p>
                    <p className="whitespace-pre-line leading-relaxed text-[#0A0A0A]">
                      {wp.exercises}
                    </p>
                  </div>
                  {wp.notes && (
                    <p className="mt-2 text-[11px] text-zinc-600">
                      <strong>Dinh dưỡng &amp; Lưu ý:</strong> {wp.notes}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
        </ScrollRevealSection>

        {/* Stage 3 (Chained Scroll-to-Load): InBody History Table */}
        <ScrollRevealSection
          surface="light"
          enabled={stage2Revealed}
          gateLabel={`CUỘN TIẾP ĐỂ XEM LỊCH SỬ ĐO INBODY (${records.length} LẦN)`}
        >
        <div className="border border-[#E4E4E7] bg-white">
          <div className="border-b border-[#E4E4E7] px-6 py-4">
            <h2 className="text-sm font-extrabold uppercase tracking-tight">LỊCH SỬ ĐO INBODY</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E4E4E7] bg-[#F5F5F7] font-bold uppercase text-zinc-600">
                <tr>
                  <th className="px-6 py-3">NGÀY ĐO</th>
                  <th className="px-6 py-3">CÂN NẶNG</th>
                  <th className="px-6 py-3">MỠ CƠ THỂ</th>
                  <th className="px-6 py-3">CƠ XƯƠNG</th>
                  <th className="px-6 py-3">BMI</th>
                  <th className="px-6 py-3">GHI CHÚ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7]">
                {records.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-6 text-center text-zinc-500">
                      Chưa có dữ liệu InBody. Hãy bấm &quot;CẬP NHẬT CHỈ SỐ&quot; để ghi nhận.
                    </td>
                  </tr>
                ) : (
                  records.map((row) => (
                    <tr key={row.id}>
                      <td className="px-6 py-3.5 font-mono font-semibold">{row.date}</td>
                      <td className="px-6 py-3.5 tabular-nums">{row.weightKg} kg</td>
                      <td className="px-6 py-3.5 tabular-nums">{row.bodyFatPct}%</td>
                      <td className="px-6 py-3.5 tabular-nums">{row.muscleMassKg} kg</td>
                      <td className="px-6 py-3.5 tabular-nums">{row.bmi}</td>
                      <td className="px-6 py-3.5 text-zinc-600">{row.note}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
        </ScrollRevealSection>
      </main>
    </div>
  );
}
