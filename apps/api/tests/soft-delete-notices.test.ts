import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { membershipStore } from '../src/modules/payments/payment.service.js';
import { notificationService } from '../src/modules/notifications/notification.routes.js';
import { MembershipStatus } from '@gympilot/shared';

async function loginAs(email: string, password = '12345678') {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  return res;
}

describe('Guarded Soft Delete ("Có Lý Mới Cho Xóa") & 3-Part User Resolution Notices', () => {
  let adminToken = '';
  let memberToken = '';

  beforeAll(async () => {
    const adminRes = await loginAs('admin@gmail.com');
    expect(adminRes.status).toBe(200);
    adminToken = adminRes.body.data.tokens.accessToken;

    const memRes = await loginAs('member@gmail.com');
    expect(memRes.status).toBe(200);
    memberToken = memRes.body.data.tokens.accessToken;
  });

  it('Plans: blocks deleting a plan with ACTIVE membership (409 PLAN_IN_USE), blocks short reason (422), and soft-deletes unused plan', async () => {
    const createRes = await request(app)
      .post('/api/plans')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Gói Soft Delete Test 01',
        type: 'MONTHLY',
        price: 750000,
        durationDays: 30,
      });
    expect(createRes.status).toBe(201);
    const planId = createRes.body.data.id as string;

    // Attach a simulated active membership to trigger guardrail
    const fakeSubId = `sub_guard_${Date.now()}`;
    membershipStore.set(fakeSubId, {
      id: fakeSubId,
      memberId: 'usr_mem_guard',
      planId,
      branchId: 'branch_q1',
      priceSnapshot: 750000,
      startDate: new Date(),
      endDate: new Date(Date.now() + 30 * 86_400_000),
      sessionsLeft: null,
      status: MembershipStatus.ACTIVE,
      events: [],
    });

    const blockedRes = await request(app)
      .delete(`/api/plans/${planId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Thử xóa gói đang có hội viên tập' });
    expect(blockedRes.status).toBe(409);
    expect(blockedRes.body.code).toBe('PLAN_IN_USE');

    // Mark subscription expired -> short reason rejected with 422
    membershipStore.get(fakeSubId)!.status = MembershipStatus.EXPIRED;
    const shortReasonRes = await request(app)
      .delete(`/api/plans/${planId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'abc' });
    expect(shortReasonRes.status).toBe(422);
    expect(shortReasonRes.body.code).toBe('REASON_TOO_SHORT');

    // Valid reason -> soft delete succeeds & hidden from GET /api/plans
    const okRes = await request(app)
      .delete(`/api/plans/${planId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Ngưng kinh doanh gói thử nghiệm theo chính sách mới' });
    expect(okRes.status).toBe(200);
    expect(okRes.body.success).toBe(true);

    const listRes = await request(app).get('/api/plans');
    const stillVisible = (listRes.body.data as Array<{ id: string }>).some((p) => p.id === planId);
    expect(stillVisible).toBe(false);
  });

  it('Members: blocks soft-delete when active plan exists (409), otherwise soft-deletes + dispatches 3-part notice + returns 403 ACCOUNT_LOCKED on login + restores cleanly', async () => {
    const ts = Date.now();
    // 1. Member WITH active plan -> blocked 409
    const activeMemRes = await request(app)
      .post('/api/members')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Hội Viên Còn Gói Active',
        email: `active.guard.${ts}@fitcore.vn`,
        phone: '0901234567',
        planId: 'seed-plan-01',
      });
    expect(activeMemRes.status).toBe(201);
    const activeMemId = activeMemRes.body.data.id as string;

    const blockedDel = await request(app)
      .delete(`/api/members/${activeMemId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Thử xóa hội viên còn gói tập active' });
    expect(blockedDel.status).toBe(409);
    expect(blockedDel.body.code).toBe('MEMBER_HAS_ACTIVE_COMMITMENTS');

    // 2. Clean Member WITHOUT active plan -> soft-deletes & sends 3-part notice
    const cleanEmail = `softdel.member.${ts}@fitcore.vn`;
    const cleanMemRes = await request(app)
      .post('/api/members')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Hội Viên Test Thông Báo',
        email: cleanEmail,
        phone: '0909888111',
      });
    expect(cleanMemRes.status).toBe(201);
    const cleanMemId = cleanMemRes.body.data.id as string;
    const cleanUserId = cleanMemRes.body.data.userId as string;

    const lockReason = 'Vi phạm nội quy khu vực tạ tự do 3 lần liên tiếp';
    const delRes = await request(app)
      .delete(`/api/members/${cleanMemId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: lockReason });
    expect(delRes.status).toBe(200);

    // Verify 3-part notification recorded for user
    const userNotifs = await notificationService.listForUser(cleanUserId);
    const lockNotice = userNotifs.find((n) => n.content.includes(lockReason));
    expect(lockNotice).toBeDefined();
    expect(lockNotice!.content).toContain('• Nguyên nhân:');
    expect(lockNotice!.content).toContain('• Liên hệ hỗ trợ:');
    expect(lockNotice!.content).toContain('• Hướng giải quyết:');

    // Wrong password on locked account -> 401 AUTH_FAILED (never leaks lock info)
    const wrongPassLogin = await loginAs(cleanEmail, 'wrongpass999');
    expect(wrongPassLogin.status).toBe(401);
    expect(wrongPassLogin.body.code).toBe('AUTH_FAILED');

    // Correct password on locked account -> 403 ACCOUNT_LOCKED with full 3-part details
    const lockedLogin = await loginAs(cleanEmail, '12345678');
    expect(lockedLogin.status).toBe(403);
    expect(lockedLogin.body.code).toBe('ACCOUNT_LOCKED');
    expect(lockedLogin.body.details.reason).toBe(lockReason);
    expect(lockedLogin.body.details.contactPerson).toBeTruthy();
    expect(lockedLogin.body.details.contactPhone).toBeTruthy();
    expect(lockedLogin.body.details.resolution).toBeTruthy();

    // Restore member -> login works again (200)
    const restoreRes = await request(app)
      .post(`/api/members/${cleanMemId}/restore`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Hội viên đã cam kết tuân thủ nội quy tại quầy' });
    expect(restoreRes.status).toBe(200);

    const reopenedLogin = await loginAs(cleanEmail, '12345678');
    expect(reopenedLogin.status).toBe(200);
  });

  it('Staff Trainer: blocks locking trainer who has upcoming scheduled class session (409 TRAINER_HAS_UPCOMING_SCHEDULE)', async () => {
    // usr_trn_q1 has future scheduled seeded class sessions in classSessionStore
    const res = await request(app)
      .patch('/api/staff/usr_trn_q1')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        isActive: false,
        reason: 'Thử khóa HLV đang còn ca dạy sắp tới',
      });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('TRAINER_HAS_UPCOMING_SCHEDULE');
  });

  it('Vouchers: soft-revoking active voucher marks it inactive and sends 3-part notice to members holding it', async () => {
    const code = `REV${Date.now().toString().slice(-5)}`;
    const createRes = await request(app)
      .post('/api/vouchers/admin')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code,
        campaignName: 'Chiến dịch test thu hồi mềm',
        audience: 'PUBLIC',
        discountType: 'FIXED',
        discountValue: 50000,
        minOrderAmount: 100000,
        maxUses: 10,
        validFrom: new Date(Date.now() - 3600_000).toISOString(),
        validTo: new Date(Date.now() + 7 * 86_400_000).toISOString(),
      });
    expect(createRes.status).toBe(201);
    const voucherId = createRes.body.data.id as string;

    const claimRes = await request(app)
      .post('/api/vouchers/claim')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ code });
    expect(claimRes.status).toBe(201);

    const revokeReason = 'Kết thúc sớm chiến dịch ưu đãi mùa hè';
    const revokeRes = await request(app)
      .delete(`/api/vouchers/admin/${voucherId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: revokeReason });
    expect(revokeRes.status).toBe(200);
    expect(revokeRes.body.data.isActive).toBe(false);
    expect(revokeRes.body.data.revokedWalletCount).toBeGreaterThanOrEqual(1);

    const memberNotifsRes = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(memberNotifsRes.status).toBe(200);
    const foundNotice = (memberNotifsRes.body.data as Array<{ content: string }>).find((n) =>
      n.content.includes(revokeReason)
    );
    expect(foundNotice).toBeDefined();
    expect(foundNotice!.content).toContain('• Nguyên nhân:');
    expect(foundNotice!.content).toContain('• Liên hệ hỗ trợ:');
    expect(foundNotice!.content).toContain('• Hướng giải quyết:');
  });
});
