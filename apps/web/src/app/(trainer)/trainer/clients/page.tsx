'use client';

import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, ClipboardList, Plus, Search, X } from 'lucide-react';
import type { ApiResponse } from '@gympilot/shared';
import { apiClient } from '@/lib/api';
import { LuxuryStageEntrance } from '@/components/ui/ScrollRevealSection';
import { toast } from '@/lib/toast';

interface MetricItem {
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
  title: string;
  goal: string | null;
  schedule: string;
  exercises: string;
  notes: string | null;
  createdAt: string;
}

interface ClientItem {
  memberId: string;
  userId: string;
  fullName: string;
  email: string;
  phone: string | null;
  gender: string | null;
  notes: string | null;
  ptSessionCount: number;
  completedPtCount: number;
  lastSessionAt: string | null;
  recentMetrics: MetricItem[];
  workoutPlans?: WorkoutPlanItem[];
}

export default function TrainerClientsPage() {
  const [search, setSearch] = useState('');
  const [selectedClient, setSelectedClient] = useState<ClientItem | null>(null);
  const [weightKg, setWeightKg] = useState('68.0');
  const [bodyFatPct, setBodyFatPct] = useState('16.0');
  const [muscleMassKg, setMuscleMassKg] = useState('34.5');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  // Workout Plan modal state
  const [workoutClient, setWorkoutClient] = useState<ClientItem | null>(null);
  const [wpTitle, setWpTitle] = useState('');
  const [wpGoal, setWpGoal] = useState('');
  const [wpSchedule, setWpSchedule] = useState('T2 - T4 - T6 (60 phút/buổi)');
  const [wpExercises, setWpExercises] = useState('');
  const [wpNotes, setWpNotes] = useState('');
  const [savingWorkout, setSavingWorkout] = useState(false);

  const { data: clients = [], isLoading, refetch } = useQuery({
    queryKey: ['trainer-clients'],
    queryFn: async () => {
      const res = await apiClient.get<ApiResponse<ClientItem[]>>('/trainer/clients');
      return res.data.success ? res.data.data : [];
    },
    retry: false,
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter(
      (c) =>
        c.fullName.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        (c.phone ?? '').toLowerCase().includes(q)
    );
  }, [clients, search]);

  const handleLogMetric = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClient) return;
    setSaving(true);
    try {
      await apiClient.post(`/trainer/clients/${selectedClient.memberId}/progress`, {
        weightKg: Number(weightKg),
        bodyFatPct: Number(bodyFatPct),
        muscleMassKg: Number(muscleMassKg),
        note: note.trim() || undefined,
      });
      toast.success(
        'Đã lưu chỉ số InBody!',
        `Học viên ${selectedClient.fullName} sẽ thấy chỉ số mới ngay trên Member Portal.`
      );
      setSelectedClient(null);
      setNote('');
      await refetch();
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể ghi nhận chỉ số InBody.';
      toast.error('Lưu thất bại', msg);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveWorkoutPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workoutClient) return;
    setSavingWorkout(true);
    try {
      await apiClient.post(`/trainer/clients/${workoutClient.memberId}/workout-plans`, {
        title: wpTitle.trim(),
        goal: wpGoal.trim() || undefined,
        schedule: wpSchedule.trim(),
        exercises: wpExercises.trim(),
        notes: wpNotes.trim() || undefined,
      });
      toast.success(
        'Đã giao giáo án cho học viên!',
        `${workoutClient.fullName} đã nhận thông báo và có thể xem giáo án ngay trong mục Tiến độ.`
      );
      setWorkoutClient(null);
      setWpTitle('');
      setWpGoal('');
      setWpExercises('');
      setWpNotes('');
      await refetch();
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể lưu giáo án.';
      toast.error('Giao giáo án thất bại', msg);
    } finally {
      setSavingWorkout(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E4E4E7] bg-white px-6 py-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            TRAINER PORTAL / HỌC VIÊN &amp; TIẾN ĐỘ INBODY
          </p>
          <h1 className="text-2xl font-extrabold uppercase tracking-tight">
            DANH SÁCH HỌC VIÊN PHỤ TRÁCH
          </h1>
        </div>
        <div className="relative w-full text-xs sm:w-auto">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm học viên..."
            className="w-full border border-[#E4E4E7] bg-[#F5F5F7] py-2 pl-9 pr-3 outline-none focus:border-[#FF5500] sm:w-56"
          />
        </div>
      </header>

      <main className="space-y-5 p-6">
        <LuxuryStageEntrance className="space-y-5">
        {isLoading ? (
          <div className="border border-[#E4E4E7] bg-white p-8 text-center text-xs font-bold uppercase tracking-widest text-zinc-400">
            ĐANG TẢI DANH SÁCH HỌC VIÊN...
          </div>
        ) : filtered.length === 0 ? (
          <div className="border border-[#E4E4E7] bg-white p-10 text-center text-xs text-zinc-500">
            Chưa có học viên nào đặt lịch PT hoặc tham gia lớp học của bạn.
          </div>
        ) : (
          <div className="grid gap-5 lg:grid-cols-2">
            {filtered.map((c) => {
              const latest = c.recentMetrics[0];
              return (
                <div key={c.memberId} className="min-w-0 flex flex-col justify-between border border-[#E4E4E7] bg-white p-6">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E4E4E7] pb-4">
                      <div className="min-w-0 flex-1">
                        <h2 className="text-base font-extrabold uppercase tracking-tight">
                          {c.fullName}
                        </h2>
                        <p className="mt-0.5 break-all text-xs text-zinc-500">
                          {c.email}
                          {c.phone ? ` • ${c.phone}` : ''}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setWorkoutClient(c);
                            setWpTitle('');
                            setWpGoal('');
                            setWpSchedule('T2 - T4 - T6 (60 phút/buổi)');
                            setWpExercises('');
                            setWpNotes('');
                          }}
                          className="inline-flex items-center gap-1 border border-[#0A0A0A] bg-white px-2.5 py-2 text-[11px] font-extrabold uppercase text-[#0A0A0A] transition hover:bg-[#0A0A0A] hover:text-white"
                        >
                          <ClipboardList className="h-3.5 w-3.5" /> GIAO GIÁO ÁN
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedClient(c);
                            if (latest) {
                              setWeightKg(String(latest.weightKg));
                              setBodyFatPct(String(latest.bodyFatPct));
                              setMuscleMassKg(String(latest.muscleMassKg));
                            }
                          }}
                          className="inline-flex items-center gap-1 bg-[#FF5500] px-3 py-2 text-[11px] font-extrabold uppercase text-white transition hover:bg-[#E04B00]"
                        >
                          <Plus className="h-3.5 w-3.5" /> ĐO INBODY
                        </button>
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap gap-2 text-[11px] font-bold">
                      <span className="bg-[#0A0A0A] px-2.5 py-1 text-white">
                        PT: {c.completedPtCount}/{c.ptSessionCount} buổi hoàn thành
                      </span>
                      {c.notes && (
                        <span className="border border-[#FF5500]/40 bg-[#FF5500]/5 px-2.5 py-1 text-[#FF5500]">
                          Lưu ý: {c.notes}
                        </span>
                      )}
                    </div>

                    <div className="mt-4">
                      <p className="mb-2 flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-zinc-400">
                        <Activity className="h-3.5 w-3.5 text-[#FF5500]" /> CHỈ SỐ INBODY GẦN NHẤT
                      </p>
                      {latest ? (
                        <div className="grid grid-cols-4 border border-[#E4E4E7] bg-[#F5F5F7] text-center">
                          <div className="border-r border-[#E4E4E7] p-3">
                            <p className="text-[10px] font-bold uppercase text-zinc-500">Cân nặng</p>
                            <p className="mt-0.5 text-sm font-extrabold tabular-nums">
                              {latest.weightKg} kg
                            </p>
                          </div>
                          <div className="border-r border-[#E4E4E7] p-3">
                            <p className="text-[10px] font-bold uppercase text-zinc-500">Mỡ cơ thể</p>
                            <p className="mt-0.5 text-sm font-extrabold tabular-nums text-[#FF5500]">
                              {latest.bodyFatPct}%
                            </p>
                          </div>
                          <div className="border-r border-[#E4E4E7] p-3">
                            <p className="text-[10px] font-bold uppercase text-zinc-500">Cơ xương</p>
                            <p className="mt-0.5 text-sm font-extrabold tabular-nums">
                              {latest.muscleMassKg} kg
                            </p>
                          </div>
                          <div className="p-3">
                            <p className="text-[10px] font-bold uppercase text-zinc-500">BMI</p>
                            <p className="mt-0.5 text-sm font-extrabold tabular-nums">
                              {latest.bmi}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <p className="border border-[#E4E4E7] bg-[#F5F5F7] p-3 text-xs text-zinc-500">
                          Chưa có dữ liệu InBody. Bấm &ldquo;ĐO INBODY&rdquo; để ghi nhận chỉ số đầu tiên.
                        </p>
                      )}
                      {latest && (
                        <p className="mt-2 text-[11px] text-zinc-500">
                          Ngày đo: {latest.date} {latest.note ? `• ${latest.note}` : ''}
                        </p>
                      )}
                    </div>

                    {(c.workoutPlans ?? []).length > 0 && (
                      <div className="mt-4 border-t border-[#E4E4E7] pt-4">
                        <p className="mb-2 flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-zinc-400">
                          <ClipboardList className="h-3.5 w-3.5 text-[#FF5500]" /> GIÁO ÁN ĐÃ GIAO (
                          {c.workoutPlans!.length})
                        </p>
                        <div className="space-y-2">
                          {c.workoutPlans!.slice(0, 2).map((wp) => (
                            <div
                              key={wp.id}
                              className="border border-[#E4E4E7] bg-[#F5F5F7] p-3 text-xs"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <p className="font-extrabold uppercase text-[#0A0A0A]">{wp.title}</p>
                                <span className="font-mono text-[10px] font-bold text-[#FF5500]">
                                  {wp.schedule}
                                </span>
                              </div>
                              {wp.goal && (
                                <p className="mt-0.5 text-[11px] font-semibold text-zinc-600">
                                  Mục tiêu: {wp.goal}
                                </p>
                              )}
                              <p className="mt-1 whitespace-pre-line text-[11px] text-zinc-700">
                                {wp.exercises}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        </LuxuryStageEntrance>
      </main>

      {/* Sharp 0px Modal for Logging Client InBody */}
      {selectedClient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md border border-[#0A0A0A] bg-white">
            <div className="flex items-center justify-between bg-[#0A0A0A] px-5 py-4 text-white">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-[#FF5500]">
                  CẬP NHẬT INBODY CHO HỌC VIÊN
                </p>
                <h3 className="text-base font-extrabold uppercase">{selectedClient.fullName}</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedClient(null)}
                aria-label="Đóng"
                className="flex h-8 w-8 items-center justify-center border border-[#262626] text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleLogMetric(e)} className="space-y-4 p-5 text-xs">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">Cân (kg)</label>
                  <input
                    type="number"
                    step="0.1"
                    required
                    value={weightKg}
                    onChange={(e) => setWeightKg(e.target.value)}
                    className="w-full border border-[#E4E4E7] px-3 py-2 text-sm outline-none focus:border-[#0A0A0A]"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">Mỡ (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    required
                    value={bodyFatPct}
                    onChange={(e) => setBodyFatPct(e.target.value)}
                    className="w-full border border-[#E4E4E7] px-3 py-2 text-sm outline-none focus:border-[#0A0A0A]"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">Cơ (kg)</label>
                  <input
                    type="number"
                    step="0.1"
                    required
                    value={muscleMassKg}
                    onChange={(e) => setMuscleMassKg(e.target.value)}
                    className="w-full border border-[#E4E4E7] px-3 py-2 text-sm outline-none focus:border-[#0A0A0A]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-bold uppercase text-zinc-600">
                  Nhận xét tiến độ của HLV
                </label>
                <textarea
                  rows={3}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="VD: Giảm 0.6% mỡ, khối lượng cơ tăng đều..."
                  className="w-full border border-[#E4E4E7] p-3 text-sm outline-none focus:border-[#0A0A0A]"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedClient(null)}
                  className="border border-[#E4E4E7] px-4 py-2.5 font-bold uppercase text-zinc-600"
                >
                  ĐÓNG
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="bg-[#FF5500] px-5 py-2.5 font-extrabold uppercase text-white transition hover:bg-[#E04B00] disabled:opacity-50"
                >
                  {saving ? 'ĐANG LƯU...' : 'LƯU CHỈ SỐ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Sharp 0px Modal for Prescribing Workout Plan */}
      {workoutClient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-lg border border-[#0A0A0A] bg-white">
            <div className="flex items-center justify-between bg-[#0A0A0A] px-5 py-4 text-white">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-[#FF5500]">
                  GIAO GIÁO ÁN TẬP LUYỆN CÁ NHÂN HÓA
                </p>
                <h3 className="text-base font-extrabold uppercase">{workoutClient.fullName}</h3>
              </div>
              <button
                type="button"
                onClick={() => setWorkoutClient(null)}
                aria-label="Đóng"
                className="flex h-8 w-8 items-center justify-center border border-[#262626] text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveWorkoutPlan(e)} className="space-y-4 p-5 text-xs">
              <div>
                <label className="mb-1 block font-bold uppercase text-zinc-600">
                  Tên giáo án *
                </label>
                <input
                  required
                  minLength={3}
                  value={wpTitle}
                  onChange={(e) => setWpTitle(e.target.value)}
                  placeholder="VD: Giáo án Hypertrophy 4 tuần — Tăng cơ giảm mỡ"
                  className="w-full border border-[#E4E4E7] px-3 py-2.5 text-sm outline-none focus:border-[#0A0A0A]"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">Mục tiêu</label>
                  <input
                    value={wpGoal}
                    onChange={(e) => setWpGoal(e.target.value)}
                    placeholder="VD: Giảm 3kg mỡ, tăng sức bền"
                    className="w-full border border-[#E4E4E7] px-3 py-2 text-sm outline-none focus:border-[#0A0A0A]"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold uppercase text-zinc-600">
                    Lịch tập tuần *
                  </label>
                  <input
                    required
                    minLength={2}
                    value={wpSchedule}
                    onChange={(e) => setWpSchedule(e.target.value)}
                    placeholder="VD: T2 - T4 - T6"
                    className="w-full border border-[#E4E4E7] px-3 py-2 text-sm outline-none focus:border-[#0A0A0A]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-bold uppercase text-zinc-600">
                  Danh sách bài tập chi tiết (Set × Rep) *
                </label>
                <textarea
                  required
                  minLength={5}
                  rows={4}
                  value={wpExercises}
                  onChange={(e) => setWpExercises(e.target.value)}
                  placeholder={'- Squat 4x10 (RPE 8)\n- Bench Press 4x8\n- Romanian Deadlift 3x12\n- Plank 3x60s'}
                  className="w-full border border-[#E4E4E7] p-3 text-sm outline-none focus:border-[#0A0A0A]"
                />
              </div>

              <div>
                <label className="mb-1 block font-bold uppercase text-zinc-600">
                  Lưu ý dinh dưỡng / phục hồi
                </label>
                <input
                  value={wpNotes}
                  onChange={(e) => setWpNotes(e.target.value)}
                  placeholder="VD: Bổ sung 1.8g protein/kg, ngủ đủ 7h..."
                  className="w-full border border-[#E4E4E7] px-3 py-2 text-sm outline-none focus:border-[#0A0A0A]"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setWorkoutClient(null)}
                  className="border border-[#E4E4E7] px-4 py-2.5 font-bold uppercase text-zinc-600"
                >
                  ĐÓNG
                </button>
                <button
                  type="submit"
                  disabled={savingWorkout}
                  className="bg-[#FF5500] px-5 py-2.5 font-extrabold uppercase text-white transition hover:bg-[#E04B00] disabled:opacity-50"
                >
                  {savingWorkout ? 'ĐANG GIAO...' : 'GIAO GIÁO ÁN NGAY'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
