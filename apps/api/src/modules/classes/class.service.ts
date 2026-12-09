import { AuditOutcome, BookingStatus, NotificationType, Role } from '@gympilot/shared';
import { prisma } from '../../prisma/client.js';
import { isDatabaseReachable } from '../auth/auth.service.js';
import { auditService } from '../audit-logs/audit.service.js';
import { integrationsService } from '../integrations/integrations.service.js';
import { notificationService } from '../notifications/notification.routes.js';
import {
  formatThreePartNotice,
  normalizeSoftDeleteReason,
  resolveSupportContact,
} from '../../utils/user-notice.js';
import type { AuthenticatedUser } from '../../middlewares/auth.middleware.js';
import type {
  BatchWeeklyClassSessionInput,
  CreateClassSessionInput,
  CreateGymClassInput,
  UpdateClassSessionInput,
} from './class.schema.js';

export interface GymClassCatalogItem {
  id: string;
  branchId: string;
  branchName: string;
  categoryName: string;
  name: string;
  description: string | null;
  imageUrl?: string | null;
  capacity: number;
  durationMin: number;
  requiresSession: boolean;
  isActive: boolean;
}

export interface ClassSyllabusStage {
  phase: string;
  durationMin: number;
  exercises: string[];
}

export interface ClassSessionCurriculum {
  level: string;
  caloriesBurn: string;
  equipmentNote: string;
  focusSummary: string;
  syllabus: ClassSyllabusStage[];
}

export interface ClassSessionRecord {
  id: string;
  branchId: string;
  classId?: string;
  category: string;
  name: string;
  description?: string | null;
  imageUrl?: string | null;
  room: string;
  trainerId: string;
  trainerName: string;
  trainerAvatar?: string | null;
  trainerSpecialty?: string;
  trainerBio?: string;
  startsAt: Date;
  endsAt: Date;
  durationMin?: number;
  capacity: number;
  bookedCount: number;
  status?: 'SCHEDULED' | 'CANCELLED' | 'COMPLETED';
  level?: string;
  caloriesBurn?: string;
  equipmentNote?: string;
  focusSummary?: string;
  syllabus?: ClassSyllabusStage[];
}

export interface BookingRecord {
  id: string;
  sessionId: string;
  memberId: string;
  status: BookingStatus;
  waitlistPosition: number | null;
  cancelledAt: Date | null;
  attendanceMarkedById: string | null;
  createdAt: Date;
}

export class ClassError extends Error {
  constructor(
    public override message: string,
    public statusCode: number,
    public code: string
  ) {
    super(message);
  }
}

const now = Date.now();
const hour = 3_600_000;
export const MAX_UPCOMING_CLASS_BOOKINGS = 3;

export const classSessionStore = new Map<string, ClassSessionRecord>([
  [
    'sess_yoga_race',
    {
      id: 'sess_yoga_race',
      branchId: 'branch_q1',
      category: 'YOGA',
      name: 'YOGA FLOW',
      room: 'Phòng 02',
      trainerId: 'usr_trn_q1',
      trainerName: 'HLV Võ Đức Anh',
      startsAt: new Date(now + 6 * hour),
      endsAt: new Date(now + 7 * hour),
      capacity: 1,
      bookedCount: 0,
    },
  ],
  [
    'sess_hiit_late',
    {
      id: 'sess_hiit_late',
      branchId: 'branch_q1',
      category: 'HIIT',
      name: 'HIIT BLAST',
      room: 'Phòng 01',
      trainerId: 'usr_trn_other',
      trainerName: 'HLV Jordan Reed',
      startsAt: new Date(now + 1 * hour),
      endsAt: new Date(now + 2 * hour),
      capacity: 20,
      bookedCount: 0,
    },
  ],
  [
    'sess_boxing_1',
    {
      id: 'sess_boxing_1',
      branchId: 'branch_q7',
      category: 'BOXING',
      name: 'BOXING CORE',
      room: 'Studio Q7',
      trainerId: 'usr_trn_q1',
      trainerName: 'HLV Võ Đức Anh',
      startsAt: new Date(now + 10 * hour),
      endsAt: new Date(now + 11 * hour),
      capacity: 18,
      bookedCount: 5,
    },
  ],
]);

export const bookingStore = new Map<string, BookingRecord>();

export interface RollingSlotBlueprint {
  category: 'YOGA' | 'PILATES' | 'HIIT' | 'BOXING' | 'STRENGTH' | 'CYCLING';
  className: string;
  time: string;
  durationMin: number;
  capacity: number;
  room: string;
}

const CORE_CLASS_CATALOG: Array<{
  category: RollingSlotBlueprint['category'];
  categoryDesc: string;
  name: string;
  description: string;
  imageUrl: string;
  capacity: number;
  durationMin: number;
}> = [
  {
    category: 'YOGA',
    categoryDesc: 'Yoga Flow & Phục hồi',
    name: 'YOGA FLOW',
    description:
      'Chuỗi chuyển động Vinyasa kết hợp hơi thở sâu giúp kéo giãn cột sống và phục hồi toàn thân.',
    imageUrl: '/images/classes/yoga-flow.jpg',
    capacity: 16,
    durationMin: 60,
  },
  {
    category: 'PILATES',
    categoryDesc: 'Pilates & Cốt lõi',
    name: 'PILATES CORE',
    description:
      'Kích hoạt cơ lõi sâu, cải thiện tư thế và độ dẻo dai khớp cột sống với giáo án chuyên biệt.',
    imageUrl: '/images/classes/pilates-core.jpg',
    capacity: 14,
    durationMin: 60,
  },
  {
    category: 'HIIT',
    categoryDesc: 'Đốt mỡ cường độ cao',
    name: 'HIIT BLAST',
    description:
      'Huấn luyện ngắt quãng cường độ cao 45 phút giúp tối ưu đốt mỡ và nâng ngưỡng tim mạch.',
    imageUrl: '/images/classes/hiit-blast.jpg',
    capacity: 20,
    durationMin: 45,
  },
  {
    category: 'BOXING',
    categoryDesc: 'Boxing & Thể lực',
    name: 'BOXING CORE',
    description:
      'Kỹ thuật đấm kết hợp Footwork và bài tập Core cường độ cao giải tỏa căng thẳng cực nhanh.',
    imageUrl: '/images/classes/boxing-core.jpg',
    capacity: 18,
    durationMin: 60,
  },
  {
    category: 'STRENGTH',
    categoryDesc: 'Sức mạnh & Thể hình',
    name: 'STRENGTH CIRCUIT',
    description:
      'Tập xoay vòng toàn thân với tạ đơn, Kettlebell và bài tập kháng lực tăng cơ săn chắc.',
    imageUrl: '/images/classes/strength-circuit.jpg',
    capacity: 16,
    durationMin: 60,
  },
  {
    category: 'CYCLING',
    categoryDesc: 'Đạp xe trong nhà & Tim mạch',
    name: 'INDOOR CYCLING',
    description:
      'Đạp xe theo nhịp nhạc năng lượng cao, đốt cháy 600+ kcal và tăng sức bền thân dưới.',
    imageUrl: '/images/classes/indoor-cycling.jpg',
    capacity: 20,
    durationMin: 45,
  },
];

export function buildDailyScheduleBlueprint(dayOfWeek: number): RollingSlotBlueprint[] {
  const isEven = dayOfWeek % 2 === 0;
  const slots: RollingSlotBlueprint[] = [
    isEven
      ? {
          category: 'YOGA',
          className: 'YOGA FLOW',
          time: '06:30',
          durationMin: 60,
          capacity: 16,
          room: 'Zen Yoga Studio',
        }
      : {
          category: 'CYCLING',
          className: 'INDOOR CYCLING',
          time: '06:30',
          durationMin: 45,
          capacity: 20,
          room: 'Cycling Theater',
        },
    isEven
      ? {
          category: 'HIIT',
          className: 'HIIT BLAST',
          time: '06:45',
          durationMin: 45,
          capacity: 20,
          room: 'HIIT Performance Arena',
        }
      : {
          category: 'YOGA',
          className: 'YOGA FLOW',
          time: '06:45',
          durationMin: 60,
          capacity: 16,
          room: 'Zen Yoga Studio',
        },
    {
      category: 'PILATES',
      className: 'PILATES CORE',
      time: '08:30',
      durationMin: 60,
      capacity: 14,
      room: 'Pilates Reformer Room',
    },
    isEven
      ? {
          category: 'STRENGTH',
          className: 'STRENGTH CIRCUIT',
          time: '10:00',
          durationMin: 60,
          capacity: 16,
          room: 'Strength & Turf Zone',
        }
      : {
          category: 'BOXING',
          className: 'BOXING CORE',
          time: '10:00',
          durationMin: 60,
          capacity: 18,
          room: 'Boxing Ring Studio',
        },
    isEven
      ? {
          category: 'HIIT',
          className: 'HIIT BLAST',
          time: '12:00',
          durationMin: 45,
          capacity: 20,
          room: 'HIIT Performance Arena',
        }
      : {
          category: 'PILATES',
          className: 'PILATES CORE',
          time: '12:00',
          durationMin: 60,
          capacity: 14,
          room: 'Pilates Reformer Room',
        },
    {
      category: 'BOXING',
      className: 'BOXING CORE',
      time: '17:30',
      durationMin: 60,
      capacity: 18,
      room: 'Boxing Ring Studio',
    },
    {
      category: 'CYCLING',
      className: 'INDOOR CYCLING',
      time: '17:45',
      durationMin: 45,
      capacity: 20,
      room: 'Cycling Theater',
    },
    {
      category: 'YOGA',
      className: 'YOGA FLOW',
      time: '19:00',
      durationMin: 60,
      capacity: 16,
      room: 'Zen Yoga Studio',
    },
    {
      category: 'HIIT',
      className: 'HIIT BLAST',
      time: '19:00',
      durationMin: 45,
      capacity: 20,
      room: 'HIIT Performance Arena',
    },
    {
      category: 'STRENGTH',
      className: 'STRENGTH CIRCUIT',
      time: '20:15',
      durationMin: 60,
      capacity: 16,
      room: 'Strength & Turf Zone',
    },
  ];

  if (isEven) {
    slots.push({
      category: 'PILATES',
      className: 'PILATES CORE',
      time: '20:15',
      durationMin: 60,
      capacity: 14,
      room: 'Pilates Reformer Room',
    });
  }

  return slots;
}

const ROLLING_THROTTLE_MS = 15 * 60_000;
let lastRollingEnsureAt = 0;
let lastRollingVnDay = '';
let rollingEnsureInFlight: Promise<void> | null = null;

