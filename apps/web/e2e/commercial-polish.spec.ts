import { expect, test } from '@playwright/test';
import { loginViaUi } from './helpers';

test.describe('Commercial Polish — Mobile Drawers, CSV Bulk Import & Password Recovery', () => {
  test('Mobile viewport (390x844): PublicFooter renders, PublicHeader mobile menu opens, and Admin mobile drawer navigates across pages', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });

    // 1. Public page on mobile -> Footer visible & Hamburger menu toggles links
    await page.goto('/memberships');
    await expect(page.getByText('© 2026 FITCORE STUDIO VIETNAM')).toBeVisible();

    await page.getByRole('button', { name: 'Mở menu điều hướng' }).click();
    const mobileNav = page.getByRole('navigation', { name: 'Menu di động' });
    await expect(mobileNav).toBeVisible();
    await expect(mobileNav.getByRole('link', { name: 'CỘNG ĐỒNG' })).toBeVisible();

    // 2. Receptionist on mobile -> Admin Mobile Topbar opens Drawer & switches to /admin/members
    await loginViaUi(page, 'reception.q1@gym.vn', 'Gym@123456', /\/admin\/reception$/);
    await page.getByRole('button', { name: 'Mở menu quản trị' }).click();
    await expect(page.getByLabel('Chọn chi nhánh mobile')).toBeVisible();
    await page.getByRole('link', { name: 'Hội viên' }).click();
    await expect(page).toHaveURL(/\/admin\/members$/);
    await expect(page.getByRole('heading', { name: 'DANH SÁCH HỘI VIÊN' })).toBeVisible();
  });

  test('Manager previews mixed CSV rows (1 valid, 1 invalid) and bulk imports valid member on /admin/members', async ({
    page,
  }) => {
    const stamp = Date.now();
    const validName = `Hội Viên CSV ${stamp.toString().slice(-4)}`;
    const validEmail = `csv.e2e.${stamp}@gym.vn`;

    await loginViaUi(page, 'manager.q1@gym.vn', 'Gym@123456', /\/admin$/);
    await page.goto('/admin/members');
    await expect(page.getByRole('button', { name: 'NHẬP CSV' })).toBeVisible();
    await page.getByRole('button', { name: 'NHẬP CSV' }).click();

    const csvPayload = [
      'Họ và tên,Email,Số điện thoại,Giới tính,Ngày sinh (YYYY-MM-DD),Ghi chú',
      `${validName},${validEmail},0901234567,Nam,1995-05-15,Import E2E`,
      'A,email-sai-dinh-dang,123,Nam,1995-05-15,Dong loi',
    ].join('\n');

    await page.locator('textarea').last().fill(csvPayload);
    await page.getByRole('button', { name: 'KIỂM TRA DỮ LIỆU' }).click();

    await expect(page.getByText('Hợp lệ: 1', { exact: true })).toBeVisible();
    await expect(page.getByText('Lỗi: 1', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: /XÁC NHẬN IMPORT \(1 HỘI VIÊN\)/ }).click();
    await expect(page.getByText('Import CSV hoàn tất')).toBeVisible();
    await expect(page.getByText(validEmail)).toBeVisible();
  });

  test('Throwaway member registers, recovers password via Forgot/Reset flow, and signs in with new password', async ({
    page,
  }) => {
    const stamp = Date.now();
    const email = `reset.e2e.${stamp}@gym.vn`;

    // 1. Register throwaway account via /login?mode=register
    await page.goto('/login?mode=register');
    await page.locator('#fullName').fill(`Reset E2E ${stamp.toString().slice(-4)}`);
    await page.locator('#email').fill(email);
    await page.locator('#phone').fill('0909887766');
    await page.locator('#password').fill('Gym@123456');
    await page.locator('#confirmPassword').fill('Gym@123456');
    await page.getByRole('button', { name: 'TẠO TÀI KHOẢN NGAY' }).click();
    await expect(page).toHaveURL(/\/member$/);

    // 2. Logout
    await page.getByRole('button', { name: 'ĐĂNG XUẤT' }).click();
    await expect(page).toHaveURL(/\/login$/);

    // 3. Forgot Password -> receive reset token -> set NewPass@123456
    await page.getByRole('button', { name: 'Quên mật khẩu?' }).click();
    await page.locator('#forgotEmail').fill(email);
    await page.getByRole('button', { name: 'NHẬN MÃ KHÔI PHỤC' }).click();
    await expect(page.getByText('Đã cấp mã khôi phục')).toBeVisible();

    await page.locator('#newPassword').fill('NewPass@123456');
    await page.locator('#confirmNewPassword').fill('NewPass@123456');
    await page.getByRole('button', { name: 'ĐẶT LẠI MẬT KHẨU' }).click();
    await expect(page.getByText('Đặt lại mật khẩu thành công')).toBeVisible();

    // 4. Sign in using the newly reset password
    await page.locator('#email').fill(email);
    await page.locator('#password').fill('NewPass@123456');
    await page.getByRole('button', { name: 'ĐĂNG NHẬP NGAY' }).click();
    await expect(page).toHaveURL(/\/member$/);
  });

  test('Desktop viewport (1440x900): Vietnamese showcase & hero headlines stay crisp 2 lines with zero wrap or diacritic collision', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });

    const assertCrispTwoLines = async (url: string, expectedWhite: string, expectedOrange: string) => {
      await page.goto(url);
      const whiteLine = page.locator('h1 > span').nth(0);
      const orangeLine = page.locator('h1 > span').nth(1);
      await expect(whiteLine).toContainText(expectedWhite);
      await expect(orangeLine).toContainText(expectedOrange);
      await page.evaluate(() => document.fonts.ready);

      await expect
        .poll(async () => {
          const whiteBox = await whiteLine.boundingBox();
          const orangeBox = await orangeLine.boundingBox();
          if (!whiteBox || !orangeBox) return null;
          return {
            whiteH: whiteBox.height,
            orangeH: orangeBox.height,
            gap: orangeBox.y - (whiteBox.y + whiteBox.height),
          };
        })
        .toEqual(
          expect.objectContaining({
            whiteH: expect.any(Number),
            orangeH: expect.any(Number),
          })
        );

      await expect
        .poll(async () => {
          const whiteBox = await whiteLine.boundingBox();
          const orangeBox = await orangeLine.boundingBox();
          if (!whiteBox || !orangeBox) return false;
          return (
            whiteBox.height < 65 &&
            orangeBox.height < 65 &&
            orangeBox.y >= whiteBox.y + whiteBox.height + 4
          );
        })
        .toBe(true);
    };

    await assertCrispTwoLines('/equipment', 'DÀN TẠ OLYMPIC', 'CHUẨN THI ĐẤU IPF');
    await assertCrispTwoLines('/spaces', 'KHÔNG GIAN STUDIO', 'ĐẲNG CẤP QUẬN 1');
    await assertCrispTwoLines('/', 'NÂNG TẦM SỨC KHỎE', 'KIẾN TẠO VÓC DÁNG');

    // Persistent top PublicHeader across all landing pages + bottom Back-to-Home button
    const header = page.locator('header');
    await expect(header).toHaveCount(1);
    for (const label of ['TRANG CHỦ', 'KHÔNG GIAN', 'THIẾT BỊ', 'HLV', 'GÓI TẬP', 'CỘNG ĐỒNG']) {
      await expect(header.getByRole('link', { name: label })).toBeVisible();
    }

    // Single click on right hero tab 03 previews Trainer slide on / without navigating
    const tab3 = page.getByTestId('hero-tab-3');
    await tab3.click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator('h1 > span').nth(0)).toContainText('HUẤN LUYỆN VIÊN');

    // Double click on right hero tab 03 navigates directly to /trainers public showcase
    await tab3.dblclick();
    await expect(page).toHaveURL(/\/trainers$/);
    await expect(header).toHaveCount(1);
    await expect(header.getByRole('link', { name: 'HLV' })).toHaveClass(/border-\[#FF5500\]/);
    await expect(page.locator('h1 > span').nth(0)).toContainText('ĐỘI NGŨ HLV PT');
    await expect(page.locator('h1 > span').nth(1)).toContainText('CHỨNG CHỈ QUỐC TẾ');

    const bottomHome = page.getByTestId('bottom-back-home');
    await expect(bottomHome).toBeVisible();
    const bottomHomeBox = await bottomHome.boundingBox();
    expect(bottomHomeBox).not.toBeNull();
    if (bottomHomeBox) {
      expect(bottomHomeBox.y).toBeGreaterThan(780);
    }

    // Click bottom Back-to-Home -> double click tab 02 -> lands directly on /equipment
    await bottomHome.click();
    await expect(page).toHaveURL(/\/$/);
    await expect(header.getByRole('link', { name: 'TRANG CHỦ' })).toHaveClass(/border-\[#FF5500\]/);

    await page.getByTestId('hero-tab-2').dblclick();
    await expect(page).toHaveURL(/\/equipment$/);
    await expect(header.getByRole('link', { name: 'THIẾT BỊ' })).toHaveClass(/border-\[#FF5500\]/);
  });
});
