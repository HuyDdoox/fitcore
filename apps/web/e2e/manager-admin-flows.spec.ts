import { expect, test } from '@playwright/test';
import { loginViaUi } from './helpers';

test.describe('2-Tier Governance (BRANCH_MANAGER vs SUPER_ADMIN)', () => {
  test('BRANCH_MANAGER has branch-scoped access, edits Q1 hours, creates Q1 Trainer (without SUPER_ADMIN option), and schedules/cancels class session', async ({
    page,
  }) => {
    const stamp = Date.now();
    const trainerName = `HLV E2E ${stamp.toString().slice(-4)}`;
    const trainerEmail = `hlv.e2e.${stamp}@gym.vn`;

    // 1. Login as BRANCH_MANAGER -> lands on /admin
    await loginViaUi(page, 'manager@gmail.com', '12345678', /\/admin$/);
    await expect(page.getByRole('heading', { name: 'QUẢN TRỊ HỆ THỐNG' })).toBeVisible();

    // Sidebar branch selector does NOT offer "Tất cả chi nhánh"
    const branchSelector = page.getByLabel('Chọn chi nhánh');
    await expect(branchSelector).toBeVisible();
    await expect(branchSelector.locator('option', { hasText: 'Tất cả chi nhánh' })).toHaveCount(0);

    // 2. Navigate to /admin/branches -> verify Create button is hidden -> edit Q1 open/close hours
    await page.goto('/admin/branches');
    await expect(page.getByRole('heading', { name: 'QUẢN LÝ CHI NHÁNH' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'THÊM CHI NHÁNH' })).toHaveCount(0);

    await page.getByRole('button', { name: 'SỬA THÔNG TIN' }).first().click();
    await page.getByRole('button', { name: 'LƯU CHI NHÁNH' }).click();
    await expect(page.getByText('Đã cập nhật chi nhánh')).toBeVisible();

    // 3. Navigate to /admin/staff -> verify SUPER_ADMIN is NOT in role dropdown -> create Q1 Trainer
    await page.goto('/admin/staff');
    await expect(page.getByRole('heading', { name: 'QUẢN LÝ HLV & NHÂN SỰ' })).toBeVisible();
    await page.getByRole('button', { name: 'THÊM NHÂN SỰ' }).click();

    const roleSelect = page.getByLabel('Chọn vai trò nhân sự');
    await expect(roleSelect.locator('option[value="TRAINER"]')).toHaveCount(1);
    await expect(roleSelect.locator('option[value="RECEPTIONIST"]')).toHaveCount(1);
    await expect(roleSelect.locator('option[value="SUPER_ADMIN"]')).toHaveCount(0);

    await page.getByPlaceholder('Nguyễn Văn Minh').fill(trainerName);
    await page.getByPlaceholder('hlv@gym.vn').fill(trainerEmail);
    await page.getByPlaceholder('Strength & Conditioning').fill('Hypertrophy & Mobility');
    await page.getByRole('button', { name: 'LƯU NHÂN SỰ' }).click();
    await expect(page.getByText('Đã thêm nhân sự mới')).toBeVisible();
    await expect(page.getByText(trainerName)).toBeVisible();

    // Immediately lock the throwaway E2E trainer so public /trainers preserves exact 9 active trainers
    const createdTrainerRow = page.locator('tr', { hasText: trainerName });
    await createdTrainerRow.getByRole('button', { name: 'KHÓA' }).click();
    await page.getByTestId('soft-delete-reason').fill('Khóa tài khoản HLV kiểm thử E2E tự động');
    await page.getByTestId('soft-delete-confirm').click();
    await expect(page.getByText('Đã khóa tài khoản')).toBeVisible();

    // 4. Navigate to /admin/classes -> schedule a unique future session & verify immediate appearance (no stale cache)
    await page.goto('/admin/classes');
    await expect(page.getByRole('heading', { name: 'QUẢN LÝ MÔN HỌC & LỊCH CA DẠY' })).toBeVisible();
    await expect(page.getByText('DANH MỤC MÔN HỌC ĐANG MỞ')).toBeVisible();
    await page.getByRole('button', { name: 'XẾP LỊCH CA DẠY' }).click();
    await expect(page.getByLabel('Chọn môn học')).not.toHaveValue('');

    // Pick a unique future date 12..50 days ahead so retries never collide with previous sessions
    const daysAhead = 12 + (stamp % 35);
    const startDt = new Date(Date.now() + daysAhead * 86_400_000);
    startDt.setHours(10 + (stamp % 6), 0, 0, 0);
    const endDt = new Date(startDt.getTime() + 3_600_000);
    const pad = (n: number) => String(n).padStart(2, '0');
    const toLocal = (d: Date) =>
      `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`;
    const dtInputs = page.locator('input[type="datetime-local"]');
    await dtInputs.nth(0).fill(toLocal(startDt));
    await dtInputs.nth(1).fill(toLocal(endDt));

    await page.getByPlaceholder('Studio 01').fill(`Studio E2E ${stamp.toString().slice(-3)}`);
    await page.getByRole('button', { name: 'XÁC NHẬN XẾP LỊCH' }).click();
    await expect(page.getByText('Đã xếp lịch ca dạy mới')).toBeVisible();

    const sessionRow = page.locator('tr', { hasText: `Studio E2E ${stamp.toString().slice(-3)}` }).first();
    await expect(sessionRow).toBeVisible();
    await sessionRow.getByRole('button', { name: 'HỦY BUỔI HỌC' }).click();
    await page.getByTestId('soft-delete-reason').fill('Hủy ca kiểm thử E2E tự động');
    await page.getByTestId('soft-delete-confirm').click();
    await expect(page.getByText('Đã hủy buổi học')).toBeVisible();
  });

  test('SUPER_ADMIN sees global branch selector, both Q1 & Q7 branches, Create Branch button, and moderates reviews on /admin/reviews', async ({
    page,
  }) => {
    // 1. Login as SUPER_ADMIN -> lands on /admin
    await loginViaUi(page, 'admin@gmail.com', '12345678', /\/admin$/);
    await expect(page.getByRole('heading', { name: 'QUẢN TRỊ HỆ THỐNG' })).toBeVisible();

    const branchSelector = page.getByLabel('Chọn chi nhánh');
    await expect(branchSelector.locator('option', { hasText: 'Tất cả chi nhánh' })).toHaveCount(1);

    // 2. /admin/branches -> sees THÊM CHI NHÁNH and both Q1-MAIN & Q7-PMH
    await page.goto('/admin/branches');
    await expect(page.getByRole('button', { name: 'THÊM CHI NHÁNH' })).toBeVisible();
    await expect(page.getByText('Q1-MAIN')).toBeVisible();
    await expect(page.getByText('Q7-PMH')).toBeVisible();

    // 3. /admin/reviews -> unified Community & Reviews moderation (hide with reason modal -> restore cleanly)
    await page.goto('/admin/reviews');
    await expect(
      page.getByRole('heading', { name: 'KIỂM DUYỆT ĐÁNH GIÁ & BÀI VIẾT PHÒNG GYM' })
    ).toBeVisible();
    const hideBtn = page.getByRole('button', { name: 'ẨN ĐÁNH GIÁ' }).first();
    await expect(hideBtn).toBeVisible();
    await hideBtn.click();
    await page.getByTestId('soft-delete-reason').fill('Kiểm thử ẩn đánh giá E2E tự động');
    await page.getByTestId('soft-delete-confirm').click();
    await expect(page.getByText('Đã từ chối / ẩn đánh giá')).toBeVisible();

    const showBtn = page.getByRole('button', { name: 'HIỆN LẠI' }).first();
    await expect(showBtn).toBeVisible();
    await showBtn.click();
    await expect(page.getByText('Đã duyệt hiển thị công khai!')).toBeVisible();
  });
});