function currentVnDateKey(nowMs: number): string {
  const vn = new Date(nowMs + 7 * 3_600_000);
  const y = vn.getUTCFullYear();
  const m = String(vn.getUTCMonth() + 1).padStart(2, '0');
  const d = String(vn.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function resolveTrainerPoolForCategory(
  category: RollingSlotBlueprint['category'],
  trainers: Array<{ id: string; specialty: string | null; user: { fullName: string; email: string } }>
): Array<{ id: string; specialty: string | null; user: { fullName: string; email: string } }> {
  const patternByCategory: Record<RollingSlotBlueprint['category'], RegExp> = {
    YOGA: /yoga|pilates|phục hồi|trị liệu|glutes/i,
    PILATES: /pilates|yoga|glutes|phục hồi/i,
    HIIT: /hiit|cardio|cycling|kickboxing|giảm mỡ/i,
    BOXING: /boxing|kickboxing|đối kháng/i,
    STRENGTH: /tăng cơ|powerlifting|strength|thể lực|vóc dáng/i,
    CYCLING: /cycling|cardio|hiit|giảm mỡ/i,
  };
  const rx = patternByCategory[category];
  const matched = trainers.filter((t) => rx.test(`${t.specialty ?? ''} ${t.user.fullName}`));

  // Prioritize demo trainer account (trainer@gmail.com) for STRENGTH so Trainer Portal always shows upcoming classes
  if (category === 'STRENGTH') {
    matched.sort((a, b) => {
      const aDemo = a.user.email.toLowerCase() === 'trainer@gmail.com' ? 0 : 1;
      const bDemo = b.user.email.toLowerCase() === 'trainer@gmail.com' ? 0 : 1;
      return aDemo - bDemo;
    });
  }

  return matched.length > 0 ? matched : trainers;
}

async function runEnsureRollingWeeklySchedule(): Promise<void> {
  if (!(await isDatabaseReachable())) return;

  const activeBranch =
    (await prisma.branch.findFirst({ where: { status: 'ACTIVE', deletedAt: null }, orderBy: { code: 'asc' } })) ??
    (await prisma.branch.findFirst({ where: { deletedAt: null }, orderBy: { code: 'asc' } }));
  if (!activeBranch) return;

  const existingClasses = await prisma.gymClass.findMany({
    where: { branchId: activeBranch.id, deletedAt: null, isActive: true },
    include: { category: true },
  });

  const classByCategory = new Map<string, { id: string; name: string; capacity: number; durationMin: number }>();
  for (const gc of existingClasses) {
    const catKey = (gc.category?.name ?? '').toUpperCase();
    if (catKey && !classByCategory.has(catKey)) {
      classByCategory.set(catKey, {
        id: gc.id,
        name: gc.name,
        capacity: gc.capacity,
        durationMin: gc.durationMin,
      });
    }
  }

  for (const spec of CORE_CLASS_CATALOG) {
    if (classByCategory.has(spec.category)) continue;
    const cat = await prisma.classCategory.upsert({
      where: { name: spec.category },
      update: {},
      create: { name: spec.category, description: spec.categoryDesc },
    });
    const createdClass = await prisma.gymClass.create({
      data: {
        branchId: activeBranch.id,
        categoryId: cat.id,
        name: spec.name,
        description: spec.description,
        imageUrl: spec.imageUrl,
        capacity: spec.capacity,
        durationMin: spec.durationMin,
        isActive: true,
      },
    });
    classByCategory.set(spec.category, {
      id: createdClass.id,
      name: createdClass.name,
      capacity: createdClass.capacity,
      durationMin: createdClass.durationMin,
    });
  }

  const rawTrainers = await prisma.trainer.findMany({
    where: { branchId: activeBranch.id, isActive: true, deletedAt: null },
    include: { user: { select: { fullName: true, email: true, isActive: true, deletedAt: true } } },
    orderBy: { createdAt: 'asc' },
  });
  const eligibleTrainers = rawTrainers.filter(
    (t) =>
      t.user.isActive &&
      !t.user.deletedAt &&
      !/^(HLV\s+E2E|Test\s+Trainer)/i.test(t.user.fullName.trim())
  );

  const nowMs = Date.now();
  const windowEnd = new Date(nowMs + 8 * 86_400_000);
  const [existingSessions, confirmedPtBookings] = await Promise.all([
    prisma.classSession.findMany({
      where: {
        branchId: activeBranch.id,
        status: 'SCHEDULED',
        startsAt: { gte: new Date(nowMs - 2 * 3_600_000), lte: windowEnd },
      },
      select: { classId: true, trainerId: true, room: true, startsAt: true, endsAt: true },
    }),
    prisma.ptBooking.findMany({
      where: {
        branchId: activeBranch.id,
        status: 'CONFIRMED',
        scheduledAt: { gte: new Date(nowMs - 2 * 3_600_000), lte: windowEnd },
      },
      select: { trainerId: true, scheduledAt: true, durationMin: true },
    }),
  ]);

  const occupiedSessions: Array<{
    classId: string;
    trainerId: string | null;
    roomNorm: string;
    startMs: number;
    endMs: number;
  }> = existingSessions.map((s) => ({
    classId: s.classId,
    trainerId: s.trainerId,
    roomNorm: (s.room ?? '').trim().toLowerCase(),
    startMs: s.startsAt.getTime(),
    endMs: s.endsAt.getTime(),
  }));

  const ptBusyWindows = confirmedPtBookings.map((p) => ({
    trainerId: p.trainerId,
    startMs: p.scheduledAt.getTime(),
    endMs: p.scheduledAt.getTime() + (p.durationMin || 60) * 60_000,
  }));

  const toCreate: Array<{
    branchId: string;
    classId: string;
    trainerId: string | null;
    room: string;
    startsAt: Date;
    endsAt: Date;
    capacity: number;
    bookedCount: number;
    status: 'SCHEDULED';
  }> = [];

  const vnNowBaseMs = nowMs + 7 * 3_600_000;
  for (let dayOffset = 0; dayOffset < 7; dayOffset++) {
    const dayVn = new Date(vnNowBaseMs + dayOffset * 86_400_000);
    const yyyy = dayVn.getUTCFullYear();
    const mm = String(dayVn.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(dayVn.getUTCDate()).padStart(2, '0');
    const vnDateStr = `${yyyy}-${mm}-${dd}`;
    const dow = dayVn.getUTCDay();

    const daySlots = buildDailyScheduleBlueprint(dow);
    for (let slotIdx = 0; slotIdx < daySlots.length; slotIdx++) {
      const slot = daySlots[slotIdx];
      const gymClass = classByCategory.get(slot.category);
      if (!gymClass) continue;

      const startsAt = new Date(`${vnDateStr}T${slot.time}:00+07:00`);
      const startMs = startsAt.getTime();
      if (startMs <= nowMs + 20 * 60_000) continue;

      const durationMin = slot.durationMin || gymClass.durationMin || 60;
      const endsAt = new Date(startMs + durationMin * 60_000);
      const endMs = endsAt.getTime();
      const roomNorm = slot.room.trim().toLowerCase();

      const hasDuplicateOrRoomConflict = occupiedSessions.some(
        (o) =>
          (o.classId === gymClass.id && Math.abs(o.startMs - startMs) < 15 * 60_000) ||
          (o.roomNorm === roomNorm && o.startMs < endMs && o.endMs > startMs)
      );
      if (hasDuplicateOrRoomConflict) continue;

      const specialistPool = resolveTrainerPoolForCategory(slot.category, eligibleTrainers);
      const orderedCandidates = [
        ...specialistPool.slice((dayOffset + slotIdx) % Math.max(specialistPool.length, 1)),
        ...specialistPool.slice(0, (dayOffset + slotIdx) % Math.max(specialistPool.length, 1)),
        ...eligibleTrainers.filter((t) => !specialistPool.some((sp) => sp.id === t.id)),
      ];

      let chosenTrainerId: string | null = null;
      for (const cand of orderedCandidates) {
        const classBusy = occupiedSessions.some(
          (o) => o.trainerId === cand.id && o.startMs < endMs && o.endMs > startMs
        );
        if (classBusy) continue;
        const ptBusy = ptBusyWindows.some(
          (p) => p.trainerId === cand.id && p.startMs < endMs && p.endMs > startMs
        );
        if (ptBusy) continue;
        chosenTrainerId = cand.id;
        break;
      }

      toCreate.push({
        branchId: activeBranch.id,
        classId: gymClass.id,
        trainerId: chosenTrainerId,
        room: slot.room,
        startsAt,
        endsAt,
        capacity: gymClass.capacity || slot.capacity,
        bookedCount: 0,
        status: 'SCHEDULED',
      });

      occupiedSessions.push({
        classId: gymClass.id,
        trainerId: chosenTrainerId,
        roomNorm,
        startMs,
        endMs,
      });
    }
  }

  if (toCreate.length > 0) {
    await prisma.classSession.createMany({ data: toCreate });
  }
}

export async function ensureRollingWeeklySchedule(): Promise<void> {
  const nowMs = Date.now();
  const vnDay = currentVnDateKey(nowMs);
  if (vnDay === lastRollingVnDay && nowMs - lastRollingEnsureAt < ROLLING_THROTTLE_MS) {
    return;
  }
  if (!rollingEnsureInFlight) {
    rollingEnsureInFlight = runEnsureRollingWeeklySchedule()
      .then(() => {
        lastRollingEnsureAt = Date.now();
        lastRollingVnDay = currentVnDateKey(lastRollingEnsureAt);
      })
      .catch(() => {
        // Non-fatal: do not block read endpoints if rolling schedule top-up fails transiently
      })
      .finally(() => {
        rollingEnsureInFlight = null;
      });
  }
  await rollingEnsureInFlight;
}

async function resolveOrCreateMemberId(userId: string, branchId: string): Promise<string> {
  const existing = await prisma.member.findFirst({
    where: { OR: [{ userId }, { id: userId }] },
    select: { id: true },
  });
  if (existing) return existing.id;
  const created = await prisma.member.create({
    data: { userId, homeBranchId: branchId },
    select: { id: true },
  });
  return created.id;
}

export function resolveTrainerAvatarFallback(
  trainerName: string,
  dbAvatar?: string | null
): string {
  if (dbAvatar && dbAvatar.trim().length > 0) return dbAvatar.trim();
  const norm = trainerName.toLowerCase();
  if (norm.includes('lan anh')) return '/images/trainers/pt-lan-anh.jpg';
  if (norm.includes('đức thịnh') || norm.includes('duc thinh') || norm.includes('đức anh') || norm.includes('duc anh')) {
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

function resolveTrainerSpecialtyFallback(category: string): string {
  const cat = category.trim().toUpperCase();
  switch (cat) {
    case 'YOGA':
      return 'Yoga Trị Liệu & Vinyasa Flow (RYT-500)';
    case 'PILATES':
      return 'Pilates Cốt Lõi & Chỉnh Tư Thế (ACE)';
    case 'HIIT':
      return 'Đốt Mỡ Cường Độ Cao & Chuyển Hóa (ISSA)';
    case 'BOXING':
      return 'Boxing Đối Kháng & Thể Lực (ISSA)';
    case 'STRENGTH':
      return 'Sức Mạnh Toàn Thân & Tăng Cơ (CSCS)';
    case 'CYCLING':
      return 'Indoor Cycling & Sức Bền Tim Mạch (ACE)';
    default:
      return 'Chuyên gia Huấn luyện Nhóm (NASM / ACE)';
  }
}

function resolveTrainerBioFallback(trainerName: string, category: string): string {
  const cat = category.trim().toUpperCase();
  switch (cat) {
    case 'YOGA':
      return `${trainerName} có hơn 6 năm hướng dẫn Yoga Flow & phục hồi cột sống, chú trọng điều hòa hơi thở và căn chỉnh an toàn cho cả người mới.`;
    case 'PILATES':
      return `${trainerName} chuyên về kích hoạt cơ lõi sâu và cải thiện dáng đứng cho dân văn phòng, kiểm soát nhịp thở chính xác theo từng bài tập.`;
    case 'HIIT':
      return `${trainerName} thiết kế giáo án ngắt quãng khoa học giúp tối ưu đốt mỡ thừa nhưng vẫn kiểm soát nhịp tim an toàn và điều chỉnh biên độ theo thể lực.`;
    case 'BOXING':
      return `${trainerName} đào tạo kỹ thuật footwork, ra đòn chuẩn form và chuỗi đấm kết hợp bao cát giúp giải tỏa căng thẳng, siết gọn thân trên lẫn cơ bụng.`;
    case 'STRENGTH':
      return `${trainerName} tập trung tối ưu kỹ thuật Compound (Squat, Hinge, Push, Pull) và kiểm soát tiến trình tăng tải bền vững, hạn chế chấn thương khớp.`;
    case 'CYCLING':
      return `${trainerName} dẫn nhịp đạp xe theo nhạc chuẩn vùng nhịp tim Zone 2–4, rèn sức bền tim mạch và độ săn chắc nhóm cơ thân dưới.`;
    default:
      return `${trainerName} là HLV chính quy tại FitCore, luôn theo sát chỉnh kỹ thuật cá nhân và giữ năng lượng tích cực xuyên suốt buổi tập.`;
  }
}

export function buildClassSessionCurriculum(
  category: string,
  startsAt: Date,
  durationMin = 60
): ClassSessionCurriculum {
  const totalMin = Math.max(30, Math.round(durationMin || 60));
  const warmupMin = totalMin <= 45 ? 8 : 10;
  const cooldownMin = totalMin <= 45 ? 7 : 10;
  const mainMin = Math.max(15, totalMin - warmupMin - cooldownMin);

  const vnHour = new Date(startsAt.getTime() + 7 * 3_600_000).getUTCHours();
  const timeBand: 'MORNING' | 'NOON' | 'EVENING' =
    vnHour < 11 ? 'MORNING' : vnHour < 15 ? 'NOON' : 'EVENING';

  const cat = category.trim().toUpperCase();

  if (cat === 'YOGA') {
    const focusSummary =
      timeBand === 'MORNING'
        ? 'Đánh thức cột sống buổi sáng, mở khớp hông – vai và nạp năng lượng thở sâu'
        : timeBand === 'NOON'
          ? 'Giải phóng căng cứng cổ – vai – gáy giữa ngày và ổn định nhịp thở'
          : 'Chuỗi Vinyasa giải tỏa áp lực cuối ngày, kéo giãn sâu giúp ngủ ngon';
    return {
      level: 'Mọi cấp độ (Có biến thể cho người mới)',
      caloriesBurn: '220 – 340 kcal',
      equipmentNote:
        'Studio trang bị sẵn thảm TPE, gạch Yoga & dây tập • Nên mang bình nước cá nhân và trang phục co giãn thoáng khí.',
      focusSummary,
      syllabus: [
        {
          phase: '01 • KHỞI ĐỘNG & ĐIỀU HÒA HƠI THỞ',
          durationMin: warmupMin,
          exercises: [
            'Hít thở bụng Pranayama & căn chỉnh trục cột sống ngồi (3 phút)',
            'Cat–Cow kết hợp xoay mở khớp vai, cổ tay và lồng ngực (4 phút)',
            'Chào Mặt Trời A (Sun Salutation A) nhịp chậm làm ấm toàn thân (3 phút)',
          ],
        },
        {
          phase: '02 • CHUỖI VINYASA FLOW & GIỮ THẾ',
          durationMin: mainMin,
          exercises:
            timeBand === 'MORNING'
              ? [
                  'Chuỗi Chiến Binh I – II & Tam Giác Mở Rộng (Warrior Flow • 12 phút)',
                  'Thăng bằng Tư Thế Cái Cây & Bán Nguyệt kích hoạt cơ lõi (10 phút)',
                  'Chuỗi Mở Hông Thấp (Low Lunge – Lizard Pose) cải thiện độ linh hoạt (10 phút)',
                  'Chống đẩy Chaturanga có kiểm soát & Rắn Hổ Mang mở ngực (8 phút)',
                ]
              : [
                  'Chuỗi Vinyasa liền mạch giải phóng nhóm cơ hông & gân kheo (14 phút)',
                  'Vặn xoắn cột sống tư thế Ngồi & Chiến Binh Đảo Ngược giảm đau lưng (10 phút)',
                  'Chuỗi Mở Vai – Lưng Trên kết hợp tư thế Cây Cầu (Bridge Pose • 8 phút)',
                  'Tư thế Bồ Câu (Pigeon Pose) xả căng cơ mông đùi sâu (8 phút)',
                ],
        },
        {
          phase: '03 • THƯ GIÃN SÂU & PHỤC HỒI',
          durationMin: cooldownMin,
          exercises: [
            'Vặn mình nằm ngửa (Supine Twist) & Happy Baby thả lỏng thắt lưng (4 phút)',
            'Thư giãn tĩnh Savasana kèm nhạc tần số thấp hạ nhịp tim (6 phút)',
          ],
        },
      ],
    };
  }

  if (cat === 'PILATES') {
    const focusSummary =
      timeBand === 'MORNING'
        ? 'Kích hoạt cơ lõi sâu buổi sáng, ổn định khung chậu và chỉnh dáng đứng'
        : timeBand === 'NOON'
          ? 'Siết gọn cơ bụng sâu & giải tỏa mỏi thắt lưng cho khung giờ trưa'
          : 'Định hình cơ lõi – mông đùi bền bỉ, cải thiện thăng bằng và độ dẻo dai';
    return {
      level: 'Cơ bản – Trung bình',
      caloriesBurn: '280 – 420 kcal',
      equipmentNote:
        'Phòng cung cấp thảm Pilates, bóng nhỏ & dây kháng lực Mini-Band • Khuyến nghị mang tất chống trượt.',
      focusSummary,
      syllabus: [
        {
          phase: '01 • KÍCH HOẠT HƠI THỞ LỒNG NGỰC & CORE',
          durationMin: warmupMin,
          exercises: [
            'Kỹ thuật thở ngang sườn Pilates & khóa cơ bụng sâu (Transverse Abdominis)',
            'Pelvic Tilt & Shoulder Bridge khởi động cột sống thắt lưng từng đốt',
            'Dead Bug nhịp chậm phối hợp tay – chân đối xứng (2 hiệp x 12 lần)',
          ],
        },
        {
          phase: '02 • CHUỖI CỐT LÕI & ĐỊNH HÌNH TƯ THẾ',
          durationMin: mainMin,
          exercises: [
            'The Hundred & Single-Leg Stretch siết cơ bụng trên – dưới (3 hiệp)',
            'Criss-Cross & Side Plank Dip định hình cơ liên sườn hai bên (3 hiệp x 15 lần)',
            'Glute Bridge kẹp bóng Pilates & Clamshell với dây Mini-Band siết cơ mông (3 hiệp)',
            'Swimming & Swan Dive tăng sức mạnh nhóm cơ dựng cột sống lưng trên (3 hiệp)',
          ],
        },
        {
          phase: '03 • KÉO GIÃN & CÂN BẰNG CỘT SỐNG',
          durationMin: cooldownMin,
          exercises: [
            'Child Pose kéo dài lưng kết hợp giãn cơ gập hông & gân kheo',
            'Spine Stretch Forward & thư giãn vai cổ giải phóng áp lực đốt sống',
          ],
        },
      ],
    };
  }

  if (cat === 'HIIT') {
    const focusSummary =
      timeBand === 'MORNING'
        ? 'Đẩy nhịp tim đốt mỡ sớm, kích thích trao đổi chất cả ngày (EPOC)'
        : timeBand === 'NOON'
          ? 'Mạch đốt mỡ tốc độ cao khung trưa — tối đa calo trong 45–60 phút'
          : 'Tabata & Circuit toàn thân cường độ cao bứt phá giới hạn sức bền';
    return {
      level: 'Trung bình – Cường độ cao',
      caloriesBurn: '520 – 750 kcal',
      equipmentNote:
        'Phòng chuẩn bị sẵn tạ tay, dây nhảy, bục Plyo & thảm • Bắt buộc mang giày thể thao êm chân, khăn và bình nước.',
      focusSummary,
      syllabus: [
        {
          phase: '01 • LÀM NÓNG ĐỘNG & NÂNG NHỊP TIM',
          durationMin: warmupMin,
          exercises: [
            'Xoay khớp cổ chân, gối, hông và vai theo biên độ mở (3 phút)',
            'Jumping Jacks → High Knees → Butt Kicks nhịp tăng dần (3 phút)',
            'Inchworm kết hợp World Greatest Stretch mở cơ toàn thân (2–4 phút)',
          ],
        },
        {
          phase: '02 • MẠCH ĐỐT MỠ NGẮT QUÃNG (40s TẬP / 20s NGHỈ)',
          durationMin: mainMin,
          exercises: [
            'Vòng 1 — Thân dưới & Bùng nổ: Jump Squat, Reverse Lunge luân phiên, Skater Hop (3 vòng)',
            'Vòng 2 — Toàn thân & Thân trên: Burpee biến thể, Push-up to Shoulder Tap, Kettlebell Swing (3 vòng)',
            'Vòng 3 — Core & Tabata nước rút: Mountain Climber, Plank Jack, Flutter Kick (20s/10s x 8 hiệp)',
          ],
        },
        {
          phase: '03 • HẠ NHỊP TIM & GIÃN CƠ PHỤC HỒI',
          durationMin: cooldownMin,
          exercises: [
            'Đi bộ tại chỗ kết hợp thở chậm 4–6 đưa nhịp tim về vùng an toàn',
            'Giãn tĩnh cơ đùi trước, đùi sau, bắp chân và mở lồng ngực (6 phút)',
          ],
        },
      ],
    };
  }

  if (cat === 'BOXING') {
    const focusSummary =
      timeBand === 'MORNING'
        ? 'Rèn phản xạ Footwork, kỹ thuật đấm cơ bản và đánh thức thể lực buổi sáng'
        : timeBand === 'NOON'
          ? 'Chuỗi đấm tốc độ kết hợp siết bụng giảm stress nhanh giữa ngày'
          : 'Combo bao cát & Pad-Work cường độ cao đốt mỡ tối đa và xả áp lực cuối ngày';
    return {
      level: 'Mọi cấp độ (HLV hướng dẫn form từ đầu)',
      caloriesBurn: '550 – 780 kcal',
      equipmentNote:
        'Studio có sẵn bao cát, đích đấm & găng tập dùng thử • Khuyến nghị mang băng đa quấn tay cá nhân và giày đế linh hoạt.',
      focusSummary,
      syllabus: [
        {
          phase: '01 • BỘ PHÁP & KHỞI ĐỘNG BOXING',
          durationMin: warmupMin,
          exercises: [
            'Nhảy dây tốc độ biến thiên kết hợp di chuyển bộ pháp Boxing (Footwork • 4 phút)',
            'Xoay khớp vai, cổ tay, xoay hông tạo lực đòn và đứng tấn chuẩn (3 phút)',
            'Shadow Boxing làm nóng các đòn cơ bản 1-2 (Jab – Cross • 3 phút)',
          ],
        },
        {
          phase: '02 • COMBO ĐÒN ĐẤM, BAO CÁT & PAD-WORK',
          durationMin: mainMin,
          exercises: [
            'Kỹ thuật tổ hợp 1-2-3-2 (Jab – Cross – Hook – Cross) & phòng thủ Slip/Roll (12 phút)',
            'Hiệp đấm bao cát ngắt quãng (3 phút đấm / 1 phút nghỉ x 4 hiệp) rèn lực và tốc độ',
            'Pad-Work phản xạ cùng HLV kết hợp chuỗi đòn móc Uppercut & đổi góc tấn công (10 phút)',
            'Thể lực Boxing Core: Russian Twist, Plank đấm tay & Leg Raise (3 hiệp)',
          ],
        },
        {
          phase: '03 • THẢ LỎNG VAI – CỔ TAY & HẠ NHIỆT',
          durationMin: cooldownMin,
          exercises: [
            'Giãn sâu khớp vai, cơ ngực, cẳng tay và cơ lưng xô sau các hiệp đấm',
            'Thở sâu phục hồi nhịp tim và kiểm tra lại biên độ gập mở cột sống',
          ],
        },
      ],
    };
  }

  if (cat === 'STRENGTH') {
    const focusSummary =
      timeBand === 'MORNING'
        ? 'Nền tảng sức mạnh toàn thân Compound giúp siết cơ chắc khỏe'
        : timeBand === 'NOON'
          ? 'Mạch kháng lực thông minh tập trung lưng – vai – mông đùi'
          : 'Chuỗi tạ tự do & tạ ấm tăng cơ nạc, cải thiện sức mạnh cốt lõi';
    return {
      level: 'Cơ bản – Nâng cao (Tùy chọn mức tạ cá nhân)',
      caloriesBurn: '400 – 580 kcal',
      equipmentNote:
        'Trang bị đủ tạ đơn Dumbbell, tạ ấm Kettlebell, thanh tạ & dây kháng lực • Nên mang giày đế phẳng bám sàn.',
      focusSummary,
      syllabus: [
        {
          phase: '01 • KÍCH HOẠT KHỚP & PHOM TẠ AN TOÀN',
          durationMin: warmupMin,
          exercises: [
            'Mở khớp hông 90/90, xoay lưng ngực và kích hoạt khớp vai với dây Band',
            'Bodyweight Squat, Hip Hinge (Good Morning) & Plank khóa bụng chuẩn trục',
            'Ôn nhanh điểm giữ form và nhịp thở gồng Core (Bracing) cùng HLV',
          ],
        },
        {
          phase: '02 • MẠCH SỨC MẠNH TOÀN THÂN (4 TRẠM)',
          durationMin: mainMin,
          exercises: [
            'Trạm 1 — Thân dưới: Goblet Squat & Romanian Deadlift với tạ đơn (4 hiệp x 10–12 lần)',
            'Trạm 2 — Nhóm đẩy: Dumbbell Floor/Bench Press & Overhead Shoulder Press (4 hiệp x 10 lần)',
            'Trạm 3 — Nhóm kéo: Bent-Over Row & Face Pull chỉnh dáng vai lưng (4 hiệp x 12 lần)',
            'Trạm 4 — Hoàn thiện Core & Tay: Farmer Carry & Hollow Body Hold (3 hiệp)',
          ],
        },
        {
          phase: '03 • GIÃN CƠ TĨNH & PHỤC HỒI SỢI CƠ',
          durationMin: cooldownMin,
          exercises: [
            'Giãn cơ đùi sau, mông, ngực và lưng xô (giữ mỗi bên 45 giây)',
            'Foam Rolling lưng trên – đùi và hướng dẫn nạp đạm phục hồi sau buổi tập',
          ],
        },
      ],
    };
  }

  if (cat === 'CYCLING') {
    const focusSummary =
      timeBand === 'MORNING'
        ? 'Đạp xe theo nhịp nhạc đốt calo bền bỉ, khởi động tim mạch sáng sớm'
        : timeBand === 'NOON'
          ? 'Interval leo dốc – nước rút giải phóng năng lượng nhanh giữa ngày'
          : 'Chặng leo đèo & Sprint theo nhạc EDM đốt mỡ tối đa và săn chắc thân dưới';
    return {
      level: 'Mọi cấp độ (Tự chủ nút kháng lực trên xe)',
      caloriesBurn: '480 – 700 kcal',
      equipmentNote:
        'Studio trang bị xe đạp chuyên dụng có đo kháng lực • Bắt buộc mang giày thể thao đế cứng, khăn lau mồ hôi và nước.',
      focusSummary,
      syllabus: [
        {
          phase: '01 • CHỈNH YÊN XE & ĐẠP LÀM NÓNG',
          durationMin: warmupMin,
          exercises: [
            'HLV kiểm tra chiều cao yên xe – tay lái chuẩn góc khớp gối cho từng học viên',
            'Đạp nhẹ kháng lực thấp (65–80 RPM) nâng dần nhịp tim lên vùng Zone 2',
            'Đứng đạp chuyển tư thế (Standing Climb) làm quen nhịp nhạc',
          ],
        },
        {
          phase: '02 • CHẶNG ĐƯỜNG ĐUA LEO DỐC & SPRINT',
          durationMin: mainMin,
          exercises: [
            'Chặng 1 — Tăng tốc đường bằng (Flat Road): Duy trì vòng tua 85–95 RPM đốt mỡ nền (10 phút)',
            'Chặng 2 — Leo dốc tăng kháng lực (Rolling Hills): Đứng đạp siết cơ mông – đùi trước (12 phút)',
            'Chặng 3 — Nước rút ngắt quãng (HIIT Sprint 30s tối đa / 30s thả lỏng x 6 hiệp)',
          ],
        },
        {
          phase: '03 • HẠ VÒNG TUA & GIÃN CƠ CHÂN',
          durationMin: cooldownMin,
          exercises: [
            'Giảm kháng lực về mức nhẹ đạp thả lỏng 3 phút đưa nhịp tim ổn định',
            'Xuống xe giãn tĩnh bắp chân, gân kheo, đùi trước và khớp hông',
          ],
        },
      ],
    };
  }

  return {
    level: 'Mọi cấp độ',
    caloriesBurn: '350 – 500 kcal',
    equipmentNote: 'Studio cung cấp đầy đủ dụng cụ cơ bản • Mang theo giày thể thao và bình nước cá nhân.',
    focusSummary: 'Bài tập nhóm toàn thân kết hợp tim mạch, sức mạnh và độ linh hoạt',
    syllabus: [
      {
        phase: '01 • KHỞI ĐỘNG & KÍCH HOẠT',
        durationMin: warmupMin,
        exercises: [
          'Làm nóng khớp toàn thân theo biên độ động (4 phút)',
          'Nâng nhịp tim nhẹ và kích hoạt cơ lõi an toàn (4–6 phút)',
        ],
      },
      {
        phase: '02 • CHUỖI BÀI TẬP CHÍNH',
        durationMin: mainMin,
        exercises: [
          'Tổ hợp vận động toàn thân theo nhịp hướng dẫn của HLV (3 vòng)',
          'Chuỗi bài siết cơ cốt lõi và sức bền tim mạch theo nhóm',
        ],
      },
      {
        phase: '03 • GIÃN CƠ & PHỤC HỒI',
        durationMin: cooldownMin,
        exercises: [
          'Giãn tĩnh các nhóm cơ chính toàn thân giảm căng mỏi (5 phút)',
          'Điều hòa nhịp thở sâu và thư giãn hệ thần kinh sau buổi tập (5 phút)',
        ],
      },
    ],
  };
}

export class ClassService {
  async listSessions(branchId?: string | null, category?: string): Promise<ClassSessionRecord[]> {
    if (await isDatabaseReachable()) {
      await ensureRollingWeeklySchedule();
      const rows = await prisma.classSession.findMany({
        where: {
          status: 'SCHEDULED',
          startsAt: { gte: new Date(Date.now() - 30 * 60_000) },
          ...(branchId ? { branchId } : {}),
        },
        include: {
          gymClass: { include: { category: true } },
          trainer: { include: { user: true } },
        },
        orderBy: { startsAt: 'asc' },
      });

      return rows
        .map((s) => {
          const cat = s.gymClass.category?.name ?? 'GENERAL';
          const trainerName = s.trainer ? s.trainer.user.fullName : 'HLV FitCore';
          const computedMin = Math.round((s.endsAt.getTime() - s.startsAt.getTime()) / 60_000);
          const durationMin = computedMin > 0 ? computedMin : s.gymClass.durationMin || 60;
          const curriculum = buildClassSessionCurriculum(cat, s.startsAt, durationMin);

          return {
            id: s.id,
            branchId: s.branchId,
            category: cat,
            name: s.gymClass.name,
            description: s.gymClass.description ?? null,
            imageUrl: s.gymClass.imageUrl ?? null,
            room: s.room ?? 'Studio 01',
            trainerId: s.trainer?.userId ?? '',
            trainerName,
            trainerAvatar: resolveTrainerAvatarFallback(trainerName, s.trainer?.user.avatarUrl),
            trainerSpecialty:
              s.trainer?.specialty?.trim() || resolveTrainerSpecialtyFallback(cat),
            trainerBio:
              s.trainer?.bio?.trim() || resolveTrainerBioFallback(trainerName, cat),
            startsAt: s.startsAt,
            endsAt: s.endsAt,
            durationMin,
            capacity: s.capacity,
            bookedCount: s.bookedCount,
            ...curriculum,
          };
        })
        .filter((s) => !category || category === 'ALL' || s.category.toUpperCase() === category.toUpperCase());
    }

    return Array.from(classSessionStore.values())
      .filter((s) => {
        if ((s.status ?? 'SCHEDULED') !== 'SCHEDULED') return false;
        if (branchId && s.branchId !== branchId) return false;
        if (category && category !== 'ALL' && s.category !== category) return false;
        return true;
      })
      .map((s) => {
        const computedMin = Math.round((s.endsAt.getTime() - s.startsAt.getTime()) / 60_000);
        const durationMin = computedMin > 0 ? computedMin : 60;
        const curriculum = buildClassSessionCurriculum(s.category, s.startsAt, durationMin);
        return {
          ...s,
          durationMin,
          trainerAvatar: resolveTrainerAvatarFallback(s.trainerName, s.trainerAvatar),
          trainerSpecialty: s.trainerSpecialty || resolveTrainerSpecialtyFallback(s.category),
          trainerBio: s.trainerBio || resolveTrainerBioFallback(s.trainerName, s.category),
          ...curriculum,
        };
      });
  }

  async listMyBookings(actor: AuthenticatedUser) {
    if (await isDatabaseReachable()) {
      const member = await prisma.member.findFirst({
        where: { OR: [{ userId: actor.id }, { id: actor.id }] },
        select: { id: true },
      });
      if (!member) return [];

      const rows = await prisma.booking.findMany({
        where: {
          memberId: member.id,
          status: { in: ['BOOKED', 'WAITLISTED'] },
        },
        include: {
          classSession: {
            include: {
              gymClass: true,
              trainer: { include: { user: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      });

      return rows.map((b) => ({
        id: b.id,
        sessionId: b.sessionId,
        memberId: b.memberId,
        status: b.status as BookingStatus,
        waitlistPosition: b.waitlistPosition,
        createdAt: b.createdAt,
        className: b.classSession.gymClass.name,
        room: b.classSession.room ?? 'Studio 01',
        trainerName: b.classSession.trainer?.user.fullName ?? 'HLV FitCore',
        startsAt: b.classSession.startsAt,
        endsAt: b.classSession.endsAt,
      }));
    }

    return Array.from(bookingStore.values())
      .filter(
        (b) =>
          b.memberId === actor.id &&
          (b.status === BookingStatus.BOOKED || b.status === BookingStatus.WAITLISTED)
      )
      .map((b) => {
        const s = classSessionStore.get(b.sessionId);
        return {
          id: b.id,
          sessionId: b.sessionId,
          memberId: b.memberId,
          status: b.status,
          waitlistPosition: b.waitlistPosition,
          createdAt: b.createdAt,
          className: s?.name ?? 'Lớp học',
          room: s?.room ?? 'Studio 01',
          trainerName: s?.trainerName ?? 'HLV FitCore',
          startsAt: s?.startsAt ?? b.createdAt,
          endsAt: s?.endsAt ?? b.createdAt,
        };
      });
  }

  async bookSession(
    sessionId: string,
    actor: AuthenticatedUser,
    onBehalfMemberId?: string
  ): Promise<BookingRecord> {
    if (actor.role === Role.MEMBER && onBehalfMemberId && onBehalfMemberId !== actor.id) {
      throw new ClassError('Hội viên không thể đặt lớp hộ tài khoản khác.', 403, 'FORBIDDEN');
    }

    if (await isDatabaseReachable()) {
      const session = await prisma.classSession.findUnique({ where: { id: sessionId } });
      if (!session) {
        throw new ClassError('Không tìm thấy buổi học.', 404, 'NOT_FOUND');
      }

      let memberId: string;
      if (actor.role !== Role.MEMBER && onBehalfMemberId) {
        const foundMember = await prisma.member.findFirst({
          where: { OR: [{ id: onBehalfMemberId }, { userId: onBehalfMemberId }] },
          select: { id: true },
        });
        if (!foundMember) {
          throw new ClassError('Không tìm thấy hồ sơ hội viên để đặt lớp hộ.', 404, 'MEMBER_NOT_FOUND');
        }
        memberId = foundMember.id;
      } else {
        memberId = await resolveOrCreateMemberId(actor.id, session.branchId);
      }
      const existing = await prisma.booking.findUnique({
        where: { memberId_sessionId: { memberId, sessionId } },
      });
      if (existing && existing.status !== 'CANCELLED') {
        throw new ClassError('Bạn đã đặt chỗ cho buổi học này rồi.', 409, 'ALREADY_BOOKED');
      }

      // Guardrails: block overlapping class time slots & cap simultaneous upcoming bookings (anti-hoarding)
      const activeUpcoming = await prisma.booking.findMany({
        where: {
          memberId,
          status: { in: ['BOOKED', 'WAITLISTED'] },
          classSession: {
            status: 'SCHEDULED',
            endsAt: { gt: new Date() },
          },
        },
        include: {
          classSession: { select: { id: true, startsAt: true, endsAt: true } },
        },
      });
      const overlapping = activeUpcoming.find(
        (b) =>
          b.sessionId !== sessionId &&
          b.classSession.startsAt < session.endsAt &&
          b.classSession.endsAt > session.startsAt
      );
      if (overlapping) {
        throw new ClassError(
          'Bạn đã có lịch đặt một lớp học khác trùng khung giờ này.',
          409,
          'TIME_CONFLICT'
        );
      }
      if (activeUpcoming.length >= MAX_UPCOMING_CLASS_BOOKINGS) {
        throw new ClassError(
          `Mỗi hội viên chỉ được giữ chỗ tối đa ${MAX_UPCOMING_CLASS_BOOKINGS} lớp sắp diễn ra cùng lúc để đảm bảo công bằng.`,
          422,
          'MAX_ACTIVE_BOOKINGS_REACHED'
        );
      }

      const result = await prisma.$transaction(async (tx) => {
        const incremented = await tx.classSession.updateMany({
          where: { id: sessionId, bookedCount: { lt: session.capacity } },
          data: { bookedCount: { increment: 1 } },
        });

        if (incremented.count > 0) {
          if (existing) {
            return tx.booking.update({
              where: { id: existing.id },
              data: { status: 'BOOKED', waitlistPosition: null, cancelledAt: null },
            });
          }
          return tx.booking.create({
            data: { memberId, sessionId, status: 'BOOKED' },
          });
        }

        const maxWait = await tx.booking.aggregate({
          where: { sessionId, status: 'WAITLISTED' },
          _max: { waitlistPosition: true },
        });
        const nextPos = (maxWait._max.waitlistPosition ?? 0) + 1;
        if (existing) {
          return tx.booking.update({
            where: { id: existing.id },
            data: { status: 'WAITLISTED', waitlistPosition: nextPos, cancelledAt: null },
          });
        }
        return tx.booking.create({
          data: { memberId, sessionId, status: 'WAITLISTED', waitlistPosition: nextPos },
        });
      });

      return {
        id: result.id,
        sessionId: result.sessionId,
        memberId: result.memberId,
        status: result.status as BookingStatus,
        waitlistPosition: result.waitlistPosition,
        cancelledAt: result.cancelledAt,
        attendanceMarkedById: result.attendanceMarkedById,
        createdAt: result.createdAt,
      };
    }

    const session = classSessionStore.get(sessionId);
    if (!session) {
      throw new ClassError('Không tìm thấy buổi học.', 404, 'NOT_FOUND');
    }

    const targetMemberId =
      actor.role !== Role.MEMBER && onBehalfMemberId ? onBehalfMemberId : actor.id;

    const nowTime = Date.now();
    let activeUpcomingCount = 0;
    for (const b of bookingStore.values()) {
      if (b.memberId !== targetMemberId || b.status === BookingStatus.CANCELLED) continue;
      if (b.sessionId === sessionId) {
        throw new ClassError('Bạn đã đặt chỗ cho buổi học này rồi.', 409, 'ALREADY_BOOKED');
      }
      if (b.status === BookingStatus.BOOKED || b.status === BookingStatus.WAITLISTED) {
        const otherSession = classSessionStore.get(b.sessionId);
        if (otherSession && otherSession.status !== 'CANCELLED' && otherSession.endsAt.getTime() > nowTime) {
          if (otherSession.startsAt < session.endsAt && otherSession.endsAt > session.startsAt) {
            throw new ClassError(
              'Bạn đã có lịch đặt một lớp học khác trùng khung giờ này.',
              409,
              'TIME_CONFLICT'
            );
          }
          activeUpcomingCount += 1;
        }
      }
    }
    if (activeUpcomingCount >= MAX_UPCOMING_CLASS_BOOKINGS) {
      throw new ClassError(
        `Mỗi hội viên chỉ được giữ chỗ tối đa ${MAX_UPCOMING_CLASS_BOOKINGS} lớp sắp diễn ra cùng lúc để đảm bảo công bằng.`,
        422,
        'MAX_ACTIVE_BOOKINGS_REACHED'
      );
    }

    const id = `bk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    if (session.bookedCount < session.capacity) {
      session.bookedCount += 1;
      const booking: BookingRecord = {
        id,
        sessionId,
        memberId: targetMemberId,
        status: BookingStatus.BOOKED,
        waitlistPosition: null,
        cancelledAt: null,
        attendanceMarkedById: null,
        createdAt: new Date(),
      };
      bookingStore.set(id, booking);
      return booking;
    }

    let maxPos = 0;
    for (const b of bookingStore.values()) {
      if (b.sessionId === sessionId && b.status === BookingStatus.WAITLISTED) {
        maxPos = Math.max(maxPos, b.waitlistPosition ?? 0);
      }
    }
    const waitlisted: BookingRecord = {
      id,
      sessionId,
      memberId: targetMemberId,
      status: BookingStatus.WAITLISTED,
      waitlistPosition: maxPos + 1,
      cancelledAt: null,
      attendanceMarkedById: null,
      createdAt: new Date(),
    };
    bookingStore.set(id, waitlisted);
    return waitlisted;
  }

  async cancelBooking(bookingId: string, actor: AuthenticatedUser) {
    if (await isDatabaseReachable()) {
      const booking = await prisma.booking.findUnique({
        where: { id: bookingId },
        include: { member: true, classSession: true },
      });
      if (!booking) {
        throw new ClassError('Không tìm thấy lượt đặt lớp.', 404, 'NOT_FOUND');
      }
      if (actor.role === Role.MEMBER && booking.member.userId !== actor.id) {
        throw new ClassError('Bạn không thể hủy lịch đặt của hội viên khác.', 403, 'FORBIDDEN');
      }
      if (booking.status === 'CANCELLED') {
        throw new ClassError('Lượt đặt lớp đã được hủy trước đó.', 409, 'CONFLICT');
      }

      const hoursUntilStart = (booking.classSession.startsAt.getTime() - Date.now()) / hour;
      if (actor.role === Role.MEMBER && hoursUntilStart < 4) {
        throw new ClassError(
          'Chỉ được hủy lớp miễn phí trước giờ bắt đầu tối thiểu 4 tiếng.',
          422,
          'CANCEL_WINDOW_PASSED'
        );
      }

      const wasBooked = booking.status === 'BOOKED';
      const result = await prisma.$transaction(async (tx) => {
        const cancelled = await tx.booking.update({
          where: { id: booking.id },
          data: { status: 'CANCELLED', cancelledAt: new Date(), waitlistPosition: null },
        });

        let promoted = null;
        if (wasBooked) {
          const nextWait = await tx.booking.findFirst({
            where: { sessionId: booking.sessionId, status: 'WAITLISTED' },
            orderBy: { waitlistPosition: 'asc' },
          });
          if (nextWait) {
            promoted = await tx.booking.update({
              where: { id: nextWait.id },
              data: { status: 'BOOKED', waitlistPosition: null },
            });
          } else {
            await tx.classSession.update({
              where: { id: booking.sessionId },
              data: { bookedCount: { decrement: 1 } },
            });
          }
        }
        return { booking: cancelled, promotedBooking: promoted };
      });
      return result;
    }

    const booking = bookingStore.get(bookingId);
    if (!booking) {
      throw new ClassError('Không tìm thấy lượt đặt lớp.', 404, 'NOT_FOUND');
    }
    if (actor.role === Role.MEMBER && booking.memberId !== actor.id) {
      throw new ClassError('Bạn không thể hủy lịch đặt của hội viên khác.', 403, 'FORBIDDEN');
    }
    if (booking.status === BookingStatus.CANCELLED) {
      throw new ClassError('Lượt đặt lớp đã được hủy trước đó.', 409, 'CONFLICT');
    }

    const session = classSessionStore.get(booking.sessionId);
    if (!session) {
      throw new ClassError('Không tìm thấy buổi học liên kết.', 404, 'NOT_FOUND');
    }

    const hoursUntilStart = (session.startsAt.getTime() - Date.now()) / hour;
    if (actor.role === Role.MEMBER && hoursUntilStart < 4) {
      throw new ClassError(
        'Chỉ được hủy lớp miễn phí trước giờ bắt đầu tối thiểu 4 tiếng.',
        422,
        'CANCEL_WINDOW_PASSED'
      );
    }

    const wasBooked = booking.status === BookingStatus.BOOKED;
    booking.status = BookingStatus.CANCELLED;
    booking.cancelledAt = new Date();

    let promotedBooking: BookingRecord | null = null;
    if (wasBooked) {
      session.bookedCount = Math.max(0, session.bookedCount - 1);

      const waitlisted = Array.from(bookingStore.values())
        .filter((b) => b.sessionId === session.id && b.status === BookingStatus.WAITLISTED)
        .sort((a, b) => (a.waitlistPosition ?? 999) - (b.waitlistPosition ?? 999));

      if (waitlisted.length > 0) {
        promotedBooking = waitlisted[0];
        promotedBooking.status = BookingStatus.BOOKED;
        promotedBooking.waitlistPosition = null;
        session.bookedCount += 1;
      }
    }

    return { booking, promotedBooking };
  }

  async markAttendance(
    bookingId: string,
    status: typeof BookingStatus.ATTENDED | typeof BookingStatus.NO_SHOW,
    actor: AuthenticatedUser
  ) {
    if (await isDatabaseReachable()) {
      const booking = await prisma.booking.findUnique({
        where: { id: bookingId },
        include: { classSession: { include: { trainer: true } } },
      });
      if (!booking) {
        throw new ClassError('Không tìm thấy lượt đặt lớp.', 404, 'NOT_FOUND');
      }
      const session = booking.classSession;
      if (actor.role === Role.TRAINER && session.trainer?.userId !== actor.id) {
        await auditService.log({
          actorId: actor.id,
          actorRole: actor.role,
          branchId: session.branchId,
          action: 'ATTENDANCE_DENIED_NOT_ASSIGNED_TRAINER',
          entityType: 'BOOKING',
          entityId: bookingId,
          outcome: AuditOutcome.DENIED,
        });
        throw new ClassError('HLV chỉ được điểm danh cho lớp do mình phụ trách.', 403, 'FORBIDDEN');
      }
      if (
        actor.role !== Role.SUPER_ADMIN &&
        actor.role !== Role.TRAINER &&
        !actor.branchIds.includes(session.branchId)
      ) {
        throw new ClassError('Không có quyền điểm danh lớp thuộc chi nhánh khác.', 403, 'FORBIDDEN_BRANCH_SCOPE');
      }
      return prisma.booking.update({
        where: { id: booking.id },
        data: { status, attendanceMarkedById: actor.id },
      });
    }

    const booking = bookingStore.get(bookingId);
    if (!booking) {
      throw new ClassError('Không tìm thấy lượt đặt lớp.', 404, 'NOT_FOUND');
    }
    const session = classSessionStore.get(booking.sessionId);
    if (!session) {
      throw new ClassError('Không tìm thấy buổi học.', 404, 'NOT_FOUND');
    }

    if (actor.role === Role.TRAINER && session.trainerId !== actor.id) {
      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        branchId: session.branchId,
        action: 'ATTENDANCE_DENIED_NOT_ASSIGNED_TRAINER',
        entityType: 'BOOKING',
        entityId: bookingId,
        outcome: AuditOutcome.DENIED,
      });
      throw new ClassError('HLV chỉ được điểm danh cho lớp do mình phụ trách.', 403, 'FORBIDDEN');
    }

    if (
      actor.role !== Role.SUPER_ADMIN &&
      actor.role !== Role.TRAINER &&
      !actor.branchIds.includes(session.branchId)
    ) {
      throw new ClassError('Không có quyền điểm danh lớp thuộc chi nhánh khác.', 403, 'FORBIDDEN_BRANCH_SCOPE');
    }

    booking.status = status;
    booking.attendanceMarkedById = actor.id;
    return booking;
  }

  private inMemoryCatalog: GymClassCatalogItem[] = [
    {
      id: 'cls_yoga_01',
      branchId: 'branch_q1',
      branchName: 'FitCore Signature — Quận 1',
      categoryName: 'YOGA',
      name: 'YOGA FLOW',
      description: 'Cân bằng hơi thở và kéo giãn cơ chuyên sâu.',
      capacity: 15,
      durationMin: 60,
      requiresSession: false,
      isActive: true,
    },
    {
      id: 'cls_boxing_01',
      branchId: 'branch_q7',
      branchName: 'FitCore Signature — Phú Mỹ Hưng Q7',
      categoryName: 'BOXING',
      name: 'BOXING CORE',
      description: 'Đốt mỡ toàn thân cường độ cao kết hợp kỹ thuật đấm.',
      capacity: 18,
      durationMin: 60,
      requiresSession: false,
      isActive: true,
    },
  ];

  async listCatalog(branchId?: string | null): Promise<GymClassCatalogItem[]> {
    if (await isDatabaseReachable()) {
      const rows = await prisma.gymClass.findMany({
        where: {
          deletedAt: null,
          isActive: true,
          ...(branchId && branchId !== 'ALL' ? { branchId } : {}),
        },
        include: {
          category: { select: { name: true } },
          branch: { select: { name: true } },
        },
        orderBy: { createdAt: 'desc' },
      });

      return rows.map((c) => ({
        id: c.id,
        branchId: c.branchId,
        branchName: c.branch.name,
        categoryName: c.category?.name ?? 'GENERAL',
        name: c.name,
        description: c.description,
        imageUrl: c.imageUrl ?? null,
        capacity: c.capacity,
        durationMin: c.durationMin,
        requiresSession: c.requiresSession,
        isActive: c.isActive,
      }));
    }

    return this.inMemoryCatalog.filter(
      (c) => c.isActive && (!branchId || branchId === 'ALL' || c.branchId === branchId)
    );
  }

  async createGymClass(
    input: CreateGymClassInput,
    actor: AuthenticatedUser
  ): Promise<GymClassCatalogItem> {
    if (actor.role !== Role.SUPER_ADMIN && !actor.branchIds.includes(input.branchId)) {
      throw new ClassError(
        'Không có quyền tạo môn học cho chi nhánh khác.',
        403,
        'FORBIDDEN_BRANCH_SCOPE'
      );
    }

    const catName = input.categoryName.trim().toUpperCase();

    if (await isDatabaseReachable()) {
      const branch = await prisma.branch.findUnique({ where: { id: input.branchId } });
      if (!branch || branch.deletedAt) {
        throw new ClassError('Không tìm thấy chi nhánh.', 404, 'BRANCH_NOT_FOUND');
      }

      const category = await prisma.classCategory.upsert({
        where: { name: catName },
        create: { name: catName, isActive: true },
        update: { isActive: true },
      });

      const created = await prisma.gymClass.create({
        data: {
          branchId: input.branchId,
          categoryId: category.id,
          name: input.name.trim(),
          description: input.description?.trim() || null,
          imageUrl: input.imageUrl?.trim() || null,
          capacity: input.capacity,
          durationMin: input.durationMin,
          requiresSession: input.requiresSession,
          isActive: true,
        },
        include: {
          branch: { select: { name: true } },
          category: { select: { name: true } },
        },
      });

      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        branchId: input.branchId,
        action: 'CLASS_CATALOG_CREATED',
        entityType: 'GYM_CLASS',
        entityId: created.id,
        outcome: AuditOutcome.SUCCESS,
        afterJson: { name: created.name, category: catName, capacity: created.capacity },
      });

      return {
        id: created.id,
        branchId: created.branchId,
        branchName: created.branch.name,
        categoryName: created.category?.name ?? catName,
        name: created.name,
        description: created.description,
        imageUrl: created.imageUrl ?? null,
        capacity: created.capacity,
        durationMin: created.durationMin,
        requiresSession: created.requiresSession,
        isActive: created.isActive,
      };
    }

    const item: GymClassCatalogItem = {
      id: `cls_${Date.now()}`,
      branchId: input.branchId,
      branchName: input.branchId === 'branch_q7' ? 'FitCore Q7' : 'FitCore Quận 1',
      categoryName: catName,
      name: input.name.trim(),
      description: input.description?.trim() || null,
      imageUrl: input.imageUrl?.trim() || null,
      capacity: input.capacity,
      durationMin: input.durationMin,
      requiresSession: input.requiresSession,
      isActive: true,
    };
    this.inMemoryCatalog.unshift(item);

    await auditService.log({
      actorId: actor.id,
      actorRole: actor.role,
      branchId: input.branchId,
      action: 'CLASS_CATALOG_CREATED',
      entityType: 'GYM_CLASS',
      entityId: item.id,
      outcome: AuditOutcome.SUCCESS,
      afterJson: { name: item.name, category: catName },
    });

    return item;
  }

  private async assertNoScheduleConflict(params: {
    branchId: string;
    room: string;
    trainerId?: string | null;
    trainerUserId?: string | null;
    startsAt: Date;
    endsAt: Date;
    excludeSessionId?: string;
    useDb: boolean;
  }): Promise<void> {
    const normRoom = params.room.trim().toLowerCase();
    if (params.useDb) {
      const roomConflict = await prisma.classSession.findFirst({
        where: {
          branchId: params.branchId,
          status: 'SCHEDULED',
          ...(params.excludeSessionId ? { id: { not: params.excludeSessionId } } : {}),
          room: { equals: params.room.trim(), mode: 'insensitive' },
          startsAt: { lt: params.endsAt },
          endsAt: { gt: params.startsAt },
        },
        include: { gymClass: { select: { name: true } } },
      });
      if (roomConflict) {
        throw new ClassError(
          `Phòng "${params.room.trim()}" đã có lớp "${roomConflict.gymClass.name}" trong khung giờ này.`,
          409,
          'ROOM_CONFLICT'
        );
      }

      if (params.trainerId) {
        const trainerClassConflict = await prisma.classSession.findFirst({
          where: {
            trainerId: params.trainerId,
            status: 'SCHEDULED',
            ...(params.excludeSessionId ? { id: { not: params.excludeSessionId } } : {}),
            startsAt: { lt: params.endsAt },
            endsAt: { gt: params.startsAt },
          },
          include: { gymClass: { select: { name: true } } },
        });
        if (trainerClassConflict) {
          throw new ClassError(
            `HLV đã có lịch dạy lớp "${trainerClassConflict.gymClass.name}" trong khung giờ này.`,
            409,
            'TRAINER_CONFLICT'
          );
        }

        const ptConflict = await prisma.ptBooking.findFirst({
          where: {
            trainerId: params.trainerId,
            status: 'CONFIRMED',
            scheduledAt: {
              gte: new Date(params.startsAt.getTime() - 59 * 60_000),
              lt: params.endsAt,
            },
          },
        });
        if (ptConflict) {
          throw new ClassError(
            'HLV đã có lịch dạy PT 1:1 (CONFIRMED) trong khung giờ này.',
            409,
            'TRAINER_CONFLICT'
          );
        }
      }
      return;
    }

    for (const s of classSessionStore.values()) {
      if (params.excludeSessionId && s.id === params.excludeSessionId) continue;
      const overlaps = s.startsAt < params.endsAt && s.endsAt > params.startsAt;
      if (!overlaps) continue;
      if (s.branchId === params.branchId && s.room.trim().toLowerCase() === normRoom) {
        throw new ClassError(
          `Phòng "${params.room.trim()}" đã có lớp "${s.name}" trong khung giờ này.`,
          409,
          'ROOM_CONFLICT'
        );
      }
      if (
        params.trainerUserId &&
        s.trainerId === params.trainerUserId
      ) {
        throw new ClassError(
          `HLV đã có lịch dạy lớp "${s.name}" trong khung giờ này.`,
          409,
          'TRAINER_CONFLICT'
        );
      }
    }
  }

  async createSession(
    input: CreateClassSessionInput,
    actor: AuthenticatedUser
  ): Promise<ClassSessionRecord> {
    if (actor.role !== Role.SUPER_ADMIN && !actor.branchIds.includes(input.branchId)) {
      throw new ClassError(
        'Không có quyền xếp lịch buổi học cho chi nhánh khác.',
        403,
        'FORBIDDEN_BRANCH_SCOPE'
      );
    }

    const startsAt = new Date(input.startsAt);
    const endsAt = new Date(input.endsAt);
    if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime()) || endsAt <= startsAt) {
      throw new ClassError(
        'Thời gian kết thúc phải sau thời gian bắt đầu.',
        400,
        'INVALID_TIME_RANGE'
      );
    }

    if (await isDatabaseReachable()) {
      const gymClass = await prisma.gymClass.findUnique({
        where: { id: input.classId },
        include: { category: { select: { name: true } } },
      });
      if (!gymClass || gymClass.deletedAt) {
        throw new ClassError('Không tìm thấy môn học.', 404, 'CLASS_NOT_FOUND');
      }

      let resolvedTrainerId: string | null = null;
      let resolvedTrainerUserId = '';
      let resolvedTrainerName = 'HLV FitCore';

      if (input.trainerId && input.trainerId.trim()) {
        const trainer = await prisma.trainer.findFirst({
          where: { OR: [{ id: input.trainerId.trim() }, { userId: input.trainerId.trim() }] },
          include: { user: { select: { fullName: true } } },
        });
        if (!trainer) {
          throw new ClassError('Không tìm thấy Huấn luyện viên đã chọn.', 404, 'TRAINER_NOT_FOUND');
        }
        resolvedTrainerId = trainer.id;
        resolvedTrainerUserId = trainer.userId;
        resolvedTrainerName = trainer.user.fullName;
      }

      await this.assertNoScheduleConflict({
        branchId: input.branchId,
        room: input.room,
        trainerId: resolvedTrainerId,
        trainerUserId: resolvedTrainerUserId || null,
        startsAt,
        endsAt,
        useDb: true,
      });

      const created = await prisma.classSession.create({
        data: {
          branchId: input.branchId,
          classId: gymClass.id,
          trainerId: resolvedTrainerId,
          room: input.room.trim(),
          startsAt,
          endsAt,
          capacity: input.capacity,
          bookedCount: 0,
          status: 'SCHEDULED',
        },
      });

      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        branchId: input.branchId,
        action: 'CLASS_SESSION_CREATED',
        entityType: 'CLASS_SESSION',
        entityId: created.id,
        outcome: AuditOutcome.SUCCESS,
        afterJson: { className: gymClass.name, room: created.room, startsAt: created.startsAt },
      });

      return {
        id: created.id,
        branchId: created.branchId,
        category: gymClass.category?.name ?? 'GENERAL',
        name: gymClass.name,
        room: created.room ?? input.room.trim(),
        trainerId: resolvedTrainerUserId,
        trainerName: resolvedTrainerName,
        startsAt: created.startsAt,
        endsAt: created.endsAt,
        capacity: created.capacity,
        bookedCount: created.bookedCount,
      };
    }

    const offlineTrainerId = input.trainerId?.trim() || 'usr_trn_q1';
    await this.assertNoScheduleConflict({
      branchId: input.branchId,
      room: input.room,
      trainerUserId: offlineTrainerId,
      startsAt,
      endsAt,
      useDb: false,
    });

    const catItem = this.inMemoryCatalog.find((c) => c.id === input.classId);
    const rec: ClassSessionRecord = {
      id: `sess_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      branchId: input.branchId,
      category: catItem?.categoryName ?? 'GENERAL',
      name: catItem?.name ?? 'LỚP TẬP FITCORE',
      room: input.room.trim(),
      trainerId: offlineTrainerId,
      trainerName: 'HLV FitCore',
      startsAt,
      endsAt,
      capacity: input.capacity,
      bookedCount: 0,
    };
    classSessionStore.set(rec.id, rec);

    await auditService.log({
      actorId: actor.id,
      actorRole: actor.role,
      branchId: input.branchId,
      action: 'CLASS_SESSION_CREATED',
      entityType: 'CLASS_SESSION',
      entityId: rec.id,
      outcome: AuditOutcome.SUCCESS,
      afterJson: { className: rec.name, room: rec.room },
    });

    return rec;
  }

  async createBatchWeeklySessions(
    input: BatchWeeklyClassSessionInput,
    actor: AuthenticatedUser
  ): Promise<{ createdCount: number; sessions: ClassSessionRecord[] }> {
    const baseStart = new Date(input.startsAt);
    const baseEnd = new Date(input.endsAt);
    if (Number.isNaN(baseStart.getTime()) || Number.isNaN(baseEnd.getTime()) || baseEnd <= baseStart) {
      throw new ClassError('Thời gian kết thúc phải sau thời gian bắt đầu.', 400, 'INVALID_TIME_RANGE');
    }

    const created: ClassSessionRecord[] = [];
    for (let w = 0; w < input.weeks; w++) {
      const offsetMs = w * 7 * 86_400_000;
      const sess = await this.createSession(
        {
          branchId: input.branchId,
          classId: input.classId,
          trainerId: input.trainerId,
          room: input.room,
          startsAt: new Date(baseStart.getTime() + offsetMs).toISOString(),
          endsAt: new Date(baseEnd.getTime() + offsetMs).toISOString(),
          capacity: input.capacity,
        },
        actor
      );
      created.push(sess);
    }
    return { createdCount: created.length, sessions: created };
  }

  async updateSession(
    sessionId: string,
    input: UpdateClassSessionInput,
    actor: AuthenticatedUser
  ): Promise<ClassSessionRecord> {
    if (await isDatabaseReachable()) {
      const existing = await prisma.classSession.findUnique({
        where: { id: sessionId },
        include: {
          gymClass: { include: { category: { select: { name: true } } } },
          trainer: { include: { user: { select: { id: true, fullName: true } } } },
        },
      });
      if (!existing || existing.status === 'CANCELLED') {
        throw new ClassError('Không tìm thấy buổi học đang mở.', 404, 'NOT_FOUND');
      }
      if (actor.role !== Role.SUPER_ADMIN && !actor.branchIds.includes(existing.branchId)) {
        throw new ClassError('Không có quyền sửa buổi học của chi nhánh khác.', 403, 'FORBIDDEN_BRANCH_SCOPE');
      }

      const nextStartsAt = input.startsAt ? new Date(input.startsAt) : existing.startsAt;
      const nextEndsAt = input.endsAt ? new Date(input.endsAt) : existing.endsAt;
      if (nextEndsAt <= nextStartsAt) {
        throw new ClassError('Thời gian kết thúc phải sau thời gian bắt đầu.', 400, 'INVALID_TIME_RANGE');
      }
      const nextRoom = input.room ? input.room.trim() : (existing.room ?? 'Studio 01');
      let nextTrainerId = existing.trainerId;
      let nextTrainerUserId = existing.trainer?.user.id ?? '';
      let nextTrainerName = existing.trainer?.user.fullName ?? 'HLV FitCore';

      if (input.trainerId !== undefined) {
        if (!input.trainerId) {
          nextTrainerId = null;
          nextTrainerUserId = '';
          nextTrainerName = 'HLV FitCore';
        } else {
          const tr = await prisma.trainer.findFirst({
            where: { OR: [{ id: input.trainerId.trim() }, { userId: input.trainerId.trim() }] },
            include: { user: { select: { id: true, fullName: true } } },
          });
          if (!tr) {
            throw new ClassError('Không tìm thấy HLV được phân công.', 404, 'TRAINER_NOT_FOUND');
          }
          nextTrainerId = tr.id;
          nextTrainerUserId = tr.user.id;
          nextTrainerName = tr.user.fullName;
        }
      }

      await this.assertNoScheduleConflict({
        branchId: existing.branchId,
        room: nextRoom,
        trainerId: nextTrainerId,
        trainerUserId: nextTrainerUserId || null,
        startsAt: nextStartsAt,
        endsAt: nextEndsAt,
        excludeSessionId: existing.id,
        useDb: true,
      });

      const updated = await prisma.classSession.update({
        where: { id: existing.id },
        data: {
          trainerId: nextTrainerId,
          room: nextRoom,
          startsAt: nextStartsAt,
          endsAt: nextEndsAt,
          ...(input.capacity !== undefined ? { capacity: input.capacity } : {}),
        },
      });

      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        branchId: existing.branchId,
        action: 'CLASS_SESSION_UPDATED',
        entityType: 'CLASS_SESSION',
        entityId: updated.id,
        outcome: AuditOutcome.SUCCESS,
        afterJson: { room: nextRoom, trainerId: nextTrainerId, startsAt: nextStartsAt },
      });

      return {
        id: updated.id,
        branchId: updated.branchId,
        category: existing.gymClass.category?.name ?? 'GENERAL',
        name: existing.gymClass.name,
        room: updated.room ?? nextRoom,
        trainerId: nextTrainerUserId,
        trainerName: nextTrainerName,
        startsAt: updated.startsAt,
        endsAt: updated.endsAt,
        capacity: updated.capacity,
        bookedCount: updated.bookedCount,
      };
    }

    const session = classSessionStore.get(sessionId);
    if (!session) {
      throw new ClassError('Không tìm thấy buổi học.', 404, 'NOT_FOUND');
    }
    if (actor.role !== Role.SUPER_ADMIN && !actor.branchIds.includes(session.branchId)) {
      throw new ClassError('Không có quyền sửa buổi học của chi nhánh khác.', 403, 'FORBIDDEN_BRANCH_SCOPE');
    }

    const nextStartsAt = input.startsAt ? new Date(input.startsAt) : session.startsAt;
    const nextEndsAt = input.endsAt ? new Date(input.endsAt) : session.endsAt;
    if (nextEndsAt <= nextStartsAt) {
      throw new ClassError('Thời gian kết thúc phải sau thời gian bắt đầu.', 400, 'INVALID_TIME_RANGE');
    }
    const nextRoom = input.room ? input.room.trim() : session.room;
    const nextTrainerId = input.trainerId !== undefined ? (input.trainerId?.trim() || '') : session.trainerId;

    await this.assertNoScheduleConflict({
      branchId: session.branchId,
      room: nextRoom,
      trainerUserId: nextTrainerId || null,
      startsAt: nextStartsAt,
      endsAt: nextEndsAt,
      excludeSessionId: session.id,
      useDb: false,
    });

    session.room = nextRoom;
    session.trainerId = nextTrainerId;
    session.startsAt = nextStartsAt;
    session.endsAt = nextEndsAt;
    if (input.capacity !== undefined) session.capacity = input.capacity;

    return session;
  }

  async softDeleteGymClass(
    classId: string,
    actor: AuthenticatedUser,
    rawReason?: unknown
  ): Promise<{ id: string; deleted: boolean; message: string }> {
    const reason = normalizeSoftDeleteReason(
      rawReason,
      'Ngưng mở môn học theo kế hoạch đào tạo chi nhánh'
    );

    if (await isDatabaseReachable()) {
      const existing = await prisma.gymClass.findFirst({
        where: { id: classId, deletedAt: null },
      });
      if (!existing) {
        throw new ClassError('Không tìm thấy môn học cần xóa.', 404, 'NOT_FOUND');
      }
      if (actor.role !== Role.SUPER_ADMIN && !actor.branchIds.includes(existing.branchId)) {
        throw new ClassError(
          'Không có quyền xóa môn học của chi nhánh khác.',
          403,
          'FORBIDDEN_BRANCH_SCOPE'
        );
      }

      const upcomingCount = await prisma.classSession.count({
        where: {
          classId: existing.id,
          status: 'SCHEDULED',
          startsAt: { gt: new Date() },
        },
      });
      if (upcomingCount > 0) {
        throw new ClassError(
          `Không thể khóa môn học "${existing.name}" vì đang có ${upcomingCount} ca dạy sắp diễn ra. Vui lòng hủy các ca dạy tương lai trước.`,
          409,
          'CLASS_HAS_UPCOMING_SESSIONS'
        );
      }

      await prisma.gymClass.update({
        where: { id: existing.id },
        data: { isActive: false, deletedAt: new Date() },
      });

      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        branchId: existing.branchId,
        action: 'GYM_CLASS_SOFT_DELETED',
        entityType: 'GYM_CLASS',
        entityId: existing.id,
        outcome: AuditOutcome.SUCCESS,
        beforeJson: { name: existing.name, isActive: existing.isActive },
        afterJson: { isActive: false, deletedAt: new Date().toISOString(), reason },
      });

      return {
        id: existing.id,
        deleted: true,
        message: `Đã khóa & tạm ngưng môn học "${existing.name}" thành công.`,
      };
    }

    const found = this.inMemoryCatalog.find((c) => c.id === classId && c.isActive);
    if (!found) {
      throw new ClassError('Không tìm thấy môn học cần khóa.', 404, 'NOT_FOUND');
    }
    if (actor.role !== Role.SUPER_ADMIN && !actor.branchIds.includes(found.branchId)) {
      throw new ClassError(
        'Không có quyền khóa môn học của chi nhánh khác.',
        403,
        'FORBIDDEN_BRANCH_SCOPE'
      );
    }

    const now = Date.now();
    const upcomingCount = Array.from(classSessionStore.values()).filter(
      (s) =>
        (s.classId === found.id || s.name.toLowerCase() === found.name.toLowerCase()) &&
        (s.status ?? 'SCHEDULED') === 'SCHEDULED' &&
        s.startsAt.getTime() > now
    ).length;
    if (upcomingCount > 0) {
      throw new ClassError(
        `Không thể khóa môn học "${found.name}" vì đang có ${upcomingCount} ca dạy sắp diễn ra. Vui lòng hủy các ca dạy tương lai trước.`,
        409,
        'CLASS_HAS_UPCOMING_SESSIONS'
      );
    }

    found.isActive = false;
    await auditService.log({
      actorId: actor.id,
      actorRole: actor.role,
      branchId: found.branchId,
      action: 'GYM_CLASS_SOFT_DELETED',
      entityType: 'GYM_CLASS',
      entityId: found.id,
      outcome: AuditOutcome.SUCCESS,
      afterJson: { isActive: false, reason },
    });
    return {
      id: found.id,
      deleted: true,
      message: `Đã khóa & tạm ngưng môn học "${found.name}" thành công.`,
    };
  }

  async cancelSession(
    sessionId: string,
    actor: AuthenticatedUser,
    rawReason?: unknown
  ): Promise<{ id: string; status: 'CANCELLED'; notifiedCount: number }> {
    const reason = normalizeSoftDeleteReason(
      rawReason,
      'Điều chỉnh lịch vận hành phòng tập / HLV đột xuất'
    );
    const resolution =
      'Lượt đặt chỗ của bạn đã được hủy miễn phí (không bị trừ buổi tập). Bạn có thể chọn ngay khung giờ khác tại mục Lịch lớp học (/member/classes) hoặc gọi Hotline để Lễ tân hỗ trợ xếp lớp.';

    if (await isDatabaseReachable()) {
      const session = await prisma.classSession.findUnique({
        where: { id: sessionId },
        include: { gymClass: { select: { name: true } } },
      });
      if (!session) {
        throw new ClassError('Không tìm thấy buổi học.', 404, 'NOT_FOUND');
      }
      if (actor.role !== Role.SUPER_ADMIN && !actor.branchIds.includes(session.branchId)) {
        throw new ClassError(
          'Không có quyền hủy buổi học của chi nhánh khác.',
          403,
          'FORBIDDEN_BRANCH_SCOPE'
        );
      }
      if (session.status === 'CANCELLED') {
        throw new ClassError('Buổi học này đã được hủy trước đó.', 409, 'CONFLICT');
      }

      const contact = await resolveSupportContact(session.branchId, 'MEMBER');
      const noticeContent = formatThreePartNotice({
        summary: `Lớp ${session.gymClass.name} (${session.room ?? 'Studio'}) đã được tạm hủy bởi Ban Quản lý.`,
        reason,
        contact,
        resolution,
      });

      const affectedMembers = await prisma.$transaction(async (tx) => {
        await tx.classSession.update({
          where: { id: session.id },
          data: { status: 'CANCELLED' },
        });

        const activeBookings = await tx.booking.findMany({
          where: {
            sessionId: session.id,
            status: { in: ['BOOKED', 'WAITLISTED'] },
          },
          include: {
            member: {
              include: {
                user: { select: { id: true, fullName: true, email: true, phone: true } },
              },
            },
          },
        });

        if (activeBookings.length > 0) {
          await tx.booking.updateMany({
            where: { id: { in: activeBookings.map((b) => b.id) } },
            data: { status: 'CANCELLED', cancelledAt: new Date() },
          });

          await tx.notification.createMany({
            data: activeBookings.map((b) => ({
              userId: b.member.userId,
              type: 'CLASS_REMINDER',
              title: `Buổi học ${session.gymClass.name} đã tạm hủy`,
              content: noticeContent,
            })),
          });
        }

        return activeBookings.map((b) => b.member.user);
      });

      const notifiedCount = affectedMembers.length;
      for (const mUser of affectedMembers) {
        void integrationsService.notifyScheduleUpdate({
          email: mUser.email,
          phone: mUser.phone,
          fullName: mUser.fullName,
          title: `Buổi học ${session.gymClass.name} đã tạm hủy`,
          message: noticeContent,
          eventKey: `class_cancel_${session.id}_${mUser.id}`,
        });
      }

      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        branchId: session.branchId,
        action: 'CLASS_SESSION_CANCELLED',
        entityType: 'CLASS_SESSION',
        entityId: session.id,
        outcome: AuditOutcome.SUCCESS,
        afterJson: { notifiedCount, reason },
      });

      return { id: session.id, status: 'CANCELLED', notifiedCount };
    }

    const session = classSessionStore.get(sessionId);
    if (!session) {
      throw new ClassError('Không tìm thấy buổi học.', 404, 'NOT_FOUND');
    }
    if (actor.role !== Role.SUPER_ADMIN && !actor.branchIds.includes(session.branchId)) {
      throw new ClassError(
        'Không có quyền hủy buổi học của chi nhánh khác.',
        403,
        'FORBIDDEN_BRANCH_SCOPE'
      );
    }
    if (session.status === 'CANCELLED') {
      throw new ClassError('Buổi học này đã được hủy trước đó.', 409, 'CONFLICT');
    }

    // Soft-cancel in memory (never hard-delete session record)
    session.status = 'CANCELLED';
    const contact = await resolveSupportContact(session.branchId, 'MEMBER');
    const noticeContent = formatThreePartNotice({
      summary: `Lớp ${session.name} (${session.room}) đã được tạm hủy bởi Ban Quản lý.`,
      reason,
      contact,
      resolution,
    });

    let notifiedCount = 0;
    for (const b of bookingStore.values()) {
      if (
        b.sessionId === sessionId &&
        (b.status === BookingStatus.BOOKED || b.status === BookingStatus.WAITLISTED)
      ) {
        b.status = BookingStatus.CANCELLED;
        b.cancelledAt = new Date();
        notifiedCount += 1;
        notificationService.createWithDedupe({
          userId: b.memberId,
          type: NotificationType.CLASS_REMINDER,
          title: `Buổi học ${session.name} đã tạm hủy`,
          content: noticeContent,
          dedupeKey: `class_cancel_${session.id}_${b.memberId}`,
        });
      }
    }

    await auditService.log({
      actorId: actor.id,
      actorRole: actor.role,
      branchId: session.branchId,
      action: 'CLASS_SESSION_CANCELLED',
      entityType: 'CLASS_SESSION',
      entityId: sessionId,
      outcome: AuditOutcome.SUCCESS,
      afterJson: { notifiedCount, reason },
    });

    return { id: sessionId, status: 'CANCELLED', notifiedCount };
  }
}

export const classService = new ClassService();
