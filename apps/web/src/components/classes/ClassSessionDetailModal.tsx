'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import {
  Award,
  Calendar,
  CheckCircle2,
  Clock,
  Dumbbell,
  Flame,
  Info,
  MapPin,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { FitTag } from '@/components/ui/FitTag';

export interface ClassSyllabusStage {
  phase: string;
  durationMin: number;
  exercises: string[];
}

export interface ClassSessionDetailData {
  id: string;
  category: string;
  name: string;
  description?: string | null;
  imageUrl?: string | null;
  room: string;
  trainerName: string;
  trainerAvatar?: string | null;
  trainerSpecialty?: string | null;
  trainerBio?: string | null;
  startsAt: string;
  endsAt: string;
  durationMin?: number | null;
  capacity: number;
  bookedCount: number;
  level?: string | null;
  caloriesBurn?: string | null;
  equipmentNote?: string | null;
  focusSummary?: string | null;
  syllabus?: ClassSyllabusStage[] | null;
}

interface ClassSessionDetailModalProps {
  session: ClassSessionDetailData | null;
  onClose: () => void;
  mode: 'MEMBER' | 'TRIAL';
  bookingState?: { status: string; waitlistPosition: number | null } | null;
  isTrialBooked?: boolean;
  isBusy?: boolean;
  onPrimaryAction: () => void;
  onFilterByTrainer?: (trainerName: string) => void;
}

function fmtVnTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function fmtVnDateLong(iso: string): string {
  return new Date(iso).toLocaleDateString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function resolveFallbackTrainerAvatar(trainerName: string): string {
  const norm = trainerName.toLowerCase();
  if (norm.includes('lan anh')) return '/images/trainers/pt-lan-anh.jpg';
  if (
    norm.includes('đức thịnh') ||
    norm.includes('duc thinh') ||
    norm.includes('đức anh') ||
    norm.includes('duc anh')
  ) {
    return '/images/trainers/pt-duc-thinh.jpg';
  }
  if (norm.includes('minh tuấn') || norm.includes('minh tuan')) return '/images/trainers/pt-minh-tuan.jpg';
  if (norm.includes('khánh vy') || norm.includes('khanh vy')) return '/images/trainers/pt-khanh-vy.jpg';
  if (norm.includes('quốc huy') || norm.includes('quoc huy')) return '/images/trainers/pt-quoc-huy.jpg';
  if (norm.includes('mai phương') || norm.includes('mai phuong')) return '/images/trainers/pt-mai-phuong.jpg';
  if (norm.includes('gia bảo') || norm.includes('gia bao')) return '/images/trainers/pt-gia-bao.jpg';
  if (norm.includes('thanh thảo') || norm.includes('thanh thao')) return '/images/trainers/pt-thanh-thao.jpg';
  return '/images/trainers/pt-minh-tuan.jpg';
}

export function getFallbackClassCurriculum(
  category: string,
  durationMin = 60
): {
  level: string;
  caloriesBurn: string;
  equipmentNote: string;
  focusSummary: string;
  syllabus: ClassSyllabusStage[];
} {
  const total = Math.max(30, Math.round(durationMin || 60));
  const warm = total <= 45 ? 8 : 10;
  const cool = total <= 45 ? 7 : 10;
  const main = Math.max(15, total - warm - cool);
  const cat = category.trim().toUpperCase();

  const presets: Record<
    string,
    {
      level: string;
      caloriesBurn: string;
      equipmentNote: string;
      focusSummary: string;
      stages: [string[], string[], string[]];
    }
  > = {
    YOGA: {
      level: 'Mọi cấp độ (Có biến thể cho người mới)',
      caloriesBurn: '220 – 340 kcal',
      equipmentNote:
        'Studio trang bị sẵn thảm TPE, gạch Yoga & dây tập • Nên mang bình nước cá nhân và trang phục co giãn.',
      focusSummary: 'Chuỗi Vinyasa kết hợp hơi thở sâu mở khớp hông – vai và phục hồi cột sống',
      stages: [
        [
          'Hít thở bụng Pranayama & căn chỉnh trục cột sống ngồi',
          'Cat–Cow mở khớp vai, cổ tay & Chào Mặt Trời A làm ấm toàn thân',
        ],
        [
          'Chuỗi Chiến Binh I – II & Tam Giác Mở Rộng (Warrior Flow)',
          'Chuỗi mở hông Low Lunge – Pigeon Pose & vặn xoắn giải phóng thắt lưng',
          'Tư thế Cây Cầu & thăng bằng kích hoạt cơ lõi sâu',
        ],
        [
          'Supine Twist & Happy Baby thả lỏng cột sống lưng dưới',
          'Thư giãn tĩnh Savasana hạ nhịp tim sâu',
        ],
      ],
    },
    PILATES: {
      level: 'Cơ bản – Trung bình',
      caloriesBurn: '280 – 420 kcal',
      equipmentNote:
        'Phòng cung cấp thảm Pilates, bóng nhỏ & dây kháng lực Mini-Band • Khuyến nghị mang tất chống trượt.',
      focusSummary: 'Kích hoạt cơ lõi sâu, chỉnh dáng cột sống và siết gọn nhóm cơ mông – bụng',
      stages: [
        [
          'Kỹ thuật thở ngang sườn Pilates & khóa cơ bụng sâu',
          'Pelvic Tilt, Shoulder Bridge & Dead Bug khởi động khớp cột sống',
        ],
        [
          'The Hundred & Single-Leg Stretch siết cơ bụng trên – dưới',
          'Criss-Cross & Side Plank Dip định hình cơ liên sườn hai bên',
          'Glute Bridge kẹp bóng Pilates & Swimming tăng sức mạnh lưng trên',
        ],
        [
          'Child Pose kéo dài lưng & giãn cơ gập hông – gân kheo',
          'Spine Stretch Forward thả lỏng cổ vai gáy',
        ],
      ],
    },
    HIIT: {
      level: 'Trung bình – Cường độ cao',
      caloriesBurn: '520 – 750 kcal',
      equipmentNote:
        'Phòng chuẩn bị sẵn tạ tay, dây nhảy & bục Plyo • Bắt buộc mang giày thể thao êm chân, khăn và bình nước.',
      focusSummary: 'Mạch đốt mỡ ngắt quãng 40s/20s toàn thân đẩy nhịp tim & tăng trao đổi chất',
      stages: [
        [
          'Xoay khớp động toàn thân & Jumping Jacks / High Knees nâng nhịp tim',
          'Inchworm kết hợp World Greatest Stretch mở khớp hông và vai',
        ],
        [
          'Vòng 1 Thân dưới: Jump Squat, Reverse Lunge, Skater Hop',
          'Vòng 2 Toàn thân: Burpee biến thể, Push-up Shoulder Tap, Kettlebell Swing',
          'Vòng 3 Core Tabata: Mountain Climber, Plank Jack, Flutter Kick',
        ],
        [
          'Đi bộ tại chỗ thở chậm 4–6 đưa nhịp tim về vùng hồi phục',
          'Giãn tĩnh đùi trước, đùi sau, bắp chân và mở lồng ngực',
        ],
      ],
    },
    BOXING: {
      level: 'Mọi cấp độ (HLV chỉnh kỹ thuật từ đầu)',
      caloriesBurn: '550 – 780 kcal',
      equipmentNote:
        'Studio có sẵn bao cát, đích đấm & găng tập dùng thử • Khuyến nghị mang băng đa quấn tay và giày linh hoạt.',
      focusSummary: 'Rèn bộ pháp Footwork, chuỗi combo bao cát – Pad-Work và thể lực Boxing Core',
      stages: [
        [
          'Nhảy dây tốc độ biến thiên kết hợp di chuyển bộ pháp Boxing',
          'Shadow Boxing làm nóng đòn cơ bản 1-2 (Jab – Cross)',
        ],
        [
          'Tổ hợp kỹ thuật 1-2-3-2 (Jab – Cross – Hook – Cross) & phòng thủ Slip/Roll',
          'Hiệp đấm bao cát 3 phút đấm / 1 phút nghỉ x 4 hiệp kết hợp Pad-Work cùng HLV',
          'Thể lực Boxing Core: Russian Twist, Plank đấm tay & Leg Raise',
        ],
        [
          'Giãn sâu khớp vai, cơ ngực, cẳng tay và lưng xô',
          'Điều hòa nhịp thở sâu và thả lỏng cơ cổ tay',
        ],
      ],
    },
    STRENGTH: {
      level: 'Cơ bản – Nâng cao (Tùy chọn mức tạ cá nhân)',
      caloriesBurn: '400 – 580 kcal',
      equipmentNote:
        'Trang bị đầy đủ Dumbbell, Kettlebell & dây kháng lực • Nên mang giày đế phẳng bám sàn.',
      focusSummary: 'Mạch sức mạnh 4 trạm Compound (Squat, Hinge, Push, Pull) tăng cơ nạc bền vững',
      stages: [
        [
          'Mở khớp hông 90/90 & kích hoạt khớp vai với dây Band',
          'Bodyweight Squat, Hip Hinge & Plank ôn nhịp thở khóa Core',
        ],
        [
          'Trạm Thân dưới: Goblet Squat & Romanian Deadlift với tạ đơn',
          'Trạm Đẩy – Kéo: Dumbbell Press, Shoulder Press & Bent-Over Row',
          'Trạm Core & Sức bền cầm nắm: Farmer Carry & Hollow Body Hold',
        ],
        [
          'Giãn tĩnh đùi sau, mông, ngực và lưng xô (45 giây mỗi bên)',
          'Foam Rolling lưng trên và hướng dẫn phục hồi cơ sau buổi tập',
        ],
      ],
    },
    CYCLING: {
      level: 'Mọi cấp độ (Tự chủ nút kháng lực trên xe)',
      caloriesBurn: '480 – 700 kcal',
      equipmentNote:
        'Studio có sẵn xe đạp chuyên dụng đo kháng lực • Bắt buộc mang giày thể thao đế cứng, khăn và nước.',
      focusSummary: 'Chặng đua leo dốc – nước rút theo nhạc EDM đốt calo và rèn tim mạch bền bỉ',
      stages: [
        [
          'Căn chỉnh yên xe – tay lái chuẩn góc khớp gối cùng HLV',
          'Đạp làm nóng 65–80 RPM nâng nhịp tim lên vùng Zone 2',
        ],
        [
          'Chặng Flat Road duy trì 85–95 RPM đốt mỡ nền',
          'Chặng Rolling Hills đứng đạp leo dốc tăng kháng lực siết mông đùi',
          'Chặng HIIT Sprint nước rút 30s tối đa / 30s thả lỏng x 6 hiệp',
        ],
        [
          'Đạp thả lỏng kháng lực nhẹ đưa nhịp tim về trạng thái ổn định',
          'Xuống xe giãn tĩnh bắp chân, gân kheo, đùi trước và khớp hông',
        ],
      ],
    },
  };

  const p = presets[cat] ?? {
    level: 'Mọi cấp độ',
    caloriesBurn: '350 – 500 kcal',
    equipmentNote:
      'Studio cung cấp đầy đủ dụng cụ cơ bản • Mang theo giày thể thao, khăn và bình nước cá nhân.',
    focusSummary: 'Bài tập nhóm toàn thân kết hợp tim mạch, sức mạnh và độ linh hoạt',
    stages: [
      ['Xoay khớp động toàn thân', 'Kích hoạt nhịp tim nhẹ và khóa cơ lõi an toàn'],
      ['Tổ hợp vận động toàn thân theo hướng dẫn HLV', 'Chuỗi bài siết cơ cốt lõi theo nhịp nhóm'],
      ['Giãn tĩnh nhóm cơ chính toàn thân', 'Điều hòa hơi thở sâu phục hồi năng lượng'],
    ],
  };

  return {
    level: p.level,
    caloriesBurn: p.caloriesBurn,
    equipmentNote: p.equipmentNote,
    focusSummary: p.focusSummary,
    syllabus: [
      { phase: '01 • KHỞI ĐỘNG & KÍCH HOẠT', durationMin: warm, exercises: p.stages[0] },
      { phase: '02 • CHUỖI BÀI TẬP CHÍNH', durationMin: main, exercises: p.stages[1] },
      { phase: '03 • GIÃN CƠ & PHỤC HỒI', durationMin: cool, exercises: p.stages[2] },
    ],
  };
}

export function ClassSessionDetailModal({
  session,
  onClose,
  mode,
  bookingState,
  isTrialBooked = false,
  isBusy = false,
  onPrimaryAction,
  onFilterByTrainer,
}: ClassSessionDetailModalProps) {
  useEffect(() => {
    if (!session) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [session, onClose]);

  if (!session) return null;

  const computedDuration = Math.max(
    30,
    Math.round(
      session.durationMin ||
        (new Date(session.endsAt).getTime() - new Date(session.startsAt).getTime()) / 60_000 ||
        60
    )
  );
  const fallback = getFallbackClassCurriculum(session.category, computedDuration);
  const level = session.level?.trim() || fallback.level;
  const caloriesBurn = session.caloriesBurn?.trim() || fallback.caloriesBurn;
  const equipmentNote = session.equipmentNote?.trim() || fallback.equipmentNote;
  const focusSummary = session.focusSummary?.trim() || fallback.focusSummary;
  const syllabus =
    Array.isArray(session.syllabus) && session.syllabus.length > 0
      ? session.syllabus
      : fallback.syllabus;

  const trainerAvatar =
    session.trainerAvatar?.trim() || resolveFallbackTrainerAvatar(session.trainerName);
  const trainerSpecialty =
    session.trainerSpecialty?.trim() || 'Chuyên gia Huấn luyện Nhóm (NASM / ACE)';
  const trainerBio =
    session.trainerBio?.trim() ||
    `${session.trainerName} trực tiếp đứng lớp, căn chỉnh kỹ thuật cá nhân và điều chỉnh biên độ phù hợp với thể lực từng học viên.`;

  const spotsLeft = Math.max(0, session.capacity - session.bookedCount);
  const isFull = spotsLeft === 0 && !bookingState && !isTrialBooked;
  const fillPct = Math.round(
    ((session.capacity - spotsLeft) / Math.max(session.capacity, 1)) * 100
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="class-detail-modal-title"
    >
      <div
        data-testid="class-session-detail-modal"
        className="flex max-h-[90vh] w-full max-w-2xl flex-col border-2 border-[#0A0A0A] bg-white shadow-[6px_6px_0px_#FF5500]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#262626] bg-[#0A0A0A] px-5 py-4 text-white">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <FitTag label={session.category} surface="dark" />
              <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#FF5500]">
                {computedDuration} PHÚT • {session.room}
              </span>
            </div>
            <h2
              id="class-detail-modal-title"
              className="mt-2 text-lg font-extrabold uppercase tracking-tight text-white sm:text-xl"
            >
              {session.name}
            </h2>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-300">
              <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-white">
                <Clock className="h-3.5 w-3.5 text-[#FF5500]" />
                {fmtVnTime(session.startsAt)} – {fmtVnTime(session.endsAt)}
              </span>
              <span className="inline-flex items-center gap-1.5 capitalize">
                <Calendar className="h-3.5 w-3.5 text-zinc-400" />
                {fmtVnDateLong(session.startsAt)}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-zinc-400" />
                {session.room}
              </span>
            </div>
          </div>

          <button
            type="button"
            aria-label="Đóng chi tiết buổi học"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center border border-[#262626] bg-[#161616] text-zinc-300 transition hover:border-[#FF5500] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content Body */}
        <div className="fitcore-scroll flex-1 space-y-5 overflow-y-auto p-5">
          {/* Quick Specs Grid */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="border border-[#E4E4E7] bg-[#F5F5F7] p-3">
              <p className="inline-flex items-center gap-1 text-[11px] font-extrabold uppercase tracking-wider text-zinc-600">
                <Dumbbell className="h-3.5 w-3.5 text-[#B53800]" /> CẤP ĐỘ
              </p>
              <p className="mt-1 text-xs font-bold leading-snug text-[#0A0A0A]">{level}</p>
            </div>
            <div className="border border-[#E4E4E7] bg-[#F5F5F7] p-3">
              <p className="inline-flex items-center gap-1 text-[11px] font-extrabold uppercase tracking-wider text-zinc-600">
                <Flame className="h-3.5 w-3.5 text-[#B53800]" /> CALO ĐỐT
              </p>
              <p className="mt-1 font-mono text-xs font-extrabold text-[#0A0A0A]">{caloriesBurn}</p>
            </div>
            <div className="border border-[#E4E4E7] bg-[#F5F5F7] p-3">
              <p className="inline-flex items-center gap-1 text-[11px] font-extrabold uppercase tracking-wider text-zinc-600">
                <Users className="h-3.5 w-3.5 text-[#166534]" /> SĨ SỐ LỚP
              </p>
              <p className="mt-1 text-xs font-bold tabular-nums text-[#0A0A0A]">
                {isFull ? 'Hết chỗ (Waitlist)' : `Còn ${spotsLeft}/${session.capacity} chỗ`}
              </p>
              <div className="mt-1.5 h-1.5 w-full bg-[#E4E4E7]">
                <div style={{ width: `${fillPct}%` }} className="h-full bg-[#FF5500]" />
              </div>
            </div>
            <div className="border border-[#E4E4E7] bg-[#F5F5F7] p-3">
              <p className="inline-flex items-center gap-1 text-[11px] font-extrabold uppercase tracking-wider text-zinc-600">
                <ShieldCheck className="h-3.5 w-3.5 text-[#166534]" /> HỦY LỚP
              </p>
              <p className="mt-1 text-xs font-bold leading-snug text-[#0A0A0A]">
                Miễn phí trước 4 tiếng
              </p>
            </div>
          </div>

          {/* Trainer Profile Block */}
          <div
            data-testid="modal-trainer-card"
            className="border border-[#0A0A0A] bg-white p-4"
          >
            <p className="text-[11px] font-extrabold uppercase tracking-widest text-[#B53800]">
              HUẤN LUYỆN VIÊN ĐỨNG LỚP
            </p>
            <div className="mt-3 flex flex-wrap items-start gap-4">
              <img
                src={trainerAvatar}
                alt={session.trainerName}
                className="h-16 w-16 shrink-0 border border-[#0A0A0A] object-cover object-top"
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-extrabold uppercase tracking-tight text-[#0A0A0A]">
                      HLV {session.trainerName}
                    </h3>
                    <p className="mt-0.5 inline-flex items-center gap-1 text-xs font-bold text-[#B53800]">
                      <Award className="h-3.5 w-3.5 shrink-0" />
                      {trainerSpecialty}
                    </p>
                  </div>
                  {onFilterByTrainer && (
                    <button
                      type="button"
                      onClick={() => onFilterByTrainer(session.trainerName)}
                      className="border border-[#0A0A0A] bg-[#F5F5F7] px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#0A0A0A] transition hover:bg-[#0A0A0A] hover:text-white"
                    >
                      XEM LỚP CỦA HLV NÀY →
                    </button>
                  )}
                </div>
                <p className="mt-2 text-xs leading-relaxed text-zinc-600">{trainerBio}</p>
              </div>
            </div>
          </div>

          {/* 3-Stage Workout Syllabus */}
          <div data-testid="modal-syllabus-list" className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-xs font-extrabold uppercase tracking-widest text-[#0A0A0A]">
                GIÁO ÁN &amp; CÁC BÀI TẬP TRONG BUỔI ({computedDuration} PHÚT)
              </h3>
              <span className="font-mono text-[11px] font-bold uppercase text-[#B53800]">
                {syllabus.length} CHẶNG HUẤN LUYỆN
              </span>
            </div>

            <div className="border border-[#E4E4E7] bg-[#FFF7F2] px-4 py-3 text-xs text-zinc-800">
              <strong className="uppercase text-[#B53800]">Trọng tâm buổi học: </strong>
              {focusSummary}
            </div>

            <div className="space-y-2.5">
              {syllabus.map((stage, idx) => (
                <div key={`${stage.phase}-${idx}`} className="border border-[#E4E4E7] bg-white p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E4E7] pb-2">
                    <h4 className="text-xs font-extrabold uppercase tracking-wide text-[#0A0A0A]">
                      {stage.phase}
                    </h4>
                    <span className="border border-[#0A0A0A] bg-[#F5F5F7] px-2.5 py-0.5 font-mono text-[11px] font-extrabold uppercase text-[#0A0A0A]">
                      {stage.durationMin} PHÚT
                    </span>
                  </div>
                  <ul className="mt-2.5 space-y-1.5">
                    {stage.exercises.map((ex, exIdx) => (
                      <li
                        key={exIdx}
                        className="flex items-start gap-2 text-xs leading-relaxed text-zinc-700"
                      >
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#166534]" />
                        <span>{ex}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>

          {/* Equipment / Preparation Callout */}
          <div className="border border-[#0A0A0A] border-l-[4px] border-l-[#FF5500] bg-[#F5F5F7] p-3.5 text-xs leading-relaxed text-zinc-700">
            <p className="inline-flex items-center gap-1.5 font-extrabold uppercase text-[#0A0A0A]">
              <Info className="h-3.5 w-3.5 text-[#B53800]" />
              LƯU Ý CHUẨN BỊ TRƯỚC BUỔI TẬP
            </p>
            <p className="mt-1">{equipmentNote}</p>
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t-2 border-[#0A0A0A] bg-[#F5F5F7] px-5 py-3.5">
          <div className="text-xs font-semibold text-zinc-700">
            {mode === 'MEMBER' ? (
              bookingState ? (
                <span className="font-bold text-[#166534]">
                  {bookingState.status === 'WAITLISTED'
                    ? `Đang trong danh sách chờ #${bookingState.waitlistPosition ?? 1}`
                    : 'Bạn đã giữ chỗ chính thức cho buổi học này ✓'}
                </span>
              ) : (
                <span>Quyền lợi Hội viên FitCore • Hủy miễn phí trước 4h</span>
              )
            ) : isTrialBooked ? (
              <span className="font-bold text-[#166534]">Đã giữ chỗ học thử thành công ✓</span>
            ) : (
              <span>Trải nghiệm lớp học thử 0₫ tại Studio FitCore</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="border border-[#0A0A0A] bg-white px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#0A0A0A] transition hover:bg-[#0A0A0A] hover:text-white"
            >
              ĐÓNG
            </button>

            {mode === 'TRIAL' && isTrialBooked ? (
              <Link
                href="/member/classes"
                onClick={onClose}
                className="border border-[#166534] bg-[#166534] px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-[#14532D]"
              >
                ĐÃ ĐẶT CHỖ — XEM LỊCH ✓
              </Link>
            ) : (
              <button
                type="button"
                disabled={isBusy}
                onClick={onPrimaryAction}
                className={`px-5 py-2.5 text-xs font-extrabold uppercase tracking-wider transition disabled:opacity-50 ${
                  mode === 'MEMBER' && bookingState
                    ? 'bg-[#166534] text-white hover:bg-[#14532D]'
                    : isFull
                      ? 'bg-[#0A0A0A] text-white hover:bg-zinc-800'
                      : 'bg-[#FF5500] text-[#0A0A0A] hover:bg-[#E04B00]'
                }`}
              >
                {isBusy
                  ? 'ĐANG XỬ LÝ...'
                  : mode === 'TRIAL'
                    ? spotsLeft > 0
                      ? 'ĐẶT HỌC THỬ BUỔI NÀY'
                      : 'VÀO HÀNG CHỜ HỌC THỬ'
                    : bookingState
                      ? bookingState.status === 'WAITLISTED'
                        ? `CHỜ #${bookingState.waitlistPosition ?? 1} — HỦY CHỖ`
                        : 'ĐÃ ĐẶT — HỦY CHỖ'
                      : isFull
                        ? 'ĐẶT VÀO WAITLIST'
                        : 'ĐẶT LỊCH BUỔI NÀY'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
