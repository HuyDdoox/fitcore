import { PrismaClient, Role, PlanType, DiscountType, MemberVoucherStatus, MembershipStatus, PaymentMethod, PaymentStatus } from '@prisma/client';
import bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main(): Promise<void> {
  console.log('[Seed] Seeding Gym platform (2 branches + 6 roles + plans + vouchers)...');

  const passwordHash = await bcrypt.hash('12345678', 10);

  // 1. Branches
  const branchMain = await prisma.branch.upsert({
    where: { code: 'Q1-MAIN' },
    update: {},
    create: {
      code: 'Q1-MAIN',
      name: 'Gym Signature — Quận 1',
      address: '128 Nguyễn Huệ, Phường Bến Nghé, Quận 1, TP.HCM',
      phone: '028-3822-0001',
      openTime: '05:30',
      closeTime: '22:30',
      timezone: 'Asia/Ho_Chi_Minh',
    },
  });

  const branchQ7 = await prisma.branch.upsert({
    where: { code: 'Q7-PMH' },
    update: { status: 'INACTIVE' },
    create: {
      code: 'Q7-PMH',
      name: 'Gym Signature — Phú Mỹ Hưng Q7',
      address: '88 Nguyễn Đức Cảnh, Quận 7, TP.HCM',
      phone: '028-3822-0007',
      openTime: '06:00',
      closeTime: '22:00',
      timezone: 'Asia/Ho_Chi_Minh',
      status: 'INACTIVE',
    },
  });

  // 2. Demo accounts for all 6 roles (ADR-008) — short memorable @gmail.com emails
  const usersSpec: Array<{ email: string; fullName: string; role: Role; branchIds: string[] }> = [
    { email: 'admin@gmail.com', fullName: 'Nguyễn Minh Quân', role: Role.SUPER_ADMIN, branchIds: [branchMain.id] },
    { email: 'manager@gmail.com', fullName: 'Trần Hoàng Nam', role: Role.BRANCH_MANAGER, branchIds: [branchMain.id] },
    { email: 'reception@gmail.com', fullName: 'Lê Thu Hà', role: Role.RECEPTIONIST, branchIds: [branchMain.id] },
    { email: 'accountant@gmail.com', fullName: 'Phạm Bảo Châu', role: Role.ACCOUNTANT, branchIds: [branchMain.id] },
    { email: 'trainer@gmail.com', fullName: 'Võ Đức Anh', role: Role.TRAINER, branchIds: [branchMain.id] },
    { email: 'member@gmail.com', fullName: 'Đỗ Gia Hân', role: Role.MEMBER, branchIds: [branchMain.id] },
  ];

  const userMap = new Map<string, string>();
  for (const spec of usersSpec) {
    const u = await prisma.user.upsert({
      where: { email: spec.email },
      update: { role: spec.role, fullName: spec.fullName, passwordHash },
      create: {
        email: spec.email,
        passwordHash,
        fullName: spec.fullName,
        role: spec.role,
        isActive: true,
      },
    });
    userMap.set(spec.email, u.id);

    for (const bId of spec.branchIds) {
      await prisma.userBranchRole.upsert({
        where: { userId_branchId: { userId: u.id, branchId: bId } },
        update: { role: spec.role },
        create: { userId: u.id, branchId: bId, role: spec.role },
      });
    }
  }

  // Trainer & Member profiles
  const trainerUserId = userMap.get('trainer@gmail.com')!;
  await prisma.trainer.upsert({
    where: { userId: trainerUserId },
    update: {
      specialty: 'Tăng Cơ & Thể Lực (NASM-CPT)',
      bio: '8 năm huấn luyện sức mạnh, chỉnh form Squat/Deadlift chuẩn y khoa và tối ưu tăng cơ giảm mỡ.',
      pricePerSession: 550000,
    },
    create: {
      userId: trainerUserId,
      branchId: branchMain.id,
      specialty: 'Tăng Cơ & Thể Lực (NASM-CPT)',
      bio: '8 năm huấn luyện sức mạnh, chỉnh form Squat/Deadlift chuẩn y khoa và tối ưu tăng cơ giảm mỡ.',
      pricePerSession: 550000,
    },
  });

  const memberUserId = userMap.get('member@gmail.com')!;
  const member = await prisma.member.upsert({
    where: { userId: memberUserId },
    update: {},
    create: {
      userId: memberUserId,
      homeBranchId: branchMain.id,
      gender: 'FEMALE',
      notes: 'Hội viên demo chuẩn Sprint 0',
    },
  });

  // 3. Membership Plans
  const existingPlans = await prisma.plan.count();
  let monthlyPlanId = '';
  if (existingPlans === 0) {
    const p1 = await prisma.plan.create({
      data: {
        branchId: null,
        name: 'Signature Monthly',
        type: PlanType.MONTHLY,
        price: 1490000,
        durationDays: 30,
        description: 'Toàn quyền sử dụng thiết bị & lớp nhóm cơ bản trong 30 ngày.',
      },
    });
    monthlyPlanId = p1.id;
    await prisma.plan.createMany({
      data: [
        {
          branchId: null,
          name: 'Elite Quarterly (3 Tháng)',
          type: PlanType.QUARTERLY,
          price: 3990000,
          durationDays: 90,
          description: 'Tiết kiệm 11% + ưu tiên đặt lớp Yoga/HIIT tại tất cả chi nhánh.',
        },
        {
          branchId: branchMain.id,
          name: 'Gói 12 Buổi Linh Hoạt',
          type: PlanType.SESSION_PACK,
          price: 1800000,
          totalSessions: 12,
          durationDays: 90,
          description: 'Phù hợp người bận rộn, trừ buổi theo mỗi lượt check-in.',
        },
        {
          branchId: branchQ7.id,
          name: 'Vé Tập Lẻ (Drop-in)',
          type: PlanType.DROP_IN,
          price: 220000,
          totalSessions: 1,
          durationDays: 7,
          description: 'Trải nghiệm 1 buổi đầy đủ tiện ích chuẩn cao cấp.',
        },
      ],
    });
  } else {
    const first = await prisma.plan.findFirst({ where: { type: PlanType.MONTHLY } }) ?? await prisma.plan.findFirst();
    monthlyPlanId = first?.id ?? '';
  }

  // Ensure Free 0 VND Trial Pass exists on Q1-MAIN (1 per member)
  const existingTrialPlan = await prisma.plan.findFirst({
    where: { price: 0, deletedAt: null },
  });
  if (!existingTrialPlan) {
    await prisma.plan.create({
      data: {
        branchId: branchMain.id,
        name: 'Vé Tập Thử & Lớp Học Thử 0₫ (3 Ngày)',
        type: PlanType.DROP_IN,
        price: 0,
        durationDays: 3,
        totalSessions: 1,
        isActive: true,
        description:
          'Trải nghiệm miễn phí 1 buổi tập tự do khu máy Olympic hoặc 1 lớp học thử (Yoga, Pilates, HIIT, Boxing) trong 3 ngày.',
      },
    });
  }

  // Ensure dedicated PT 1:1 Master Coaching Plan exists (PlanType.PT_PACK)
  let ptPackPlan = await prisma.plan.findFirst({
    where: { type: PlanType.PT_PACK, deletedAt: null },
  });
  if (!ptPackPlan) {
    ptPackPlan = await prisma.plan.create({
      data: {
        branchId: branchMain.id,
        name: 'PT 1:1 Master Coaching (12 Buổi)',
        type: PlanType.PT_PACK,
        price: 5400000,
        durationDays: 90,
        totalSessions: 12,
        isActive: true,
        description: 'Gói tập kèm riêng 1:1 cùng HLV cá nhân FitCore — tự động trừ buổi khi hoàn thành.',
      },
    });
  }

  // Ensure Day (1 session) and Week (3 sessions) PT 1:1 plans exist alongside the 12-session pack
  const extraPtPlans = [
    {
      name: 'PT 1:1 Theo Ngày (1 Buổi Lẻ)',
      price: 500000,
      durationDays: 7,
      totalSessions: 1,
      description: 'Trải nghiệm 01 buổi tập kèm riêng 1:1 cùng HLV cá nhân FitCore — chỉnh form chuyên sâu, hiệu lực 7 ngày.',
    },
    {
      name: 'PT 1:1 Theo Tuần (3 Buổi)',
      price: 1390000,
      durationDays: 14,
      totalSessions: 3,
      description: 'Lộ trình 03 buổi PT 1:1 trong tuần (tiết kiệm hơn mua lẻ) — linh hoạt chọn thứ & khung giờ cố định, hiệu lực 14 ngày.',
    },
  ];
  for (const ptPlan of extraPtPlans) {
    const existingPt = await prisma.plan.findFirst({
      where: { name: ptPlan.name, type: PlanType.PT_PACK },
    });
    if (!existingPt) {
      await prisma.plan.create({
        data: {
          branchId: branchMain.id,
          name: ptPlan.name,
          type: PlanType.PT_PACK,
          price: ptPlan.price,
          durationDays: ptPlan.durationDays,
          totalSessions: ptPlan.totalSessions,
          isActive: true,
          description: ptPlan.description,
        },
      });
    }
  }

  // 4. Promotion & Voucher (Replaces Loyalty Points — ADR-004)
  const now = new Date();
  const in90Days = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000);
  const promo = await prisma.promotion.findFirst({ where: { name: 'Ưu đãi Hội viên Mới 2026' } })
    ?? await prisma.promotion.create({
      data: {
        branchId: null,
        name: 'Ưu đãi Hội viên Mới 2026',
        description: 'Giảm trực tiếp vào hóa đơn gia hạn hoặc đăng ký mới.',
        startsAt: now,
        endsAt: in90Days,
      },
    });

  const voucher = await prisma.voucher.upsert({
    where: { code: 'GYMNEW150K' },
    update: {},
    create: {
      promotionId: promo.id,
      code: 'GYMNEW150K',
      discountType: DiscountType.FIXED,
      discountValue: 150000,
      minOrderAmount: 1000000,
      maxUses: 200,
      perMemberLimit: 1,
      validFrom: now,
      validTo: in90Days,
    },
  });

  const existingMv = await prisma.memberVoucher.findFirst({
    where: { memberId: member.id, voucherId: voucher.id },
  });
  if (!existingMv) {
    await prisma.memberVoucher.create({
      data: {
        memberId: member.id,
        voucherId: voucher.id,
        status: MemberVoucherStatus.AVAILABLE,
        expiresAt: in90Days,
      },
    });
  }

  // 5. Sample Active Membership & Paid Payment
  const existingSub = await prisma.membership.findFirst({ where: { memberId: member.id } });
  let activeSubId = existingSub?.id ?? '';
  if (!existingSub && monthlyPlanId) {
    const sub = await prisma.membership.create({
      data: {
        memberId: member.id,
        planId: monthlyPlanId,
        branchId: branchMain.id,
        priceSnapshot: 1490000,
        startDate: now,
        endDate: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
        status: MembershipStatus.ACTIVE,
      },
    });
    activeSubId = sub.id;
    await prisma.payment.create({
      data: {
        invoiceCode: 'INV-2026-0001',
        membershipId: sub.id,
        branchId: branchMain.id,
        memberId: member.id,
        subtotalAmount: 1490000,
        discountAmount: 0,
        finalAmount: 1490000,
        method: PaymentMethod.BANK_TRANSFER,
        status: PaymentStatus.PAID,
        idempotencyKey: 'seed-payment-0001',
        createdById: userMap.get('reception@gmail.com')!,
        confirmedById: userMap.get('accountant@gmail.com')!,
        paidAt: now,
      },
    });
  }

  // Ensure demo member also has an ACTIVE PT_PACK subscription (10 sessions left)
  if (ptPackPlan) {
    const existingPtSub = await prisma.membership.findFirst({
      where: {
        memberId: member.id,
        status: MembershipStatus.ACTIVE,
        plan: { type: PlanType.PT_PACK },
      },
    });
    if (!existingPtSub) {
      await prisma.membership.create({
        data: {
          memberId: member.id,
          planId: ptPackPlan.id,
          branchId: branchMain.id,
          priceSnapshot: ptPackPlan.price,
          startDate: now,
          endDate: in90Days,
          sessionsLeft: 10,
          status: MembershipStatus.ACTIVE,
        },
      });
    }
  }

  // 6. Extra Voucher (20% off) assigned to demo member
  const voucher20 = await prisma.voucher.upsert({
    where: { code: 'FITCORE20' },
    update: {},
    create: {
      promotionId: promo.id,
      code: 'FITCORE20',
      discountType: DiscountType.PERCENT,
      discountValue: 20,
      maxDiscountAmount: 500000,
      minOrderAmount: 500000,
      maxUses: 100,
      perMemberLimit: 1,
      validFrom: now,
      validTo: in90Days,
    },
  });
  const existingMv20 = await prisma.memberVoucher.findFirst({
    where: { memberId: member.id, voucherId: voucher20.id },
  });
  if (!existingMv20) {
    await prisma.memberVoucher.create({
      data: {
        memberId: member.id,
        voucherId: voucher20.id,
        status: MemberVoucherStatus.AVAILABLE,
        expiresAt: in90Days,
      },
    });
  }

  const extraVouchers = [
    {
      code: 'TRIAL50',
      audience: 'PUBLIC' as const,
      discountType: DiscountType.PERCENT,
      discountValue: 50,
      maxDiscountAmount: 150000,
      minOrderAmount: 150000,
      maxUses: 300,
      description: 'Ưu đãi Tập thử — Giảm 50% (tối đa 150.000₫) cho Vé Ngày hoặc Gói Tập Tuần.',
    },
    {
      code: 'WELCOME300K',
      audience: 'PUBLIC' as const,
      discountType: DiscountType.FIXED,
      discountValue: 300000,
      maxDiscountAmount: null,
      minOrderAmount: 1490000,
      maxUses: 200,
      description: 'Quà tặng sau Tập thử — Giảm ngay 300.000₫ khi đăng ký Gói Tháng trở lên.',
    },
    {
      code: 'PTTRIAL500K',
      audience: 'PUBLIC' as const,
      discountType: DiscountType.FIXED,
      discountValue: 500000,
      maxDiscountAmount: null,
      minOrderAmount: 3000000,
      maxUses: 120,
      description: 'Trải nghiệm PT 1:1 — Giảm trực tiếp 500.000₫ khi đăng ký gói Huấn luyện viên cá nhân.',
    },
    {
      code: 'SUMMER25',
      audience: 'MEMBER_ONLY' as const,
      discountType: DiscountType.PERCENT,
      discountValue: 25,
      maxDiscountAmount: 1200000,
      minOrderAmount: 3500000,
      maxUses: 100,
      description: 'Đặc quyền Hội viên — Giảm 25% (tối đa 1.200.000₫) khi nâng cấp Gói Quý hoặc Gói Năm.',
    },
  ];
  for (const ev of extraVouchers) {
    await prisma.voucher.upsert({
      where: { code: ev.code },
      update: {
        audience: ev.audience,
        description: ev.description,
        discountType: ev.discountType,
        discountValue: ev.discountValue,
        maxDiscountAmount: ev.maxDiscountAmount,
        minOrderAmount: ev.minOrderAmount,
        validTo: in90Days,
        isActive: true,
      },
      create: {
        promotionId: promo.id,
        code: ev.code,
        audience: ev.audience,
        description: ev.description,
        discountType: ev.discountType,
        discountValue: ev.discountValue,
        maxDiscountAmount: ev.maxDiscountAmount,
        minOrderAmount: ev.minOrderAmount,
        maxUses: ev.maxUses,
        perMemberLimit: 1,
        validFrom: now,
        validTo: in90Days,
        isActive: true,
      },
    });
  }

  // 7. Extra Trainers for rich PT Directory (9 PTs total in Q1-MAIN)
  const extraTrainers = [
    {
      email: 'lananh@gmail.com',
      fullName: 'Nguyễn Lan Anh',
      avatarUrl: '/images/trainers/pt-lan-anh.jpg',
      branchId: branchMain.id,
      specialty: 'Giảm Mỡ, Yoga & Pilates (ACE)',
      bio: '6 năm huấn luyện giảm mỡ bền vững, cải thiện cột sống cổ vai gáy và nâng cao sức bền tim mạch.',
      pricePerSession: 500000,
      workStartHour: 6,
      workEndHour: 20,
    },
    {
      email: 'ducthinh@gmail.com',
      fullName: 'Lê Đức Thịnh',
      avatarUrl: '/images/trainers/pt-duc-thinh.jpg',
      branchId: branchMain.id,
      specialty: 'Boxing & Phục Hồi Vận Động (ISSA)',
      bio: '7 năm huấn luyện Boxing đối kháng, rèn phản xạ linh hoạt và phục hồi chức năng khớp sau tập.',
      pricePerSession: 500000,
      workStartHour: 7,
      workEndHour: 21,
    },
    {
      email: 'minhtuan@gmail.com',
      fullName: 'Phạm Minh Tuấn',
      avatarUrl: '/images/trainers/pt-minh-tuan.jpg',
      branchId: branchMain.id,
      specialty: 'Powerlifting & Tăng Cơ (CSCS)',
      bio: '9 năm huấn luyện nâng tạ chuyên sâu, thiết kế chu kỳ tăng cơ nạc và tối ưu sức mạnh nền tảng.',
      pricePerSession: 650000,
      workStartHour: 6,
      workEndHour: 20,
    },
    {
      email: 'khanhvy@gmail.com',
      fullName: 'Trần Khánh Vy',
      avatarUrl: '/images/trainers/pt-khanh-vy.jpg',
      branchId: branchMain.id,
      specialty: 'Độ Vóc Dáng Nữ & Glutes (NASM)',
      bio: '5 năm huấn luyện siết gọn vòng eo, phát triển cơ mông đùi cân đối và tư vấn dinh dưỡng nữ giới.',
      pricePerSession: 450000,
      workStartHour: 7,
      workEndHour: 21,
    },
    {
      email: 'quochuy@gmail.com',
      fullName: 'Đặng Quốc Huy',
      avatarUrl: '/images/trainers/pt-quoc-huy.jpg',
      branchId: branchMain.id,
      specialty: 'Kickboxing & Đốt Mỡ HIIT (ISSA)',
      bio: '6 năm huấn luyện Kickboxing thực chiến kết hợp bài tập thể lực cường độ cao đốt mỡ vượt trội.',
      pricePerSession: 500000,
      workStartHour: 8,
      workEndHour: 22,
    },
    {
      email: 'maiphuong@gmail.com',
      fullName: 'Hoàng Mai Phương',
      avatarUrl: '/images/trainers/pt-mai-phuong.jpg',
      branchId: branchMain.id,
      specialty: 'Yoga Trị Liệu & Pilates (RYT-500)',
      bio: '7 năm huấn luyện Yoga trị liệu cổ vai gáy, cân bằng khung chậu và mở biên độ khớp linh hoạt.',
      pricePerSession: 550000,
      workStartHour: 6,
      workEndHour: 19,
    },
    {
      email: 'giabao@gmail.com',
      fullName: 'Ngô Gia Bảo',
      avatarUrl: '/images/trainers/pt-gia-bao.jpg',
      branchId: branchMain.id,
      specialty: 'Phục Hồi Chấn Thương (NASM-CES)',
      bio: '8 năm huấn luyện phục hồi chấn thương khớp gối, vai, lưng dưới và chỉnh sai lệch tư thế đứng.',
      pricePerSession: 600000,
      workStartHour: 7,
      workEndHour: 20,
    },
    {
      email: 'thanhthao@gmail.com',
      fullName: 'Bùi Thanh Thảo',
      avatarUrl: '/images/trainers/pt-thanh-thao.jpg',
      branchId: branchMain.id,
      specialty: 'Cycling & Cardio Phục Hồi (ACE)',
      bio: '4 năm huấn luyện đạp xe trong nhà, tăng sức bền tim mạch và đồng hành giảm cân cho người mới.',
      pricePerSession: 400000,
      workStartHour: 6,
      workEndHour: 21,
    },
  ];
  for (const tSpec of extraTrainers) {
    const tu = await prisma.user.upsert({
      where: { email: tSpec.email },
      update: { fullName: tSpec.fullName, avatarUrl: tSpec.avatarUrl, passwordHash },
      create: {
        email: tSpec.email,
        passwordHash,
        fullName: tSpec.fullName,
        avatarUrl: tSpec.avatarUrl,
        role: Role.TRAINER,
        isActive: true,
      },
    });
    await prisma.userBranchRole.upsert({
      where: { userId_branchId: { userId: tu.id, branchId: tSpec.branchId } },
      update: { role: Role.TRAINER },
      create: { userId: tu.id, branchId: tSpec.branchId, role: Role.TRAINER },
    });
    await prisma.trainer.upsert({
      where: { userId: tu.id },
      update: {
        branchId: tSpec.branchId,
        specialty: tSpec.specialty,
        bio: tSpec.bio,
        pricePerSession: tSpec.pricePerSession,
        workStartHour: tSpec.workStartHour,
        workEndHour: tSpec.workEndHour,
      },
      create: {
        userId: tu.id,
        branchId: tSpec.branchId,
        specialty: tSpec.specialty,
        bio: tSpec.bio,
        pricePerSession: tSpec.pricePerSession,
        workStartHour: tSpec.workStartHour,
        workEndHour: tSpec.workEndHour,
      },
    });
  }

  // 8. Class Categories, GymClasses (6 Disciplines) & Multi-Slot 7-Day Rolling ClassSessions
  const trainerProfile = await prisma.trainer.findUnique({ where: { userId: trainerUserId } });
  const allTrainers = await prisma.trainer.findMany({
    where: { branchId: branchMain.id, isActive: true },
    include: { user: { select: { fullName: true, email: true } } },
  });
  const classCatalogSpecs = [
    { category: 'YOGA', desc: 'Yoga Flow & Phục hồi', name: 'YOGA FLOW', cap: 16, dur: 60, img: '/images/classes/yoga-flow.jpg' },
    { category: 'PILATES', desc: 'Pilates & Cốt lõi', name: 'PILATES CORE', cap: 14, dur: 60, img: '/images/classes/pilates-core.jpg' },
    { category: 'HIIT', desc: 'Đốt mỡ cường độ cao', name: 'HIIT BLAST', cap: 20, dur: 45, img: '/images/classes/hiit-blast.jpg' },
    { category: 'BOXING', desc: 'Boxing & Thể lực', name: 'BOXING CORE', cap: 18, dur: 60, img: '/images/classes/boxing-core.jpg' },
    { category: 'STRENGTH', desc: 'Sức mạnh & Thể hình', name: 'STRENGTH CIRCUIT', cap: 16, dur: 60, img: '/images/classes/strength-circuit.jpg' },
    { category: 'CYCLING', desc: 'Đạp xe trong nhà & Tim mạch', name: 'INDOOR CYCLING', cap: 20, dur: 45, img: '/images/classes/indoor-cycling.jpg' },
  ];
  const classMap = new Map<string, string>();
  for (const spec of classCatalogSpecs) {
    const cat = await prisma.classCategory.upsert({
      where: { name: spec.category },
      update: {},
      create: { name: spec.category, description: spec.desc },
    });
    const existingCls = await prisma.gymClass.findFirst({
      where: { branchId: branchMain.id, categoryId: cat.id, deletedAt: null },
    });
    const cls = existingCls ?? await prisma.gymClass.create({
      data: {
        branchId: branchMain.id,
        categoryId: cat.id,
        name: spec.name,
        imageUrl: spec.img,
        capacity: spec.cap,
        durationMin: spec.dur,
      },
    });
    classMap.set(spec.category, cls.id);
  }

  const upcomingSessionsCount = await prisma.classSession.count({
    where: { branchId: branchMain.id, status: 'SCHEDULED', startsAt: { gte: now } },
  });
  if (upcomingSessionsCount < 20 && allTrainers.length > 0) {
    const seedSlots = [
      { category: 'YOGA', time: '06:30', dur: 60, cap: 16, room: 'Zen Yoga Studio' },
      { category: 'PILATES', time: '08:30', dur: 60, cap: 14, room: 'Pilates Reformer Room' },
      { category: 'HIIT', time: '12:00', dur: 45, cap: 20, room: 'HIIT Performance Arena' },
      { category: 'BOXING', time: '17:30', dur: 60, cap: 18, room: 'Boxing Ring Studio' },
      { category: 'CYCLING', time: '17:45', dur: 45, cap: 20, room: 'Cycling Theater' },
      { category: 'YOGA', time: '19:00', dur: 60, cap: 16, room: 'Zen Yoga Studio' },
      { category: 'HIIT', time: '19:00', dur: 45, cap: 20, room: 'HIIT Performance Arena' },
      { category: 'STRENGTH', time: '20:15', dur: 60, cap: 16, room: 'Strength & Turf Zone' },
    ];
    const toSeed: Array<{
      branchId: string;
      classId: string;
      trainerId: string;
      room: string;
      startsAt: Date;
      endsAt: Date;
      capacity: number;
      bookedCount: number;
    }> = [];
    const vnBase = now.getTime() + 7 * 3_600_000;
    for (let d = 0; d < 7; d++) {
      const dayVn = new Date(vnBase + d * 86_400_000);
      const ds = `${dayVn.getUTCFullYear()}-${String(dayVn.getUTCMonth() + 1).padStart(2, '0')}-${String(dayVn.getUTCDate()).padStart(2, '0')}`;
      for (let i = 0; i < seedSlots.length; i++) {
        const s = seedSlots[i];
        const clsId = classMap.get(s.category);
        if (!clsId) continue;
        const startsAt = new Date(`${ds}T${s.time}:00+07:00`);
        if (startsAt.getTime() <= now.getTime() + 30 * 60_000) continue;
        toSeed.push({
          branchId: branchMain.id,
          classId: clsId,
          trainerId: allTrainers[(d + i) % allTrainers.length].id,
          room: s.room,
          startsAt,
          endsAt: new Date(startsAt.getTime() + s.dur * 60_000),
          capacity: s.cap,
          bookedCount: 0,
        });
      }
    }
    if (toSeed.length > 0) {
      await prisma.classSession.createMany({ data: toSeed });
    }
  }

  // 9. Sample Check-in, Notification & InBody Progress Logs
  if (activeSubId) {
    const existingCheckIn = await prisma.checkIn.count({ where: { memberId: member.id } });
    if (existingCheckIn === 0) {
      await prisma.checkIn.create({
        data: {
          memberId: member.id,
          branchId: branchMain.id,
          membershipId: activeSubId,
          method: 'QR',
          checkedInById: userMap.get('reception.q1@gym.vn')!,
          note: 'Check-in buổi sáng',
        },
      });
    }
  }

  await prisma.notification.upsert({
    where: { dedupeKey: 'seed-welcome-member' },
    update: {},
    create: {
      userId: memberUserId,
      type: 'PAYMENT_RECEIPT',
      title: 'Chào mừng đến với FITCORE',
      content: 'Gói Signature Monthly của bạn đã được kích hoạt thành công tại chi nhánh Quận 1.',
      dedupeKey: 'seed-welcome-member',
    },
  });

  const existingMetrics = await prisma.auditLog.count({
    where: { actorId: memberUserId, entityType: 'BODY_METRIC' },
  });
  if (existingMetrics === 0) {
    await prisma.auditLog.createMany({
      data: [
        {
          actorId: memberUserId,
          actorRole: Role.MEMBER,
          branchId: branchMain.id,
          action: 'BODY_METRIC_LOGGED',
          entityType: 'BODY_METRIC',
          entityId: memberUserId,
          outcome: 'SUCCESS',
          afterJson: {
            date: '01/11/2026',
            weightKg: 69.4,
            bodyFatPct: 17.1,
            muscleMassKg: 34.2,
            bmi: 22.4,
            note: 'Đo InBody đầu kỳ',
          },
        },
        {
          actorId: memberUserId,
          actorRole: Role.MEMBER,
          branchId: branchMain.id,
          action: 'BODY_METRIC_LOGGED',
          entityType: 'BODY_METRIC',
          entityId: memberUserId,
          outcome: 'SUCCESS',
          afterJson: {
            date: '01/12/2026',
            weightKg: 68.5,
            bodyFatPct: 16.2,
            muscleMassKg: 34.8,
            bmi: 22.1,
            note: 'Giảm mỡ tốt, tăng 0.6kg cơ',
          },
        },
      ],
    });
  }

  // 10. Default 4 Homepage Showcase Banners (01 -> 04) + Backfill imageUrl
  const bannerImages: Record<string, string> = {
    BRANCHES: '/images/banners/01-space.jpg',
    PLANS: '/images/banners/02-equipment.jpg',
    TRAINERS: '/images/banners/03-trainer.jpg',
    CLASSES: '/images/banners/04-community.jpg',
  };
  const existingBanners = await prisma.homeBanner.findMany();
  if (existingBanners.length === 0) {
    await prisma.homeBanner.createMany({
      data: [
        {
          sortOrder: 1,
          tabLabel: 'KHÔNG GIAN HIỆN ĐẠI',
          iconKey: 'layers',
          badgeText: 'SIGNATURE',
          studioTag: 'FITCORE STUDIO',
          headlineWhite: 'NÂNG TẦM SỨC KHỎE',
          headlineOrange: 'KIẾN TẠO VÓC DÁNG',
          description:
            'Không gian tập luyện chuẩn quốc tế tại các vị trí trung tâm. Vận hành đa chi nhánh, check-in QR siêu tốc và trải nghiệm tối giản đẳng cấp.',
          ctaLabel: 'BẮT ĐẦU NGAY',
          ctaHref: '/memberships',
          imageUrl: bannerImages.BRANCHES,
          dataSource: 'BRANCHES',
          isActive: true,
        },
        {
          sortOrder: 2,
          tabLabel: 'THIẾT BỊ CAO CẤP',
          iconKey: 'dumbbell',
          badgeText: 'MEMBERSHIP',
          studioTag: 'GÓI HỘI VIÊN',
          headlineWhite: 'TRANG THIẾT BỊ',
          headlineOrange: 'CHUẨN THI ĐẤU IPF',
          description:
            'Hệ thống máy tập nhập khẩu đồng bộ cùng các gói hội viên linh hoạt theo tháng, quý hoặc theo buổi. Áp dụng trực tiếp ưu đãi từ Ví Voucher.',
          ctaLabel: 'XEM BẢNG GIÁ GÓI',
          ctaHref: '/memberships',
          imageUrl: bannerImages.PLANS,
          dataSource: 'PLANS',
          isActive: true,
        },
        {
          sortOrder: 3,
          tabLabel: 'HLV CHUYÊN NGHIỆP',
          iconKey: 'settings',
          badgeText: 'COACHING 1:1',
          studioTag: 'ĐỘI NGŨ HLV',
          headlineWhite: 'HUẤN LUYỆN VIÊN',
          headlineOrange: 'KÈM CẶP CHUYÊN SÂU',
          description:
            'Đội ngũ HLV đạt chứng chỉ quốc tế xây dựng lộ trình cá nhân hóa, đo InBody định kỳ và theo dõi tiến độ từng tuần trên Member Portal.',
          ctaLabel: 'CHỌN HLV CÁ NHÂN',
          ctaHref: '/trainers',
          imageUrl: bannerImages.TRAINERS,
          dataSource: 'TRAINERS',
          isActive: true,
        },
        {
          sortOrder: 4,
          tabLabel: 'CỘNG ĐỒNG NĂNG ĐỘNG',
          iconKey: 'users',
          badgeText: 'GROUP CLASS',
          studioTag: 'LỊCH LỚP NHÓM',
          headlineWhite: 'LỚP NHÓM SÔI ĐỘNG',
          headlineOrange: 'BỨT PHÁ MỖI NGÀY',
          description:
            'Tham gia hàng chục lớp Yoga Flow, HIIT Blast và Boxing Core mỗi tuần. Đặt chỗ trực tuyến 1 chạm, tự động xếp hàng chờ FIFO minh bạch.',
          ctaLabel: 'KHÁM PHÁ CỘNG ĐỒNG',
          ctaHref: '/community',
          imageUrl: bannerImages.CLASSES,
          dataSource: 'CLASSES',
          isActive: true,
        },
      ],
    });
  } else {
    const bannerMeta: Record<
      string,
      {
        studioTag: string;
        badgeText: string;
        headlineWhite: string;
        headlineOrange: string;
        ctaLabel: string;
        ctaHref: string;
        sortMode: 'ADMIN_SETUP' | 'TOP_POPULAR';
      }
    > = {
      BRANCHES: {
        studioTag: 'FITCORE STUDIO',
        badgeText: '0PX SWISS',
        headlineWhite: 'NÂNG TẦM SỨC KHỎE',
        headlineOrange: 'KIẾN TẠO VÓC DÁNG',
        ctaLabel: 'KHÁM PHÁ KHÔNG GIAN',
        ctaHref: '/spaces',
        sortMode: 'ADMIN_SETUP',
      },
      PLANS: {
        studioTag: 'FITCORE EQUIPMENT',
        badgeText: 'PRO GEAR',
        headlineWhite: 'TRANG THIẾT BỊ',
        headlineOrange: 'CHUẨN THI ĐẤU IPF',
        ctaLabel: 'KHÁM PHÁ THIẾT BỊ',
        ctaHref: '/equipment',
        sortMode: 'ADMIN_SETUP',
      },
      TRAINERS: {
        studioTag: 'ĐỘI NGŨ HLV',
        badgeText: 'COACHING 1:1',
        headlineWhite: 'HUẤN LUYỆN VIÊN',
        headlineOrange: 'KÈM CẶP CHUYÊN SÂU',
        ctaLabel: 'XEM ĐỘI NGŨ HLV',
        ctaHref: '/trainers',
        sortMode: 'ADMIN_SETUP',
      },
      CLASSES: {
        studioTag: 'CỘNG ĐỒNG FITCORE',
        badgeText: 'REVIEWS',
        headlineWhite: 'LỚP NHÓM SÔI ĐỘNG',
        headlineOrange: 'BỨT PHÁ MỖI NGÀY',
        ctaLabel: 'KHÁM PHÁ CỘNG ĐỒNG',
        ctaHref: '/community',
        sortMode: 'TOP_POPULAR',
      },
    };
    for (const b of existingBanners) {
      const nextImg = bannerImages[b.dataSource];
      const meta = bannerMeta[b.dataSource];
      await prisma.homeBanner.update({
        where: { id: b.id },
        data: {
          ...(nextImg && (!b.imageUrl || b.imageUrl.endsWith('.png')) ? { imageUrl: nextImg } : {}),
          ...(meta ? meta : {}),
        },
      });
    }
  }

  // Ensure single active branch (Q1-MAIN) owns demo trainers, plans & sessions until expansion
  await prisma.trainer.updateMany({ where: { branchId: branchQ7.id }, data: { branchId: branchMain.id } });
  await prisma.plan.updateMany({ where: { branchId: branchQ7.id }, data: { branchId: branchMain.id } });
  await prisma.gymClass.updateMany({ where: { branchId: branchQ7.id }, data: { branchId: branchMain.id } });
  await prisma.classSession.updateMany({ where: { branchId: branchQ7.id }, data: { branchId: branchMain.id, room: 'Boxing Ring — Q1' } });

  // 11. Sample Verified Member Reviews (SERVICE & TRAINER)
  const existingReviews = await prisma.review.count();
  if (existingReviews === 0 && trainerProfile) {
    const allTrainers = await prisma.trainer.findMany({ take: 2 });
    const t1 = allTrainers[0] ?? trainerProfile;
    const t2 = allTrainers[1] ?? trainerProfile;
    await prisma.review.createMany({
      data: [
        {
          memberId: member.id,
          type: 'SERVICE',
          rating: 5,
          title: 'Không gian kiến trúc cực chất, check-in QR chưa tới 1 giây',
          content:
            'Phòng tập luôn sạch bóng, dàn tạ Olympic và máy nhập khẩu cực kỳ đầm tay. Giờ cao điểm vẫn thoải mái không phải chờ đợi lâu.',
          status: 'PUBLISHED',
          isFeatured: true,
        },
        {
          memberId: member.id,
          type: 'TRAINER',
          trainerId: t1.id,
          rating: 5,
          title: 'HLV chỉnh kỹ thuật rất sát, giảm 4kg mỡ sau 2 tháng',
          content:
            'Mình từng bị đau lưng dưới khi deadlift nhưng được HLV chỉnh lại form chuẩn từng nhịp thở và theo dõi chỉ số InBody định kỳ cực kỳ yên tâm.',
          status: 'PUBLISHED',
          isFeatured: true,
        },
        {
          memberId: member.id,
          type: 'SERVICE',
          rating: 5,
          title: 'Lớp HIIT & Yoga đặt lịch online 1 chạm rất tiện',
          content:
            'Hệ thống đặt lớp và hàng chờ rất minh bạch, phòng Studio cách âm tốt, âm thanh ánh sáng tập cực kỳ có năng lượng.',
          status: 'PUBLISHED',
          isFeatured: true,
        },
        {
          memberId: member.id,
          type: 'TRAINER',
          trainerId: t2.id,
          rating: 5,
          title: 'Lộ trình tập cá nhân hóa rõ ràng, hỗ trợ dinh dưỡng tận tâm',
          content:
            'Buổi nào tập xong cũng thấy rõ hiệu quả, HLV rất đúng giờ và luôn theo sát tiến độ tăng cơ trên Member Portal.',
          status: 'PUBLISHED',
          isFeatured: true,
        },
        {
          memberId: member.id,
          type: 'SERVICE',
          rating: 4,
          title: 'Ví Voucher giảm giá trực tiếp rất minh bạch',
          content:
            'Gia hạn gói quý áp mã ưu đãi trừ thẳng vào hóa đơn rất nhanh, nhân viên lễ tân hỗ trợ nhiệt tình.',
          status: 'PUBLISHED',
          isFeatured: false,
        },
      ],
    });
  }

  // Ensure at least 3 upcoming future class sessions (> 6h from now) exist for demos & booking
  const sixHoursAhead = new Date(Date.now() + 6 * 3_600_000);
  const upcomingCount = await prisma.classSession.count({
    where: { status: 'SCHEDULED', startsAt: { gt: sixHoursAhead } },
  });
  if (upcomingCount === 0 && trainerProfile) {
    const classes = await prisma.gymClass.findMany({
      where: { branchId: branchMain.id, deletedAt: null },
      take: 3,
      orderBy: { createdAt: 'asc' },
    });
    const hour = 3_600_000;
    const offsets = [14, 30, 54];
    for (let i = 0; i < classes.length; i++) {
      const cls = classes[i];
      const offset = offsets[i] ?? 24 * (i + 1);
      await prisma.classSession.create({
        data: {
          branchId: branchMain.id,
          classId: cls.id,
          trainerId: trainerProfile.id,
          room: `Studio 0${i + 1} — Q1`,
          startsAt: new Date(Date.now() + offset * hour),
          endsAt: new Date(Date.now() + (offset + 1) * hour),
          capacity: cls.capacity,
          bookedCount: 2,
          status: 'SCHEDULED',
        },
      });
    }
  }

  // 12. Sample 1:1 Personal Training Bookings (PT Sync Demo)
  const existingPtBookings = await prisma.ptBooking.count();
  if (existingPtBookings === 0 && trainerProfile) {
    const tomorrow = new Date(Date.now() + 24 * 3_600_000);
    tomorrow.setHours(9, 0, 0, 0);
    const yesterday = new Date(Date.now() - 24 * 3_600_000);
    yesterday.setHours(18, 0, 0, 0);

    await prisma.ptBooking.createMany({
      data: [
        {
          memberId: member.id,
          trainerId: trainerProfile.id,
          branchId: branchMain.id,
          scheduledAt: tomorrow,
          durationMin: 60,
          note: 'Kiểm tra form Squat & Deadlift + đo InBody tháng mới',
          status: 'CONFIRMED',
        },
        {
          memberId: member.id,
          trainerId: trainerProfile.id,
          branchId: branchMain.id,
          scheduledAt: yesterday,
          durationMin: 60,
          note: 'Buổi khởi động sức bền & giãn cơ phục hồi',
          status: 'COMPLETED',
        },
      ],
    });
  }

  console.log('[Seed] Done! Demo password for all 6 roles: 12345678');
}

main()
  .catch((e) => {
    console.error('[Seed] Failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
